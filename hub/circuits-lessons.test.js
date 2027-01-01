// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { readyPico } from "./circuits-kept-pico.js";

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/pico/", import.meta.url);

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const engine = await bundled("./src/circuits/pico-engine.ts");
const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
const course = await bundled("./src/circuits/lessons.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const boards = await bundled("./src/circuits/board-files.ts");
const kit = await bundled("./src/circuits/kit.ts");
const { starters } = await bundled("./src/circuits/starters.ts");
/** @param {string} id */
const starterCode = (id) => starters.find((/** @type {any} */ one) => one.id === id).circuit.code;
const bootrom = readFileSync(new URL("bootrom-b1.bin", folder));
const firmware = readFileSync(new URL("micropython-rp2-pico-v1.29.0.bin", folder));
const notes = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");
const built = JSON.parse(readFileSync(new URL("../api/src/modules/guides/lesson-circuits.json", import.meta.url), "utf8"));

const boardsFile = new URL("./src/circuits/lesson-boards.json", import.meta.url);
const stepsFile = new URL("../api/src/modules/guides/lesson-steps.json", import.meta.url);
/** @type {Record<string, any[]>} */
const boardsAt = {};
const showsFile = new URL("./src/circuits/lesson-shows.json", import.meta.url);
const shownVerbs = ["play", "edit", "code", "press", "tap", "mend", "dial", "hub", "ask", "mode", "motion", "go"];
/** @type {Record<string, any[][]>} */
const showsAt = {};

/** @param {any} circuit */
function wiring(circuit) {
  const parent = new Map();
  /** @param {string} one */
  const find = (one) => {
    let at = one;
    while (parent.has(at) && parent.get(at) !== at) at = parent.get(at);
    return at;
  };
  for (const wire of circuit.wires) {
    const from = find(model.stripOf(wire.from));
    const to = find(model.stripOf(wire.to));
    if (from !== to) parent.set(from, to);
  }
  /** @param {string} hole */
  const net = (hole) => find(model.stripOf(hole));
  const pico = circuit.parts.find((/** @type {any} */ part) => part.kind === "pico");
  const gpioAt = new Map();
  if (pico !== undefined) for (const pin of model.picoPins) if (pin.gpio !== null) gpioAt.set(net(pico.at[pin.pin - 1]), pin.gpio);
  const strips = circuit.parts.filter((/** @type {any} */ part) => part.kind === "strip").map((/** @type {any} */ part) => ({ id: part.id, gpio: gpioAt.get(net(part.at[1])) ?? null }));
  const sensor = circuit.parts.find((/** @type {any} */ part) => part.kind === "imu");
  const imu = sensor === undefined ? null : { scl: gpioAt.get(net(sensor.at[2])) ?? null, sda: gpioAt.get(net(sensor.at[3])) ?? null };
  return { strips, imu };
}

/**
 * @param {any} lesson
 * @param {{ drift?: boolean }} [extra]
 */
function bench(lesson, extra = {}) {
  let circuit = lesson.start;
  const runner = running.createRunner(circuit);
  /** @type {any[]} */
  const fromPico = [];
  const hasPico = circuit.parts.some((/** @type {any} */ part) => part.kind === "pico");
  const pico = hasPico ? readyPico(engine, { bootrom, firmware, emit: (/** @type {any} */ event) => fromPico.push(event), reportEvery: 16 }) : null;
  const pins = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  /** @type {{ events: any[], text: string, part: string, wand: any[], strips: any[], error: any, picoRunning: boolean, frame: any, last: any, running: boolean, time: number, reached: number }} */
  const state = { events: [], text: "", part: "", wand: [], strips: [], error: null, picoRunning: false, frame: null, last: null, running: false, time: 0, reached: 0 };
  let taken = 0;
  let wires = wiring(circuit);
  let sensed = loop.wiringOf(circuit);
  let sensorsSent = "";
  function plugSensors() {
    if (pico === null) return;
    const awake = sensed.sensors.filter((/** @type {any} */ one) => {
      const power = state.frame === null ? undefined : state.frame.parts.find((/** @type {any} */ part) => part.id === one.part);
      return power !== undefined && Math.abs(power.volts) >= 2.3;
    });
    const gadgets = (sensed.gadgets ?? []).filter((/** @type {any} */ one) => {
      const power = state.frame === null ? undefined : state.frame.parts.find((/** @type {any} */ part) => part.id === one.id);
      return power === undefined || power.volts >= 2.3;
    });
    const key = JSON.stringify([awake, sensed.air, gadgets]);
    if (key === sensorsSent) return;
    sensorsSent = key;
    pico.setSensors(awake.map((/** @type {any} */ one) => ({ kind: one.kind, sda: one.sda, scl: one.scl, high: one.high })));
    pico.setAir(sensed.air);
    pico.setGadgets(gadgets);
  }
  let gadgetsSent = "";
  function plugGadgets() {
    if (pico === null) return;
    const awake = (sensed.gadgets ?? []).filter((/** @type {any} */ one) => {
      const power = state.frame === null ? undefined : state.frame.parts.find((/** @type {any} */ part) => part.id === one.id);
      return power === undefined || power.volts >= 2.3;
    });
    const key = JSON.stringify(awake);
    if (key === gadgetsSent) return;
    gadgetsSent = key;
    pico.setGadgets(awake);
  }
  let kitSent = JSON.stringify(kit.kitSettingOf(undefined, null));
  function plugKit() {
    if (pico === null) return;
    const setting = kit.kitSettingOf(sensed.kit, state.frame);
    const key = JSON.stringify(setting);
    if (key === kitSent) return;
    kitSent = key;
    pico.setKit(setting);
  }
  /** @param {number} gpio */
  const onKeypad = (gpio) => (sensed.kit?.keypads ?? []).some((/** @type {any} */ one) => one.lines.includes(gpio));
  if (pico !== null) {
    fromPico.length = 0;
  }
  function plug() {
    wires = wiring(circuit);
    sensed = loop.wiringOf(circuit);
    plugSensors();
    plugGadgets();
    plugKit();
    if (pico === null) return;
    pico.setStrips(wires.strips.filter((/** @type {any} */ strip) => strip.gpio !== null).map((/** @type {any} */ strip) => strip.gpio));
    pico.setImu(wires.imu !== null && wires.imu.sda !== null && wires.imu.scl !== null ? { sda: wires.imu.sda, scl: wires.imu.scl, drift: extra.drift ?? false, seed: 7 } : null);
  }
  plug();
  /**
   * @param {string} kind
   * @param {string} [part]
   * @param {string} [detail]
   */
  function note(kind, part, detail) {
    state.events.push({ kind, ...(part === undefined ? {} : { part }), ...(detail === undefined ? {} : { detail }), at: state.time });
  }
  function drain() {
    for (; taken < fromPico.length; taken += 1) {
      const event = fromPico[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) pins[pin.gpio] = pin;
        runner.setPins(pins);
        state.text = (state.text + event.text).slice(-course.textKeep);
        const lines = (state.part + event.text).split("\r\n");
        state.part = lines.pop() ?? "";
        for (const line of lines) {
          const signal = course.parseWandLine(line);
          if (signal !== null) state.wand.push(signal);
        }
        state.wand = state.wand.slice(-course.wandKeep);
        for (const strip of event.strips) {
          const index = state.strips.findIndex((one) => one.gpio === strip.gpio);
          if (index >= 0) state.strips[index] = strip;
          else state.strips.push(strip);
          for (const wired of wires.strips) if (wired.gpio === strip.gpio) runner.setStrip(wired.id, strip.pixels);
        }
      } else if (event.type === "kit") {
        runner.setKit(event.kit);
      } else if (event.type === "ended") {
        state.picoRunning = false;
        if (event.error !== null) {
          state.error = { line: event.error.line, message: event.error.message };
          note("error", undefined, event.error.message);
        } else {
          note("stopped");
        }
      } else if (event.type === "state" && event.state === "running") {
        state.picoRunning = true;
      }
    }
  }
  function seen() {
    return { circuit, frame: state.frame, running: state.running, events: state.events, pico: pico === null ? null : { running: state.picoRunning, pins, text: state.text, strips: state.strips, error: state.error, wand: state.wand } };
  }
  function look() {
    const next = course.stepNow(lesson, seen(), state.reached);
    if (next !== state.reached) {
      state.reached = next;
      state.events = [];
    }
  }
  const api = {
    state,
    seen,
    get circuit() {
      return circuit;
    },
    play() {
      if (pico !== null && state.picoRunning) {
        pico.stop();
        for (let turn = 0; turn < 200 && state.picoRunning; turn += 1) {
          pico.advance(0.005);
          drain();
        }
      }
      runner.reset();
      state.running = true;
      state.time = 0;
      state.last = null;
      note("ran");
      if (pico !== null && circuit.code.trim() !== "") {
        state.text = "";
        state.part = "";
        state.wand = [];
        state.error = null;
        state.strips = [];
        for (const wired of wires.strips) runner.setStrip(wired.id, null);
        pico.setFiles(boards.boardFilesFor(circuit.code));
        pico.run(circuit.code);
      }
      api.go(0.05);
    },
    /** @param {any[]} ops */
    edit(ops) {
      const made = model.applyOps(circuit, ops);
      if ("problem" in made) throw new Error(made.problem);
      circuit = made.circuit;
      runner.setCircuit(circuit);
      plug();
    },
    /** @param {string} code */
    code(code) {
      api.edit([{ op: "code", code }]);
      api.play();
    },
    /**
     * @param {string} id
     * @param {boolean} down
     */
    press(id, down) {
      runner.press(id, down);
      note(down ? "pressed" : "released", id);
    },
    /**
     * @param {string} id
     * @param {number} [held]
     * @param {number} [after]
     */
    tap(id, held = 0.3, after = 0.3) {
      api.press(id, true);
      api.go(held);
      api.press(id, false);
      api.go(after);
    },
    /** @param {string} id */
    mend(id) {
      runner.mend(id);
    },
    /** @param {any} move */
    dial(move) {
      pico.moveDial(move);
    },
    /** @param {number} reply */
    hub(reply) {
      pico.setHubReply(reply);
    },
    /** @param {number} ask */
    ask(ask) {
      pico.askBoard(ask);
      api.go(0.5);
    },
    /** @param {string} name */
    mode(name) {
      api.line(course.modeLine(name));
      note("wall", undefined, `mode ${name}`);
    },
    /** @param {string} text */
    line(text) {
      assert.equal(pico.send(text), true);
    },
    /** @param {Record<string, number>} motion */
    motion(motion) {
      pico.setMotion({ ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0, ...motion });
    },
    /** @param {number} seconds */
    go(seconds) {
      const step = 1 / 60;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        if (pico !== null) {
          pico.advance(step);
          drain();
        }
        const frame = runner.tick(step);
        state.time = frame.time;
        for (const event of course.eventsBetween(state.last, frame)) state.events.push(event);
        state.last = frame;
        state.frame = frame;
        if (pico !== null) {
          for (const pin of frame.pins) {
            if (wires.imu !== null && (pin.gpio === wires.imu.sda || pin.gpio === wires.imu.scl)) continue;
            if (sensed.sensors.some((/** @type {any} */ one) => pin.gpio === one.sda || pin.gpio === one.scl)) continue;
            if ((sensed.gadgets ?? []).some((/** @type {any} */ one) => pin.gpio === one.sda || pin.gpio === one.scl)) continue;
            if (onKeypad(pin.gpio)) continue;
            pico.setInput(pin.gpio, pin.mode === "in" ? (pin.level >= 0.5 ? 1 : 0) : null);
            if (pin.gpio >= 26 && pin.gpio <= 28) pico.setAdc(pin.gpio - 26, Math.max(0, pin.volts));
          }
        }
        plugSensors();
        plugGadgets();
        plugKit();
        look();
      }
    },
  };
  return api;
}

/**
 * @param {ReturnType<typeof bench>} r
 * @param {any[]} told
 * @returns {ReturnType<typeof bench>}
 */
function telling(r, told) {
  return new Proxy(r, {
    get(from, name) {
      const value = /** @type {any} */ (from)[name];
      if (typeof value !== "function" || name === "seen") return value;
      return (/** @type {any[]} */ ...given) => {
        assert.ok(shownVerbs.includes(String(name)), `the wall can't do ${String(name)}`);
        told.push([name, ...structuredClone(given)]);
        return value(...given);
      };
    },
  });
}

const sin = (/** @type {number} */ angle) => Math.sin((angle * Math.PI) / 180);
const cos = (/** @type {number} */ angle) => Math.cos((angle * Math.PI) / 180);

const pullUp = (/** @type {string} */ pin) => `from machine import Pin
import time

key = Pin(15, ${pin})

while True:
    print("key", key.value())
    time.sleep_ms(100)
`;

const counted = `from machine import Pin
import time

key = Pin(15, Pin.IN, Pin.PULL_UP)
presses = 0
last = 1
changed = time.ticks_ms()

while True:
    now = key.value()
    if now != last and time.ticks_diff(time.ticks_ms(), changed) > 20:
        last = now
        changed = time.ticks_ms()
        if now == 0:
            presses += 1
            print("presses", presses)
    time.sleep_ms(2)
`;

const held = `from machine import Pin
import time

key = Pin(16, Pin.IN, Pin.PULL_UP)
red = Pin(15, Pin.OUT)

while True:
    red.value(not key.value())
    time.sleep_ms(10)
`;

const dimmed = (/** @type {number} */ duty) => `from machine import Pin, PWM
import time

red = PWM(Pin(15), freq=1000, duty_u16=${duty})

while True:
    time.sleep_ms(100)
`;

const both = `from machine import Pin
import time

key = Pin(16, Pin.IN, Pin.PULL_UP)
red = Pin(15, Pin.OUT)
yellow = Pin(14, Pin.OUT)
last = time.ticks_ms()

while True:
    now = time.ticks_ms()
    if time.ticks_diff(now, last) >= 500:
        last = now
        red.toggle()
    yellow.value(not key.value())
    time.sleep_ms(10)
`;

const awake = (/** @type {boolean} */ withHold) => `from machine import Pin
import time

a = Pin(16, Pin.IN, Pin.PULL_UP)
b = Pin(17, Pin.IN, Pin.PULL_UP)
red = Pin(15, Pin.OUT)
yellow = Pin(14, Pin.OUT)
was = 1
down_at = None
lit_at = None

while True:
    now = time.ticks_ms()
    level = a.value()
    if level != was:
        was = level
        if level == 0:
            red.toggle()
            down_at = now
        else:
            down_at = None
    if ${withHold ? "True" : "False"} and down_at is not None and time.ticks_diff(now, down_at) >= 1000:
        red.off()
        yellow.off()
        lit_at = None
        down_at = None
    if b.value() == 0 and lit_at is None:
        yellow.on()
        lit_at = now
    if lit_at is not None and time.ticks_diff(now, lit_at) >= 2000:
        yellow.off()
        lit_at = None
    time.sleep_ms(10)
`;

const threeColours = `from machine import Pin
import neopixel, time

np = neopixel.NeoPixel(Pin(0), 8)
np[0] = (40, 0, 0)
np[1] = (0, 40, 0)
np[2] = (0, 0, 40)
np.write()

while True:
    time.sleep_ms(100)
`;

const chase = `from machine import Pin
import neopixel, time

np = neopixel.NeoPixel(Pin(0), 8)
i = 0

while True:
    np[i] = (0, 0, 0)
    i = (i + 1) % 8
    np[i] = (0, 30, 40)
    np.write()
    time.sleep_ms(100)
`;

const heardLine = `def heard(line):
    words = line.split()
    if len(words) == 2 and words[0] == "mode" and words[1] in LOOKS:
        return words[1]
    return None
`;

const lightsWith = (/** @type {{ bedtime?: string, away?: string, chase?: boolean }} */ change) => {
  const start = course.lessonById("lights").start.code;
  let code = start.replace("def heard(line):\n    return None\n", heardLine);
  if (change.bedtime !== undefined) code = code.replace('"bedtime": (255, 180, 100)', `"bedtime": ${change.bedtime}`);
  if (change.away !== undefined) code = code.replace('"away": (255, 180, 100)', `"away": ${change.away}`);
  if (change.chase === true) {
    code = code.replace('mode = "normal"\n', 'mode = "normal"\nhead = 0\ndrawn = time.ticks_ms()\n');
    code = code.replace("    time.sleep_ms(5)\n", `    if mode == "gaming" and time.ticks_diff(time.ticks_ms(), drawn) >= 50:
        drawn = time.ticks_ms()
        for i in range(COUNT):
            np[i] = (60, 15, 0) if (i - head) % COUNT < 6 else (0, 0, 0)
        np.write()
        head = (head + 1) % COUNT
    time.sleep_ms(5)
`);
  }
  assert.notEqual(code, start);
  return code;
};

const gloveHead = `from machine import Pin, I2C
import struct, time, math

bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=400000)
ADDR = 0x68
print("found", bus.scan())
bus.writeto_mem(ADDR, 0x6B, b"\\x00")

def read():
    raw = struct.unpack(">7h", bus.readfrom_mem(ADDR, 0x3B, 14))
    return raw[0] / 16384, raw[1] / 16384, raw[2] / 16384, raw[4] / 131, raw[5] / 131, raw[6] / 131

`;

const gloveTilt = `${gloveHead}while True:
    ax, ay, az, gx, gy, gz = read()
    print("acc", ax, ay, az)
    print("tilt", math.degrees(math.atan2(ay, az)), math.degrees(math.atan2(ax, az)))
    time.sleep_ms(100)
`;

const gloveSmooth = `${gloveHead}pitch = 0.0
roll = 0.0
last = time.ticks_ms()
while True:
    now = time.ticks_ms()
    dt = time.ticks_diff(now, last) / 1000
    last = now
    ax, ay, az, gx, gy, gz = read()
    tp = math.degrees(math.atan2(ay, az))
    tr = math.degrees(math.atan2(ax, az))
    pitch = 0.98 * (pitch + gx * dt) + 0.02 * tp
    roll = 0.98 * (roll - gy * dt) + 0.02 * tr
    print("tilt", tp, tr)
    print("aim", pitch, roll)
    time.sleep_ms(20)
`;

/** @type {Record<string, { extra?: { drift?: boolean }, steps: ((r: ReturnType<typeof bench>) => void)[] }>} */
const solutions = {
  loop: {
    steps: [
      (r) => {
        r.play();
        r.go(0.3);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "connect", from: "a12", to: "tn12" }]);
        r.go(0.3);
      },
      (r) => {
        r.mend("led1");
        r.go(0.1);
        assert.equal(r.state.reached, 1);
        r.edit([{ op: "disconnect", id: "w1" }, { op: "add", kind: "resistor", at: ["tp8", "a8"], value: 470 }]);
        r.mend("led1");
        r.go(0.3);
      },
      (r) => {
        r.edit([{ op: "set", id: "r1", value: 100 }]);
        r.go(4);
      },
      (r) => {
        r.mend("led1");
        r.go(0.2);
        r.edit([{ op: "set", id: "r1", value: 10000 }]);
        r.mend();
        r.go(0.3);
        assert.equal(r.state.reached, 3);
        r.edit([{ op: "set", id: "r1", value: 3300 }]);
        r.go(0.3);
      },
    ],
  },
  ohm: {
    steps: [
      (r) => {
        r.play();
        r.go(0.3);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "set", id: "r1", value: 1500 }]);
        r.go(0.2);
      },
      (r) => {
        r.edit([{ op: "set", id: "bat1", value: 3 }]);
        r.go(0.2);
      },
      (r) => {
        r.edit([{ op: "set", id: "r1", value: 110 }]);
        r.go(0.2);
      },
      (r) => {
        r.edit([{ op: "set", id: "led1", colour: "blue" }]);
        r.go(0.2);
      },
      (r) => {
        r.edit([{ op: "set", id: "bat1", value: 9 }, { op: "set", id: "r1", value: 390 }]);
        r.go(0.3);
      },
    ],
  },
  breadboard: {
    steps: [
      (r) => {
        r.play();
        r.go(0.3);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "move", id: "led1", at: ["b10", "b14"] }]);
        r.go(0.2);
      },
      (r) => {
        r.go(0.2);
        assert.equal(r.state.reached, 1);
        r.edit([{ op: "move", id: "led2", at: ["g20", "g24"] }]);
        r.go(0.2);
      },
      (r) => {
        r.edit([{ op: "connect", from: "tp28", to: "bp28" }]);
        r.go(0.2);
        assert.equal(r.state.reached, 2);
        r.edit([{ op: "connect", from: "tn29", to: "bn29" }]);
        r.go(0.2);
      },
      (r) => {
        r.edit([{ op: "connect", from: "tp25", to: "tn25" }]);
        r.go(0.2);
      },
      (r) => {
        r.edit([{ op: "disconnect", id: r.circuit.wires[r.circuit.wires.length - 1].id }]);
        r.go(0.3);
      },
    ],
  },
  "pull-up": {
    steps: [
      (r) => {
        r.play();
        r.go(0.5);
        assert.equal(r.state.reached, 0);
        r.tap("btn1");
        r.go(0.3);
      },
      (r) => {
        r.code(pullUp("Pin.IN, Pin.PULL_UP"));
        r.go(0.4);
        r.tap("btn1");
      },
      (r) => {
        r.code(pullUp("Pin.IN"));
        r.go(0.3);
        r.tap("btn1");
        assert.equal(r.state.reached, 2);
        r.edit([{ op: "add", kind: "resistor", at: ["b20", "b26"], value: 10000 }, { op: "connect", from: "a26", to: "j5" }]);
        r.play();
        r.go(0.4);
        r.tap("btn1");
      },
    ],
  },
  capacitor: {
    steps: [
      (r) => {
        r.play();
        r.go(1.3);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "set", id: "r1", value: 10000 }]);
        r.play();
        r.go(1.2);
      },
      (r) => {
        for (let turn = 0; turn < 3; turn += 1) r.tap("btn1", 0.2, 0.2);
        assert.equal(r.state.reached, 1);
        r.code(counted);
        for (let turn = 0; turn < 3; turn += 1) r.tap("btn1", 0.2, 0.2);
      },
      (r) => {
        r.tap("btn1", 0.2, 0.3);
        assert.equal(r.state.reached, 2);
        r.edit([{ op: "add", kind: "capacitor", at: ["b20", "b18"], value: 1e-7 }]);
        r.tap("btn1", 0.2, 0.3);
      },
    ],
  },
  transistor: {
    steps: [
      (r) => {
        r.play();
        r.go(0.5);
      },
      (r) => {
        r.edit([{ op: "move", id: "bz1", at: ["d30", "d28"] }]);
        r.go(2.2);
        assert.equal(r.state.reached, 1);
        r.edit([{ op: "add", kind: "resistor", at: ["b20", "c27"], value: 1000 }]);
        r.go(2.2);
      },
      (r) => {
        r.edit([{ op: "remove", id: "bz1" }, { op: "add", kind: "motor", at: ["e30", "e28"] }]);
        r.go(2.2);
        assert.equal(r.state.reached, 2);
        r.edit([{ op: "add", kind: "diode", at: ["c28", "c30"] }]);
        r.go(2.2);
      },
    ],
  },
  pico: {
    steps: [
      (r) => {
        r.play();
        r.go(2.2);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "move", id: "led1", at: ["c24", "c28"] }]);
        r.go(2.2);
      },
      (r) => {
        r.go(0.5);
        assert.equal(r.state.reached, 1);
        r.code(dimmed(65535));
        r.go(0.5);
        assert.equal(r.state.reached, 1);
        r.code(dimmed(32768));
        r.go(0.5);
      },
      (r) => {
        r.tap("btn1");
        r.tap("btn1");
        assert.equal(r.state.reached, 2);
        r.code(held);
        r.go(0.3);
        r.tap("btn1");
        r.tap("btn1");
      },
      (r) => {
        r.go(1);
        assert.equal(r.state.reached, 3);
        r.code(both);
        r.go(0.3);
        r.tap("btn1", 0.4, 0.4);
        r.tap("btn1", 0.4, 0.6);
      },
    ],
  },
  "no-blocking": {
    steps: [
      (r) => {
        r.play();
        r.go(0.3);
        r.tap("btn2", 0.2, 0.3);
        r.tap("btn1", 0.2, 0.4);
      },
      (r) => {
        r.go(2);
        assert.equal(r.state.reached, 1);
        r.code(awake(false));
        r.go(0.2);
        r.tap("btn2", 0.2, 0.3);
        r.tap("btn1", 0.2, 2);
      },
      (r) => {
        r.press("btn1", true);
        r.go(1.6);
        r.press("btn1", false);
        r.go(0.2);
        assert.equal(r.state.reached, 2);
        r.code(awake(true));
        r.go(0.2);
        if (r.seen().frame.parts.find((/** @type {any} */ part) => part.id === "led1").state === "lit") r.tap("btn1", 0.2, 0.2);
        r.press("btn1", true);
        r.go(1.4);
        r.press("btn1", false);
        r.go(0.2);
      },
    ],
  },
  strip: {
    steps: [
      (r) => {
        r.play();
        r.go(0.4);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "move", id: "px1", at: ["j1", "a1", "a3"] }]);
        r.play();
        r.go(0.4);
      },
      (r) => {
        r.code(threeColours);
        r.go(0.4);
      },
      (r) => {
        r.code(chase);
        r.go(1.6);
      },
    ],
  },
  power: {
    steps: [
      (r) => {
        r.play();
        r.go(0.5);
      },
      (r) => {
        r.code(r.circuit.code.replace("LEVEL = 255", "LEVEL = 60"));
        r.go(0.5);
        assert.equal(r.state.reached, 1);
        r.code(r.circuit.code.replace("LEVEL = 60", "LEVEL = 50"));
        r.go(0.5);
      },
      (r) => {
        r.edit([{ op: "move", id: "px1", at: ["tp29", "a1", "a3"] }]);
        r.code(r.circuit.code.replace("LEVEL = 50", "LEVEL = 255"));
        r.go(0.5);
        assert.equal(r.state.reached, 2);
        r.edit([{ op: "set", id: "usb1", value: 2 }]);
        r.go(0.5);
      },
      (r) => {
        r.edit([{ op: "set", id: "px1", count: 60 }, { op: "set", id: "usb1", value: 3 }]);
        r.code(r.circuit.code.replace("COUNT = 30", "COUNT = 60"));
        r.go(0.5);
        assert.equal(r.state.reached, 3);
        r.code(r.circuit.code.replace("LEVEL = 255", "LEVEL = 200"));
        r.go(0.5);
        assert.equal(r.state.reached, 3);
        r.code(r.circuit.code.replace("LEVEL = 200", "LEVEL = 165"));
        r.go(0.5);
      },
    ],
  },
  pad: {
    steps: [
      (r) => {
        r.play();
        r.go(0.2);
        for (const key of [1, 2, 3, 4]) r.tap(`btn${key}`, 0.15, 0.15);
        assert.equal(r.state.reached, 0);
        assert.deepEqual(r.state.text.split("\r\n").filter((line) => line.endsWith("down")), ["key 1 down", "key 2 down", "key 3 down"]);
        r.edit([{ op: "connect", from: "a37", to: "tn37" }]);
        r.tap("btn4", 0.15, 0.15);
      },
      (r) => {
        r.press("btn1", true);
        r.go(0.15);
        r.tap("btn2", 0.15, 0.15);
        r.press("btn1", false);
        r.go(0.15);
      },
      (r) => {
        r.tap("btn1", 0.2, 0.2);
        r.tap("btn2", 0.2, 0.2);
        assert.equal(r.state.reached, 2);
        r.code(course.lessonById("pad").guide.code.replace("    if key == MUTE:\n        muted = not muted\n        print(\"mute\", \"on\" if muted else \"off\")\n        show(key, RED if muted else DIM)\n    else:\n        show(key, DIM)", "    show(key, DIM)").replace("    if key == MUTE and muted:\n        return\n", ""));
        r.go(0.2);
        r.tap("btn1", 0.2, 0.2);
        r.tap("btn3", 0.2, 0.2);
      },
      (r) => {
        r.tap("btn4", 0.2, 0.3);
        r.tap("btn4", 0.2, 0.3);
        assert.equal(r.state.reached, 3);
        r.code(course.lessonById("pad").guide.code);
        r.go(0.2);
        r.tap("btn4", 0.2, 0.4);
        assert.deepEqual(r.seen().frame.parts.find((/** @type {any} */ part) => part.id === "px1").rgb.slice(9), [30, 0, 0]);
        r.tap("btn4", 0.2, 0.4);
      },
    ],
  },
  lights: {
    steps: [
      (r) => {
        r.play();
        r.go(0.3);
        r.mode("gaming");
        r.go(0.3);
        r.mode("coding");
        r.go(0.3);
        assert.equal(r.state.reached, 0);
        r.code(lightsWith({}));
        r.go(0.3);
        for (const mode of ["bedtime", "guest", "gaming", "away", "normal", "coding"]) {
          r.mode(mode);
          r.go(0.3);
          assert.equal(r.state.text.trim().split("\r\n").pop(), `mode ${mode}`);
        }
      },
      (r) => {
        r.mode("normal");
        r.go(0.4);
        assert.equal(r.state.reached, 1);
        r.edit([{ op: "set", id: "usb1", value: 2 }]);
        r.go(0.4);
      },
      (r) => {
        r.mode("bedtime");
        r.go(0.4);
        assert.equal(r.state.reached, 2);
        r.code(lightsWith({ bedtime: "(40, 12, 0)" }));
        r.go(0.4);
        assert.equal(r.state.reached, 2);
        r.mode("bedtime");
        r.go(0.4);
      },
      (r) => {
        r.mode("away");
        r.go(0.4);
        assert.equal(r.state.reached, 3);
        r.code(lightsWith({ bedtime: "(40, 12, 0)", away: "(0, 0, 0)" }));
        r.go(0.4);
        r.mode("away");
        r.go(0.4);
      },
      (r) => {
        r.mode("gaming");
        r.go(1.5);
        r.mode("away");
        r.go(0.8);
        assert.equal(r.state.reached, 4);
        r.code(lightsWith({ bedtime: "(40, 12, 0)", away: "(0, 0, 0)", chase: true }));
        r.go(0.3);
        r.mode("gaming");
        r.go(1.5);
        r.mode("away");
        r.go(0.8);
      },
    ],
  },
  glove: {
    extra: { drift: true },
    steps: [
      (r) => {
        r.play();
        r.go(0.5);
        assert.equal(r.state.reached, 0);
        assert.doesNotMatch(r.state.text, /found \[104\]/);
        r.edit([{ op: "connect", from: "i25", to: "a6" }]);
        r.play();
        r.go(0.5);
        assert.match(r.state.text, /found \[104\]\r\nacc 0\.0 0\.0 0\.0/);
        assert.equal(r.state.reached, 0);
        r.code(r.circuit.code.replace('print("found", bus.scan())', 'print("found", bus.scan())\nbus.writeto_mem(ADDR, 0x6B, b"\\x00")'));
        r.go(0.5);
      },
      (r) => {
        r.motion({ ay: sin(25), az: cos(25) });
        r.go(0.8);
        assert.equal(r.state.reached, 1);
        r.code(gloveTilt);
        r.go(1);
      },
      (r) => {
        r.go(0.5);
        assert.equal(r.state.reached, 2);
        r.code(gloveSmooth);
        r.go(0.4);
        for (let angle = 4; angle <= 20; angle += 4) {
          r.motion({ gx: 40, ay: sin(angle), az: cos(angle) });
          r.go(0.1);
        }
        r.motion({ ay: sin(20), az: cos(20) });
        r.go(0.4);
      },
      (r) => {
        r.motion({});
        r.code(course.lessonById("glove").guide.code);
        r.go(1.2);
        assert.equal(r.state.reached, 3);
        r.motion({ gz: -30 });
        r.go(0.5);
        r.motion({ gz: 30 });
        r.go(0.5);
        r.motion({ gx: -24, ay: sin(-6), az: cos(-6) });
        r.go(0.5);
        r.motion({ ay: sin(-12), az: cos(-12) });
        r.go(0.5);
        r.motion({});
        r.go(1.5);
      },
      (r) => {
        r.tap("btn1", 0.15, 0.3);
        assert.equal(r.state.reached, 4);
        r.tap("btn1", 0.6, 0.3);
      },
      (r) => {
        r.motion({ gx: 400 });
        r.go(0.1);
        r.motion({});
        r.go(1.2);
        r.motion({ gx: -400 });
        r.go(0.1);
        r.motion({});
        r.go(1.2);
        assert.equal(r.state.reached, 5);
        r.motion({ ax: sin(50), az: cos(50) });
        r.go(3);
        r.motion({});
        r.go(3);
      },
      (r) => {
        r.motion({ gz: -30 });
        r.go(0.5);
        r.motion({});
        r.go(0.2);
        assert.equal(r.state.reached, 6);
        r.motion({ az: -1 });
        r.go(0.3);
        r.motion({});
        r.go(0.4);
      },
    ],
  },
};

const airSketch = `from machine import I2C, Pin
import time
import sht40

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
air = sht40.SHT40(i2c)

while True:
    temp, humidity = air.read()
    print("air", temp, humidity)
    time.sleep(1)
`;

const lightSketch = `from machine import I2C, Pin
import time
import bh1750
import sht40

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
air = sht40.SHT40(i2c)
light = bh1750.BH1750(i2c)
pir = Pin(15, Pin.IN)

while True:
    temp, humidity = air.read()
    print("air", temp, humidity)
    print("light", light.lux())
    print("motion", pir.value() == 1)
    time.sleep(1)
`;

const roomNoWatch = `from machine import I2C, Pin
import bh1750
import gadget_link
import sht40

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
air = sht40.SHT40(i2c)
light = bh1750.BH1750(i2c)
pir = Pin(15, Pin.IN)

def read():
    temp, humidity = air.read()
    return {"temp": temp, "humidity": humidity, "motion": pir.value() == 1, "light": light.lux()}

gadget_link.run("room", read)
`;

Object.assign(solutions, {
  "room-sensors": {
    steps: [
      (/** @type {any} */ r) => {
        r.play();
        r.go(1.5);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "connect", from: "b6", to: "b30", colour: "blue" }]);
        assert.equal(r.circuit.wires.some((/** @type {any} */ wire) => wire.id === "w6"), true);
        r.play();
        r.go(2.5);
      },
      (/** @type {any} */ r) => {
        r.code(airSketch);
        r.go(2.5);
      },
      (/** @type {any} */ r) => {
        r.edit([{ op: "set", id: "sht1", value: 26.5 }]);
        r.go(2.5);
      },
      (/** @type {any} */ r) => {
        r.code(lightSketch);
        r.go(3);
      },
      (/** @type {any} */ r) => {
        r.code(roomNoWatch);
        r.go(4);
      },
      (/** @type {any} */ r) => {
        r.code(boards.boardPrograms.room);
        r.go(4);
        assert.equal(r.state.reached, 5);
        r.edit([{ op: "set", id: "pir1", set: 1 }]);
        r.go(6);
      },
    ],
  },
  "filament-sensor": {
    steps: [
      (/** @type {any} */ r) => {
        r.play();
        r.go(2.5);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "connect", from: "b3", to: "d32", colour: "black" }]);
        r.play();
        r.go(2.5);
      },
      (/** @type {any} */ r) => {
        r.code(airSketch);
        r.go(2.5);
      },
      (/** @type {any} */ r) => {
        r.code(boards.boardPrograms["filament-box"]);
        r.go(4);
      },
      (/** @type {any} */ r) => {
        r.edit([{ op: "set", id: "sht1", set: 0.12 }]);
        r.go(1);
        assert.equal(r.state.reached, 3);
        r.play();
        r.go(4);
      },
    ],
  },
  "door-sensor": {
    steps: [
      (/** @type {any} */ r) => {
        r.play();
        r.go(1.2);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "connect", from: "b31", to: "b18", colour: "black" }]);
        r.go(1.2);
      },
      (/** @type {any} */ r) => {
        r.edit([{ op: "set", id: "reed1", set: 0 }]);
        r.go(1.2);
      },
      (/** @type {any} */ r) => {
        r.code(boards.boardPrograms["room-door"]);
        r.go(4);
      },
      (/** @type {any} */ r) => {
        r.edit([{ op: "set", id: "reed1", set: 1 }]);
        r.go(6);
        assert.equal(r.state.reached, 3);
        r.edit([{ op: "set", id: "reed1", set: 0 }]);
        r.go(6);
      },
    ],
  },
  "window-sensor": {
    steps: [
      (/** @type {any} */ r) => {
        r.play();
        r.go(4);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "connect", from: "b19", to: "b30", colour: "green" }, { op: "connect", from: "b18", to: "b31", colour: "black" }]);
        r.play();
        r.go(4);
      },
      (/** @type {any} */ r) => {
        r.hub(401);
        r.edit([{ op: "set", id: "reed1", set: 0 }]);
        r.go(6);
      },
      (/** @type {any} */ r) => {
        r.hub(0);
        r.go(8);
        assert.equal(r.state.reached, 2);
        r.play();
        r.go(4);
      },
      (/** @type {any} */ r) => {
        r.edit([{ op: "set", id: "reed1", set: 1 }]);
        r.go(7);
        assert.equal(r.state.reached, 3);
        r.edit([{ op: "disconnect", id: "w2" }]);
        r.go(7);
      },
    ],
  },
  "doorway-sensor": {
    steps: [
      (/** @type {any} */ r) => {
        r.play();
        r.go(3);
        assert.equal(r.state.reached, 0, "nothing is done until the board is asked");
        r.ask(1);
      },
      (/** @type {any} */ r) => {
        r.edit([{ op: "connect", from: "j19", to: "e39", colour: "white" }]);
        r.go(2.5);
        r.ask(1);
        assert.equal(r.state.reached, 1, "clear, but the contact still has no ground");
        r.edit([{ op: "connect", from: "b18", to: "b31", colour: "black" }]);
        r.go(0.3);
        r.ask(1);
      },
      (/** @type {any} */ r) => {
        r.edit([{ op: "set", id: "beam1", set: 0 }]);
        r.go(0.3);
        assert.equal(r.state.reached, 2, "the board has to be asked again");
        r.ask(1);
      },
      (/** @type {any} */ r) => {
        r.edit([{ op: "set", id: "beam1", set: 1 }]);
        r.go(2.5);
        r.ask(1);
        assert.equal(r.state.reached, 3, "clear again, and nothing is broken yet");
        r.edit([{ op: "disconnect", id: "w7" }]);
        r.go(0.1);
        assert.equal(r.state.reached, 3, "an old answer doesn't count");
        r.go(1.6);
        r.ask(1);
      },
      (/** @type {any} */ r) => {
        r.ask(1);
        assert.equal(r.state.reached, 4);
        r.ask(2);
      },
    ],
  },
  "shortcut-pad": {
    steps: [
      (/** @type {any} */ r) => {
        r.play();
        r.go(6);
        assert.match(r.state.text, /dial-1 isn't answering, so it's looked for once a second/);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "connect", from: "c33", to: "c38", colour: "blue" }]);
        r.play();
        r.go(6);
      },
      (/** @type {any} */ r) => {
        r.dial({ id: "dial1", turn: 3 });
        r.go(0.5);
      },
      (/** @type {any} */ r) => {
        r.dial({ id: "dial1", press: "click" });
        r.go(1);
      },
      (/** @type {any} */ r) => {
        r.press("kp1.5", true);
        r.go(0.6);
        r.press("kp1.5", false);
        r.go(0.4);
        assert.equal(r.state.reached, 3, "key 4 is not the key asked for");
        r.tap("kp1.6", 0.6, 0.6);
      },
      (/** @type {any} */ r) => {
        r.hub(401);
        r.dial({ id: "dial1", press: "click" });
        r.go(1.5);
      },
    ],
  },
  controller: {
    steps: [
      (/** @type {any} */ r) => {
        r.play();
        r.go(6);
      },
      (/** @type {any} */ r) => {
        r.tap("btn4", 0.2, 0.4);
      },
      (/** @type {any} */ r) => {
        r.tap("btn6", 0.2, 0.4);
        assert.equal(r.state.reached, 2, "the menu is up, but nothing is picked yet");
        r.tap("btn2", 0.2, 0.4);
        r.tap("btn5", 0.2, 0.4);
      },
      (/** @type {any} */ r) => {
        r.tap("btn9", 0.15, 0.4);
        assert.equal(r.state.reached, 3, "a tap on the bottom button is home, not talking");
        r.tap("btn9", 2.2, 0.5);
      },
    ],
  },
});

const boxAirSketch = `from machine import I2C, Pin
import time
import bme280

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
air = bme280.BME280(i2c)

while True:
    print("air", *air.read())
    time.sleep(1)
`;

const boxLightSketch = `from machine import I2C, Pin
import time
import bme280
import veml7700

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
air = bme280.BME280(i2c)
light = veml7700.VEML7700(i2c)
pir = Pin(15, Pin.IN)

while True:
    print("air", *air.read())
    print("light", light.lux())
    print("motion", pir.value() == 1)
    time.sleep(1)
`;

Object.assign(solutions, {
  "room-box": {
    steps: [
      (/** @type {any} */ r) => {
        r.play();
        r.go(1.5);
        assert.equal(r.state.reached, 0);
        r.edit([{ op: "connect", from: "b6", to: "b32", colour: "blue" }]);
        r.play();
        r.go(2.5);
      },
      (/** @type {any} */ r) => {
        r.code(boxAirSketch);
        r.go(2.5);
      },
      (/** @type {any} */ r) => {
        r.code(boxLightSketch);
        r.go(3);
      },
      (/** @type {any} */ r) => {
        r.code(starterCode("room-box-board"));
        r.go(6);
      },
      (/** @type {any} */ r) => {
        assert.equal(r.state.reached, 4);
        r.go(4);
        r.edit([{ op: "set", id: "pir1", set: 1 }]);
        r.go(4);
      },
    ],
  },
});

test("there are twenty-one lessons, in order, each with a circuit that passes the model's own check", () => {
  assert.equal(course.lessons.length, 21);
  assert.deepEqual(course.lessons.map((/** @type {any} */ lesson) => lesson.number), Array.from({ length: 21 }, (_, index) => index + 1));
  assert.equal(new Set(course.lessons.map((/** @type {any} */ lesson) => lesson.id)).size, 21);
  for (const lesson of course.lessons) {
    const read = model.readCircuit(JSON.parse(JSON.stringify(lesson.start)));
    assert.deepEqual(read, { circuit: lesson.start }, lesson.id);
    assert.equal(lesson.start.board, lesson.board);
    assert.ok(lesson.steps.length >= 3 && lesson.steps.length <= 7, lesson.id);
    assert.equal(new Set(lesson.steps.map((/** @type {any} */ step) => step.id)).size, lesson.steps.length);
    assert.equal(course.lessonById(lesson.id), lesson);
    assert.ok(solutions[lesson.id] !== undefined && solutions[lesson.id].steps.length === lesson.steps.length, lesson.id);
  }
  assert.equal(course.lessonById("nope"), null);
  assert.deepEqual(course.lessons.filter((/** @type {any} */ lesson) => lesson.guide !== undefined).map((/** @type {any} */ lesson) => lesson.number), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
});

for (const lesson of course.lessons) {
  test(`lesson ${lesson.number} (${lesson.id}) is finished by doing it, a step at a time`, () => {
    const idle = bench(lesson, solutions[lesson.id].extra);
    assert.equal(course.stepNow(lesson, idle.seen(), 0), 0);
    idle.play();
    idle.go(1.5);
    assert.ok(idle.state.reached <= 1, `the untouched start reached step ${idle.state.reached}`);
    const r = bench(lesson, solutions[lesson.id].extra);
    boardsAt[lesson.id] = [];
    showsAt[lesson.id] = [];
    solutions[lesson.id].steps.forEach((act, index) => {
      boardsAt[lesson.id].push(r.seen().circuit);
      assert.equal(r.state.reached, index, `before step ${lesson.steps[index].id}`);
      const told = /** @type {any[]} */ ([]);
      showsAt[lesson.id].push(told);
      act(telling(r, told));
      assert.equal(r.state.reached, index + 1, `after step ${lesson.steps[index].id}: ${JSON.stringify(r.state.error)} ${JSON.stringify(r.state.text.slice(-300))}`);
    });
    assert.equal(course.stepNow(lesson, r.seen(), lesson.steps.length), lesson.steps.length);
    assert.deepEqual([lesson.start, r.seen().circuit].map((one) => ({ ...one, code: "" })), built[lesson.id], "the circuits the build guides are tested on are the lesson's own: copy them into api/src/modules/guides/lesson-circuits.json");
  });
}

/**
 * @template T
 * @param {T[]} list
 * @param {T} one
 */
function placeIn(list, one) {
  const text = JSON.stringify(one);
  const found = list.findIndex((other) => JSON.stringify(other) === text);
  return found >= 0 ? found : list.push(one) - 1;
}

test("the kept board for every step is the one doing the lesson leaves there, for the studio and for the wall, and what the wall does at each step is what doing it took", () => {
  /** @type {string[]} */
  const codes = [];
  /** @type {Record<string, { at: number[], boards: any[] }>} */
  const kept = {};
  const steps = course.lessons.map((/** @type {any} */ lesson) => {
    /** @type {any[]} */
    const boards = [];
    const at = boardsAt[lesson.id].map((board) => placeIn(boards, { ...board, code: placeIn(codes, board.code) }));
    kept[lesson.id] = { at, boards };
    /** @type {any[]} */
    const bare = [];
    return {
      number: lesson.number,
      title: lesson.title,
      steps: lesson.steps.map((/** @type {any} */ step, /** @type {number} */ index) => {
        const board = boardsAt[lesson.id][index];
        const part = step.points?.part;
        return { id: step.id, say: step.say, part: board.parts.some((/** @type {any} */ one) => one.id === part) ? part : null, board: placeIn(bare, { ...board, code: "" }) };
      }),
      boards: bare,
    };
  });
  /** @type {string[]} */
  const written = [];
  const shows = course.lessons.map((/** @type {any} */ lesson) => ({ id: lesson.id, steps: showsAt[lesson.id].map((told) => told.map(([verb, ...given]) => (verb === "code" ? [verb, placeIn(written, given[0])] : [verb, ...given]))) }));
  const files = [[boardsFile, { codes, lessons: kept }], [stepsFile, steps], [showsFile, { codes: written, lessons: shows }]];
  for (const [file, made] of /** @type {[URL, unknown][]} */ (files)) {
    if (process.env.LESSON_BOARDS === "write") writeFileSync(file, `${JSON.stringify(made)}\n`);
    assert.deepEqual(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null, JSON.parse(JSON.stringify(made)), `${file.pathname} is out of date: run LESSON_BOARDS=write node --test circuits-lessons.test.js in hub/`);
  }
});

test("a step opened by its number waits on that step and can be done from there: checked for the boards with no program, and for them all when the boards are written", async () => {
  const { boardAt } = await bundled("./src/circuits/lesson-boards.ts");
  for (const lesson of course.lessons) {
    lesson.steps.forEach((/** @type {any} */ _, /** @type {number} */ index) => assert.deepEqual(boardAt(lesson.id, index), boardsAt[lesson.id][index], `${lesson.id} ${index}`));
    assert.equal(boardAt(lesson.id, lesson.steps.length), null);
  }
  assert.deepEqual([boardAt("nope", 0), boardAt("loop", -1), boardAt("constructor", 0)], [null, null, null]);
  for (const lesson of course.lessons) {
    const coded = lesson.start.code !== "";
    if (coded && process.env.LESSON_BOARDS !== "write") continue;
    solutions[lesson.id].steps.forEach((act, index) => {
      if (index === 0) return;
      const r = bench({ ...lesson, start: boardAt(lesson.id, index) }, solutions[lesson.id].extra);
      r.state.reached = index;
      r.play();
      r.go(coded ? 8 : 1);
      if (lesson.steps[index].id === "back" && lesson.id === "window-sensor") return assert.equal(r.state.reached, index + 1, "pressing Play is all that step asks");
      assert.equal(r.state.reached, index, `${lesson.id} step ${index + 1} is done before he's touched it`);
      act(r);
      assert.equal(r.state.reached, index + 1, `${lesson.id} step ${index + 1} can't be done from there`);
    });
  }
});

test("the guides' code runs on the simulated Pico without an error", () => {
  for (const id of ["pad", "lights", "glove"]) {
    const lesson = course.lessonById(id);
    const r = bench(lesson);
    if (id === "glove") r.edit([{ op: "connect", from: "i25", to: "a6" }]);
    r.code(lesson.guide.code);
    r.go(2);
    assert.equal(r.state.error, null, id);
    assert.equal(r.state.picoRunning, true, id);
    if (id === "lights") {
      r.mode("gaming");
      r.go(0.5);
      r.line("mode party\n");
      r.go(0.1);
      r.mode("bedtime");
      r.go(0.3);
      assert.deepEqual(r.state.text.trim().split("\r\n"), ["mode normal", "mode gaming", "mode bedtime"]);
      assert.deepEqual([...r.state.strips[0].pixels.slice(0, 6)], [40, 12, 0, 40, 12, 0]);
    }
    assert.ok(lesson.guide.code.length <= model.limits.codeChars);
    for (const list of [lesson.guide.parts, lesson.guide.wiring, lesson.guide.meter, lesson.guide.checks, lesson.guide.setup, lesson.guide.trouble, lesson.guide.notCovered, lesson.guide.safety, lesson.guide.unconfirmed]) assert.ok(list.length >= 3, id);
    assert.ok(lesson.guide.setup.some((/** @type {string} */ line) => line.includes("v1.29.0") && line.includes("RPI_PICO")), id);
    assert.ok(lesson.guide.setup.some((/** @type {string} */ line) => line.includes("BOOTSEL")), id);
  }
  const lights = course.lessonById("lights");
  const reader = (/** @type {string} */ code) => code.slice(code.indexOf("listen = select.poll()"), code.indexOf("def ", code.indexOf("def read_mode")  + 1));
  assert.ok(reader(lightsWith({})).includes("sys.stdin.read(1)"));
  assert.equal(reader(lights.guide.code), reader(lightsWith({})));
  assert.equal(lights.start.parts.some((/** @type {any} */ part) => part.kind === "pot"), false);
});

/** @param {string} line @param {string[]} settings */
function onTheServer(line, settings) {
  assert.match(line, /^On the server, in ~\/docker/);
  assert.deepEqual(line.match(/\b[A-Z]+(?:_[A-Z]+)*S\b/g), settings, line);
  assert.match(line, /need to be on in api\/\.env\. Look for each line first: it may be there already, so change one that's there and add only one that isn't\. If you changed anything, run docker compose up -d --wait api\. If the set-up sheet on the Gadgets page says One step on the server is missing, run the command it shows\. Done when: the Gadgets page has Add a gadget on it\.$/);
}

/** @param {string} line */
function caseIn(line) {
  const name = /on the phone, Workshop, Models, Design something with Claude, then pick (.+) under Start from a board case \(needs MODEL_DESIGN on\)/.exec(line)?.[1];
  const listed = JSON.parse(readFileSync(new URL("./circuits/boards/cases/index.json", import.meta.url), "utf8")).find((/** @type {any} */ one) => one.title === name);
  assert.ok(listed, line);
  return listed.file;
}

test("each sensor board's guide carries its own program and every step to the real board, each with its done when", () => {
  const programs = { "room-sensors": "room", "filament-sensor": "filament-box", "door-sensor": "room-door", "window-sensor": "room-window" };
  const gadgets = { "room-sensors": ["Room box", " (Room sensors is ticked already)"], "filament-sensor": ["Filament box", ""], "door-sensor": ["Door board", ""], "window-sensor": ["Window board", ""] };
  for (const [id, board] of /** @type {[keyof typeof gadgets, string][]} */ (Object.entries(programs))) {
    const guide = course.lessonById(id).guide;
    assert.equal(guide.code, boards.boardPrograms[board], id);
    assert.ok(guide.code.includes(`gadget_link.run("${board}"`), id);
    for (const list of [guide.parts, guide.wiring, guide.meter, guide.checks, guide.setup, guide.trouble, guide.notCovered, guide.safety, guide.unconfirmed]) assert.ok(list.length >= 3, id);
    for (const line of guide.setup) assert.ok(/^(On the laptop|On the Pico 2 W|On the server, in ~\/docker, once for all your boards|On the phone|In Thonny|Where it will live|On the shelf|At the (?:filament box|door|window), its USB lead out|A case): /.test(line) && line.includes("Done when: "), `${id}: ${line}`);
    assert.ok(guide.setup.some((/** @type {string} */ line) => line.includes("RPI_PICO2_W-20260824-v1.29.0.uf2")), id);
    assert.ok(guide.setup.some((/** @type {string} */ line) => line.includes("BOOTSEL")), id);
    assert.ok(guide.setup.some((/** @type {string} */ line) => line.includes("delete gadget-setup.py") && line.includes("nowhere on the laptop or in the repo")), id);
    const [kind, ticked] = gadgets[id];
    const add = guide.setup.findIndex((/** @type {string} */ line) => line.startsWith("On the laptop: open the hub's Gadgets page, tap the plus (Add a gadget), "));
    assert.ok(guide.setup[add].includes(`pick ${kind}${ticked} and tap Add it. Then make its set-up file`), guide.setup[add]);
    onTheServer(guide.setup[add - 1], ["PICO_GADGETS", "SENSORS"]);
    assert.ok(guide.setup[add + 1].startsWith("In Thonny: with the Pico plugged into the laptop, choose File, Open..., then This computer if it asks, and open gadget-setup.py from Downloads. It is the only file this board needs. Don't run it yet.") && guide.setup.some((/** @type {string} */ line) => line.includes(`the ${kind.toLowerCase()} says Heard just now`)), "one file, run once, and the phone says when it worked");
    assert.equal(guide.setup.some((/** @type {string} */ line) => /secrets\.py|main\.py|Save as|openssl|TOKEN/.test(line)), false, `${id}: no file is saved by hand in the steps`);
    assert.ok(guide.trouble.some((/** @type {string} */ line) => line.includes("secrets.py") && line.includes("Add it again there")), "a board set up by hand is dealt with, out of the steps");
    const last = guide.setup[guide.setup.length - 1];
    assert.ok(last.includes('search the models page for "Pico 2 W case"'), id);
    assert.ok(readFileSync(new URL(`./circuits/boards/cases/${caseIn(last)}`, import.meta.url), "utf8").includes("board_length"), id);
    assert.ok(guide.parts.some((/** @type {any} */ part) => part.what.includes("Pico 2 W")), id);
  }
});

test("the doorway board's guide ends with the test by hand, done with a duvet or a cushion and never a hand or a dog", () => {
  const guide = course.lessonById("doorway-sensor").guide;
  assert.equal(guide.code, boards.boardPrograms.doorway);
  for (const list of [guide.parts, guide.wiring, guide.meter, guide.checks, guide.setup, guide.trouble, guide.notCovered, guide.safety, guide.unconfirmed]) assert.ok(list.length >= 3);
  for (const line of guide.setup) assert.ok(/^(On the laptop|On the Pico 2 W|On the Pico|In Thonny|On the router|Where it will live|A case|At the door|At the board|At the router|On the phone|On the server)[^:]*: /.test(line) && line.includes("Done when: "), line);
  const hand = course.doorwayHandTest;
  assert.equal(hand.length, 11);
  assert.deepEqual(guide.setup.slice(-hand.length), [...hand], "the test by hand is the last of the steps");
  assert.ok(/rolled-up duvet or a big cushion in the doorway, never a hand or a dog/.test(hand[0]), hand[0]);
  assert.ok(hand[0].includes("switch off") && hand[1].includes("switch off"), "the opener's own safety is tested with the hub out of it, first");
  assert.ok(hand.some((/** @type {string} */ line) => /pull the plug of the relays' 12 V supply while the door is moving, and once more with the door shut\. Done when: both times the door opens and stays open/.test(line)));
  assert.match(hand[9], /^On the server, in ~\/docker: type docker compose stop api.*Done when: the door goes back by itself within about a second\. Start the hub again with docker compose up -d --wait api\.$/);
  assert.match(hand[10], /let it finish\. Done when: the card says the doorway is clear and the door shut.*Only when every one of these does what it says/, "a whole close comes last, as the README's own list has it: a shut door that breaks its own beam opens again every time");
  assert.ok(guide.setup.some((/** @type {string} */ line) => /DOOR_SENSOR in api\/\.env\. Look for the line first: change it if it's there, add it if it isn't/.test(line)) && readFileSync(new URL("../README.md", import.meta.url), "utf8").includes("- `DOOR_SENSOR` ("), "the setting is named, by its own name");
  assert.ok(guide.setup.some((/** @type {string} */ line) => line.includes("secrets.py") && line.includes("nowhere on the laptop or in the repo")));
  assert.ok(guide.setup.some((/** @type {string} */ line) => line.includes("set up by hand, not on the Gadgets page") && line.includes("holds no token and has no updates over Wi-Fi")));
  assert.equal(caseIn(guide.setup.find((/** @type {string} */ line) => line.startsWith("A case: "))), "doorway.scad");
  assert.ok(guide.setup.some((/** @type {string} */ line) => line.includes("gadget_link.py, doorway.py and secrets.example.py. Done when: all three")), "every file a later step opens is fetched");
  assert.ok(guide.safety.some((/** @type {string} */ line) => /mains/.test(line)) && guide.safety.some((/** @type {string} */ line) => /Never a hand, and never a dog/.test(line)));
  const all = [...guide.wiring, ...guide.setup, ...guide.safety].join(" ");
  assert.equal(/\b(neutral|230 ?V|240 ?V|consumer unit|fuse ?box)\b/i.test(all), false, "nothing here wires mains");
});

test("the doorway board's guide keeps the small beam for the bench and puts a 12 V pair at the door, measured before it meets the Pico, and says nobody has built it", () => {
  const guide = course.lessonById("doorway-sensor").guide;
  const has = (/** @type {string[]} */ list, /** @type {RegExp} */ words) => assert.ok(list.some((line) => words.test(line)), String(words));
  has(guide.parts.map((/** @type {any} */ part) => `${part.what} ${part.note ?? ""}`), /For the bench and this lesson\. Its sellers give it about 50 cm, and that is at 5 V/);
  has(guide.parts.map((/** @type {any} */ part) => `${part.what} ${part.note ?? ""}`), /rated for 5 m.*pull its output low when the beam is broken/);
  has(guide.wiring, /collector of the PN2222A.*base through 1 kΩ to GP16/);
  has(guide.wiring, /\+12 V never touches the Pico/);
  has(guide.checks, /before the receiver's output goes near the Pico.*Above 3\.3 V means it has a pull-up of its own/);
  has(guide.notCovered, /The 12 V pair at the door\..*nobody has built it/);
  has(guide.unconfirmed, /76 cm wide.*None of it has been tried/);
  const steps = guide.setup.map((/** @type {string} */ line) => /10 kΩ out and run the receiver's output/.test(line));
  assert.ok(steps.indexOf(true) > guide.setup.findIndex((/** @type {string} */ line) => /the meter check on the receiver's output/.test(line)));
});

test("the older guides say when to pull every lead before a wire is moved, and never lead 5 V or 12 V to a Pico pin", () => {
  const guide = (/** @type {string} */ id) => course.lessonById(id).guide;
  assert.match(course.doorwayHandTest[5], /^At the board, both supplies off: take the receiver's output wire off GP17\. Put both on.*Then turn both supplies off again and put the wire back\.$/);
  assert.ok(guide("doorway-sensor").setup.some((/** @type {string} */ line) => /12 V supply off:.*output going through the 10 kΩ to 3V3\(OUT\) and nowhere else\. Done when: with both supplies on/.test(line)));
  const lights = guide("lights").checks;
  const alone = lights.findIndex((/** @type {string} */ line) => line.includes("plug in the supply alone"));
  assert.equal(lights[alone + 1], "Unplug the supply again. Only then connect the strip, ground first, and plug the supply in last.");
  const glove = guide("glove");
  assert.ok(glove.wiring.some((/** @type {string} */ line) => line.startsWith("GY-521 VCC to 3V3(OUT), pin 36")));
  assert.doesNotMatch(JSON.stringify(glove), /GY-521 VCC to (?:VBUS|VSYS)|use VBUS/);
  assert.match(glove.trouble.join(" "), /Take the USB lead out and the cells out of the holder first, then re-solder it/);
  assert.doesNotMatch(readFileSync(new URL("./src/circuits/starters.ts", import.meta.url), "utf8"), /VBUS on a real GY-521/);
  assert.match(guide("room-sensors").wiring.join(" "), /Read the three names on yours before it goes in: the order differs between makers/);
  assert.match(readFileSync(new URL("./src/circuits/ui/lesson-strip.tsx", import.meta.url), "utf8"), />Wiring, in this order, with every lead out</);
});

test("the glove turned over by hand sends centre once and nothing else, and points at the middle after, whichever way it went over", () => {
  for (const way of ["roll", "pitch"]) {
    const r = bench(course.lessonById("glove"), { drift: true });
    r.edit([{ op: "connect", from: "i25", to: "a6" }]);
    r.motion({});
    r.code(course.lessonById("glove").guide.code);
    r.play();
    r.go(1.2);
    const turn = (/** @type {number} */ from, /** @type {number} */ to) => {
      const by = from < to ? 10 : -10;
      for (let angle = from; angle !== to; angle += by) {
        const [side, down, rate] = [sin(angle), cos(angle), by * 10];
        r.motion(way === "roll" ? { ax: side, az: down, gy: -rate } : { ay: side, az: down, gx: rate });
        r.go(0.1);
      }
    };
    turn(0, 180);
    r.motion({ az: -1 });
    r.go(0.3);
    const before = r.state.text.length;
    turn(180, 0);
    r.motion({});
    r.go(1);
    const lines = r.state.text.slice(before).split(/\r?\n/).filter((/** @type {string} */ line) => line !== "");
    assert.deepEqual(lines.filter((/** @type {string} */ line) => !line.startsWith("move")), ["centre"], way);
    assert.match(lines.at(-1) ?? "", /^move -?0\.0\d -?0\.0\d$/, way);
  }
});

test("every guide names Thonny's menus as Thonny 5 does, and the ones that end in a set-up file say Stop, then Run, that the red words after it are normal, to take the lead out and put it back, and to look at the Gadgets page, all in one order", () => {
  const guides = course.lessons.filter((/** @type {any} */ lesson) => lesson.guide !== undefined);
  for (const { id, guide } of guides) {
    assert.doesNotMatch(JSON.stringify(guide), /Select interpreter/i, id);
    const thonny = guide.setup.filter((/** @type {string} */ line) => line.includes("thonny.org"));
    assert.equal(thonny.length, 1, id);
    assert.match(thonny[0], /In Run, Configure interpreter\.\.\., choose MicroPython \(Raspberry Pi Pico\), leave the port on < Try to detect port automatically > and press OK\./, id);
  }
  const setUp = guides.filter((/** @type {any} */ lesson) => lesson.guide.setup.some((/** @type {string} */ line) => line.includes("Set up. Restarting.")));
  assert.deepEqual(setUp.map((/** @type {any} */ lesson) => lesson.number), [14, 15, 16, 17, 19, 20, 21]);
  const inOrder = [/^In Thonny: with the Pico plugged into the laptop.*Don't run it yet\. Done when: import machine is its first line\.$/, /^In Thonny: press Stop, the red stop sign, on a new Pico too\..*is >>>\.$/, /^In Thonny: straight away, press Run, .*soon starts that again\. Done when: the shell prints wrote and a file's name a few times, then Set up\. Restarting\.$/, /^In Thonny: red words come next, PROBLEM IN THONNY'S BACK-END with EOF in them\. That is normal.*no wrote above them, the old program got in first: pull the lead out and in, press Stop in the first few seconds, then Run\. Once there is, close Thonny\./, /^On the Pico[^:]*: pull its lead out, .*plug (?:it|the lead) back in/, /^On the laptop: delete gadget-setup\.py\./, /Heard just now|Done when: the small screen shows the gadget's name/];
  for (const { id, guide } of setUp) {
    const at = guide.setup.findIndex((/** @type {string} */ line) => line.startsWith("In Thonny: with the Pico plugged into the laptop"));
    inOrder.forEach((words, more) => assert.match(guide.setup[at + more], words, id));
    assert.doesNotMatch(JSON.stringify(guide), /Connection lost|Don't press Stop|leave the lead in/, id);
    for (const line of guide.setup.slice(at + 4)) assert.doesNotMatch(line, /the shell/, `${id}: the shell says nothing after the restart`);
  }
});

test("every gadget whose files come over the Wi-Fi says what to do when the page never hears from it, and how its own light tells the two reasons apart", () => {
  const numbers = course.lessons.filter((/** @type {any} */ lesson) => lesson.guide?.trouble.some((/** @type {string} */ line) => /^The Gadgets page never says Heard just now: .*watch the Pico's own small light for a minute/.test(line))).map((/** @type {any} */ lesson) => lesson.number);
  assert.deepEqual(numbers, [14, 15, 16, 17, 19, 21]);
});

test("a set-up step that needs a setting on the server says to look for its line first, so none is added twice", () => {
  const steps = course.lessons.flatMap((/** @type {any} */ lesson) => (lesson.guide?.setup ?? []).filter((/** @type {string} */ line) => line.startsWith("On the server") && line.includes("api/.env")));
  assert.equal(steps.length, 8);
  for (const line of steps) assert.match(line, /Look for (?:its|the|each) line first/);
});

test("a new Pico's firmware is told by the drive's name and the file's, and a file for the other board is said to be ignored without a word", () => {
  for (const [number, drive, own, other, board] of /** @type {[number, string, string, string, string][]} */ ([[14, "RP2350", "RPI_PICO2_W", "RPI_PICO_W", "Pico 2 W"], [15, "RP2350", "RPI_PICO2_W", "RPI_PICO_W", "Pico 2 W"], [16, "RP2350", "RPI_PICO2_W", "RPI_PICO_W", "Pico 2 W"], [17, "RP2350", "RPI_PICO2_W", "RPI_PICO_W", "Pico 2 W"], [18, "RP2350", "RPI_PICO2_W", "RPI_PICO_W", "Pico 2 W"], [19, "RPI-RP2", "RPI_PICO_W", "RPI_PICO2_W", "Pico W"], [20, "RP2350", "RPI_PICO2_W", "RPI_PICO_W", "Pico 2 W"]])) {
    const [get, hold, drag, thonny] = course.lessons.find((/** @type {any} */ lesson) => lesson.number === number).guide.setup;
    assert.ok(get.includes(`micropython.org/download/${own} get ${own}-20260824-v1.29.0.uf2`) && get.includes(`one that starts ${other} is the`), get);
    assert.ok(hold.includes(`a drive called ${drive} appears on the laptop. If it's called ${drive === "RP2350" ? "RPI-RP2" : "RP2350"}, `), hold);
    assert.ok(drag.includes(`onto the ${drive} drive. Done when: the drive goes away and stays away. If it comes back, that was the other board's file: a Pico ignores it without a word.`), drag);
    assert.match(thonny, new RegExp(`press OK\\. Then press Stop, the red stop sign\\. Done when: the shell at the bottom says MicroPython and Raspberry Pi ${board}, then >>>\\.$`));
  }
  const either = course.lessonById("room-box").guide.setup.slice(0, 4).join("\n");
  assert.match(either, /RPI-RP2 is a Pico WH and needs the RPI_PICO_W file\. RP2350 is a Pico 2 W and needs the RPI_PICO2_W one\./);
  assert.match(either, /the drive goes away and stays away\. If it comes back, that was the other board's file/);
  assert.match(course.lessonById("pad").guide.setup.join("\n"), /If it comes back, that was another board's file/);
});

test("wand, pad and mode lines are read strictly", () => {
  assert.deepEqual(course.parseWandLine("move 0.12 -0.40"), { kind: "move", x: 0.12, y: -0.4 });
  assert.deepEqual(course.parseWandLine("move -0.00 1\r"), { kind: "move", x: 0, y: 1 });
  assert.deepEqual(course.parseWandLine("gesture tap"), { kind: "gesture", name: "tap" });
  for (const name of course.gestureNames) assert.deepEqual(course.parseWandLine(`gesture ${name}`), { kind: "gesture", name });
  for (const bad of ["", "move 1.2 0", "move 0.5", "move a b", "move 0.5 0.5 0.5", "gesture swipe", "gesture", "centre", "moves 0 0", "move 1e0 0", "move 0.1234 0"]) assert.equal(course.parseWandLine(bad), null, bad);
  assert.deepEqual(course.parsePadLine("key 3 down"), { kind: "key", key: 3, down: true });
  assert.deepEqual(course.parsePadLine("key 1 up"), { kind: "key", key: 1, down: false });
  assert.deepEqual(course.parsePadLine("mute on"), { kind: "mute", on: true });
  assert.deepEqual(course.parsePadLine("mute off"), { kind: "mute", on: false });
  for (const bad of ["key 0 down", "key 3", "mute", "key 12 down", "muted on"]) assert.equal(course.parsePadLine(bad), null, bad);
  assert.equal(course.parseModeLine("mode gaming"), "gaming");
  assert.equal(course.parseModeLine("mode party"), null);
  assert.equal(course.modeLine("normal"), "mode normal\n");
  assert.equal(course.modeLine("guest"), "mode guest\n");
  assert.equal(course.modeLine("party"), null);
  for (const mode of course.hubModes) assert.equal(course.parseModeLine(String(course.modeLine(mode))), mode);
});

test("events come from what changed between two frames", () => {
  const frame = (/** @type {number} */ time, /** @type {any[]} */ parts, /** @type {any[]} */ faults = []) => ({ time, solved: true, words: null, parts, wires: [], legs: [], strips: {}, faults, pins: [] });
  const lit = { id: "led1", volts: 2, amps: 0.01, watts: 0.02, state: "lit" };
  assert.deepEqual(course.eventsBetween(null, frame(1, [lit])), [{ kind: "lit", part: "led1", at: 1 }]);
  assert.deepEqual(course.eventsBetween(frame(1, [lit]), frame(2, [lit])), []);
  assert.deepEqual(course.eventsBetween(frame(1, [lit]), frame(2, [{ ...lit, state: "burnt" }], [{ part: "led1", kind: "led-burnt" }])), [{ kind: "burnt", part: "led1", at: 2 }, { kind: "dark", part: "led1", at: 2 }, { kind: "fault", part: "led1", detail: "led-burnt", at: 2 }]);
  const strip = (/** @type {number[]} */ rgb) => ({ id: "px1", volts: 5, amps: 0.01, watts: 0.05, state: "lit", rgb });
  assert.deepEqual(course.eventsBetween(frame(1, [strip([9, 0, 0, 0, 0, 0])]), frame(2, [strip([0, 0, 0, 0, 0, 1])])), [{ kind: "dark", part: "px1", detail: "0", at: 2 }, { kind: "lit", part: "px1", detail: "1", at: 2 }]);
  assert.deepEqual(course.eventsBetween(frame(1, [{ ...lit, id: "r1", state: "ok" }]), frame(2, [{ ...lit, id: "r1", state: "smoking" }])), [{ kind: "smoking", part: "r1", at: 2 }]);
});

test("a step moves on one at a time and never throws", () => {
  const lesson = course.lessons[0];
  const empty = { circuit: lesson.start, frame: null, running: false, events: [], pico: null };
  assert.equal(course.stepNow(lesson, empty, 0), 0);
  assert.equal(course.stepNow(lesson, empty, 99), lesson.steps.length);
  assert.equal(course.stepNow(lesson, empty, -3), 0);
  assert.equal(course.stepNow({ ...lesson, steps: [{ id: "x", say: "x", done: () => { throw new Error("no"); } }] }, empty, 0), 0);
  assert.equal(course.stepNow({ ...lesson, steps: [{ id: "x", say: "x", done: () => true }, { id: "y", say: "y", done: () => true }] }, empty, 0), 1);
});

test("the words are Jarvis's: short, no school, and every source is linked in the notes", () => {
  const banned = /!|streak|badge|points|quiz|well done|great job/i;
  for (const lesson of course.lessons) {
    const words = [lesson.title, lesson.about, lesson.after, ...lesson.steps.flatMap((/** @type {any} */ step) => [step.say, step.hint ?? ""])];
    if (lesson.guide !== undefined) {
      const guide = lesson.guide;
      words.push(guide.title, guide.intro, ...guide.wiring, ...guide.meter, ...guide.checks, ...guide.setup, ...guide.trouble, ...guide.notCovered, ...guide.safety, ...guide.unconfirmed, ...guide.parts.flatMap((/** @type {any} */ part) => [part.what, part.note ?? ""]));
    }
    for (const text of words) assert.equal(banned.test(text), false, `${lesson.id}: ${text}`);
    for (const step of lesson.steps) assert.ok(step.say.length <= 280, `${lesson.id} ${step.id} is ${step.say.length} characters`);
    assert.ok(lesson.sources.length >= 1);
    for (const source of lesson.sources) {
      assert.ok(source.url.startsWith("https://"), source.url);
      assert.ok(source.title.length > 0);
      assert.ok(notes.includes(source.url), `${source.url} is not in docs/circuits.md`);
    }
  }
  for (const text of Object.values(course.pretend)) assert.equal(banned.test(text), false);
  assert.deepEqual(Object.keys(course.pretend), ["pad", "lights", "glove", "room-sensors", "filament-sensor", "door-sensor", "window-sensor", "shortcut-pad", "doorway-sensor", "controller", "room-box"]);
});
