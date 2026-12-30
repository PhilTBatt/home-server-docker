// @ts-check
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {import("./src/circuits/pico-protocol.js").PicoEvent} PicoEvent
 * @typedef {import("./src/circuits/pico-protocol.js").PicoFrame} PicoFrame
 * @typedef {import("./src/circuits/pico-protocol.js").PinReport} PinReport
 * @typedef {import("./src/circuits/pico-engine.js").Pico} Pico
 * @typedef {typeof import("./src/circuits/pico-engine.js")} Engine
 * @typedef {{ ok: boolean, text: string, events: PicoEvent[], ended: Extract<PicoEvent, { type: "ended" }> | undefined, frames: PicoFrame[] }} Ran
 */

const folder = new URL("./circuits/pico/", import.meta.url);
const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @returns {Promise<string>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return built.outputFiles[0].text;
}

/** @type {Engine} */
const engine = await import(`data:text/javascript;base64,${Buffer.from(await bundled("./src/circuits/pico-engine.ts")).toString("base64")}`);
const bootrom = readFileSync(new URL("bootrom-b1.bin", folder));
const firmware = readFileSync(new URL("micropython-rp2-pico-v1.29.0.bin", folder));

/**
 * @param {{ now?: () => number, reportEvery?: number }} [extra]
 */
function bench(extra = {}) {
  /** @type {PicoEvent[]} */
  const events = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (event) => events.push(event), reportEvery: 5, ...extra });
  /**
   * @param {() => boolean} done
   * @param {number} [limit]
   */
  const until = (done, limit = 10) => {
    const end = pico.time() + limit;
    while (!done() && pico.time() < end) pico.advance(0.005);
    return done();
  };
  /**
   * @param {number} from
   * @returns {Ran}
   */
  const since = (from) => {
    const mine = events.slice(from);
    const frames = /** @type {PicoFrame[]} */ (mine.filter((event) => event.type === "frame"));
    const ended = /** @type {Ran["ended"]} */ (mine.find((event) => event.type === "ended"));
    return { ok: ended !== undefined, text: frames.map((frame) => frame.text).join(""), events: mine, ended, frames };
  };
  /**
   * @param {string} code
   * @param {number} [limit]
   * @returns {Ran}
   */
  const run = (code, limit = 10) => {
    const from = events.length;
    pico.run(code);
    until(() => events.slice(from).some((event) => event.type === "ended"), limit);
    return since(from);
  };
  /** @param {string} code */
  const start = (code) => {
    const from = events.length;
    pico.run(code);
    until(() => events.slice(from).some((event) => event.type === "state" && event.state === "running"));
    return from;
  };
  return { pico, events, until, since, run, start };
}

/**
 * @param {PicoFrame[]} frames
 * @param {number} gpio
 * @returns {(PinReport & { time: number })[]}
 */
function pinFrames(frames, gpio) {
  return frames.flatMap((frame) => frame.pins.filter((pin) => pin.gpio === gpio).map((pin) => ({ ...pin, time: frame.time })));
}

/**
 * @param {string} text
 * @returns {string[]}
 */
function linesOf(text) {
  return text.split("\r\n").filter((line) => line !== "");
}

const shared = bench();
const { pico, events, until, since, run, start } = shared;
const imuCode = (/** @type {string} */ bus) => `from machine import Pin, I2C, SoftI2C
import struct
i = ${bus}
print(i.scan())
print(i.readfrom_mem(0x68, 0x75, 1)[0], i.readfrom_mem(0x68, 0x6B, 1)[0])
print(list(struct.unpack('>7h', i.readfrom_mem(0x68, 0x3B, 14))))
i.writeto_mem(0x68, 0x6B, b'\\x00')
print(list(struct.unpack('>7h', i.readfrom_mem(0x68, 0x3B, 14))))
i.writeto_mem(0x68, 0x1C, b'\\x10')
i.writeto_mem(0x68, 0x1B, b'\\x18')
print(list(struct.unpack('>7h', i.readfrom_mem(0x68, 0x3B, 14))))
print(list(i.readfrom_mem(0x68, 0x1B, 2)))
try:
    i.readfrom_mem(0x50, 0, 1)
except OSError as e:
    print('nobody at 0x50', e.errno)
`;

test("the firmware and boot code match their SHA-256s", () => {
  const listed = readFileSync(new URL("SHA256SUMS", folder), "utf8").trim().split("\n").map((line) => line.split(/\s+/));
  assert.deepEqual(listed.map((pair) => pair[1]), ["bootrom-b1.bin", "micropython-rp2-pico-v1.29.0.bin"]);
  for (const [sum, name] of listed) assert.equal(createHash("sha256").update(readFileSync(new URL(String(name), folder))).digest("hex"), sum);
  assert.equal(firmware.length, 341216);
  assert.equal(bootrom.length, 16384);
});

test("it boots MicroPython to its prompt", () => {
  pico.boot();
  assert.equal(until(() => pico.state() === "ready", 2), true);
  assert.deepEqual(events.filter((event) => event.type === "state").map((event) => event.state), ["booting", "ready"]);
  assert.ok(pico.time() < 0.5);
  const hello = run("import sys\nprint(sys.implementation.name, sys.implementation.version[:3], 6 * 7)");
  assert.equal(hello.text, "micropython (1, 29, 0) 42\r\n");
  assert.deepEqual(hello.ended, { type: "ended", error: null, stopped: false });
  assert.deepEqual(hello.events.filter((event) => event.type === "state").map((event) => event.state), ["loading", "running", "ready"]);
});

test("a blink toggles pin 25 at the right simulated times", () => {
  const ran = run("from machine import Pin\nimport time\nled = Pin(25, Pin.OUT)\nfor i in range(6):\n    led.toggle()\n    time.sleep_ms(100)\n");
  assert.equal(ran.ended?.error, null);
  const flips = pinFrames(ran.frames, 25).filter((pin) => pin.mode === "out" && pin.edges > 0);
  assert.deepEqual(flips.map((pin) => pin.level), [1, 0, 1, 0, 1, 0]);
  for (let index = 1; index < flips.length; index += 1) {
    const gap = (flips[index].time - flips[index - 1].time) * 1000;
    assert.ok(Math.abs(gap - 100) <= 6, `gap ${gap}`);
  }
  assert.ok(flips.every((pin) => pin.use === "gpio"));
});

test("PWM shows as a duty, measured over whole cycles, even straight after the pin was held high", () => {
  for (const [counts, duty] of [[16384, 0.25], [32768, 0.5], [49152, 0.75]]) {
    const ran = run(`from machine import Pin, PWM\nimport time\nPWM(Pin(15), freq=1000, duty_u16=${counts})\ntime.sleep_ms(12)\nPin(15, Pin.OUT, value=1)\ntime.sleep_ms(30)\np = PWM(Pin(15), freq=1000, duty_u16=${counts})\ntime.sleep_ms(60)\np.deinit()\n`);
    const steady = pinFrames(ran.frames, 15).filter((pin) => pin.use === "pwm" && pin.edges >= 9);
    assert.ok(steady.length >= 1, `frames ${steady.length}`);
    for (const pin of steady) assert.ok(Math.abs(pin.duty - duty) < 0.002, `duty ${pin.duty} for ${duty}`);
    assert.ok(steady.every((pin) => pin.mode === "out" && pin.edges <= 11));
  }
});

test("a re-run's soft reset stops PWM slices 0 to 3 only, as v1.29.0 does, and a plain output low then shows no high edge", () => {
  assert.equal(run("from machine import Pin, PWM\nPWM(Pin(0), freq=1000, duty_u16=32768)\nPWM(Pin(15), freq=1000, duty_u16=32768)\n").ended?.error, null);
  pico.advance(0.02);
  const from = events.length;
  pico.run("from machine import Pin\nimport time\nPin(0, Pin.OUT, value=0)\nPin(15, Pin.OUT, value=0)\ntime.sleep_ms(50)\n");
  const end = pico.time() + 2;
  while (!events.slice(from).some((event) => event.type === "ended") && pico.time() < end) pico.advance(0.0001);
  /** @type {Map<number, PinReport>} */
  const last = new Map();
  /** @type {Record<number, { rises: number, level: 0 | 1, use: string, started: boolean }[]>} */
  const seen = { 0: [], 15: [] };
  let started = false;
  events.forEach((event, index) => {
    if (index >= from && event.type === "state" && event.state === "running") started = true;
    if (event.type !== "frame") return;
    const before = new Map(last);
    for (const pin of event.pins) last.set(pin.gpio, pin);
    for (const gpio of [0, 15]) {
      const was = before.get(gpio);
      const now = last.get(gpio);
      if (index < from || was === undefined || now === undefined) continue;
      seen[gpio].push({ rises: (now.edges + now.level - was.level) / 2, level: now.level, use: now.use, started });
    }
  });
  const loading = seen[0].filter((frame) => !frame.started);
  assert.ok(loading.length > 300, `loading frames ${loading.length}`);
  assert.ok(seen[0].some((frame) => frame.rises > 0), "GP0 ran before the reset");
  const zeroStopped = seen[0].findLastIndex((frame) => frame.rises > 0);
  assert.ok(seen[0][zeroStopped].started === false);
  assert.ok(seen[15].slice(zeroStopped + 1).filter((frame) => !frame.started).reduce((sum, frame) => sum + frame.rises, 0) >= 3, "GP15 kept running after GP0 stopped");
  assert.equal(seen[0].filter((frame) => frame.started).reduce((sum, frame) => sum + frame.rises, 0), 0);
  const claimed = seen[15].findIndex((frame) => frame.use === "gpio");
  assert.ok(claimed > 0 && seen[15][claimed].started);
  assert.ok(seen[15].slice(claimed).every((frame) => frame.rises === 0 && frame.level === 0));
  assert.ok(seen[15].slice(0, claimed).filter((frame) => frame.started).reduce((sum, frame) => sum + frame.rises, 0) <= 2);
  for (const gpio of [0, 15]) assert.deepEqual([seen[gpio].at(-1)?.use, seen[gpio].at(-1)?.level], ["gpio", 0]);
});

const fadeFreqs = [50, 100, 500, 1000, 5000, 10000];
const fadeCode = `from machine import Pin, PWM
import time
ps = [PWM(Pin(2 * k), freq=f) for k, f in enumerate(${JSON.stringify(fadeFreqs)})]
log = []
def step(d):
    for p in ps:
        p.duty_u16(d)
    log.append('%d:%d' % (time.ticks_us(), d))
for d in range(0, 65536, 2048):
    step(d)
    time.sleep_ms(10)
for d in range(63488, -1, -2048):
    step(d)
    t = time.ticks_us()
    while time.ticks_diff(time.ticks_us(), t) < 10000:
        pass
for p in ps:
    p.deinit()
print(' '.join(log))
`;

/**
 * @param {Ran} ran
 * @returns {{ worst: number[], mean: number[], checked: number[] }}
 */
function fadeErrors(ran) {
  const log = ran.text.trim().split(" ").map((pair) => pair.split(":").map(Number));
  assert.equal(log.length, 64);
  const programmed = (/** @type {number} */ at) => {
    let duty = 0;
    for (const [when, value] of log) if (when / 1e6 <= at) duty = value / 65536;
    return duty;
  };
  const first = log[1][0] / 1e6;
  const last = log[log.length - 1][0] / 1e6;
  /** @type {(PinReport | null)[]} */
  const now = fadeFreqs.map(() => null);
  const worst = fadeFreqs.map(() => 0);
  const sums = fadeFreqs.map(() => 0);
  const checked = fadeFreqs.map(() => 0);
  let before = 0;
  for (const frame of ran.frames) {
    for (const pin of frame.pins) if (pin.gpio % 2 === 0 && pin.gpio / 2 < fadeFreqs.length) now[pin.gpio / 2] = pin;
    for (const [index, freq] of fadeFreqs.entries()) {
      const pin = now[index];
      const period = 1 / freq;
      if (pin === null || frame.time < first + 4 * period || frame.time > last) continue;
      assert.equal(pin.use, "pwm");
      const from = Math.min(before, frame.time - engine.dutyRule.holdCycles * period) - 2 * period;
      let low = 1;
      let high = 0;
      let sum = 0;
      let count = 0;
      for (let at = from; at <= frame.time; at += period / 8) {
        const duty = programmed(at);
        low = Math.min(low, duty);
        high = Math.max(high, duty);
      }
      for (let at = before - period; at < frame.time - period; at += 1e-4) {
        sum += programmed(at);
        count += 1;
      }
      const outside = Math.max(0, low - pin.duty, pin.duty - high);
      worst[index] = Math.max(worst[index], outside);
      sums[index] += Math.abs(pin.duty - (count > 0 ? sum / count : programmed(frame.time)));
      checked[index] += 1;
    }
    before = frame.time;
  }
  return { worst, mean: sums.map((sum, index) => sum / Math.max(1, checked[index])), checked };
}

test("a fade reads true at 50 Hz to 10 kHz, sleeping and busy, in 33 ms windows and in short ones", () => {
  let clock = 0;
  const paced = bench({ now: () => clock, reportEvery: engine.pace.reportEveryMs });
  paced.pico.boot();
  while (paced.pico.state() !== "ready") {
    clock += 4;
    paced.pico.turn();
  }
  const from = paced.events.length;
  paced.pico.run(fadeCode);
  while (!paced.since(from).ok && clock < 60000) {
    clock += 4;
    paced.pico.turn();
  }
  const windows = fadeErrors(paced.since(from));
  const short = bench({ reportEvery: 16 });
  short.pico.boot();
  short.until(() => short.pico.state() === "ready", 2);
  const began = short.events.length;
  short.pico.run(fadeCode);
  while (!short.since(began).ok && short.pico.time() < 10) short.pico.advance(1 / 60);
  const slices = fadeErrors(short.since(began));
  for (const [index, freq] of fadeFreqs.entries()) {
    for (const [name, seen] of [["33 ms", windows], ["1/60 s steps", slices]]) {
      const label = `${freq} Hz, ${name}: worst ${seen.worst[index].toFixed(4)}, mean ${seen.mean[index].toFixed(4)} over ${seen.checked[index]}`;
      assert.ok(seen.checked[index] >= 15, label);
      assert.ok(seen.worst[index] <= 0.005, label);
      assert.ok(seen.mean[index] <= (freq < 100 ? 0.03 : 0.015), label);
    }
  }
});

test("a button changes what the code reads and fires its interrupt", () => {
  const from = start("from machine import Pin\nimport time\nb = Pin(14, Pin.IN, Pin.PULL_UP)\nn = 0\ndef hit(p):\n    global n\n    n += 1\nb.irq(hit, Pin.IRQ_FALLING)\nfor i in range(8):\n    print(b.value(), n)\n    time.sleep_ms(50)\n");
  pico.advance(0.12);
  pico.setInput(14, 0);
  pico.advance(0.1);
  pico.setInput(14, 1);
  pico.advance(0.1);
  pico.setInput(14, 0);
  until(() => since(from).ok);
  const ran = since(from);
  assert.deepEqual(linesOf(ran.text), ["1 0", "1 0", "1 0", "0 1", "0 1", "1 1", "1 1", "0 2"]);
  const seen = pinFrames(ran.frames, 14).filter((pin) => pin.mode === "in" && pin.pull === "up");
  assert.deepEqual(seen.filter((pin) => pin.edges > 0).map((pin) => pin.level), [1, 0, 1, 0]);
  pico.setInput(14, null);
  assert.equal(run("from machine import Pin\nprint(Pin(14, Pin.IN, Pin.PULL_UP).value(), Pin(14, Pin.IN, Pin.PULL_DOWN).value())").text, "1 0\r\n");
  assert.equal(run("from machine import Pin\nled = Pin(16, Pin.OUT)\nled.value(1)\nprint(led.value())\nled.value(not led.value())\nprint(led.value())").text, "1\r\n0\r\n");
});

test("the ADC reads the volts the page sets", () => {
  pico.setAdc(0, 1.65);
  pico.setAdc(1, 0);
  pico.setAdc(2, 9);
  pico.setAdc(7, 1);
  const ran = run("from machine import ADC\nprint(ADC(26).read_u16(), ADC(27).read_u16(), ADC(28).read_u16())\nv = ADC(4).read_u16() * 3.3 / 65535\nprint(round(27 - (v - 0.706) / 0.001721))");
  assert.deepEqual(linesOf(ran.text), ["32776 0 65535", "25"]);
});

test("time keeps: sleeps, ticks and a periodic timer", () => {
  const ran = run("from machine import Timer\nimport time\nn = []\na = time.ticks_ms()\nt = Timer(period=20, mode=Timer.PERIODIC, callback=lambda t: n.append(time.ticks_diff(time.ticks_ms(), a)))\ntime.sleep_ms(110)\nt.deinit()\nprint(n, time.ticks_diff(time.ticks_ms(), a))\nb = time.ticks_us()\ntime.sleep(0.05)\nprint(time.ticks_diff(time.ticks_us(), b) // 1000)");
  const [fired, total, slept] = linesOf(ran.text).flatMap((line) => line.split("] ")).map((part) => /** @type {number | number[]} */ (JSON.parse(part.startsWith("[") ? `${part}]` : part)));
  assert.ok(Array.isArray(fired) && fired.length === 5);
  for (const [index, at] of /** @type {number[]} */ (fired).entries()) assert.ok(Math.abs(at - 20 * (index + 1)) <= 1, `timer at ${at}`);
  assert.ok(Math.abs(Number(total) - 110) <= 1, `slept ${total}`);
  assert.ok(Number(slept) === 49 || Number(slept) === 50, `slept ${slept}`);
});

test("the motion sensor answers on the pins it is wired to", () => {
  assert.equal(run("from machine import Pin, I2C\nprint(I2C(0, sda=Pin(4), scl=Pin(5)).scan())").text, "[]\r\n");
  pico.setImu({ sda: 4, scl: 5 });
  pico.setMotion({ ax: 0.5, ay: -0.25, az: 1, gx: 10, gy: -20, gz: 100 });
  const ran = run(imuCode("I2C(0, sda=Pin(4), scl=Pin(5))"));
  assert.equal(ran.ended?.error, null);
  assert.deepEqual(linesOf(ran.text), [
    "[104]",
    "104 64",
    "[0, 0, 0, 0, 0, 0, 0]",
    "[8192, -4096, 16384, -3920, 1310, -2620, 13100]",
    "[2048, -1024, 4096, -3920, 164, -328, 1640]",
    "[24, 16]",
    "nobody at 0x50 5",
  ]);
  const elsewhere = run("from machine import Pin, I2C\ni = I2C(1, sda=Pin(6), scl=Pin(7))\nprint(i.scan())\ntry:\n    i.readfrom_mem(0x68, 0x75, 1)\nexcept OSError as e:\n    print('nobody', e.errno)");
  assert.deepEqual(linesOf(elsewhere.text), ["[]", "nobody 5"]);
});

test("the motion sensor clips at full scale and works bit-banged", () => {
  pico.boot();
  until(() => pico.state() === "ready", 2);
  pico.setMotion({ ax: 3, ay: -3, az: 1, gx: 400, gy: -400, gz: 0 });
  const ran = run(imuCode("SoftI2C(sda=Pin(4), scl=Pin(5), freq=100000)"));
  assert.equal(ran.ended?.error, null);
  assert.deepEqual(linesOf(ran.text), [
    "[104]",
    "104 64",
    "[0, 0, 0, 0, 0, 0, 0]",
    "[32767, -32768, 16384, -3920, 32767, -32768, 0]",
    "[12288, -12288, 4096, -3920, 6560, -6560, 0]",
    "[24, 16]",
    "nobody at 0x50 19",
  ]);
});

test("drift adds a fixed bias and a little noise to the gyro", () => {
  pico.setImu({ sda: 6, scl: 7, ad0: true, drift: true, seed: 7 });
  pico.setMotion({ ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 });
  const ran = run("from machine import Pin, I2C\nimport struct\ni = I2C(1, sda=Pin(6), scl=Pin(7))\nprint(i.scan())\ni.writeto_mem(0x69, 0x6B, b'\\x00')\nfor k in range(8):\n    print(list(struct.unpack('>7h', i.readfrom_mem(0x69, 0x3B, 14))))");
  const lines = linesOf(ran.text);
  assert.equal(lines[0], "[105]");
  const bias = engine.imuBias(7);
  assert.ok(bias.every((one) => Math.abs(one) >= 1 && Math.abs(one) <= 3));
  assert.deepEqual(engine.imuBias(7), bias);
  assert.notDeepEqual(engine.imuBias(8), bias);
  const reads = lines.slice(1).map((line) => /** @type {number[]} */ (JSON.parse(line)));
  assert.equal(reads.length, 8);
  assert.ok(new Set(reads.map((read) => read.join())).size > 1);
  for (const read of reads) {
    for (let axis = 0; axis < 3; axis += 1) assert.ok(Math.abs(read[4 + axis] / 131 - bias[axis]) < 0.4, `gyro ${read[4 + axis] / 131} against ${bias[axis]}`);
    assert.ok(Math.abs(read[2] / 16384 - 1) < 0.03 && Math.abs(read[0] / 16384) < 0.03);
  }
  pico.setImu(null);
});

test("two motion sensors on one pair of wires each answer at their own address, tilt on their own or together, and one that drops off leaves the other", () => {
  const code = `from machine import Pin, I2C
import struct, time
a, b = I2C(0, sda=Pin(16), scl=Pin(17)), I2C(1, sda=Pin(26), scl=Pin(27))
print(a.scan(), b.scan())
def at(i, n):
    try:
        i.writeto_mem(n, 0x6B, b'\\x00')
        return struct.unpack('>3h', i.readfrom_mem(n, 0x3B, 6))
    except OSError:
        return 'nobody'
print(at(a, 0x68), at(a, 0x69), at(b, 0x68))
`;
  const both = [{ id: "s0", sda: 16, scl: 17 }, { id: "s1", sda: 16, scl: 17, ad0: true }];
  pico.setMotion({ ax: 0, ay: 0, az: 0.5, gx: 0, gy: 0, gz: 0 });
  pico.setImu(both);
  pico.setMotion({ ax: 0.5, ay: 0, az: 0, gx: 0, gy: 0, gz: 0 }, "s0");
  pico.setMotion({ ax: -0.25, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 }, "s1");
  assert.deepEqual(linesOf(run(code).text), ["[104, 105] []", "(8192, 0, 0) (-4096, 0, 16384) nobody"]);
  pico.setImu([...both, { id: "s2", sda: 26, scl: 27 }]);
  const woken = run("from machine import Pin, I2C\na, b = I2C(0, sda=Pin(16), scl=Pin(17)), I2C(1, sda=Pin(26), scl=Pin(27))\nprint(a.readfrom_mem(0x68, 0x6B, 1)[0], b.readfrom_mem(0x68, 0x6B, 1)[0])\n");
  assert.deepEqual(linesOf(woken.text), ["0 64"], "the two that were awake stay awake when another's wired");
  assert.deepEqual(linesOf(run(code).text), ["[104, 105] [104]", "(8192, 0, 0) (-4096, 0, 16384) (0, 0, 8192)"], "a third goes on the other bus, tilted as they all were");
  pico.setMotion({ ax: 0, ay: 1, az: 0, gx: 0, gy: 0, gz: 0 });
  pico.setImu([both[1]]);
  assert.deepEqual(linesOf(run(code).text), ["[105] []", "nobody (0, 16384, 0) nobody"], "a tilt for none by name is everybody's");
  pico.setImu(null);
});

test("the page's client and its worker pass on whose tilt it is", async (t) => {
  const built = await build({ entryPoints: [new URL("./src/circuits/pico-client.ts", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent" });
  const { startPico } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  const page = /** @type {any} */ (globalThis);
  const was = { fetch: page.fetch, Worker: page.Worker };
  t.after(() => Object.assign(page, was));
  /** @type {any[]} */
  const sent = [];
  Object.assign(page, { fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }), Worker: class { postMessage(/** @type {any} */ command) { sent.push(command); } } });
  const client = await startPico({});
  const motion = { ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 };
  client.setMotion(motion, "s1");
  client.setMotion(motion);
  assert.deepEqual(sent.slice(1), [{ type: "motion", motion, id: "s1" }, { type: "motion", motion }]);
  assert.match(readFileSync(new URL("./src/circuits-pico-worker.tsx", import.meta.url), "utf8"), /pico\.setMotion\(command\.motion, command\.id\)/);
});

test("a three-LED strip decodes exactly, and only on a pin marked as a strip", () => {
  const code = "from machine import Pin\nimport neopixel, time\nnp = neopixel.NeoPixel(Pin(0), 3)\nnp[0] = (255, 0, 16)\nnp[1] = (1, 2, 3)\nnp[2] = (0, 128, 255)\nnp.write()\ntime.sleep_ms(20)\nnp[1] = (9, 9, 9)\nnp.write()\ntime.sleep_ms(20)\n";
  assert.deepEqual(run(code).frames.flatMap((frame) => frame.strips), []);
  pico.setStrips([0]);
  const shown = run(code).frames.flatMap((frame) => frame.strips);
  assert.deepEqual(shown.map((strip) => [strip.gpio, [...strip.pixels]]), [[0, [255, 0, 16, 1, 2, 3, 0, 128, 255]], [0, [255, 0, 16, 9, 9, 9, 0, 128, 255]]]);
  pico.setStrips([]);
});

test("a 200-line program goes in whole by raw paste", () => {
  const lines = Array.from({ length: 200 }, (_, index) => `v${index} = ${index} * 2  # line ${index} of a long program, padded so it needs many windows`);
  lines.push(`print(sum([${lines.map((_, index) => `v${index}`).join(", ")}]))`);
  lines.push("raise ValueError('at the end')");
  const ran = run(lines.join("\n"));
  assert.equal(ran.text, "39800\r\n");
  assert.equal(ran.ended?.error?.line, 202);
  assert.equal(ran.ended?.error?.message, "ValueError: at the end");
});

test("errors come back with the line they happened on", () => {
  const broken = run("x = 1\ny = 0\nprint('before')\nprint(x / y)\n");
  assert.equal(broken.text, "before\r\n");
  assert.deepEqual(broken.ended, { type: "ended", stopped: false, error: { line: 4, message: "ZeroDivisionError: divide by zero", trace: 'Traceback (most recent call last):\n  File "<stdin>", line 4, in <module>\nZeroDivisionError: divide by zero' } });
  const nested = run("def inner():\n    return [][3]\ndef outer():\n    return inner()\nouter()\n");
  assert.equal(nested.ended?.error?.line, 2);
  assert.equal(nested.ended?.error?.message, "IndexError: list index out of range");
  const syntax = run("print('a')\ndef f(:\n    pass\n");
  assert.equal(syntax.text, "");
  assert.equal(syntax.ended?.error?.line, 2);
  assert.equal(syntax.ended?.error?.message, "SyntaxError: invalid syntax");
  assert.equal(engine.readTrace(" \r\n"), null);
  assert.deepEqual(engine.readTrace("MemoryError: memory allocation failed\r\n"), { line: null, message: "MemoryError: memory allocation failed", trace: "MemoryError: memory allocation failed" });
});

test("stop breaks a loop that never ends", () => {
  const from = start("n = 0\nwhile True:\n    n += 1\n");
  pico.advance(0.05);
  assert.equal(pico.state(), "running");
  pico.stop();
  assert.equal(until(() => since(from).ok, 1), true);
  assert.deepEqual(since(from).ended, { type: "ended", error: null, stopped: true });
  assert.equal(pico.state(), "ready");
  assert.equal(run("print('still here')").text, "still here\r\n");
});

test("Stop before a program has started keeps it from ever starting: while the Pico boots, while it's typed in and just after", () => {
  const long = `print("ran")\n${"x = 1\n".repeat(400)}`;
  const { pico: fresh, events: heard, until: wait, run: go } = bench();
  const quietly = (/** @type {string} */ when, /** @type {number} */ from) => {
    assert.equal(wait(() => fresh.state() === "ready", 5), true, when);
    fresh.advance(0.3);
    const mine = heard.slice(from);
    assert.equal(mine.some((event) => event.type === "ended" || event.type === "fault" || (event.type === "state" && event.state === "running")), false, when);
    assert.equal(mine.map((event) => (event.type === "frame" ? event.text : "")).join("").includes("ran"), false, when);
  };
  fresh.run(long);
  assert.equal(fresh.state(), "booting");
  fresh.stop();
  quietly("booting", 0);
  let from = heard.length;
  fresh.run(long);
  let steps = 0;
  while (fresh.state() !== "running") {
    fresh.advance(0.001);
    steps += 1;
  }
  assert.ok(steps > 10);
  assert.equal(wait(() => fresh.state() === "ready", 5), true);
  for (const back of [1, 2, 3, 4, 6, 10, 20, 40].filter((one) => one < steps)) {
    from = heard.length;
    fresh.run(long);
    for (let step = 0; step < steps - back; step += 1) fresh.advance(0.001);
    if (fresh.state() !== "loading") continue;
    fresh.stop();
    quietly(`${back} ms before it would have started`, from);
  }
  assert.equal(go("print('still here')").text, "still here\r\n");
});

test("a board file's emoji and accents arrive as the letters they are", () => {
  const { pico: fresh, run: go } = bench();
  fresh.setFiles({ "faces.py": 'words = "😀 21°C é"\n' });
  const ran = go("import faces\nprint(faces.words, len(faces.words))\n");
  assert.equal(ran.text, "😀 21°C é 8\r\n");
});

test("input() shows its prompt, takes a sent line and echoes it", () => {
  assert.equal(pico.send("too early\n"), false);
  const from = start("name = input('Who? ')\nprint('hello', name)\nprint(repr(input()))\n");
  pico.advance(0.05);
  assert.equal(since(from).text, "Who? ");
  assert.equal(pico.send("Phil\n"), true);
  pico.advance(0.05);
  assert.equal(since(from).text, "Who? Phil\r\nhello Phil\r\n");
  assert.equal(pico.send("two\r\nwords\n"), true);
  until(() => since(from).ok, 2);
  assert.deepEqual(since(from).ended, { type: "ended", error: null, stopped: false });
  assert.equal(since(from).text, "Who? Phil\r\nhello Phil\r\ntwo\r\n'two'\r\n");
  assert.equal(pico.send("after\n"), false);
  assert.equal(run("print('next run is clean')").text, "next run is clean\r\n");
});

test("sys.stdin.readline and read(1) get every byte, a 200-character line whole", () => {
  const long = Array.from({ length: 200 }, (_, index) => String.fromCharCode(97 + (index % 26))).join("");
  const from = start("import sys\nfor i in range(3):\n    line = sys.stdin.readline()\n    print(len(line), line[:3], line[-4:-1])\nletters = ''\nwhile len(letters) < 5:\n    letters += sys.stdin.read(1)\nprint(repr(letters))\n");
  assert.equal(pico.send("one\n"), true);
  assert.equal(pico.send(`${long}\n`), true);
  pico.advance(0.05);
  assert.equal(pico.send("three\n"), true);
  pico.advance(0.05);
  assert.equal(pico.send("ab"), true);
  pico.advance(0.05);
  assert.equal(pico.send("c\u0003d\u0004e\n"), true);
  until(() => since(from).ok, 2);
  assert.equal(since(from).ended?.error, null);
  assert.deepEqual(linesOf(since(from).text), ["4 one one", `201 abc ${long.slice(-3)}`, "6 thr ree", "'abcde'"]);
  assert.equal(pico.send("x".repeat(engine.serialCaps.sendMost + 1)), false);
});

test("select.poll on sys.stdin sees a burst of 50 lines, in order, none lost", () => {
  const from = start("import sys, select, time\nlisten = select.poll()\nlisten.register(sys.stdin, select.POLLIN)\nprint('idle', listen.poll(0))\ntyped = ''\nheard = 0\nwhile heard < 50:\n    while listen.poll(0):\n        letter = sys.stdin.read(1)\n        if letter == '\\n':\n            heard += 1\n            print('got', typed)\n            typed = ''\n        else:\n            typed += letter\n    time.sleep_ms(20)\n");
  pico.advance(0.05);
  const sent = Array.from({ length: 50 }, (_, index) => `line ${index} ${"padding".repeat(9)}`);
  for (const line of sent) assert.equal(pico.send(`${line}\n`), true);
  assert.ok(sent.join("\n").length > 3000);
  until(() => since(from).ok, 10);
  assert.equal(since(from).ended?.error, null);
  assert.deepEqual(linesOf(since(from).text), ["idle []", ...sent.map((line) => `got ${line}`)]);
});

test("Stop still breaks a program blocked in input(), and leftover input goes nowhere", () => {
  const from = start("print('waiting')\nx = input()\nprint('never', x)\n");
  pico.advance(0.1);
  assert.equal(pico.send("half a line"), true);
  pico.advance(0.05);
  pico.stop();
  assert.equal(pico.send("more\n"), false);
  assert.equal(until(() => since(from).ok, 1), true);
  assert.deepEqual(since(from).ended, { type: "ended", error: null, stopped: true });
  assert.equal(since(from).text, "waiting\r\nhalf a line");
  const unread = start("import time\ntime.sleep_ms(200)\nprint('ended with input unread')\n");
  assert.equal(pico.send("print('this must not run')\n"), true);
  until(() => since(unread).ok, 2);
  assert.equal(since(unread).text, "ended with input unread\r\n");
  assert.equal(run("print('clean')").text, "clean\r\n");
});

test("Stop works at once on a program that reads slowly or never, with the queue full", () => {
  for (const code of ["import time\ntime.sleep(20)\n", "import sys, time\nwhile True:\n    sys.stdin.read(1)\n    time.sleep_ms(50)\n"]) {
    const from = start(code);
    for (let index = 0; index < 4; index += 1) assert.equal(pico.send(`${"z".repeat(999)}\n`), true);
    assert.equal(pico.send("z".repeat(engine.serialCaps.inboxMost - 4000 + 1)), false);
    pico.advance(0.5);
    pico.stop();
    assert.equal(until(() => since(from).ok, 0.05), true);
    assert.deepEqual(since(from).ended, { type: "ended", error: null, stopped: true });
    assert.deepEqual(since(from).events.filter((event) => event.type === "fault"), []);
  }
  const deaf = start("import time\ntime.sleep(20)\n");
  for (let index = 0; index < 4; index += 1) assert.equal(pico.send(`stale ${"q".repeat(990)}\n`), true);
  pico.advance(0.1);
  assert.equal(since(deaf).ok, false);
  const fresh = run("import sys, select, time\nlisten = select.poll()\nlisten.register(sys.stdin, select.POLLIN)\ntime.sleep_ms(300)\nprint('heard', listen.poll(0))\n");
  assert.equal(fresh.text, "heard []\r\n");
});

test("with the stdin ring not where this build keeps it, input is paced and every line arrives", () => {
  const ring = engine.stdinRing.at;
  engine.stdinRing.at = ring + 0x40;
  try {
    const own = bench();
    const from = own.start("import sys, select, time\nlisten = select.poll()\nlisten.register(sys.stdin, select.POLLIN)\nheard = 0\nwhile heard < 10:\n    while listen.poll(0):\n        line = sys.stdin.readline()\n        heard += 1\n        print('got', line.strip())\n    time.sleep_ms(50)\n");
    const sent = Array.from({ length: 10 }, (_, index) => `line ${index} ${"padding".repeat(8)}`);
    for (const line of sent) assert.equal(own.pico.send(`${line}\n`), true);
    own.pico.advance(0.1);
    const early = linesOf(own.since(from).text).length;
    assert.ok(early >= 1 && early <= 3, `${early} lines after 0.1 s at ${engine.stdinPace.perMs} byte a millisecond`);
    assert.equal(own.until(() => own.since(from).ok, 5), true);
    assert.deepEqual(linesOf(own.since(from).text), sent.map((line) => `got ${line}`));
  } finally {
    engine.stdinRing.at = ring;
  }
});

test("this build's stdin ring is found: 50 lines reach a reading program within 0.1 s", () => {
  const own = bench();
  const from = own.start("import sys\nn = 0\nwhile n < 50:\n    sys.stdin.readline()\n    n += 1\nprint('all', n)\n");
  for (let index = 0; index < 50; index += 1) assert.equal(own.pico.send(`line ${index} ${"x".repeat(60)}\n`), true);
  own.pico.advance(0.1);
  assert.equal(own.since(from).text, "all 50\r\n", "input was paced, so the stdin ring address no longer matches this firmware");
});

/**
 * @param {ReturnType<typeof bench>} own
 * @param {string} code
 * @param {number} seconds
 */
function stopAfterFeeding(own, code, seconds) {
  const from = own.start(code);
  const end = own.pico.time() + seconds;
  let fed = 0;
  while (own.pico.time() < end) {
    while (own.pico.send(`${"z".repeat(99)}\n`)) fed += 100;
    own.pico.advance(Math.min(0.02, end - own.pico.time()));
  }
  while (own.pico.send(`${"z".repeat(99)}\n`)) fed += 100;
  const asked = own.pico.time();
  own.pico.stop();
  assert.equal(own.pico.send("late\n"), false);
  own.until(() => own.since(from).ok, 4);
  const ran = own.since(from);
  const ending = ran.events.findIndex((event) => event.type === "ended");
  const before = /** @type {PicoFrame[]} */ (ran.events.slice(0, ending).filter((event) => event.type === "frame")).at(-1);
  return { ran, fed, took: (before?.time ?? Infinity) - asked, faults: ran.events.filter((event) => event.type === "fault").map((event) => event.reason) };
}

test("Stop ends within its deadline after 0.6, 2 and 10 s of queued input, with the ring found or paced", () => {
  const ring = engine.stdinRing.at;
  const patience = engine.linkPatienceNanos / 1e9;
  const programs = ["import time\ntime.sleep(60)\n", "import sys, time\nwhile True:\n    sys.stdin.read(1)\n    time.sleep_ms(50)\n"];
  try {
    for (const shifted of [false, true]) {
      engine.stdinRing.at = shifted ? ring + 0x40 : ring;
      const own = bench();
      for (const code of programs) {
        for (const seconds of [0.6, 2, 10]) {
          const label = `${shifted ? "paced" : "ring"}, ${seconds} s, ${code.includes("read") ? "slow reader" : "never reads"}`;
          const { ran, fed, took, faults } = stopAfterFeeding(own, code, seconds);
          assert.ok(fed > engine.serialCaps.inboxMost, `${label}: fed ${fed}`);
          assert.deepEqual(ran.ended, { type: "ended", error: null, stopped: true }, label);
          assert.ok(took >= 0 && took <= patience + 0.01, `${label}: Stop took ${took.toFixed(3)} s`);
          if (shifted) assert.ok(faults.every((reason) => reason === "stuck"), `${label}: ${faults}`);
          else {
            assert.ok(took <= 0.05, `${label}: Stop took ${took.toFixed(3)} s`);
            assert.deepEqual(faults, [], label);
          }
          assert.equal(own.until(() => own.pico.state() === "ready", 2), true, label);
          assert.equal(own.run("print('after stop')").text, "after stop\r\n", label);
        }
      }
    }
  } finally {
    engine.stdinRing.at = ring;
  }
});

test("a flood of printing is capped per message and per second", () => {
  const flood = bench({ reportEvery: 50 });
  flood.pico.boot();
  const from = flood.start("while True:\n    print('spam spam spam spam spam spam spam spam')\n");
  const first = flood.events.length;
  flood.pico.advance(0.5);
  const frames = /** @type {PicoFrame[]} */ (flood.events.slice(first).filter((event) => event.type === "frame"));
  const sent = frames.reduce((sum, frame) => sum + frame.text.length, 0);
  assert.equal(frames.length, 10);
  assert.equal(Math.max(...frames.map((frame) => frame.text.length)), engine.serialCaps.perFrame);
  assert.ok(sent <= engine.serialCaps.perSecond, `sent ${sent}`);
  assert.ok(sent >= 3 * engine.serialCaps.perFrame, `sent ${sent}`);
  assert.ok(frames.reduce((sum, frame) => sum + frame.dropped, 0) > 50000);
  flood.pico.stop();
  assert.equal(flood.until(() => flood.since(from).ok, 1), true);
  assert.deepEqual(flood.since(from).ended, { type: "ended", error: null, stopped: true });
});

test("starting a thread says the second core is not simulated and restarts", () => {
  const ran = run("import _thread, time\ndef f():\n    pass\n_thread.start_new_thread(f, ())\ntime.sleep(1)\nprint('never')\n", 2);
  assert.equal(ran.text, "");
  assert.deepEqual(ran.events.filter((event) => event.type === "fault").map((event) => event.reason), ["second-core"]);
  assert.equal(ran.ended?.error?.message, "_thread is not simulated");
  assert.equal(until(() => pico.state() === "ready", 2), true);
  assert.equal(run("print('back')").text, "back\r\n");
});

test("a reset from the code, or the watchdog, restarts the Pico", () => {
  const reset = run("import machine\nmachine.reset()\n", 1);
  assert.deepEqual(reset.ended, { type: "ended", error: null, stopped: false });
  assert.deepEqual(reset.events.filter((event) => event.type === "fault").map((event) => event.reason), ["restarted"], "so the page doesn't say the program finished");
  assert.equal(until(() => pico.state() === "ready", 2), true);
  const from = start("from machine import WDT\nimport time\nw = WDT(timeout=100)\ntime.sleep(5)\n");
  const began = pico.time();
  assert.equal(until(() => since(from).ok, 1), true);
  assert.deepEqual(since(from).events.filter((event) => event.type === "state").map((event) => event.state).slice(-1), ["booting"]);
  assert.ok(pico.time() < began);
  assert.equal(until(() => pico.state() === "ready", 2), true);
  assert.equal(run("print('back again')").text, "back again\r\n");
});

test("a program that ends itself with sys.exit() or a soft reset just ends, and none of the restart's own words are printed as his", () => {
  for (const code of ["import sys\nprint('hi')\nsys.exit()\nprint('never')\n", "import machine\nprint('hi')\nmachine.soft_reset()\nprint('never')\n"]) {
    const from = events.length;
    const ran = run(code, 4);
    assert.deepEqual(ran.ended, { type: "ended", error: null, stopped: false }, code);
    pico.advance(0.5);
    assert.equal(since(from).text, "hi\r\n", code);
    assert.equal(pico.state(), "ready");
    assert.equal(run("print('next')").text, "next\r\n", "and the next program runs");
  }
});

test("paced turns follow the clock, drop old debt and report the speed", () => {
  let clock = 0;
  const paced = bench({ now: () => clock, reportEvery: 33 });
  paced.pico.boot();
  for (let step = 0; step < 100 && paced.pico.state() !== "ready"; step += 1) {
    clock += 10;
    paced.pico.turn();
  }
  assert.equal(paced.pico.state(), "ready");
  const before = paced.pico.time();
  clock += 5000;
  paced.pico.turn();
  assert.ok(Math.abs(paced.pico.time() - before - engine.pace.maxDebtMs / 1000) < 0.001, `ran ${paced.pico.time() - before}`);
  const from = paced.events.length;
  for (let step = 0; step < 100; step += 1) {
    clock += 10;
    assert.ok(paced.pico.turn() <= engine.pace.idleMs);
  }
  const frames = /** @type {PicoFrame[]} */ (paced.events.slice(from).filter((event) => event.type === "frame"));
  assert.equal(frames.length, 25);
  assert.equal(frames[frames.length - 1].speed, 1);
  assert.ok(Math.abs(frames[frames.length - 1].time - frames[0].time - (frames.length - 1) * 0.04) < 0.05);

  let ticking = 0;
  const slow = bench({ now: () => (ticking += 0.5), reportEvery: 33 });
  slow.pico.boot();
  slow.pico.run("n = 0\nwhile True:\n    n += 1\n");
  for (let step = 0; step < 4000 && slow.pico.state() !== "running"; step += 1) slow.pico.turn();
  assert.equal(slow.pico.state(), "running");
  const mark = slow.events.length;
  for (let step = 0; step < 60; step += 1) assert.equal(slow.pico.turn(), 0);
  const speeds = /** @type {PicoFrame[]} */ (slow.events.slice(mark).filter((event) => event.type === "frame")).map((frame) => frame.speed);
  assert.ok(speeds.length > 5);
  assert.ok(speeds[speeds.length - 1] > 0 && speeds[speeds.length - 1] < 0.2, `speed ${speeds[speeds.length - 1]}`);
  slow.pico.pause(true);
  const held = slow.pico.time();
  assert.equal(slow.pico.turn(), 50);
  assert.equal(slow.pico.time(), held);
});

test("the worker's bundle has nothing the hub's security policy refuses", async () => {
  const text = await bundled("./src/circuits-pico-worker.tsx");
  assert.equal(text.includes("new Function"), false);
  assert.equal(/\bWebAssembly\b/.test(text), false);
  assert.equal(/\bimportScripts\b/.test(text), false);
  const evals = [...text.matchAll(/\beval\(/g)];
  assert.equal(evals.length, 1);
  const around = text.slice(Math.max(0, (evals[0].index ?? 0) - 200), (evals[0].index ?? 0) + 40);
  assert.match(around, /typeof performance != ['"]undefined['"]/);
  assert.match(around, /eval\(['"]require['"]\)/);
});
