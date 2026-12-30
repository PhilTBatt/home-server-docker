// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {import("./src/circuits/model.js").Circuit} Circuit
 * @typedef {import("./src/circuits/model.js").Part} Part
 * @typedef {import("./src/circuits/runner.js").RunFrame} RunFrame
 * @typedef {import("./src/circuits/pico-protocol.js").PicoEvent} PicoEvent
 * @typedef {import("./src/circuits/pico-protocol.js").PinReport} PinReport
 * @typedef {import("./src/circuits/gadget-devices.js").Screen} Screen
 * @typedef {import("./src/circuits/gadget-devices.js").DialMove} DialMove
 */

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/pico/", import.meta.url);

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here, jsx: "automatic", jsxImportSource: "preact" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const engine = await bundled("./src/circuits/pico-engine.ts");
const devices = await bundled("./src/circuits/gadget-devices.ts");
const gadgets = await bundled("./src/circuits/gadget-parts.ts");
const layer = await bundled("./src/circuits/ui/run-layer.tsx");
const shapes = await bundled("./src/circuits/ui/gadget-shapes.tsx");
const controls = await bundled("./src/circuits/ui/gadget-controls.tsx");
const symbols = await bundled("./src/circuits/symbols.ts");
const schematic = await bundled("./src/circuits/schematic.ts");
const scene = await bundled("./src/circuits/board3d.ts");
const words = await bundled("./src/circuits/words.ts");
const owned = await bundled("./src/circuits/owned.ts");
const store = await bundled("./src/circuits/store.ts");
const geometry = await bundled("./src/circuits/geometry.ts");
const cards = await bundled("./src/circuits/ui/run-cards.tsx");
/** @type {{ starters: readonly { id: string, name: string, about: string, circuit: Circuit }[] }} */
const { starters } = await bundled("./src/circuits/starters.ts");
const bootrom = readFileSync(new URL("bootrom-b1.bin", folder));
const firmware = readFileSync(new URL("micropython-rp2-pico-v1.29.0.bin", folder));
const notes = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");

const kinds = ["bme", "veml", "oled", "dial"];
const starterOf = { bme: "weather-sensor", veml: "light-meter", oled: "small-screen", dial: "dial-board" };

/**
 * @param {string} id
 * @returns {{ id: string, name: string, about: string, circuit: Circuit }}
 */
function starter(id) {
  const found = starters.find((one) => one.id === id);
  assert.ok(found, `there is a ${id} starter`);
  return found;
}

/**
 * @param {Circuit} circuit
 * @param {(draft: Circuit) => void} change
 * @returns {Circuit}
 */
function changed(circuit, change) {
  /** @type {Circuit} */
  const draft = JSON.parse(JSON.stringify(circuit));
  change(draft);
  const read = model.readCircuit(draft);
  assert.equal(read.problem, undefined, `the changed circuit is still a circuit: ${read.problem}`);
  return read.circuit;
}

/**
 * @param {Circuit} circuit
 * @param {string} id
 * @returns {Part}
 */
function partOf(circuit, id) {
  const part = circuit.parts.find((one) => one.id === id);
  assert.ok(part, `${id} is on the board`);
  return part;
}

/** @type {any} */
let shared = null;
/** @type {PicoEvent[]} */
const heard = [];

function bootedPico() {
  if (shared !== null) return shared;
  shared = engine.createPico({ bootrom, firmware, emit: (/** @type {PicoEvent} */ event) => heard.push(event), reportEvery: 16 });
  shared.boot();
  while (shared.state() !== "ready") shared.advance(0.005);
  return shared;
}

/**
 * @param {Circuit} start
 * @param {string} [code]
 */
function bench(start, code = start.code) {
  const pico = bootedPico();
  let circuit = start;
  const runner = running.createRunner(circuit);
  let wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  /** @type {PinReport[]} */
  const pins = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  const port = {
    pins: () => pins,
    setInput: (/** @type {number} */ gpio, /** @type {0 | 1 | null} */ level) => pico.setInput(gpio, level),
    setAdc: (/** @type {number} */ channel, /** @type {number} */ volts) => pico.setAdc(channel, volts),
    setImu: (/** @type {any} */ imu) => pico.setImu(imu),
    setStrips: (/** @type {number[]} */ gpios) => pico.setStrips(gpios),
    setSensors: (/** @type {any[]} */ sensors) => pico.setSensors(sensors),
    setAir: (/** @type {any} */ air) => pico.setAir(air),
    setGadgets: (/** @type {any[]} */ list) => pico.setGadgets(list),
  };
  /** @type {Record<string, Screen>} */
  const screens = {};
  const state = { text: "", error: /** @type {string | null} */ (null), running: false, frame: /** @type {RunFrame} */ (runner.frame()), pins, faults: /** @type {string[]} */ ([]), screens };
  let taken = heard.length;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) pins[pin.gpio] = pin;
        state.text += event.text;
        for (const screen of event.screens ?? []) {
          screens[screen.id] = screen;
          runner.setScreen(screen.id, screen.lit ? devices.screenPath(screen.bits) : "", screen.level);
        }
      } else if (event.type === "ended") {
        state.running = false;
        if (event.error !== null) state.error = event.error.message;
      } else if (event.type === "state" && event.state === "running") {
        state.running = true;
      }
    }
  };
  pico.setGadgets([]);
  cosim.wire(port, wiring, runner.tick(1 / 60));
  pico.run(code);
  const api = {
    state,
    runner,
    pico,
    circuit: () => circuit,
    /** @param {(draft: Circuit) => void} change */
    edit(change) {
      circuit = changed(circuit, change);
      runner.setCircuit(circuit);
      wiring = loop.wiringOf(circuit);
    },
    /** @param {DialMove} move */
    dial(move) {
      pico.moveDial(move);
    },
    /** @param {string} id */
    reading(id) {
      return state.frame.parts.find((part) => part.id === id);
    },
    /** @param {string} id */
    rows(id) {
      const screen = screens[id];
      assert.ok(screen, `${id} has sent a picture`);
      return devices.screenRows(screen.bits);
    },
    /** @param {number} seconds */
    go(seconds) {
      const step = 1 / 60;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        pico.advance(step);
        drain();
        cosim.before(runner, port);
        const frame = runner.tick(step);
        cosim.after(frame, port, wiring);
        cosim.wire(port, wiring, frame);
        state.frame = frame;
        for (const fault of frame.faults) if (!state.faults.includes(`${fault.part} ${fault.kind}`)) state.faults.push(`${fault.part} ${fault.kind}`);
      }
      return state.frame;
    },
    stop() {
      pico.stop();
      for (let turn = 0; turn < 400 && state.running; turn += 1) {
        pico.advance(0.005);
        drain();
      }
      assert.equal(state.running, false, "the program stops");
    },
  };
  return api;
}

/** @param {string} text */
function linesOf(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/**
 * @param {string} text
 * @param {RegExp} pattern
 * @returns {number[]}
 */
function lastNumbers(text, pattern) {
  const found = linesOf(text)
    .map((line) => pattern.exec(line))
    .filter((match) => match !== null);
  const last = found[found.length - 1];
  assert.ok(last, `a line like ${pattern} was printed, in:\n${text.slice(-600)}`);
  return last.slice(1).map(Number);
}

const i2cHead = `from machine import I2C, SoftI2C, Pin
import struct
import time
i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
`;

test("the four gadget parts are kinds of part, with the legs printed on each board", () => {
  for (const kind of kinds) assert.ok(model.kinds.includes(kind), `${kind} is a kind`);
  assert.deepEqual(model.gadgetKinds, kinds);
  assert.deepEqual(model.catalogue.bme.legs, ["vcc", "gnd", "sda", "scl", "addr", "cs"]);
  assert.deepEqual(model.catalogue.veml.legs, ["vin", "3vo", "gnd", "scl", "sda"]);
  assert.deepEqual(model.catalogue.oled.legs, ["gnd", "vcc", "scl", "sda"]);
  assert.deepEqual(model.catalogue.dial.legs, ["gnd", "3v3", "sda", "scl"]);
  assert.equal(model.pressureOf(43), 1013);
  assert.equal(model.pressureOf(1), 971);
  assert.equal(model.pressureOf(60), 1030);
});

test("the reader takes each gadget part and refuses a value it can't have", () => {
  for (const kind of kinds) {
    const circuit = starter(starterOf[/** @type {keyof typeof starterOf} */ (kind)]).circuit;
    assert.equal(model.readCircuit(circuit).problem, undefined);
  }
  /** @type {[string, (draft: Circuit) => void, RegExp][]} */
  const bad = [
    ["small-screen", (draft) => void (partOf(draft, "oled1").set = 0.5), /oled1 needs "set" to be 0 or 1/],
    ["dial-board", (draft) => void (partOf(draft, "dial1").value = 0x38), /dial1 needs "value" to be one of 48, 49, 50, 51, 52, 53, 54, 55/],
    ["weather-sensor", (draft) => void (partOf(draft, "bme1").count = 0), /bme1 needs "count" to be a whole number from 1 to 60/],
    ["weather-sensor", (draft) => void (partOf(draft, "bme1").value = 80), /bme1 needs "value" between -10 and 50/],
    ["light-meter", (draft) => void (partOf(draft, "veml1").set = 2), /veml1 needs "set" between 0 and 1/],
    ["light-meter", (draft) => void (partOf(draft, "veml1").value = 3), /veml1 doesn't take "value"/],
  ];
  for (const [id, change, problem] of bad) {
    /** @type {Circuit} */
    const draft = JSON.parse(JSON.stringify(starter(id).circuit));
    change(draft);
    assert.match(model.readCircuit(draft).problem ?? "", problem);
  }
  const two = model.applyOps(starter("dial-board").circuit, [{ op: "add", kind: "dial", at: ["a40", "a41", "a42", "a43"], value: 49 }]);
  assert.deepEqual(two.made, ["dial2"]);
});

test("the BME280's raw numbers come back as the room's through Bosch's own sums", () => {
  for (const temp of [-10, 0, 21, 35.5, 50]) {
    for (const humidity of [0, 20, 45, 100]) {
      for (const pressure of [971, 1013, 1030]) {
        const raw = devices.bmeRaw(temp, pressure, humidity);
        const fine = devices.bmeFine(raw.t);
        assert.ok(Math.abs(devices.bmeTemp(raw.t) - temp) < 0.005, `${temp} C comes back`);
        assert.ok(Math.abs(devices.bmePascals(raw.p, fine) / 100 - pressure) < 0.01, `${pressure} hPa comes back at ${temp} C`);
        assert.ok(Math.abs(devices.bmeHumidity(raw.h, fine) - humidity) < 0.01, `${humidity} % comes back at ${temp} C`);
        assert.ok(raw.t > 0 && raw.t < 0xfffff && raw.p > 0 && raw.p < 0xfffff && raw.h >= 0 && raw.h <= 0xffff);
      }
    }
  }
  const trim = devices.bmeTrimBytes();
  assert.equal(trim.low.length, 24);
  assert.deepEqual(trim.low.slice(0, 6), [0x70, 0x6b, 0x43, 0x67, 0x18, 0xfc]);
  assert.equal(trim.high.length, 7);
});

test("Weather sensor: the program reads what the room is set to, and follows it", () => {
  const run = bench(starter("weather-sensor").circuit);
  run.go(2.5);
  assert.equal(run.state.error, null);
  assert.match(run.state.text, /BME280 at 0x77/);
  let [temp, humidity, pressure] = lastNumbers(run.state.text, /^temp (-?[\d.]+) C\s+humidity ([\d.]+) %\s+pressure ([\d.]+) hPa$/);
  assert.ok(Math.abs(temp - 21) <= 0.05 && Math.abs(humidity - 45) <= 0.5 && Math.abs(pressure - 1013) <= 0.15, `21 C, 45 % and 1013 hPa, got ${temp}, ${humidity}, ${pressure}`);
  run.edit((draft) => {
    const part = partOf(draft, "bme1");
    part.value = -4.5;
    part.set = 0.83;
    part.count = 12;
  });
  run.go(4.2);
  [temp, humidity, pressure] = lastNumbers(run.state.text, /^temp (-?[\d.]+) C\s+humidity ([\d.]+) %\s+pressure ([\d.]+) hPa$/);
  assert.ok(Math.abs(temp + 4.5) <= 0.05 && Math.abs(humidity - 83) <= 0.5 && Math.abs(pressure - 982) <= 0.15, `-4.5 C, 83 % and 982 hPa, got ${temp}, ${humidity}, ${pressure}`);
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

const boschCode = `${i2cHead}
A = 0x77
def u16(b, at): return b[at] | (b[at + 1] << 8)
def s16(b, at):
    v = u16(b, at)
    return v - 65536 if v > 32767 else v
print("id", hex(i2c.readfrom_mem(A, 0xD0, 1)[0]))
print("fresh", [hex(v) for v in i2c.readfrom_mem(A, 0xF7, 8)])
c = i2c.readfrom_mem(A, 0x88, 24)
T = [u16(c, 0), s16(c, 2), s16(c, 4)]
P = [u16(c, 6)] + [s16(c, 8 + 2 * n) for n in range(8)]
h1 = i2c.readfrom_mem(A, 0xA1, 1)[0]
e = i2c.readfrom_mem(A, 0xE1, 7)
h2 = s16(e, 0)
h3 = e[2]
h4 = (e[3] << 4) | (e[4] & 15)
h5 = (e[5] << 4) | (e[4] >> 4)
h6 = e[6] - 256 if e[6] > 127 else e[6]
def measure():
    d = i2c.readfrom_mem(A, 0xF7, 8)
    ap = (d[0] << 12) | (d[1] << 4) | (d[2] >> 4)
    at = (d[3] << 12) | (d[4] << 4) | (d[5] >> 4)
    ah = (d[6] << 8) | d[7]
    v1 = (((at >> 3) - (T[0] << 1)) * T[1]) >> 11
    v2 = (((((at >> 4) - T[0]) * ((at >> 4) - T[0])) >> 12) * T[2]) >> 14
    fine = v1 + v2
    temp = (fine * 5 + 128) >> 8
    v1 = fine - 128000
    v2 = v1 * v1 * P[5]
    v2 = v2 + ((v1 * P[4]) << 17)
    v2 = v2 + (P[3] << 35)
    v1 = ((v1 * v1 * P[2]) >> 8) + ((v1 * P[1]) << 12)
    v1 = (((1 << 47) + v1) * P[0]) >> 33
    p = 1048576 - ap
    p = (((p << 31) - v2) * 3125) // v1
    v1 = (P[8] * (p >> 13) * (p >> 13)) >> 25
    v2 = (P[7] * p) >> 19
    p = ((p + v1 + v2) >> 8) + (P[6] << 4)
    h = fine - 76800
    h = (((((ah << 14) - (h4 << 20) - (h5 * h)) + 16384) >> 15) * (((((((h * h6) >> 10) * (((h * h3) >> 11) + 32768)) >> 10) + 2097152) * h2 + 8192) >> 14))
    h = h - (((((h >> 15) * (h >> 15)) >> 7) * h1) >> 4)
    h = 0 if h < 0 else h
    h = 419430400 if h > 419430400 else h
    return temp, p // 256, (h >> 12)
i2c.writeto_mem(A, 0xF2, b"\\x05")
print("held", hex(i2c.readfrom_mem(A, 0xF2, 1)[0]), hex(i2c.readfrom_mem(A, 0xF4, 1)[0]))
i2c.writeto_mem(A, 0xF4, b"\\xB5")
print("busy", i2c.readfrom_mem(A, 0xF3, 1)[0] & 8)
time.sleep_ms(120)
print("idle", i2c.readfrom_mem(A, 0xF3, 1)[0] & 8, "mode", i2c.readfrom_mem(A, 0xF4, 1)[0] & 3)
print("forced", *measure())
i2c.writeto(A, bytes([0xF2, 0x01, 0xF4, 0x27]))
time.sleep_ms(20)
print("normal", *measure(), "mode", i2c.readfrom_mem(A, 0xF4, 1)[0] & 3)
i2c.writeto_mem(A, 0xF2, b"\\x00")
time.sleep_ms(20)
print("raw", [hex(v) for v in i2c.readfrom_mem(A, 0xF7, 8)])
i2c.writeto_mem(A, 0xF4, b"\\x25")
time.sleep_ms(20)
print("dry", [hex(v) for v in i2c.readfrom_mem(A, 0xF7, 8)])
i2c.writeto_mem(A, 0xF4, b"\\x01")
time.sleep_ms(20)
print("skipped", [hex(v) for v in i2c.readfrom_mem(A, 0xF7, 8)])
i2c.writeto_mem(A, 0xE0, b"\\xB6")
print("reset", [hex(v) for v in i2c.readfrom_mem(A, 0xF7, 8)], hex(i2c.readfrom_mem(A, 0xF4, 1)[0]))
soft = SoftI2C(sda=Pin(4), scl=Pin(5), freq=100000)
print("soft", soft.scan(), hex(soft.readfrom_mem(A, 0xD0, 1)[0]))
`;

test("BME280: Bosch's whole-number driver, forced and normal modes, the skipped channels and a reset all behave as the chip's registers do", () => {
  const circuit = changed(starter("weather-sensor").circuit, (draft) => {
    const part = partOf(draft, "bme1");
    part.value = 28.5;
    part.set = 0.62;
    part.count = 31;
  });
  const run = bench(circuit, boschCode);
  run.go(1.2);
  assert.equal(run.state.error, null, run.state.text);
  const lines = linesOf(run.state.text);
  assert.ok(lines.includes("id 0x60"));
  assert.ok(lines.includes("fresh ['0x80', '0x0', '0x0', '0x80', '0x0', '0x0', '0x80', '0x0']"), "before any measurement the data registers hold their reset values");
  assert.ok(lines.includes("held 0x5 0x0"));
  assert.ok(lines.includes("busy 8"), "a forced measurement shows as measuring");
  assert.ok(lines.includes("idle 0 mode 0"), "and the chip goes back to sleep after it");
  for (const name of ["forced", "normal"]) {
    const [temp, pascals, humidity] = lastNumbers(run.state.text, new RegExp(`^${name} (-?\\d+) (\\d+) (\\d+)`));
    assert.ok(Math.abs(temp - 2850) <= 2, `${name}: 28.50 C in hundredths, got ${temp}`);
    assert.ok(Math.abs(pascals - 100100) <= 6, `${name}: 1001 hPa in pascals, got ${pascals}`);
    assert.ok(Math.abs(humidity / 1024 - 62) <= 0.1, `${name}: 62 % in 1024ths, got ${humidity}`);
  }
  assert.ok(lines.some((line) => /^normal .* mode 3$/.test(line)), "normal mode stays in normal mode");
  const raw = devices.bmeRaw(28.5, 1001, 62);
  const bytes = [(raw.p >> 12) & 0xff, (raw.p >> 4) & 0xff, (raw.p << 4) & 0xf0, (raw.t >> 12) & 0xff, (raw.t >> 4) & 0xff, (raw.t << 4) & 0xf0];
  const listed = (/** @type {number[]} */ values) => `[${values.map((value) => `'0x${value.toString(16)}'`).join(", ")}]`;
  assert.ok(lines.includes(`raw ${listed([...bytes, raw.h >> 8, raw.h & 0xff])}`), "a new humidity setting does nothing until ctrl_meas is written after it, so humidity is still measured");
  assert.ok(lines.includes(`dry ${listed([...bytes, 0x80, 0])}`), "after that write humidity is skipped, and the other two still read");
  assert.ok(lines.includes("skipped ['0x80', '0x0', '0x0', '0x80', '0x0', '0x0', '0x80', '0x0']"), "channels with no oversampling read 0x80000 and 0x8000");
  assert.ok(lines.includes("reset ['0x80', '0x0', '0x0', '0x80', '0x0', '0x0', '0x80', '0x0'] 0x0"));
  assert.ok(lines.includes("soft [119] 0x60"), "it answers bit-banged too");
  run.stop();
});

test("BME280: ADDR to ground moves it to 0x76, and the starter finds it there", () => {
  const circuit = changed(starter("weather-sensor").circuit, (draft) => {
    draft.wires.push({ id: "w7", from: "e34", to: "bn34", colour: "black" });
  });
  const run = bench(circuit);
  run.go(2.3);
  assert.equal(run.state.error, null);
  assert.match(run.state.text, /BME280 at 0x76/);
  assert.match(run.state.text, /temp 21\.0 C/);
  assert.match(running.plainReading(circuit, run.state.frame, "bme1").lines.join(" "), /at 0x76/);
  run.stop();
});

test("the VEML7700's counts follow the datasheet's step for every gain and time, with the bright-light bend the maker's formula takes out", () => {
  assert.equal(devices.vemlStep(0x0000).toFixed(4), "0.0672");
  assert.equal(devices.vemlStep(0x0800 | (0b0011 << 6)).toFixed(4), "0.0042");
  assert.equal(devices.vemlStep(0x1000 | (0b1100 << 6)).toFixed(4), "2.1504");
  assert.equal(devices.vemlStep(0x1800).toFixed(4), "0.2688");
  for (const lux of [0, 1, 150, 1000, 5000, 31622, 100000]) {
    const seen = devices.vemlSeen(lux);
    assert.ok(Math.abs(devices.vemlCorrected(seen) - lux) <= lux * 1e-9 + 1e-9, `${lux} lux bends and comes back`);
    assert.ok(seen <= lux + 1e-9);
  }
  assert.ok(devices.vemlSeen(5000) < 5000 * 0.85, "at 5,000 lux the raw reading is well short");
  assert.equal(devices.vemlCounts(100000, 0x0000), 65535);
  assert.equal(devices.vemlCounts(150, 0x1000), Math.round(devices.vemlSeen(150) / 0.5376));
});

test("Light meter: the program reads the lux the part is set to, dark to bright", () => {
  const run = bench(starter("light-meter").circuit);
  run.go(1.3);
  assert.equal(run.state.error, null);
  for (const set of [0.5, 0, 0.3, 0.82, 1]) {
    run.edit((draft) => void (partOf(draft, "veml1").set = set));
    run.go(1.2);
    const wanted = model.luxOf(set);
    const [lux] = lastNumbers(run.state.text, /^light (\d+) lux/);
    assert.ok(Math.abs(lux - wanted) <= Math.max(1, wanted * 0.01), `${wanted} lux, got ${lux}`);
  }
  assert.match(run.state.text, /light 0 lux \(dark\)/);
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

const vemlCode = `${i2cHead}
A = 0x10
def word(reg):
    d = i2c.readfrom_mem(A, reg, 2)
    return d[0] | (d[1] << 8)
def put(reg, value): i2c.writeto_mem(A, reg, bytes([value & 255, value >> 8]))
print("scan", i2c.scan())
print("conf", hex(word(0)), "id", hex(word(7)), "als", word(4))
put(0, 0x0000)
print("early", word(4))
time.sleep_ms(50)
print("still", word(4))
time.sleep_ms(60)
print("one", word(4), word(5))
put(0, 0x0800 | (3 << 6))
time.sleep_ms(700)
print("waiting", word(4))
time.sleep_ms(120)
print("fine", word(4))
put(1, 1000)
put(2, 100)
put(0, 0x0002)
time.sleep_ms(110)
word(4)
print("flags", hex(word(6)), hex(word(6)), "kept", word(1), word(2))
put(0, 0x0001)
print("asleep", hex(word(0)))
soft = SoftI2C(sda=Pin(4), scl=Pin(5), freq=100000)
print("soft", soft.scan(), hex(soft.readfrom_mem(A, 7, 2)[0]))
`;

test("VEML7700: shut down at first, 16-bit registers low byte first, nothing until a first reading has had its time, and the thresholds flag", () => {
  const circuit = changed(starter("light-meter").circuit, (draft) => void (partOf(draft, "veml1").set = 0.45));
  const lux = model.luxOf(0.45);
  const run = bench(circuit, vemlCode);
  run.go(2);
  assert.equal(run.state.error, null, run.state.text);
  const lines = linesOf(run.state.text);
  assert.ok(lines.includes("scan [16]"));
  assert.ok(lines.includes("conf 0x1 id 0xc481 als 0"), "it starts shut down, with nothing measured");
  assert.ok(lines.includes("early 0") && lines.includes("still 0"), "a reading isn't there until 2.5 ms and the integration time have passed");
  const one = devices.vemlCounts(lux, 0x0000);
  assert.ok(one > 1000 && lines.includes(`one ${one} ${one}`), `gain 1 at 100 ms reads ${one}, got ${lines.find((line) => line.startsWith("one"))}`);
  assert.ok(lines.includes(`waiting ${one}`), "a new setting keeps the old reading until its own time is up");
  assert.ok(lines.includes(`fine ${devices.vemlCounts(lux, 0x0800 | (3 << 6))}`));
  assert.ok(lines.includes("flags 0x4000 0x0 kept 1000 100"), "over the high threshold flags once and clears on reading");
  assert.ok(lines.includes("asleep 0x1"));
  assert.ok(lines.includes("soft [16] 0x81"));
  run.stop();
});

/**
 * @param {string[]} rows
 * @returns {number}
 */
function litIn(rows) {
  return rows.reduce((sum, row) => sum + row.split("#").length - 1, 0);
}

test("Small screen: the picture the program draws shows on the part", () => {
  const run = bench(starter("small-screen").circuit);
  run.go(0.4);
  assert.equal(run.state.error, null);
  const rows = run.rows("oled1");
  assert.equal(rows.length, 64);
  assert.equal(rows[0], "#".repeat(128));
  assert.equal(rows[63], "#".repeat(128));
  for (const row of rows) assert.ok(row.startsWith("#") && row.endsWith("#"), "the frame runs down both edges");
  assert.equal(rows[10].slice(32, 40), ".##..##.", "the H of Home Hub, in the firmware's own font, sits at 32, 8");
  assert.equal(rows[11].slice(32, 40), ".######.");
  assert.equal(rows[48].slice(14, 20), "......", "the bar is empty at count 0");
  assert.ok(litIn(rows) > 500);
  const reading = run.reading("oled1");
  assert.equal(reading?.state, "lit");
  assert.ok((reading?.screen ?? "").startsWith("M0 0h128v1h-128z"), "the runner hands the board a path of the lit runs");
  assert.ok(Math.abs((reading?.light ?? 0) - 0xcf / 255) < 1e-9, "and the contrast the code set");
  const decorate = layer.decorationsOf(run.circuit(), run.state.frame);
  assert.equal(decorate(partOf(run.circuit(), "oled1")).screen, reading?.screen);
  run.go(3);
  const later = run.rows("oled1");
  const [count] = lastNumbers(run.state.text, /^drew (\d+)$/);
  assert.ok(count >= 5);
  assert.equal(later[48].slice(16, 16 + count), "#".repeat(count), "the bar has grown with the count");
  assert.equal(later[48][16 + count], ".");
  assert.match(running.plainReading(run.circuit(), run.state.frame, "oled1").lines.join(" "), /listening at 0x3C as an SSD1306\. The code has drawn on it\./);
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

test("Small screen: an SH1106 shows the same program two columns out until SHIFT is 2", () => {
  const plain = bench(starter("small-screen").circuit);
  plain.go(0.4);
  const wanted = plain.rows("oled1");
  plain.stop();
  const other = changed(starter("small-screen").circuit, (draft) => void (partOf(draft, "oled1").set = 1));
  const out = bench(other);
  out.go(0.4);
  assert.equal(out.state.error, null);
  const shifted = out.rows("oled1");
  assert.deepEqual(shifted, wanted.map((row) => `${row.slice(2)}..`), "every row is the SSD1306's moved two columns left, with two dark columns at the right");
  out.stop();
  const mended = bench(other, other.code.replace("SHIFT = 0", "SHIFT = 2"));
  mended.go(0.4);
  assert.deepEqual(mended.rows("oled1"), wanted);
  assert.match(running.plainReading(other, mended.state.frame, "oled1").lines.join(" "), /as an SH1106/);
  mended.stop();
});

const ssdCode = `${i2cHead}
import framebuf
A = 0x3C
buf = bytearray(1024)
fb = framebuf.FrameBuffer(buf, 128, 64, framebuf.MONO_VLSB)
def cmd(*v):
    for one in v: i2c.writeto(A, bytes([0x80, one]))
def show():
    cmd(0x21, 0, 127, 0x22, 0, 7)
    i2c.writevto(A, [b"\\x40", buf])
print("scan", i2c.scan(), "off", hex(i2c.readfrom(A, 1)[0]))
fb.fill(0)
fb.text("ab", 0, 0)
fb.pixel(127, 63, 1)
fb.line(0, 20, 127, 40, 1)
def said(word):
    time.sleep_ms(20)
    print(word)
    time.sleep_ms(70)
cmd(0xAE, 0x20, 0x00, 0x40, 0xA1, 0xA8, 63, 0xC8, 0xD3, 0, 0xDA, 0x12, 0xD5, 0x80, 0xD9, 0xF1, 0xDB, 0x30, 0x81, 0xFF, 0xA4, 0xA6)
show()
said("drawn")
cmd(0xAF)
print("on", hex(i2c.readfrom(A, 1)[0]))
said("lit")
cmd(0x8D, 0x14)
said("pumped")
cmd(0xA7)
said("inverted")
cmd(0xA6, 0xA0, 0xC0)
said("turned")
cmd(0xA1, 0xC8, 0xA5)
said("all")
cmd(0xA4, 0x20, 0x01, 0x21, 5, 6, 0x22, 2, 3)
i2c.writeto(A, b"\\x40\\xFF\\x0F\\xF0\\x55")
i2c.writeto(A, b"\\xC0\\x81\\xC0\\x7E")
said("vertical")
cmd(0xAE)
said("dark")
`;

test("SSD1306: MicroPython's own driver's sequence, both addressing modes, the charge pump, invert, flips and off all show as the chip's would", () => {
  const run = bench(starter("small-screen").circuit, ssdCode);
  /** @type {Record<string, { lit: boolean, level: number, rows: string[] }>} */
  const seen = {};
  let told = 0;
  for (let step = 0; step < 120 && seen.dark === undefined; step += 1) {
    run.go(1 / 60);
    const lines = linesOf(run.state.text);
    for (; told < lines.length; told += 1) seen[lines[told]] = { lit: run.state.screens.oled1.lit, level: run.state.screens.oled1.level, rows: run.rows("oled1") };
  }
  assert.equal(run.state.error, null, run.state.text);
  assert.ok(linesOf(run.state.text).includes("scan [60] off 0x40"));
  assert.ok(linesOf(run.state.text).includes("on 0x0"));
  assert.equal(seen.drawn.lit, false, "nothing shows while the display is off");
  assert.equal(seen.lit.lit, false, "nor with the display on but the charge pump still off");
  const picture = seen.pumped;
  assert.equal(picture.lit, true);
  assert.equal(picture.level, 1);
  assert.equal(picture.rows[63][127], "#");
  assert.equal(picture.rows[20][0], "#");
  assert.equal(picture.rows[40][127], "#");
  assert.ok(litIn(picture.rows.slice(0, 8).map((row) => row.slice(0, 16))) > 20, "the two letters are top left");
  assert.equal(litIn(picture.rows.slice(0, 8).map((row) => row.slice(16))), 0);
  assert.deepEqual(seen.inverted.rows, picture.rows.map((row) => row.replace(/[#.]/g, (one) => (one === "#" ? "." : "#"))));
  assert.deepEqual(seen.turned.rows, [...picture.rows].reverse().map((row) => [...row].reverse().join("")), "A0 and C0 turn the picture right round");
  assert.equal(litIn(seen.all.rows), 128 * 64, "A5 lights every dot whatever the memory holds");
  const tall = seen.vertical.rows;
  assert.deepEqual(
    [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31].map((y) => tall[y].slice(5, 7)),
    ["#.", "..", "..", "..", ".#", ".#", ".#", "##", ".#", "#.", "##", "#.", "##", "#.", "##", ".."],
    "vertical addressing fills a column's pages before the next column and stays inside its window, and single data bytes sent one at a time land in turn",
  );
  assert.equal(seen.dark.lit, false);
  assert.equal(litIn(seen.dark.rows), 0);
  run.go(0.1);
  assert.equal(run.reading("oled1")?.state, "off");
  run.stop();
});

test("Dial: turns, a click, a double click and a long press reach the program, which keeps its own count", () => {
  const run = bench(starter("dial-board").circuit);
  run.go(0.3);
  assert.equal(run.state.error, null);
  assert.match(run.state.text, /dial at 0x30/);
  const led = () => run.state.pins[25].level;
  assert.equal(led(), 0);
  for (let turn = 0; turn < 3; turn += 1) {
    run.dial({ id: "dial1", turn: 1 });
    run.go(0.1);
  }
  run.dial({ id: "dial1", turn: -5 });
  run.go(0.1);
  run.dial({ id: "dial1", press: "click" });
  run.go(0.1);
  assert.equal(led(), 1, "a click flips the Pico's own LED");
  run.dial({ id: "dial1", press: "double" });
  run.go(0.1);
  run.dial({ id: "dial1", press: "hold" });
  run.go(0.4);
  run.dial({ id: "dial1", turn: 1 });
  run.go(0.1);
  run.dial({ id: "dial1", press: "release" });
  run.go(0.1);
  run.dial({ id: "dial1", press: "release" });
  run.go(0.1);
  assert.deepEqual(linesOf(run.state.text).slice(1), ["turned right to 1", "turned right to 2", "turned right to 3", "turned left to -2", "click", "double click", "long press", "turned right to -1", "let go"]);
  assert.equal(led(), 1);
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

const dialCode = `${i2cHead}
def five(a): return list(i2c.readfrom_mem(a, 0, 5))
print("scan", i2c.scan())
print("first", five(0x30), five(0x31))
input()
print("moved", five(0x30), five(0x30), five(0x31))
print("plain", list(i2c.readfrom(0x31, 5)), list(i2c.readfrom(0x31, 7)))
i2c.writeto(0x30, bytes([190]))
i2c.writeto(0x30, bytes([0xAA, 0xAA]))
print("kept", five(0x30))
i2c.writeto(0x30, bytes([0xAA]))
print("cleared", five(0x30), five(0x31))
input()
print("held", five(0x30), five(0x30))
input()
print("let go", five(0x30), five(0x30))
soft = SoftI2C(sda=Pin(4), scl=Pin(5), freq=100000)
soft.writeto(0x31, bytes([0xAA]))
print("soft", soft.scan(), list(soft.readfrom_mem(0x31, 0, 5)))
`;

test("Dial board: five bytes, the count as a signed 32-bit number low byte first, a state that clears when read, 0xAA alone to reset, and two dials on one bus", () => {
  const circuit = changed(starter("dial-board").circuit, (draft) => {
    draft.parts.push({ id: "dial2", kind: "dial", at: ["a40", "a41", "a42", "a43"], value: 0x31 });
    draft.wires.push({ id: "w7", from: "e40", to: "bn40", colour: "black" }, { id: "w8", from: "e41", to: "bp41", colour: "red" }, { id: "w9", from: "c32", to: "c42", colour: "blue" }, { id: "w10", from: "c33", to: "c43", colour: "yellow" });
  });
  const run = bench(circuit, dialCode);
  run.go(0.3);
  run.dial({ id: "dial1", turn: -3 });
  run.dial({ id: "dial2", turn: 300 });
  run.dial({ id: "dial2", turn: 64 });
  run.dial({ id: "dial2", press: "double" });
  assert.equal(run.pico.send("go\n"), true);
  run.go(0.3);
  run.dial({ id: "dial1", press: "hold" });
  run.pico.send("go\n");
  run.go(0.2);
  run.dial({ id: "dial1", press: "release" });
  run.pico.send("go\n");
  run.go(0.2);
  assert.equal(run.state.error, null, run.state.text);
  const lines = linesOf(run.state.text);
  assert.ok(lines.includes("scan [48, 49]"));
  assert.ok(lines.includes("first [0, 0, 0, 0, 0] [0, 0, 0, 0, 0]"));
  assert.ok(lines.includes("moved [253, 255, 255, 255, 5] [253, 255, 255, 255, 0] [128, 0, 0, 0, 2]"), `anticlockwise is 5 and counts down, read once; one move is at most 64 clicks: ${lines.find((line) => line.startsWith("moved"))}`);
  assert.ok(lines.includes("plain [128, 0, 0, 0, 0] [128, 0, 0, 0, 0, 255, 255]"), "a plain read with no register sent gives the same five bytes, as the Arduino library reads it");
  assert.ok(lines.includes("kept [253, 255, 255, 255, 0]"), "190 and a two-byte write reset nothing");
  assert.ok(lines.includes("cleared [0, 0, 0, 0, 0] [128, 0, 0, 0, 0]"), "0xAA alone resets that dial's count and no other");
  assert.ok(lines.includes("soft [48, 49] [0, 0, 0, 0, 0]"));
  assert.ok(lines.includes("held [0, 0, 0, 0, 3] [0, 0, 0, 0, 3]"), "held down, every read says long press");
  assert.ok(lines.includes("let go [0, 0, 0, 0, 4] [0, 0, 0, 0, 0]"));
  run.stop();
});

/**
 * @param {Circuit} circuit
 * @param {string} id
 * @returns {{ words: string[], frame: RunFrame }}
 */
function noted(circuit, id) {
  const runner = running.createRunner(circuit);
  const frame = runner.tick(1 / 60);
  const told = gadgets.gadgetNotes(circuit, (/** @type {string} */ part) => frame.parts.find((/** @type {{ id: string }} */ one) => one.id === part)?.volts);
  return { words: told.filter((/** @type {{ part: string }} */ note) => note.part === id).map((/** @type {{ words: string }} */ note) => note.words), frame };
}

/**
 * @param {Circuit} circuit
 * @param {string} from
 * @returns {import("./src/circuits/model.js").Wire}
 */
function wireFrom(circuit, from) {
  const wire = circuit.wires.find((one) => one.from === from);
  assert.ok(wire, `a wire starts at ${from}`);
  return wire;
}

const partIn = { bme: "bme1", veml: "veml1", oled: "oled1", dial: "dial1" };
const powerHole = { bme: "e30", veml: "e34", oled: "e30", dial: "e31" };
const groundHole = { bme: "e31", veml: "e32", oled: "e31", dial: "e30" };

test("each starter is wired right: no warning, no fault, and the part on the bus at its own address", () => {
  const addresses = { bme: 0x77, veml: 0x10, oled: 0x3c, dial: 0x30 };
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const circuit = starter(starterOf[kind]).circuit;
    const { words: told, frame } = noted(circuit, partIn[kind]);
    assert.deepEqual(told, [], `${kind} has nothing to warn of`);
    assert.deepEqual(frame.faults, []);
    const reading = frame.parts.find((/** @type {{ id: string }} */ one) => one.id === partIn[kind]);
    assert.ok(Math.abs(reading.volts - 3.3) < 0.05, `${kind} sees 3.3 V between its power pin and GND, got ${reading.volts}`);
    const wired = loop.wiringOf(circuit).gadgets;
    assert.equal(wired.length, 1);
    assert.equal(wired[0].sda, 4);
    assert.equal(wired[0].scl, 5);
    assert.equal(gadgets.gadgetPins(circuit)[0].address, addresses[kind]);
    const into = frame.legs.filter((/** @type {{ part: string }} */ leg) => leg.part === partIn[kind]).reduce((/** @type {number} */ sum, /** @type {{ amps: number }} */ leg) => sum + leg.amps, 0);
    assert.ok(Math.abs(into) < 1e-9, `${kind}'s leg currents add to nothing`);
    assert.equal(layer.decorationsOf(circuit, frame)(partOf(circuit, partIn[kind]))?.warn, undefined);
  }
  const screen = noted(starter("small-screen").circuit, "oled1").frame.parts.find((/** @type {{ id: string }} */ one) => one.id === "oled1");
  assert.ok(Math.abs(screen.amps - 0.01) < 0.002, "the screen draws about 10 mA");
});

/**
 * @param {Circuit} circuit
 * @param {RunFrame} frame
 * @returns {any[][]}
 */
function givenToPico(circuit, frame) {
  const cosim = loop.createCosim();
  /** @type {any[][]} */
  const sent = [];
  const port = { pins: () => [], setInput() {}, setAdc() {}, setImu() {}, setStrips() {}, setSensors() {}, setAir() {}, setGadgets: (/** @type {any[]} */ list) => void sent.push(list) };
  cosim.wire(port, loop.wiringOf(circuit), frame);
  return sent;
}

/**
 * @param {keyof typeof starterOf} kind
 * @returns {Circuit}
 */
function withoutPower(kind) {
  return changed(starter(starterOf[kind]).circuit, (draft) => void (draft.wires = draft.wires.filter((wire) => wire.from !== powerHole[kind])));
}

test("a part with no power says so on its card and is marked on the board", () => {
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const unpowered = withoutPower(kind);
    const { words: told, frame } = noted(unpowered, partIn[kind]);
    assert.equal(told.length, 1, `${kind}: ${told.join(" | ")}`);
    assert.match(told[0], /isn't enough to wake it, so nothing answers at 0x[0-9A-F]{2}\. Wire (VCC|VIN|3V3) to 3V3\(OUT\) and GND to a GND pin\.$/);
    assert.equal(layer.decorationsOf(unpowered, frame)(partOf(unpowered, partIn[kind])).warn, true);
    assert.deepEqual(running.plainReading(unpowered, frame, partIn[kind]).lines.slice(0, 1), told);
  }
});

test("a part with no power and no Pico on the board says it isn't awake, never that it's listening or would answer", () => {
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const alone = changed(withoutPower(kind), (draft) => void ((draft.parts = draft.parts.filter((part) => part.kind === kind)), (draft.wires = [])));
    const { frame } = noted(alone, partIn[kind]);
    const [first] = running.plainReading(alone, frame, partIn[kind]).lines;
    assert.match(first ?? "", /^This .+ has 0 V, which isn't enough to wake it\.$/, kind);
    const part = partOf(alone, partIn[kind]);
    assert.match(gadgets.gadgetLines(alone, part, -3.3, false)[0], /^This .+'s (VCC|VIN|3V3) and GND are the wrong way round\.$/, kind);
    assert.match(gadgets.gadgetLines(alone, part, -0.1, false)[0], / has 0 V, which isn't enough/, "never less than none");
  }
});

test("a part with no power is not given to the Pico, and one with power is", () => {
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const unpowered = withoutPower(kind);
    assert.deepEqual(givenToPico(unpowered, noted(unpowered, partIn[kind]).frame), [[]], `${kind} without power is left off the bus`);
    const fine = starter(starterOf[kind]).circuit;
    const given = givenToPico(fine, noted(fine, partIn[kind]).frame);
    assert.equal(given.length, 1);
    assert.deepEqual(given[0].map((/** @type {{ id: string }} */ one) => one.id), [partIn[kind]]);
  }
});

test("power and ground the wrong way round says so, and the part stays off the bus", () => {
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const swapped = changed(starter(starterOf[kind]).circuit, (draft) => {
      const power = wireFrom(draft, powerHole[kind]);
      const ground = wireFrom(draft, groundHole[kind]);
      [power.to, ground.to] = [ground.to, power.to];
    });
    const back = noted(swapped, partIn[kind]);
    assert.equal(back.words.length, 1);
    assert.match(back.words[0], /and GND are the wrong way round: (VCC|VIN|3V3) goes to 3V3\(OUT\) and GND to a GND pin\.( Read the four letters on your board: if they run the other way from the drawing, pick that order below\.)?$/);
    assert.equal(back.words[0].includes("four letters"), kind === "oled");
    assert.deepEqual(givenToPico(swapped, back.frame), [[]]);
  }
});

/**
 * @param {"vcc" | "gnd"} first
 * @param {"vcc" | "gnd"} [wired]
 * @returns {Circuit}
 */
function smallScreen(first, wired = first) {
  return changed(starter("small-screen").circuit, (draft) => {
    partOf(draft, "oled1").at = first === "vcc" ? ["a31", "a30", "a32", "a33"] : ["a30", "a31", "a32", "a33"];
    const [power, ground] = [wireFrom(draft, "e30"), wireFrom(draft, "e31")];
    [power.from, power.to, ground.from, ground.to] = wired === "vcc" ? ["e30", "bp30", "e31", "bn31"] : ["e31", "bp31", "e30", "bn30"];
  });
}

const [vccFirst, gndFirst] = model.pinOrders.oled;

test("the small screen comes in either order of pins: the starter's own program draws the same picture on both, and power, ground and the bus agree", () => {
  assert.deepEqual(smallScreen("vcc"), starter("small-screen").circuit, "the starter is drawn VCC first");
  const pictures = /** @type {const} */ (["vcc", "gnd"]).map((first) => {
    const circuit = smallScreen(first);
    const { words: told, frame } = noted(circuit, "oled1");
    assert.deepEqual([told, frame.faults], [[], []], first);
    const reading = frame.parts.find((/** @type {{ id: string }} */ one) => one.id === "oled1");
    assert.ok(Math.abs(reading.volts - 3.3) < 0.05 && Math.abs(reading.amps - 0.01) < 0.002, `${first}: ${reading.volts} V, ${reading.amps} A`);
    const amps = Object.fromEntries(frame.legs.filter((/** @type {{ part: string }} */ leg) => leg.part === "oled1").map((/** @type {{ leg: string, amps: number }} */ leg) => [leg.leg, leg.amps]));
    assert.ok(amps.vcc > 0.009 && amps.gnd < -0.009, `${first}: into VCC ${amps.vcc}, into GND ${amps.gnd}`);
    const [wired] = loop.wiringOf(circuit).gadgets;
    assert.deepEqual([wired.sda, wired.scl], [4, 5], first);
    const run = bench(circuit, `${i2cHead}print("scan", [hex(one) for one in i2c.scan()])\n${circuit.code}`);
    run.go(0.5);
    assert.match(run.state.text, /scan \['0x3c'\]/, first);
    const rows = run.rows("oled1").slice(0, 26);
    run.stop();
    return rows;
  });
  assert.deepEqual(pictures[0], pictures[1]);
  assert.ok(pictures[0].some((/** @type {string} */ row) => row.slice(8, 120).includes("#")), "and it isn't blank");
});

test("drawn in one order and wired for the other, whichever way that is, the studio says VCC and GND are the wrong way round and to read the four letters", () => {
  for (const [first, wired] of /** @type {const} */ ([["vcc", "gnd"], ["gnd", "vcc"]])) {
    const wrong = smallScreen(first, wired);
    const { words: told, frame } = noted(wrong, "oled1");
    assert.deepEqual(told, ["This screen's VCC and GND are the wrong way round: VCC goes to 3V3(OUT) and GND to a GND pin. Read the four letters on your board: if they run the other way from the drawing, pick that order below."], `${first} first, wired ${wired} first`);
    assert.ok(frame.parts.find((/** @type {{ id: string }} */ one) => one.id === "oled1").volts < -3);
    assert.equal(layer.decorationsOf(wrong, frame)(partOf(wrong, "oled1"))?.warn, true, "and it's marked on the board");
    assert.deepEqual(givenToPico(wrong, frame), [[]], "and it's off the bus");
    const picked = store.setPinOrder(store.initialState(wrong), "oled1", wired === "vcc" ? vccFirst : gndFirst);
    assert.deepEqual(picked.circuit, smallScreen(wired), "picking the board's own order puts it right with no wire moved");
    assert.match(picked.say, /^Drawn \w+ \w+ SCL SDA\. Its wires already fit that, so they stayed put$/);
  }
});

test("picking the other order swaps the wires in the two columns, so a circuit that was right stays right, and one undo takes it back", () => {
  const start = store.initialState(smallScreen("vcc"));
  const picked = store.setPinOrder(start, "oled1", gndFirst);
  assert.deepEqual(picked.circuit, smallScreen("gnd"), "each wire on a rail stays straight");
  assert.deepEqual([picked.past.length, picked.say], [1, "Drawn GND VCC SCL SDA, and the wires in those two columns swapped with it"]);
  assert.deepEqual([noted(picked.circuit, "oled1").words, noted(picked.circuit, "oled1").frame.faults], [[], []]);
  assert.deepEqual(store.undo(picked).circuit, start.circuit);
  assert.equal(store.undo(picked).say, "Undid: draw OLED screen oled1 GND VCC SCL SDA");
  assert.deepEqual(store.setPinOrder(picked, "oled1", vccFirst).circuit, start.circuit, "and back again");
  assert.equal(store.setPinOrder(start, "oled1", vccFirst), start, "the order it has already changes nothing");
  assert.equal(store.setPinOrder(start, "pico1", gndFirst), start);

  const busy = changed(smallScreen("vcc"), (draft) => {
    draft.wires.push({ id: "w7", from: "b30", to: "b40", colour: "green" }, { id: "w8", from: "c31", to: "d30", colour: "white" }, { id: "w9", from: "c40", to: "bp31", colour: "red" });
  });
  const moved = store.setPinOrder(store.initialState(busy), "oled1", gndFirst).circuit.wires.map((/** @type {any} */ wire) => `${wire.id} ${wire.from} ${wire.to} ${wire.colour}`);
  assert.deepEqual(moved.slice(2), ["w3 e31 bp30 red", "w4 e30 bn30 black", "w5 b7 b32 yellow", "w6 b6 b33 blue", "w7 b31 b40 green", "w8 c30 d31 white", "w9 c40 bp31 red"], "every end in either column moves, keeps its colour and id, and a rail hole that's taken is left");

  const fed = changed(smallScreen("vcc"), (draft) => void draft.parts.push({ id: "bat1", kind: "battery", at: ["bp31", "bn30"], value: 3 }));
  const beside = store.setPinOrder(store.initialState(fed), "oled1", gndFirst);
  assert.deepEqual([beside.circuit.wires.slice(2, 4).map((/** @type {any} */ wire) => `${wire.id} ${wire.from} ${wire.to}`), beside.past.length], [["w3 e31 bp30", "w4 e30 bn31"], 1], "another part's lead in the rail hole opposite stops nothing: the wire's rail end stays where it is");

  const alone = changed(smallScreen("vcc"), (draft) => void (draft.wires = draft.wires.filter((wire) => !["w3", "w4"].includes(wire.id))));
  const bare = store.setPinOrder(store.initialState(alone), "oled1", gndFirst);
  assert.deepEqual([bare.say, bare.circuit.wires, partOf(bare.circuit, "oled1").at], [null, alone.wires, ["a30", "a31", "a32", "a33"]]);
});

test("with something else in one of the two columns the order changes, no wire moves, and it says to check VCC and GND", () => {
  const shared = changed(smallScreen("vcc"), (draft) => void draft.parts.push({ id: "c1", kind: "capacitor", at: ["c30", "c31"], value: 1e-7 }));
  const picked = store.setPinOrder(store.initialState(shared), "oled1", gndFirst);
  assert.deepEqual([picked.circuit.wires, picked.past.length], [shared.wires, 1]);
  assert.equal(picked.say, "Drawn GND VCC SCL SDA. Something else is in those columns, so no wire moved: check its VCC and GND");
  assert.equal(noted(picked.circuit, "oled1").words.length, 1, "and running it says they're the wrong way round");
});

test("a new small screen is VCC first from the tray, turns and moves without its letters changing places, and its first pin goes where he tapped", () => {
  const placed = store.place(store.pick(store.initialState(), "oled"), "oled", "c8");
  assert.deepEqual(placed.circuit.parts, [{ id: "oled1", kind: "oled", at: ["c9", "c8", "c10", "c11"], set: 0 }]);
  const order = (/** @type {Circuit} */ circuit) => model.orderNames("oled", model.pinOrder(partOf(circuit, "oled1"))).join(" ");
  const turned = store.turn(placed, "oled1");
  assert.deepEqual([turned.say, partOf(turned.circuit, "oled1").at, order(turned.circuit)], [null, ["c10", "c11", "c9", "c8"], "VCC GND SCL SDA"]);
  assert.deepEqual(store.turn(turned, "oled1").circuit, placed.circuit);
  const other = store.setPinOrder(placed, "oled1", gndFirst);
  assert.deepEqual(partOf(store.turn(other, "oled1").circuit, "oled1").at, ["c11", "c10", "c9", "c8"]);
  assert.equal(order(store.turn(other, "oled1").circuit), "GND VCC SCL SDA");
  const along = store.movePart(placed, "oled1", 1, "f20");
  assert.deepEqual(partOf(along.circuit, "oled1").at, ["f21", "f20", "f22", "f23"]);
  assert.match(words.partSaid(partOf(placed.circuit, "oled1")), /^OLED screen oled1 in c8, c9, c10 and c11, its pins VCC GND SCL SDA$/);
  assert.match(words.partSaid(partOf(other.circuit, "oled1")), /its pins GND VCC SCL SDA$/);
});

test("the tray's little screen, the part's own card and the photo check name the four holes as they sit, VCC first", async () => {
  const { trayParts } = await bundled("./src/circuits/ui/part-shapes.tsx");
  assert.equal(model.orderNames("oled", model.pinOrder(trayParts.oled)).join(" "), "VCC GND SCL SDA");
  const { Inspector } = await bundled("./src/circuits/ui/inspector.tsx");
  const { circuit } = starter("small-screen");
  const card = textOf(Inspector({ circuit, selected: { what: "part", id: "oled1" }, brief: false, actions: {}, onSize() {} }));
  assert.match(card, /a30 to a33/);
  const { findingsWords } = await bundled("./src/circuits/photo-check.ts");
  const lines = findingsWords(circuit, { sure: "high", board: "seen", findings: [{ kind: "wrong-hole", part: "oled1", hole: "a29", sure: "high" }] });
  assert.match(JSON.stringify(lines), /it should be in a30, a31, a32 and a33/);
});

test("tapping anywhere on the small screen picks it, so its order is there to choose, even over the rail holes it hides", () => {
  const circuit = starter("small-screen").circuit;
  for (const hole of ["tn31", "tp33", "a29", "tn34"]) assert.deepEqual(geometry.hitTest(geometry.holePoint(hole), circuit, 11), { what: "part", id: "oled1" }, hole);
  assert.deepEqual(geometry.hitTest(geometry.holePoint("tn20"), circuit, 11), { what: "hole", hole: "tn20" }, "the rest of the rail is still there");
  assert.equal(store.tapHole({ ...store.initialState(circuit), wireFrom: "j40", wireTapped: "j40" }, "tn31").circuit.wires.length, circuit.wires.length + 1, "and a wire can still end under it");
});

test("the letters on the drawing, the diagram, the 3D board and the reader stand over the hole each one is in, in both orders and turned round", () => {
  for (const at of [["e31", "e30", "e32", "e33"], ["e30", "e31", "e32", "e33"], ["e32", "e33", "e31", "e30"], ["e33", "e32", "e31", "e30"]]) {
    /** @type {Part} */
    const part = { id: "oled1", kind: "oled", at, set: 0 };
    const labels = walk(shapes.GadgetShape({ part, screen: null }), []).filter((one) => one.tag === "text" && /^translate/.test(one.props.transform ?? ""));
    const printed = Object.fromEntries(labels.map((one) => [textOf(one.props.children), Number(/translate\(([\d.]+)/.exec(one.props.transform)?.[1]) - 1.5]));
    const legs = ["GND", "VCC", "SCL", "SDA"];
    legs.forEach((leg, index) => assert.equal(printed[leg], geometry.holePoint(at[index]).x, `${leg} is printed over ${at[index]}`));
    const body = geometry.bodyOf(part);
    assert.equal(body.x + body.width / 2, 31.5 * 20, "the board sits square over its four pins");
    const circuit = { v: 1, board: "full", parts: [part], wires: [], code: "" };
    legs.forEach((leg, index) => assert.match(words.holeSaid(circuit, at[index]), new RegExp(`OLED screen oled1, pin ${leg},`)));
    const solids = scene.sceneOf(circuit).filter((/** @type {any} */ solid) => solid.part === "oled1");
    solids.filter((/** @type {any} */ solid) => solid.role === "leg").forEach((/** @type {any} */ solid) => assert.deepEqual([solid.hole, solid.tip[0]], [at[solid.index], scene.holeSpot("full", at[solid.index])[0]]));
    assert.equal(solids.find((/** @type {any} */ solid) => solid.role === "body").at[0], (scene.holeSpot("full", "e30")[0] + scene.holeSpot("full", "e33")[0]) / 2);
  }
  for (const first of /** @type {const} */ (["vcc", "gnd"])) {
    const plan = schematic.planSchematic(smallScreen(first));
    const drawn = plan.symbols.find((/** @type {any} */ one) => one.id === "oled1");
    assert.ok(drawn.pins.vcc[1] < drawn.pins.gnd[1], `${first}: VCC at the top of the diagram's box and GND at the bottom`);
  }
});

test("every starter, lesson and kit check with a small screen is drawn VCC first, red to VCC and black to GND, and says to read the four letters before its first wire", async () => {
  const { lessons } = await bundled("./src/circuits/lessons.ts");
  const { kitChecks } = await bundled("./src/circuits/kit-checks.ts");
  const has = (/** @type {Circuit} */ circuit) => circuit.parts.some((part) => part.kind === "oled");
  const drawn = [
    ...starters.map((one) => ({ id: one.id, circuit: one.circuit, says: one.about })),
    ...lessons.map((/** @type {any} */ one) => ({ id: one.id, circuit: one.start, says: (one.guide?.wiring ?? []).join(" ") })),
    ...kitChecks.map((/** @type {any} */ one) => ({ id: one.id, circuit: one.circuit, says: one.read.join(" ") })),
  ].filter((one) => has(one.circuit));
  assert.deepEqual(drawn.map((one) => one.id), ["small-screen", "shortcut-pad", "kit-oled"]);
  for (const { id, circuit, says } of drawn) {
    const screen = /** @type {Part} */ (circuit.parts.find((/** @type {Part} */ part) => part.kind === "oled"));
    assert.equal(model.orderNames("oled", model.pinOrder(screen)).join(" "), "VCC GND SCL SDA", id);
    const on = (/** @type {number} */ leg) => circuit.wires.filter((/** @type {any} */ wire) => [wire.from, wire.to].some((hole) => model.stripOf(hole) === model.stripOf(screen.at[leg]))).map((/** @type {any} */ wire) => wire.colour);
    assert.deepEqual([on(1), on(0)], [["red"], ["black"]], id);
    assert.match(says, /before its first wire/i, id);
    assert.match(says, /read (?:the|its) four letters/i, id);
    assert.match(says, /[Ii]f yours says GND first/, id);
    assert.match(says, /tap (?:it|the screen)[^.]* and pick (?:that|its) order/, id);
  }
});

test("a part with no power really doesn't answer: the scan is empty and the starter stops with the firmware's own error", () => {
  const unpowered = changed(starter("light-meter").circuit, (draft) => void (draft.wires = draft.wires.filter((wire) => wire.from !== "e34")));
  const run = bench(unpowered, `${i2cHead}print("scan", i2c.scan())\n`);
  run.go(0.3);
  assert.match(run.state.text, /scan \[\]/);
  const again = bench(unpowered);
  again.go(0.5);
  assert.match(again.state.error ?? "", /OSError/);
});

/**
 * @param {(kind: keyof typeof starterOf, base: Circuit) => void} each
 */
function everyStarter(each) {
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) each(kind, starter(starterOf[kind]).circuit);
}

test("SDA and SCL the wrong way round says to swap the two wires", () => {
  everyStarter((kind, base) => {
    const crossed = changed(base, (draft) => {
      const data = wireFrom(draft, "b6");
      const clock = wireFrom(draft, "b7");
      [data.to, clock.to] = [clock.to, data.to];
    });
    const told = noted(crossed, partIn[kind]).words;
    assert.equal(told.length, 1);
    assert.match(told[0], /SDA is on GP5 and its SCL on GP4\. With machine\.I2C, GP5 can only be the clock and GP4 only the data: swap the two wires\.$/);
    assert.equal(loop.wiringOf(crossed).gadgets[0].sda, 5, "it is still on those two pins, where SoftI2C can reach it");
  });
});

test("SDA or SCL that reaches no Pico pin says which, and the part is left off the bus", () => {
  everyStarter((kind, base) => {
    const loose = changed(base, (draft) => void (draft.wires = draft.wires.filter((wire) => wire.from !== "b6")));
    assert.deepEqual(noted(loose, partIn[kind]).words.map((line) => line.replace(/^This [a-z ]+'s /, "")), ["SDA pin isn't wired to a Pico pin, so the Pico can't talk to it."]);
    assert.deepEqual(loop.wiringOf(loose).gadgets, []);
    const unclocked = changed(base, (draft) => void (draft.wires = draft.wires.filter((wire) => wire.from !== "b7")));
    assert.deepEqual(noted(unclocked, partIn[kind]).words.map((line) => line.replace(/^This [a-z ]+'s /, "")), ["SCL pin isn't wired to a Pico pin, so the Pico can't talk to it."]);
    assert.deepEqual(loop.wiringOf(unclocked).gadgets, []);
  });
});

test("SDA and SCL joined together says so, and the part is left off the bus", () => {
  everyStarter((kind, base) => {
    const joined = changed(base, (draft) => void (wireFrom(draft, "b7").from = "a6"));
    assert.deepEqual(noted(joined, partIn[kind]).words.map((line) => line.replace(/^This [a-z ]+'s /, "")), ["SDA and SCL are joined together. Each needs a Pico pin of its own."]);
    assert.deepEqual(loop.wiringOf(joined).gadgets, []);
  });
});

test("two pins from different buses say machine.I2C can't pair them", () => {
  everyStarter((kind, base) => {
    const across = changed(base, (draft) => void (wireFrom(draft, "b7").from = "b10"));
    assert.match(noted(across, partIn[kind]).words.join(" "), /GP4 is I2C0's data pin and GP7 is I2C1's clock: machine\.I2C needs both from one bus\. Move a wire, or use SoftI2C, which takes any two pins\./);
  });
});

test("two even pins say SCL needs an odd one", () => {
  everyStarter((kind, base) => {
    const even = changed(base, (draft) => void (wireFrom(draft, "b7").from = "b9"));
    assert.match(noted(even, partIn[kind]).words.join(" "), /GP4 and GP6 can't be a machine\.I2C pair: SDA needs an even-numbered pin and SCL an odd one\./);
  });
});

test("SDA and SCL crossed: machine.I2C finds nothing, as on the bench, and SoftI2C on the crossed pins still does", () => {
  const crossed = changed(starter("dial-board").circuit, (draft) => {
    const data = wireFrom(draft, "b6");
    const clock = wireFrom(draft, "b7");
    [data.to, clock.to] = [clock.to, data.to];
  });
  const run = bench(crossed, `${i2cHead}print("hard", i2c.scan())\nprint("soft", SoftI2C(sda=Pin(5), scl=Pin(4), freq=100000).scan())\n`);
  run.go(0.4);
  assert.equal(run.state.error, null, run.state.text);
  assert.deepEqual(linesOf(run.state.text), ["hard []", "soft [48]"]);
});

test("fed from VBUS a part pulls SDA and SCL to 5 V: the part says so and the Pico's pins fault", () => {
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const hot = changed(starter(starterOf[kind]).circuit, (draft) => {
      const power = wireFrom(draft, powerHole[kind]);
      power.to = "j1";
      power.from = powerHole[kind];
    });
    const { words: told, frame } = noted(hot, partIn[kind]);
    assert.equal(told.length, 1, told.join(" | "));
    if (kind === "dial") assert.match(told[0], /^This dial board is a 3\.3 V part and has (5|4\.9\d) V on it\. Feed it from 3V3\(OUT\), not VBUS\.$/);
    else assert.match(told[0], /is fed (5|4\.9\d) V, and it pulls SDA and SCL up to whatever feeds it\. A Pico pin takes 3\.3 V at most: feed it from 3V3\(OUT\), not VBUS\.$/);
    assert.ok(frame.faults.length > 0 && frame.faults.every((/** @type {{ part: string, kind: string }} */ fault) => fault.part === "pico1" && fault.kind === "pin-over"), "the Pico's pins are over their limit");
    assert.match(frame.faults.map((/** @type {{ words: string }} */ fault) => fault.words).join(" "), /GP4/);
  }
});

test("BME280: every one of the Pico's ground pins is the same ground, so ADDR to any of them moves it to 0x76", () => {
  const { circuit } = starter("weather-sensor");
  const pico = circuit.parts.find((/** @type {any} */ one) => one.kind === "pico");
  const taken = [...circuit.parts.flatMap((/** @type {any} */ one) => one.at), ...circuit.wires.flatMap((/** @type {any} */ one) => [one.from, one.to])];
  const beside = (/** @type {string} */ hole) => ["a", "b", "j", "i"].map((row) => `${row}${hole.slice(1)}`).find((one) => model.stripOf(one) === model.stripOf(hole) && !taken.includes(one));
  const grounds = model.picoPins.flatMap((/** @type {any} */ pin, /** @type {number} */ index) => (pin.role === "gnd" ? [beside(pico.at[index])] : []));
  assert.ok(grounds.length >= 7);
  for (const hole of grounds) assert.equal(gadgets.gadgetPins(changed(circuit, (draft) => void draft.wires.push({ id: "w7", from: "e34", to: hole, colour: "black" })))[0].address, 0x76, hole);
  const power = beside(pico.at[model.picoPins.findIndex((/** @type {any} */ pin) => pin.name === "3V3(OUT)")]);
  assert.equal(gadgets.gadgetPins(changed(circuit, (draft) => void draft.wires.push({ id: "w7", from: "e34", to: power, colour: "red" })))[0].address, 0x77);
});

test("two parts at one address on the same two wires are both told, and a different address or other pins clears it", () => {
  const twin = (/** @type {number} */ address) =>
    changed(starter("dial-board").circuit, (draft) => {
      draft.parts.push({ id: "dial2", kind: "dial", at: ["a40", "a41", "a42", "a43"], value: address });
      draft.wires.push({ id: "w7", from: "e40", to: "bn40", colour: "black" }, { id: "w8", from: "e41", to: "bp41", colour: "red" }, { id: "w9", from: "c32", to: "c42", colour: "blue" }, { id: "w10", from: "c33", to: "c43", colour: "yellow" });
    });
  const clash = twin(0x30);
  assert.deepEqual(noted(clash, "dial1").words, ["dial1 and dial2 both answer to 0x30 on the same two wires, so neither can be read. Give one another address: Edit it and pick one, as its three little switches do."]);
  assert.match(noted(clash, "dial2").words.join(" "), /^dial2 and dial1 both answer to 0x30/);
  assert.deepEqual(noted(twin(0x31), "dial1").words, []);
  const screens = changed(starter("small-screen").circuit, (draft) => {
    draft.parts.push({ id: "oled2", kind: "oled", at: ["a40", "a41", "a42", "a43"], set: 0 });
    draft.wires.push({ id: "w7", from: "e40", to: "bn40", colour: "black" }, { id: "w8", from: "e41", to: "bp41", colour: "red" }, { id: "w9", from: "c32", to: "c42", colour: "yellow" }, { id: "w10", from: "c33", to: "c43", colour: "blue" });
  });
  assert.match(noted(screens, "oled2").words.join(" "), /both answer to 0x3C on the same two wires, so neither can be read\. This part has only the one address: give one of them two other pins\./);
  const sensors = changed(starter("weather-sensor").circuit, (draft) => {
    draft.parts.push({ id: "bme2", kind: "bme", at: ["a40", "a41", "a42", "a43", "a44", "a45"], value: 5, set: 0.9, count: 20 });
    draft.wires.push({ id: "w7", from: "e40", to: "bp40", colour: "red" }, { id: "w8", from: "e41", to: "bn41", colour: "black" }, { id: "w9", from: "c32", to: "c42", colour: "blue" }, { id: "w10", from: "c33", to: "c43", colour: "yellow" });
  });
  assert.match(noted(sensors, "bme1").words.join(" "), /Wire one's ADDR pin to GND to move it to 0x76\./);
  const low = changed(sensors, (draft) => void draft.wires.push({ id: "w11", from: "e44", to: "bn44", colour: "black" }, { id: "w12", from: "e34", to: "bn34", colour: "black" }));
  assert.match(noted(low, "bme1").words.join(" "), /both answer to 0x76 on the same two wires, so neither can be read\. Take the wire off one's ADDR pin to move it to 0x77\.$/);
  const apart = changed(sensors, (draft) => void draft.wires.push({ id: "w11", from: "e44", to: "bn44", colour: "black" }));
  assert.deepEqual(noted(apart, "bme1").words, []);
  assert.deepEqual(noted(apart, "bme2").words, []);
  const run = bench(apart, `${i2cHead}print("scan", [hex(a) for a in i2c.scan()])\nprint("ids", hex(i2c.readfrom_mem(0x76, 0xD0, 1)[0]), hex(i2c.readfrom_mem(0x77, 0xD0, 1)[0]))\n`);
  run.go(0.4);
  assert.deepEqual(linesOf(run.state.text), ["scan ['0x76', '0x77']", "ids 0x60 0x60"]);
});

test("a circuit with no Pico has nothing to warn about, and the engine drops anything that isn't a gadget", () => {
  const bare = changed(starter("dial-board").circuit, (draft) => {
    draft.parts = draft.parts.filter((part) => part.kind !== "pico");
    draft.wires = [];
    draft.code = "";
  });
  assert.deepEqual(gadgets.gadgetNotes(bare, () => 0), []);
  assert.equal(loop.wiringOf(bare).gadgets, undefined);
  const good = { kind: "dial", id: "dial1", sda: 4, scl: 5, address: 0x30 };
  assert.deepEqual(devices.readGadget(good), good);
  for (const bad of [null, "dial", { ...good, id: "DIAL1" }, { ...good, id: "x".repeat(40) }, { ...good, sda: 4.5 }, { ...good, scl: 4 }, { ...good, sda: 30 }, { ...good, address: 0x29 }, { ...good, address: 0x38 }, { ...good, kind: "toaster" }]) assert.equal(devices.readGadget(bad), null);
  assert.deepEqual(devices.readGadget({ kind: "bme280", id: "bme1", sda: 4, scl: 5, temp: 999, humidity: -5, pressure: Number.NaN, low: "yes" }), { kind: "bme280", id: "bme1", sda: 4, scl: 5, low: false, temp: 85, humidity: 0, pressure: 1013 });
  assert.equal(devices.readGadget({ kind: "veml7700", id: "veml1", sda: 4, scl: 5, lux: 1e9 }).lux, 120000);
  const many = devices.createGadgets(() => 0);
  many.set(Array.from({ length: 40 }, (_, index) => ({ kind: "dial", id: `dial${index + 1}`, sda: 4, scl: 5, address: 0x30 })));
  assert.equal(many.seats().length, 16);
  many.set(/** @type {any} */ ("nonsense"));
  assert.equal(many.seats().length, 0);
});

/**
 * @param {any} node
 * @param {{ tag: string, props: Record<string, any> }[]} into
 */
function walk(node, into) {
  if (Array.isArray(node)) {
    for (const one of node) walk(one, into);
    return into;
  }
  if (node === null || typeof node !== "object") return into;
  if (typeof node.type === "function") return walk(node.type(node.props), into);
  into.push({ tag: node.type, props: node.props });
  return walk(node.props?.children, into);
}

/** @param {any} node */
function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  if (typeof node.type === "function") return textOf(node.type(node.props));
  return textOf(node.props?.children);
}

test("each part is drawn with its pin names, the screen with its picture and the dial with its address", () => {
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const part = partOf(starter(starterOf[kind]).circuit, partIn[kind]);
    const drawn = shapes.GadgetShape({ part, screen: null });
    const said = textOf(drawn);
    for (const leg of model.catalogue[kind].legs) assert.ok(said.includes(leg.toUpperCase()), `${kind} shows ${leg}`);
    const tags = walk(drawn, []);
    assert.equal(tags.filter((one) => one.tag === "circle" && one.props.r === "3.1").length, part.at.length, "one pin for each leg");
    const body = geometry.bodyOf(part);
    assert.equal(body.shape, "box");
    assert.ok(geometry.breakouts.includes(kind));
    assert.match(store.hintOf({ hand: kind, wireFrom: null }), new RegExp(`'s ${kind === "oled" ? "VCC" : model.catalogue[kind].legs[0].toUpperCase()} pin$`));
  }
  const screen = partOf(starter("small-screen").circuit, "oled1");
  const dark = walk(shapes.GadgetShape({ part: screen, screen: null }), []);
  assert.equal(dark.filter((one) => one.tag === "path").length, 0);
  assert.ok(textOf(shapes.GadgetShape({ part: screen, screen: null })).includes("SSD1306"));
  assert.ok(textOf(shapes.GadgetShape({ part: { ...screen, set: 1 }, screen: null })).includes("SH1106"));
  const lit = walk(shapes.GadgetShape({ part: screen, screen: "M0 0h128v1h-128z" }), []);
  const path = lit.find((one) => one.tag === "path");
  assert.equal(path?.props.d, "M0 0h128v1h-128z");
  const group = lit.find((one) => one.tag === "g" && typeof one.props.transform === "string" && one.props.transform.includes("scale"));
  const body = geometry.bodyOf(screen);
  assert.equal(group?.props.transform, `translate(${body.x + body.width / 2 - 52} ${body.y + 39}) scale(0.8125)`, "128 dots across the 104-wide glass, the right way up below its pins");
  assert.ok(textOf(shapes.GadgetShape({ part: { ...partOf(starter("dial-board").circuit, "dial1"), value: 0x35 }, screen: null })).includes("0x35"));
});

test("the lit dots become runs the board can draw, and nothing else", () => {
  const bits = new Uint8Array(1024);
  assert.equal(devices.screenPath(bits), "");
  bits[0] = 0b10110000;
  bits[16 * 63 + 15] = 0b00000011;
  assert.equal(devices.screenPath(bits), "M0 0h1v1h-1zM2 0h2v1h-2zM126 63h2v1h-2z");
  assert.match(devices.screenPath(new Uint8Array(1024).fill(0xff)), /^(M0 \d+h128v1h-128z){64}$/);
  assert.equal(devices.screenRows(bits)[0].slice(0, 5), "#.##.");
});

test("the controls set what each part reads, and the dial's buttons reach the Pico", () => {
  /** @type {[string, number, boolean][]} */
  const set = [];
  /** @type {DialMove[]} */
  const moves = [];
  const onSet = (/** @type {string} */ field, /** @type {number} */ value, /** @type {boolean} */ merge) => void set.push([field, value, merge]);
  const sensor = partOf(starter("weather-sensor").circuit, "bme1");
  const sliders = walk(controls.GadgetControls({ part: sensor, onSet }), []).filter((one) => one.tag === "input");
  assert.deepEqual(sliders.map((one) => one.props["aria-label"]), ["Temperature in the room", "Humidity in the room", "Air pressure"]);
  sliders[0].props.onInput({ target: { value: "-3.5" } });
  sliders[1].props.onInput({ target: { value: "80" } });
  sliders[2].props.onInput({ target: { value: "12" } });
  assert.deepEqual(set, [["value", -3.5, true], ["set", 0.8, true], ["count", 12, true]]);
  assert.match(textOf(controls.GadgetControls({ part: sensor, onSet })), /21 °C.*45 %.*1013 hPa/);
  assert.match(textOf(controls.GadgetControls({ part: partOf(starter("light-meter").circuit, "veml1"), onSet })), /177 lux/);
  const screen = partOf(starter("small-screen").circuit, "oled1");
  const chips = walk(controls.GadgetControls({ part: screen, onSet }), []).filter((one) => one.tag === "button");
  assert.deepEqual(chips.map((one) => [textOf(one.props.children), one.props["aria-pressed"]]), [["VCC GND SCL SDA", "true"], ["GND VCC SCL SDA", "false"], ["SSD1306", "true"], ["SH1106", "false"]]);
  chips[3].props.onClick();
  assert.deepEqual(set[3], ["set", 1, false]);
  assert.equal(walk(controls.GadgetControls({ part: screen, onSet }), []).filter((one) => one.tag === "svg").length, 0, "no picture while building");
  const shown = walk(controls.GadgetControls({ part: screen, onSet, run: { screen: "M1 1h2v1h-2z", onDial() {} } }), []);
  assert.equal(shown.find((one) => one.tag === "svg")?.props.viewBox, "0 0 128 64");
  assert.equal(shown.find((one) => one.tag === "path")?.props.d, "M1 1h2v1h-2z");
  const dial = partOf(starter("dial-board").circuit, "dial1");
  const building = walk(controls.GadgetControls({ part: dial, onSet }), []).filter((one) => one.tag === "button");
  assert.deepEqual(building.map((one) => textOf(one.props.children)), ["0x30", "0x31", "0x32", "0x33", "0x34", "0x35", "0x36", "0x37"]);
  building[3].props.onClick();
  assert.deepEqual(set[4], ["value", 0x33, false]);
  const live = walk(controls.GadgetControls({ part: dial, onSet, run: { screen: null, onDial: (/** @type {DialMove} */ move) => void moves.push(move) } }), []).filter((one) => one.tag === "button");
  assert.deepEqual(live.slice(0, 5).map((one) => textOf(one.props.children)), ["Turn left", "Turn right", "Click", "Double click", "Hold down"]);
  for (const button of live.slice(0, 4)) button.props.onClick();
  live[4].props.onPointerDown();
  live[4].props.onPointerUp();
  assert.deepEqual(moves, [{ id: "dial1", turn: -1 }, { id: "dial1", turn: 1 }, { id: "dial1", press: "click" }, { id: "dial1", press: "double" }, { id: "dial1", press: "hold" }, { id: "dial1", press: "release" }]);
});

test("the parts have their words everywhere a part is named, drawn as a symbol or matched to the drawer", () => {
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const circuit = starter(starterOf[kind]).circuit;
    const part = partOf(circuit, partIn[kind]);
    for (const table of [words.shortNames, words.labelNames, words.plainNames]) assert.equal(typeof table[kind], "string");
    assert.match(words.legSaid(part, 0), /^pin [A-Z0-9]+$/);
    assert.equal(words.needWords(kind, part), words.plainNames[kind]);
    assert.equal(typeof cards.howWords(part, false), "string");
    const symbol = symbols.symbolFor(kind, { at: [0, 0] });
    assert.equal(symbol.symbol, kind);
    for (const leg of ["scl", "sda", "gnd"]) assert.ok(symbol.pins[leg], `${kind}'s symbol has ${leg}`);
    const drawn = schematic.layoutSchematic(circuit);
    assert.ok(JSON.stringify(drawn).includes(symbols.breakoutChips[kind].name), `${kind} is named on the diagram`);
    assert.ok(scene.sceneOf(circuit).some((/** @type {{ part: string }} */ solid) => solid.part === part.id), `${kind} is in the 3D view`);
    const frame = running.createRunner(circuit).tick(1 / 60);
    const reading = running.plainReading(circuit, frame, part.id);
    assert.match(reading.title, new RegExp(` ${part.id}$`));
    assert.match(reading.lines[0], /^This (sensor|light sensor|screen|dial) has 3\.3 V and /);
  }
  assert.equal(words.valueWords("bme", 21.5), "21.5 °C");
  assert.equal(words.valueWords("dial", 0x31), "0x31");
  assert.deepEqual([smallScreen("vcc"), smallScreen("gnd")].map((circuit) => gadgets.gadgetSummary(partOf(circuit, "oled1"))), ["VCC first", "GND first"]);
  assert.match(words.partSaid(partOf(starter("weather-sensor").circuit, "bme1")), /^BME280 sensor bme1 21 °C with 6 pins from a30 to a35$/);
  /** @type {[string, string, string][]} */
  const drawer = [
    ["bme", "BME280 sensor", "sure"],
    ["veml", "Adafruit VEML7700", "sure"],
    ["oled", "0.96 inch OLED", "sure"],
    ["oled", "SH1106 screen", "sure"],
    ["dial", "Rotary encoder board with Qwiic", "sure"],
    ["dial", "rotary encoder", "guess"],
  ];
  for (const [kind, name, how] of drawer) {
    const circuit = starter(starterOf[/** @type {keyof typeof starterOf} */ (kind)]).circuit;
    const marked = owned.marked(circuit, [{ id: "a1", name, count: 1, place: null }]);
    const mine = marked.find((/** @type {{ need: { kind: string } }} */ one) => one.need.kind === kind);
    assert.equal(mine?.match.how, how, `"${name}" in the drawer is a ${how} match for ${kind}`);
  }
});

test("the four starters: named in the notes, plain words, no comments in their code, and the API keeps the same file", () => {
  const ids = starters.map((one) => one.id);
  for (const kind of /** @type {(keyof typeof starterOf)[]} */ (kinds)) {
    const one = starter(starterOf[kind]);
    assert.ok(ids.indexOf(one.id) > ids.indexOf("night-light") && ids.indexOf(one.id) < ids.indexOf("room-board"), `${one.id} sits with the Pico starters, before the sensor boards`);
    assert.ok(notes.includes(`${one.name}:`), `docs/circuits.md describes "${one.name}"`);
    assert.equal(one.circuit.board, "full");
    assert.ok(one.circuit.code.length > 200 && one.circuit.code.length <= 12000);
    assert.equal(one.circuit.code.includes("#"), false, `${one.id}'s code has no comments`);
    assert.ok(one.about.length <= 160 && !one.about.includes("!"));
    assert.deepEqual(one.circuit.wires.slice(0, 2).map((wire) => wire.colour), ["red", "black"]);
  }
  const hub = readFileSync(new URL("./src/circuits/gadget-starters.ts", import.meta.url));
  const api = readFileSync(new URL("../api/src/modules/circuits/gadget-starters.ts", import.meta.url));
  assert.ok(hub.equals(api), "hub/src/circuits/gadget-starters.ts and api/src/modules/circuits/gadget-starters.ts differ: copy the hub's over the API's");
  for (const source of ["bst-bme280-ds002", "84286/veml7700", "SSD1306.pdf", "SH1106.pdf", "attiny_firmware.ino"]) assert.ok(notes.includes(source), `docs/circuits.md names its source for ${source}`);
});

test("a screen or a dial that misses a transfer says so to the program the way a loose wire does, and answers again after", () => {
  const run = bench(starter("dial-board").circuit, `${i2cHead}
def ask():
    try:
        i2c.writeto(0x30, b"\\x00")
        return list(i2c.readfrom(0x30, 5))
    except OSError as problem:
        return problem.errno
print("fine", ask())
input()
print("missed", ask(), ask(), ask())
input()
print("lost", ask(), ask())
`);
  run.go(0.3);
  assert.match(run.state.text, /fine \[0, 0, 0, 0, 0\]/);
  run.pico.missTransfers("dial1", 2);
  run.pico.send("go\n");
  run.go(0.3);
  assert.match(run.state.text, /missed 5 5 \[0, 0, 0, 0, 0\]/);
  run.dial({ id: "dial1", press: "click" });
  run.pico.missTransfers("nothing", 5);
  run.pico.missTransfers("dial1", -1);
  run.pico.send("go\n");
  run.go(0.3);
  assert.match(run.state.text, /lost \[0, 0, 0, 0, 1\] \[0, 0, 0, 0, 0\]/, "a name it hasn't got and a silly count change nothing");
  assert.equal(run.state.error, null);
});

test("a transfer the small screen misses never stops its starter's program: it draws again, says so if the screen stays away, and sets it up afresh when it's back", () => {
  const run = bench(starter("small-screen").circuit);
  run.go(1);
  run.pico.missTransfers("oled1", 2);
  run.go(1);
  assert.doesNotMatch(run.state.text, /missed/, "two misses cost nothing");
  run.pico.missTransfers("oled1", 1000);
  run.go(1.5);
  assert.match(run.state.text, /the screen missed that: check its four wires/);
  run.pico.missTransfers("oled1", 0);
  run.state.text = "";
  run.go(1.5);
  assert.doesNotMatch(run.state.text, /missed/);
  assert.match(run.state.text, /drew \d+/);
  assert.equal(run.state.error, null, run.state.text);
  assert.match(starter("small-screen").circuit.code ?? "", /freq=100000/);
});

test("a part's answer can come back wrong instead of not at all: as many reads as asked, from the byte asked, and it has said what it had to say", () => {
  const run = bench(starter("dial-board").circuit, `${i2cHead}
def ask():
    i2c.writeto(0x30, b"\\x00")
    return list(i2c.readfrom(0x30, 5))
print("fine", ask())
input()
print("wrong", ask(), ask(), ask())
input()
print("half", ask(), ask())
input()
print("still", ask())
`);
  run.go(0.3);
  run.dial({ id: "dial1", turn: 7 });
  run.pico.spoilReads("dial1", 2, 255);
  run.pico.send("go\n");
  run.go(0.3);
  assert.match(run.state.text, /wrong \[255, 255, 255, 255, 255\] \[255, 255, 255, 255, 255\] \[7, 0, 0, 0, 0\]/, "the turn's own word went with the first");
  run.dial({ id: "dial1", press: "click" });
  run.pico.spoilReads("dial1", 1, 3, 4);
  run.pico.send("go\n");
  run.go(0.3);
  assert.match(run.state.text, /half \[7, 0, 0, 0, 3\] \[7, 0, 0, 0, 0\]/);
  run.pico.spoilReads("nothing", 5, 255);
  run.pico.spoilReads("dial1", 1, 256);
  run.pico.spoilReads("dial1", -1, 255);
  run.pico.send("go\n");
  run.go(0.3);
  assert.match(run.state.text, /still \[7, 0, 0, 0, 0\]/, "a name it hasn't got, a byte too big and a silly count change nothing");
  assert.equal(run.state.error, null);
});

test("the weather starter reads a BME280 whose two signed humidity numbers are below zero, the same as the room box's own driver", () => {
  const starting = starter("weather-sensor").circuit.code ?? "";
  const theirs = starting.slice(starting.indexOf("class BME280:"), starting.indexOf("sensor = BME280(")).replace("class BME280:", "class Starter:");
  const ours = readFileSync(new URL("./circuits/boards/bme280.py", import.meta.url), "utf8");
  assert.ok(theirs.includes("def read(self):"));
  const run = bench(starter("weather-sensor").circuit, `${ours}
${theirs}
trim = ${JSON.stringify({ ...devices.bmeFacts.trim, h4: -120, h5: -300 })}
class Bus:
    def __init__(self):
        self.regs = bytearray(256)
        self.regs[0xD0] = 0x60
        struct.pack_into("<Hhh", self.regs, 0x88, trim["t1"], trim["t2"], trim["t3"])
        struct.pack_into("<Hhhhhhhhh", self.regs, 0x8E, *[trim["p%d" % n] for n in range(1, 10)])
        self.regs[0xA1] = trim["h1"]
        struct.pack_into("<h", self.regs, 0xE1, trim["h2"])
        self.regs[0xE3] = trim["h3"]
        self.regs[0xE4] = (trim["h4"] >> 4) & 255
        self.regs[0xE5] = (trim["h4"] & 15) | ((trim["h5"] & 15) << 4)
        self.regs[0xE6] = (trim["h5"] >> 4) & 255
        struct.pack_into("<b", self.regs, 0xE7, trim["h6"])
        self.regs[0xF7:0xFF] = bytes((0x65, 0x5A, 0xC0, 0x7E, 0xED, 0x00, 0x05, 0x00))
    def readfrom_mem(self, address, at, count):
        return bytes(self.regs[at:at + count])
    def writeto_mem(self, address, at, data):
        pass
bus = Bus()
a = Starter(bus, 0x77).read()
b = BME280(bus, 0x77).read()
print("both", all(abs(x - y) < 0.06 for x, y in zip(a, b)), 1 < b[1] < 99, a, b)
`);
  run.go(0.6);
  assert.equal(run.state.error, null, run.state.text);
  assert.match(run.state.text, /both True True/);
});
