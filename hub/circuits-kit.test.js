// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;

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
const loop = await bundled("./src/circuits/run-loop.ts");
const kit = await bundled("./src/circuits/kit.ts");
const picoKit = await bundled("./src/circuits/pico-kit.ts");
const { starters } = await bundled("./src/circuits/starters.ts");
const { kitChecks } = await bundled("./src/circuits/kit-checks.ts");
const shapes = await bundled("./src/circuits/ui/kit-shapes.tsx");
const geometry = await bundled("./src/circuits/geometry.ts");
const symbols = await bundled("./src/circuits/symbols.ts");
const words = await bundled("./src/circuits/words.ts");
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

/** @param {string} id */
function starter(id) {
  const found = starters.find((/** @type {any} */ one) => one.id === id);
  assert.ok(found, `there is a ${id} starter`);
  return found.circuit;
}

/**
 * @param {any} start
 * @param {{ code?: string }} [extra]
 */
function bench(start, extra = {}) {
  let circuit = extra.code === undefined ? start : { ...start, code: extra.code };
  const read = model.readCircuit(circuit);
  assert.ok("circuit" in read, read.problem);
  /** @type {any[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const runner = running.createRunner(circuit);
  let wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  /** @type {any[]} */
  const pins = Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "none" }));
  const port = {
    pins: () => pins,
    setInput: (/** @type {number} */ gpio, /** @type {0 | 1 | null} */ level) => pico.setInput(gpio, level),
    setAdc: (/** @type {number} */ channel, /** @type {number} */ volts) => pico.setAdc(channel, volts),
    setImu: (/** @type {any} */ imu) => pico.setImu(imu),
    setStrips: (/** @type {number[]} */ gpios) => pico.setStrips(gpios),
    setKit: (/** @type {any} */ next) => pico.setKit(next),
    setSensors: (/** @type {any[]} */ sensors) => pico.setSensors(sensors),
    setAir: (/** @type {any} */ air) => pico.setAir(air),
  };
  const state = { text: "", error: /** @type {string | null} */ (null), ended: false, frame: runner.frame() };
  let taken = 0;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) pins[pin.gpio] = pin;
        state.text += event.text;
      } else if (event.type === "kit") runner.setKit(event.kit);
      else if (event.type === "ended") {
        state.ended = true;
        if (event.error !== null) state.error = event.error.message;
      }
    }
  };
  runner.tick(1 / 60);
  cosim.wire(port, wiring, runner.frame());
  pico.run(circuit.code);
  const api = {
    state,
    runner,
    /** @param {number} seconds */
    go(seconds) {
      const step = 1 / 20;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        pico.advance(step);
        drain();
        cosim.before(runner, port);
        const frame = runner.tick(step);
        cosim.after(frame, port, wiring);
        cosim.wire(port, wiring, frame);
        state.frame = frame;
      }
    },
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.05) api.go(0.05);
      return done();
    },
    /** @param {any[]} ops */
    edit(ops) {
      const made = model.applyOps(circuit, ops);
      assert.ok("circuit" in made, made.problem);
      circuit = made.circuit;
      runner.setCircuit(circuit);
      wiring = loop.wiringOf(circuit);
      api.go(0.05);
    },
    /** @param {string} id @param {boolean} down */
    press(id, down) {
      runner.press(id, down);
      api.go(0.05);
    },
    circuit: () => circuit,
    pico,
    heard,
    /** @param {string} id */
    show: (id) => state.frame.kit?.[id] ?? {},
    /** @param {string} id */
    reading: (id) => state.frame.parts.find((/** @type {any} */ one) => one.id === id),
    /** @param {string} id */
    plain: (id) => running.plainReading(circuit, state.frame, id).lines.join(" "),
    faults: () => state.frame.faults.map((/** @type {any} */ one) => `${one.part} ${one.kind}: ${one.words} ${one.why}`),
  };
  return api;
}

/**
 * @param {string} id
 * @param {any[]} ops
 */
function rewired(id, ops) {
  const made = model.applyOps(starter(id), ops);
  assert.ok("circuit" in made, made.problem);
  return made.circuit;
}

/** @param {ReturnType<typeof bench>} b @param {RegExp} words */
function faulted(b, words) {
  return b.faults().some((/** @type {string} */ one) => words.test(one));
}

const kitIds = ["joystick", "keypad", "lcd-screen", "servo-sweep", "distance-sensor"];

test("the five kit parts are in the catalogue with their legs, and each has a starter that reads, fits the caps and names its part", () => {
  assert.deepEqual(kit.kitKinds, ["joystick", "keypad", "lcd", "servo", "sonar"]);
  assert.deepEqual(model.catalogue.joystick.legs, ["gnd", "vcc", "vrx", "vry", "sw"]);
  assert.deepEqual(model.catalogue.keypad.legs, ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"]);
  assert.deepEqual(model.catalogue.lcd.legs, ["vss", "vdd", "v0", "rs", "rw", "e", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "a", "k"]);
  assert.deepEqual(model.catalogue.servo.legs, ["gnd", "v", "sig"]);
  assert.deepEqual(model.catalogue.sonar.legs, ["vcc", "trig", "echo", "gnd"]);
  for (const kind of kit.kitKinds) {
    assert.equal(model.catalogue[kind].footprint, "lead", kind);
    const at = model.footprint(kind, "full", "a24", 0);
    assert.equal(at.length, model.catalogue[kind].legs.length, kind);
  }
  kitIds.forEach((id, index) => {
    const circuit = starter(id);
    const read = model.readCircuit(circuit);
    assert.ok("circuit" in read, id);
    assert.ok(circuit.parts.some((/** @type {any} */ part) => part.kind === kit.kitKinds[index]), id);
    assert.ok(circuit.parts.length <= 60 && circuit.wires.length <= 160 && circuit.code.length <= 12000, id);
    assert.doesNotMatch(circuit.code, /^\s*#/m, `${id}'s code has no comments`);
  });
  assert.ok("problem" in model.applyOps(starter("distance-sensor"), [{ op: "set", id: "dist1", value: 1 }]));
  assert.ok("problem" in model.applyOps(starter("distance-sensor"), [{ op: "set", id: "dist1", value: 401 }]));
  assert.ok("problem" in model.applyOps(starter("joystick"), [{ op: "set", id: "joy1", value: 1.5 }]));
  assert.ok("problem" in model.applyOps(starter("joystick"), [{ op: "set", id: "joy1", set: -0.1 }]));
});

test("only a joystick's own id or a keypad's keys 1 to 16 can be pressed", () => {
  const pad = starter("keypad");
  const stick = starter("joystick");
  assert.equal(kit.kitPress(stick, "joy1"), true);
  assert.equal(kit.kitPress(stick, "joy1.1"), false);
  assert.equal(kit.kitPress(pad, "kp1.1"), true);
  assert.equal(kit.kitPress(pad, "kp1.16"), true);
  for (const bad of ["kp1", "kp1.0", "kp1.17", "kp1.1.2", "kp2.1", "pico1", "kp1.x"]) assert.equal(kit.kitPress(pad, bad), false, bad);
  const runner = running.createRunner(pad);
  runner.press("kp1.17", true);
  runner.press("pico1", true);
  assert.equal(runner.frame().parts.find((/** @type {any} */ one) => one.id === "kp1").state, "ok");
  runner.press("kp1.6", true);
  assert.equal(runner.frame().parts.find((/** @type {any} */ one) => one.id === "kp1").state, "pressed");
  assert.deepEqual(runner.frame().kit.kp1.keys, [5]);
});

test("the joystick's two outputs follow the stick into the Pico's ADC pins and its press pulls SW to ground", () => {
  const b = bench(starter("joystick"));
  assert.ok(b.until(() => /across 5\d up 5\d \r\n/.test(b.state.text), 3), b.state.text);
  assert.equal(b.state.error, null);
  b.edit([{ op: "set", id: "joy1", set: 0.9, value: 0.1 }]);
  assert.ok(b.until(() => /across (89|9\d) up (9|1\d) \r\n/.test(b.state.text), 3), b.state.text);
  b.state.text = "";
  b.press("joy1", true);
  assert.ok(b.until(() => /pressed/.test(b.state.text), 3), b.state.text);
  assert.equal(b.reading("joy1").state, "pressed");
  assert.deepEqual(b.show("joy1").stick, { x: 0.9, y: 0.1, down: true });
  b.press("joy1", false);
  b.state.text = "";
  b.go(0.6);
  assert.doesNotMatch(b.state.text, /pressed/);
  assert.match(b.plain("joy1"), /This joystick has 3\.3 V\. VRx is at 3 V and VRy at 0\.33 V/);
  assert.deepEqual(b.faults(), []);
});

test("a joystick fed 5 V, or with an output on a pin that can't measure, is caught", () => {
  const hot = bench(rewired("joystick", [{ op: "disconnect", id: "w2" }, { op: "connect", from: "i25", to: "j1" }]));
  hot.go(0.3);
  assert.ok(faulted(hot, /^joy1 wired-wrong: Joystick joy1 is fed 5 V, so its outputs swing that high\..*Feed the joystick from 3V3\(OUT\)/), hot.faults().join("\n"));
  const deaf = bench(rewired("joystick", [{ op: "disconnect", id: "w3" }, { op: "connect", from: "i26", to: "b20" }]));
  deaf.go(0.3);
  assert.ok(faulted(deaf, /^joy1 wired-wrong: Joystick joy1's VRx is on GP15, which can't measure a voltage\..*GP26, GP27 and GP28/), deaf.faults().join("\n"));
  const loose = bench(rewired("joystick", [{ op: "disconnect", id: "w5" }]));
  loose.go(0.2);
  assert.match(loose.plain("joy1"), /Its SW lead isn't on a Pico pin, so a press isn't seen\./);
});

test("every key on the keypad is found by the scanning code, and a key is only seen while it's held", () => {
  const b = bench(starter("keypad"));
  b.go(0.3);
  const names = ["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"];
  names.forEach((name, key) => {
    b.state.text = "";
    b.press(`kp1.${key + 1}`, true);
    assert.ok(b.until(() => b.state.text.includes(`key ${name}\r\n`), 1), `key ${name}: ${JSON.stringify(b.state.text)}`);
    assert.deepEqual(b.show("kp1").keys, [key]);
    b.press(`kp1.${key + 1}`, false);
    b.go(0.1);
    assert.equal(b.state.text, `key ${name}\r\n`);
  });
  assert.equal(b.state.error, null);
  assert.match(b.plain("kp1"), /No key on this keypad is held/);
  b.press("kp1.6", true);
  assert.match(b.plain("kp1"), /Key 5 is held, joining row 2 to column 2\./);
  assert.equal(b.reading("kp1").state, "pressed");
});

test("noise on a column's wire doesn't name a key nobody pressed, in the keypad's starter or in its kit check, and a dip between two wires is no star", () => {
  for (const [start, line] of [[starter("keypad"), 7], [kitChecks.find((/** @type {any} */ one) => one.id === "kit-keypad").circuit, 7]]) {
    const b = bench(start);
    b.go(0.3);
    let at = 11;
    /** @param {number} seconds */
    const crackled = (seconds) => {
      for (let gone = 0; gone < seconds; gone += 0.0002) {
        at = (at * 1103515245 + 12345) & 0x7fffffff;
        b.pico.roughWires("kp1", { low: at / 0x7fffffff < 0.4 ? [line] : [], crossNanos: 12000, riseNanos: 0 });
        b.pico.advance(0.0002);
      }
      b.pico.roughWires("kp1", null);
    };
    crackled(1.5);
    b.press("kp1.16", true);
    crackled(1);
    b.press("kp1.16", false);
    crackled(0.5);
    assert.deepEqual([...new Set([...b.state.text.matchAll(/^key (.)/gm)].map((found) => found[1]))], ["D"], b.state.text);
    assert.equal(b.state.error, null, b.state.text);
  }
});

test("the keypad reads the other way round too, and a lead left off loses its row", () => {
  const code = ["from machine import Pin", "import time", "columns = [Pin(n, Pin.OUT, value=0) for n in (6, 7, 8, 9)]", "rows = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in (2, 3, 4, 5)]", "while True:", "    for c, column in enumerate(columns):", "        column.on()", "        for r, row in enumerate(rows):", "            if row.value() == 1:", '                print("at", r, c)', "        column.off()", "    time.sleep_ms(50)", ""].join("\n");
  const b = bench(starter("keypad"), { code });
  b.go(0.3);
  assert.equal(b.state.text, "");
  b.press("kp1.12", true);
  assert.ok(b.until(() => b.state.text.includes("at 2 3"), 1), b.state.text);
  assert.doesNotMatch(b.state.text, /at (?!2 3)/);
  const cut = bench(rewired("keypad", [{ op: "disconnect", id: "w2" }]));
  cut.go(0.3);
  cut.press("kp1.6", true);
  cut.go(0.5);
  assert.equal(cut.state.text, "");
  assert.match(cut.plain("kp1"), /1 of its eight leads isn't on a Pico pin, so some keys can't be read\./);
  cut.press("kp1.6", false);
  cut.press("kp1.2", true);
  assert.ok(cut.until(() => cut.state.text.includes("key 2"), 1), cut.state.text);
});

test("a keypad with no lead on a Pico pin says none is, never that none isn't", () => {
  const alone = { v: 1, board: "full", parts: [{ id: "kp1", kind: "keypad", at: model.footprint("keypad", "full", "a24", 0) }], wires: [], code: "" };
  const { lines } = running.plainReading(alone, running.createRunner(alone).frame(), "kp1");
  assert.equal(lines[1], "None of its eight leads is on a Pico pin yet, so no key can be read.");
  assert.match(bench(rewired("keypad", [{ op: "disconnect", id: "w1" }])).plain("kp1"), /1 of its eight leads isn't on a Pico pin, so some keys can't be read\./);
});

test("the screen shows the letters the code writes in four-bit mode, on both rows, and keeps counting", () => {
  const b = bench(starter("lcd-screen"));
  assert.ok(b.until(() => b.show("lcd1").lcd?.rows[1].startsWith("count 1"), 4), JSON.stringify(b.show("lcd1")));
  const lcd = b.show("lcd1").lcd;
  assert.equal(lcd.rows[0], "Circuit studio  ");
  assert.equal(lcd.contrast, "clear");
  assert.equal(lcd.lit, true);
  assert.equal(lcd.cursor, null);
  assert.ok(b.until(() => b.show("lcd1").lcd?.rows[1].startsWith("count 3"), 4));
  assert.equal(b.state.error, null);
  assert.deepEqual(b.faults(), []);
  assert.equal(b.reading("lcd1").state, "lit");
  assert.match(b.plain("lcd1"), /This screen shows “Circuit studio” and “count \d+”\./);
});

test("a screen with its contrast pin loose stays blank and says why, and one turned too far is faint", () => {
  const loose = bench(rewired("lcd-screen", [{ op: "remove", id: "r1" }]));
  loose.go(1.5);
  assert.equal(loose.show("lcd1").lcd.contrast, "blank");
  assert.equal(loose.show("lcd1").lcd.rows[0], "Circuit studio  ");
  assert.ok(faulted(loose, /^lcd1 wired-wrong: Screen lcd1 has power but its contrast pin is at 5 V, so nothing shows\..*V0 \(pin 3\).*2\.2 kΩ.*10 kΩ pot/), loose.faults().join("\n"));
  assert.match(loose.plain("lcd1"), /its contrast pin \(V0\) is too high for anything to show/);
  const faint = bench(rewired("lcd-screen", [{ op: "set", id: "r1", value: 4700 }]));
  faint.go(1.5);
  assert.equal(faint.show("lcd1").lcd.contrast, "faint");
  assert.deepEqual(faint.faults(), []);
  assert.match(faint.plain("lcd1"), /faintly shows “Circuit studio”.*The letters are faint/);
});

test("a screen with RW off ground takes nothing and warns that it can push 5 V into the Pico", () => {
  const b = bench(rewired("lcd-screen", [{ op: "disconnect", id: "w7" }]));
  b.go(1.5);
  assert.equal(b.show("lcd1").writes, false);
  assert.equal(b.show("lcd1").lcd.rows[0].trim(), "");
  assert.ok(faulted(b, /^pico1 pin-over: GP12 can be pushed to 5 V by lcd1, because its RW pin isn't on ground\..*Wire RW \(pin 5\) straight to ground/), b.faults().join("\n"));
  assert.equal(b.state.frame.faults.find((/** @type {any} */ one) => one.kind === "pin-over").rating, "pinMaxVolts");
});

test("every kit warning starts with a capital, ends with a full stop and names a rating the studio has", async () => {
  const { ratings } = await bundled("./src/circuits/ratings.ts");
  const wrong = [
    rewired("joystick", [{ op: "disconnect", id: "w2" }, { op: "connect", from: "i25", to: "j1" }]),
    rewired("joystick", [{ op: "disconnect", id: "w3" }, { op: "connect", from: "i26", to: "b20" }]),
    rewired("lcd-screen", [{ op: "remove", id: "r1" }]),
    rewired("lcd-screen", [{ op: "disconnect", id: "w7" }]),
    rewired("lcd-screen", [{ op: "disconnect", id: "w1" }, { op: "connect", from: "j5", to: "bp5" }]),
    rewired("servo-sweep", [{ op: "disconnect", id: "w2" }, { op: "connect", from: "b25", to: "j5" }]),
    rewired("distance-sensor", [{ op: "set", id: "r2", value: 100 }]),
    rewired("distance-sensor", [{ op: "set", id: "r2", value: 10000 }]),
    rewired("distance-sensor", [{ op: "disconnect", id: "w1" }, { op: "connect", from: "i24", to: "j5" }]),
  ];
  const seen = new Set();
  for (const circuit of wrong) {
    const frame = running.createRunner(circuit).tick(1 / 60);
    assert.ok(frame.faults.length > 0);
    for (const fault of frame.faults) {
      assert.ok(fault.rating in ratings, fault.rating);
      assert.match(fault.words, /^[A-Z].*\.$/);
      assert.match(fault.why, /^[A-Z0-9].*\.$/);
      seen.add(fault.rating);
    }
  }
  assert.deepEqual([...seen].sort(), ["adcPins", "lcdMinVolts", "pinHighVolts", "pinMaxVolts", "servoMinVolts", "sonarMinVolts"]);
});

test("a screen on 3.3 V shows nothing and says it needs 5 V, and one with no backlight wires says so", () => {
  const low = bench(rewired("lcd-screen", [{ op: "disconnect", id: "w1" }, { op: "connect", from: "j5", to: "bp5" }]));
  low.go(1.5);
  assert.equal(low.show("lcd1").lcd.contrast, "blank");
  assert.ok(faulted(low, /^lcd1 wired-wrong: Screen lcd1 has 3\.3 V and needs 5 V\..*Feed VDD from VBUS/), low.faults().join("\n"));
  const dark = bench(rewired("lcd-screen", [{ op: "disconnect", id: "w13" }]));
  dark.go(1.5);
  assert.equal(dark.show("lcd1").lcd.lit, false);
  assert.equal(dark.reading("lcd1").state, "ok");
  assert.match(dark.plain("lcd1"), /Its backlight is off: A \(pin 15\) wants 5 V and K \(pin 16\) ground\./);
  const unpowered = bench(rewired("lcd-screen", [{ op: "disconnect", id: "w4" }]));
  unpowered.go(1.5);
  assert.equal(unpowered.show("lcd1").lcd.rows[0].trim(), "");
  assert.match(unpowered.plain("lcd1"), /This screen has no power\./);
});

test("a screen that loses its power forgets everything, so the same program can't write to it until it starts it up again", () => {
  const b = bench(starter("lcd-screen"));
  assert.ok(b.until(() => b.show("lcd1").lcd?.rows[1].startsWith("count 1"), 4));
  b.edit([{ op: "disconnect", id: "w4" }]);
  b.go(0.3);
  assert.equal(b.show("lcd1").lcd.rows[0].trim(), "");
  b.edit([{ op: "connect", from: "e25", to: "bp25" }]);
  b.go(2.5);
  assert.equal(b.reading("lcd1").volts > 4.5, true);
  assert.deepEqual(b.show("lcd1").lcd.rows.map((/** @type {string} */ row) => row.trim()), ["", ""]);
});

test("Reset blanks the screen on the simulated chip as it does on the page, so the two agree when code next runs", () => {
  const b = bench(starter("lcd-screen"));
  assert.ok(b.until(() => b.show("lcd1").lcd?.rows[1].startsWith("count 1"), 4));
  const mark = b.heard.length;
  b.pico.stop();
  b.pico.softReset();
  b.runner.reset();
  for (let gone = 0; gone < 10 && b.pico.state() !== "ready"; gone += 0.005) b.pico.advance(0.005);
  assert.equal(b.pico.state(), "ready");
  b.pico.run("print('still here')");
  assert.ok(b.until(() => b.state.text.includes("still here"), 4), b.state.text);
  const told = b.heard.slice(mark).filter((/** @type {any} */ event) => event.type === "kit");
  assert.ok(told.length > 0, "the chip says what its screen holds after Reset");
  for (const event of told) assert.deepEqual(event.kit.lcds[0].rows.map((/** @type {string} */ row) => row.trim()), ["", ""]);
  assert.deepEqual(b.show("lcd1").lcd.rows.map((/** @type {string} */ row) => row.trim()), ["", ""]);
});

test("the screen's chip behaves like an HD44780: eight-bit until told, one line until told, busy after a clear, shifts, cursor and its own characters", () => {
  const lcd = picoKit.createLcd();
  let at = 0;
  /** @param {number} byte @param {boolean} [rs] */
  const half = (byte, rs = false) => {
    at += 100000;
    lcd.pulse(rs, byte, at);
  };
  /** @param {number} byte @param {boolean} [rs] */
  const send = (byte, rs = false) => {
    half(byte & 0xf0, rs);
    half((byte << 4) & 0xf0, rs);
    at += 2000000;
  };
  /** @param {string} text */
  const write = (text) => {
    for (const letter of text) send(letter.charCodeAt(0), true);
  };
  assert.equal(lcd.report("lcd1").on, false);
  for (let again = 0; again < 3; again += 1) half(0x30);
  half(0x20);
  send(0x0c);
  write("Hi");
  assert.deepEqual(lcd.report("lcd1").rows, ["Hi              ", "                "]);
  assert.equal(lcd.report("lcd1").lines, 1);
  send(0xc0);
  write("below");
  assert.equal(lcd.report("lcd1").rows[1].trim(), "", "one-line mode shows no second row");
  send(0x28);
  assert.equal(lcd.report("lcd1").rows[1], "below           ");
  send(0x0e);
  assert.deepEqual(lcd.report("lcd1").cursor, { row: 1, column: 5, blink: false, line: true });
  send(0x18);
  assert.deepEqual(lcd.report("lcd1").rows, ["i               ", "elow            "]);
  send(0x02);
  assert.equal(lcd.report("lcd1").rows[0], "Hi              ");
  send(0x40);
  for (const row of [0x04, 0x0e, 0x1f, 0x04, 0x04, 0x04, 0x04, 0x00]) send(row, true);
  send(0x80);
  send(0x00, true);
  send(0xdf, true);
  assert.equal(lcd.report("lcd1").rows[0].slice(0, 2), `${String.fromCharCode(0xe000)}°`);
  assert.deepEqual(lcd.report("lcd1").glyphs.slice(0, 8), [0x04, 0x0e, 0x1f, 0x04, 0x04, 0x04, 0x04, 0x00]);
  send(0x01);
  assert.equal(lcd.report("lcd1").rows[0].trim(), "");
  const before = lcd.report("lcd1").missed;
  half(0x00);
  half(0x10);
  half(0x40, true);
  half(0x10, true);
  assert.equal(lcd.report("lcd1").missed, before + 1, "a letter sent straight after a clear is lost, as on the real chip");
  assert.equal(lcd.report("lcd1").rows[0].trim(), "");
  at += 2000000;
  write("A");
  assert.equal(lcd.report("lcd1").rows[0], "A               ");
  send(0x08);
  assert.equal(lcd.report("lcd1").rows[0].trim(), "", "display off shows nothing");
});

test("the servo's horn turns to where the pulses send it, at a servo's speed, and only for 50 Hz pulses on 5 V", () => {
  const b = bench(starter("servo-sweep"));
  assert.ok(b.until(() => b.show("srv1").angle === 0, 2), JSON.stringify(b.show("srv1")));
  assert.deepEqual(b.show("srv1").servo, { pulse: 500, period: 20000 });
  assert.ok(b.until(() => b.state.text.includes("horn at 90"), 2));
  b.go(0.05);
  const part = b.show("srv1").angle;
  assert.ok(part > 0 && part < 90, `mid turn at ${part}`);
  assert.ok(b.until(() => b.show("srv1").angle === 90, 1));
  assert.ok(b.until(() => b.show("srv1").angle === 180, 2));
  assert.match(b.plain("srv1"), /This servo's horn is at 180°\. Each pulse is 2\.5 ms long/);
  assert.equal(b.state.error, null);
  assert.deepEqual(b.faults(), []);
  const fast = bench(starter("servo-sweep"), { code: starter("servo-sweep").code.replace("servo.freq(50)", "servo.freq(1000)").replace("500000 + round(degrees * 2000000 / 180)", "300000") });
  fast.go(1.5);
  assert.equal(fast.show("srv1").angle, 90);
  assert.match(fast.plain("srv1"), /is getting 1000 pulses a second on GP15 and wants 50, so it ignores them/);
  const idle = bench(starter("servo-sweep"), { code: "import time\ntime.sleep(5)\n" });
  idle.go(0.5);
  assert.match(idle.plain("srv1"), /waiting for pulses on GP15/);
});

test("a servo fed from the 3.3 V pin is caught and doesn't move until it gets 5 V", () => {
  const b = bench(rewired("servo-sweep", [{ op: "disconnect", id: "w2" }, { op: "connect", from: "b25", to: "j5" }]));
  b.go(2.5);
  assert.equal(b.show("srv1").angle, 90);
  assert.ok(faulted(b, /^srv1 wired-wrong: Servo srv1 has 3\.3 V on its red lead and needs 5 V\..*Move the red lead to VBUS/), b.faults().join("\n"));
  assert.match(b.plain("srv1"), /which isn't enough to move it\. It needs 5 V\./);
  const wires = b.circuit().wires;
  b.edit([{ op: "disconnect", id: wires[wires.length - 1].id }, { op: "connect", from: "b25", to: "j1" }]);
  assert.ok(b.until(() => b.show("srv1").angle !== 90, 3));
  assert.deepEqual(b.faults(), []);
});

test("the distance sensor answers a 10 microsecond trigger with an echo as long as the distance, through its two resistors", () => {
  const b = bench(starter("distance-sensor"));
  assert.ok(b.until(() => b.state.text.includes("20.0 cm"), 3), b.state.text);
  assert.deepEqual(b.faults(), []);
  for (const cm of [2, 57, 150, 399]) {
    b.edit([{ op: "set", id: "dist1", value: cm }]);
    b.state.text = "";
    assert.ok(b.until(() => /cm\r\n.*cm\r\n/s.test(b.state.text), 3), b.state.text);
    const said = Number(b.state.text.trim().split("\r\n").pop()?.split(" ")[0]);
    assert.ok(Math.abs(said - cm) <= 0.5, `${cm} cm read as ${said}`);
  }
  b.edit([{ op: "set", id: "dist1", value: 400 }]);
  b.state.text = "";
  assert.ok(b.until(() => b.state.text.includes("nothing in range"), 3), b.state.text);
  assert.equal(b.state.error, null);
  assert.match(b.plain("dist1"), /Nothing is within 4 m.*Echo reaches GP15 through r1 and r2, which leave 3\.3 V of its 5 V\./);
  assert.ok(b.show("dist1").sonar.pings > 5);
});

test("Echo wired straight to a Pico pin is caught: it says two resistors, a divider, are needed", () => {
  const b = bench(rewired("distance-sensor", [{ op: "remove", id: "r1" }, { op: "remove", id: "r2" }, { op: "disconnect", id: "w3" }, { op: "disconnect", id: "w5" }, { op: "connect", from: "i26", to: "b20" }]));
  b.go(1);
  const fault = b.state.frame.faults.find((/** @type {any} */ one) => one.kind === "pin-over");
  assert.ok(fault, b.faults().join("\n"));
  assert.equal(fault.part, "pico1");
  assert.equal(fault.rating, "pinMaxVolts");
  assert.equal(fault.words, "GP15 would get 5 V from dist1's Echo pin.");
  assert.match(fault.why, /Echo answers at the sensor's own 5 V.*It needs two resistors between them, as a divider: 1 kΩ from Echo to the pin, and 2 kΩ from the pin to ground\. That leaves 3\.3 V/);
  assert.match(b.state.text, /20\.0 cm/, "it still answers, as a real one would until the pin gives up");
  const one = bench(rewired("distance-sensor", [{ op: "remove", id: "r2" }, { op: "disconnect", id: "w5" }]));
  one.go(1);
  assert.ok(faulted(one, /^pico1 pin-over: GP15 would get 5 V from dist1's Echo pin\. There's a resistor in line \(r1\), but one resistor on its own doesn't lower the voltage.*It takes two resistors, as a divider/), one.faults().join("\n"));
  const high = bench(rewired("distance-sensor", [{ op: "set", id: "r2", value: 10000 }]));
  high.go(1);
  assert.ok(faulted(high, /^pico1 pin-over: GP15 would get 4\.5 V from dist1's Echo pin\. The two resistors leave 4\.5 V at the pin/), high.faults().join("\n"));
});

test("a divider that leaves too little, a sensor on 3.3 V and a trigger that's too short each get no answer and say why", () => {
  const weak = bench(rewired("distance-sensor", [{ op: "set", id: "r2", value: 100 }]));
  weak.go(1.5);
  assert.match(weak.state.text, /nothing in range/);
  assert.doesNotMatch(weak.state.text, /cm/);
  assert.ok(faulted(weak, /^dist1 wired-wrong: Distance sensor dist1's Echo only reaches GP15 at 0\.45 V\..*2 V or more/), weak.faults().join("\n"));
  const low = bench(rewired("distance-sensor", [{ op: "disconnect", id: "w1" }, { op: "connect", from: "i24", to: "j5" }]));
  low.go(1.5);
  assert.match(low.state.text, /nothing in range/);
  assert.doesNotMatch(low.state.text, /cm/);
  assert.ok(faulted(low, /^dist1 wired-wrong: Distance sensor dist1 has 3\.3 V and needs 5 V\..*two resistors \(a divider\)/), low.faults().join("\n"));
  assert.equal(low.state.frame.faults.some((/** @type {any} */ one) => one.kind === "pin-over"), false);
  const quick = bench(starter("distance-sensor"), { code: starter("distance-sensor").code.replace("    time.sleep_us(10)\n", "") });
  quick.go(1.5);
  assert.match(quick.state.text, /nothing in range/);
  assert.doesNotMatch(quick.state.text, /cm/);
  assert.equal(quick.show("dist1").sonar.pings, 0);
  assert.ok(quick.show("dist1").sonar.short > 0);
  assert.match(quick.plain("dist1"), /Trig has been pulsed, but for less than 10 millionths of a second each time/);
});

test("what's sent to the simulated Pico is cleaned: pins off the chip, too many of a part and junk are dropped", () => {
  assert.deepEqual(picoKit.cleanKit(null), { keypads: [], lcds: [], sonars: [], servos: [] });
  assert.deepEqual(picoKit.cleanKit({ keypads: "x", lcds: [3], sonars: [{ trig: 30, echo: 2 }, { trig: 2, echo: 2 }, { trig: -1, echo: 3 }], servos: [{ gpio: 1.5 }, { gpio: 99 }] }), { keypads: [], lcds: [], sonars: [], servos: [] });
  const cleaned = picoKit.cleanKit({
    keypads: [{ id: "kp1", lines: [2, 3, 40, "x"], down: [0, 16, -1, 5, 2.5] }, {}, {}],
    lcds: [{ id: "lcd1", rs: 10, rw: null, e: 11, data: [null, null, null, null, 12, 13, 14, 15, 16], writes: 1 }],
    sonars: [{ id: "dist1", trig: 14, echo: 15, micros: 99999999 }, { id: "dist2", trig: 1, echo: 2, micros: -4 }],
    servos: Array.from({ length: 75 }, (_, index) => ({ id: `srv${index}`, gpio: index % 30 })),
  });
  assert.deepEqual(cleaned.keypads[0], { id: "kp1", lines: [2, 3, null, null, null, null, null, null], down: [0, 5] });
  assert.equal(cleaned.keypads.length, 3);
  assert.deepEqual(cleaned.lcds, [{ id: "lcd1", rs: 10, rw: null, e: 11, data: [null, null, null, null, 12, 13, 14, 15], writes: false }]);
  assert.deepEqual(cleaned.sonars, [{ id: "dist1", trig: 14, echo: 15, micros: 38000 }, { id: "dist2", trig: 1, echo: 2, micros: null }]);
  assert.equal(cleaned.servos.length, 60, "as many as a circuit can hold, and no more");
});

test("a circuit with none of the kit sends the simulated Pico nothing new, so older benches still run", () => {
  const cosim = loop.createCosim();
  let sent = 0;
  const port = { pins: () => [], setInput() {}, setAdc() {}, setImu() {}, setStrips() {}, setSensors() {}, setAir() {}, setKit: () => void (sent += 1) };
  const plain = starters.find((/** @type {any} */ one) => one.id === "pico-blink").circuit;
  cosim.wire(port, loop.wiringOf(plain), null);
  assert.equal(sent, 0);
  cosim.wire(port, loop.wiringOf(starter("servo-sweep")), null);
  assert.equal(sent, 1);
  const bare = { ...port };
  delete (/** @type {any} */ (bare).setKit);
  loop.createCosim().wire(/** @type {any} */ (bare), loop.wiringOf(starter("servo-sweep")), null);
});

/**
 * @param {any} node
 * @param {any[]} out
 */
function flat(node, out = []) {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (Array.isArray(node)) {
    for (const one of node) flat(one, out);
    return out;
  }
  if (typeof node !== "object") {
    out.push({ text: String(node) });
    return out;
  }
  if (typeof node.type === "function") return flat(node.type(node.props), out);
  out.push({ tag: node.type, props: node.props });
  return flat(node.props?.children, out);
}

test("each kit part is drawn beside the board with a named lead to every hole, and shows what it's doing", () => {
  const spot = { x: 500, y: -70 };
  for (const kind of kit.kitKinds) {
    const legs = model.catalogue[kind].legs;
    const part = { id: `${model.catalogue[kind].prefix}1`, kind, at: model.footprint(kind, "full", "a24", 0), ...model.catalogue[kind].defaults };
    const drawn = flat(shapes.KitShape({ part, spot, bare: false, show: null }));
    const body = geometry.bodyOf(part, spot);
    assert.equal(body.shape, "box", kind);
    assert.ok(body.height <= 88, `${kind} fits above the board`);
    const starts = shapes.kitLeadStarts(part, spot, true);
    assert.equal(starts.length, legs.length, kind);
    assert.ok(starts.every((/** @type {any} */ start) => start.x > body.x && start.x < body.x + body.width), `${kind}'s leads leave from its body`);
    assert.equal(drawn.filter((one) => one.tag === "path").length, legs.length * 2, `${kind} has a lead a leg`);
    assert.equal(drawn.filter((one) => one.text !== undefined && /^[A-Za-z0-9+]{1,4}$/.test(one.text)).length >= legs.length, true, `${kind} names its leads`);
    assert.equal(flat(shapes.KitShape({ part, spot, bare: true, show: null })).filter((one) => one.tag === "path").length, 0, `${kind} in the tray has no leads`);
    assert.equal(typeof words.shortNames[kind], "string");
    assert.equal(symbols.symbolNames[kind], kind);
    const chip = symbols.symbolFor(kind, { at: [0, 0] });
    for (const leg of legs) if (kind !== "lcd" || !["d0", "d1", "d2", "d3"].includes(leg)) assert.ok(chip.pins[leg] !== undefined, `${kind}'s diagram has ${leg}`);
  }
  const lcd = { id: "lcd1", kind: "lcd", at: model.footprint("lcd", "full", "a24", 0) };
  const glyphs = Array.from({ length: 64 }, (_, index) => (index < 8 ? 0x1f : 0));
  const show = { lcd: { rows: [`Hi${String.fromCharCode(0xe000)}             `, "                "], contrast: "clear", lit: true, cursor: { row: 1, column: 3, blink: false, line: true }, glyphs } };
  assert.deepEqual(shapes.lcdCells(show.lcd).map((/** @type {any} */ cell) => [cell.row, cell.column, cell.char, cell.glyph === null ? 0 : cell.glyph.length]), [[0, 0, "H", 0], [0, 1, "i", 0], [0, 2, "", 8]]);
  assert.deepEqual(shapes.lcdCells({ ...show.lcd, contrast: "blank" }), []);
  const clear = flat(shapes.KitShape({ part: lcd, spot, bare: true, show }));
  assert.deepEqual(clear.filter((one) => one.text === "H" || one.text === "i").map((one) => one.text), ["H", "i"]);
  assert.equal(clear.filter((one) => one.tag === "rect" && one.props.width === "1.2").length, 40, "its own character is drawn dot by dot");
  const faint = flat(shapes.KitShape({ part: lcd, spot, bare: true, show: { lcd: { ...show.lcd, contrast: "faint" } } }));
  assert.equal(faint.find((one) => one.tag === "text" && one.props.class === "cs-lcd-char").props["fill-opacity"], 0.3);
  const servo = { id: "srv1", kind: "servo", at: model.footprint("servo", "full", "a24", 0) };
  const turned = flat(shapes.KitShape({ part: servo, spot, bare: true, show: { angle: 135 } }));
  assert.ok(turned.some((one) => one.tag === "g" && /^rotate\(45 /.test(one.props.transform ?? "")), "the horn is turned to the angle");
  assert.ok(turned.some((one) => one.text === "135"));
  const flatOut = flat(shapes.KitShape({ part: servo, spot, bare: true, show: { angle: 180 } }));
  const horn = flatOut.find((one) => one.tag === "rect" && one.props.rx === "3.2");
  const [, hub] = /^rotate\(90 ([\d.-]+) /.exec(flatOut.find((one) => one.tag === "g" && /^rotate/.test(one.props.transform ?? ""))?.props.transform ?? "") ?? [];
  const angle = flatOut.find((one) => one.tag === "text" && one.props["font-size"] === "11");
  assert.ok(Number(hub) + Number(hub) - (Number(horn.props.x) + 3.2) + 24 <= angle.props.x - 13, "the horn turned right round to the angle's side never covers its first figure");
  const pad = { id: "kp1", kind: "keypad", at: model.footprint("keypad", "full", "a24", 0) };
  const held = flat(shapes.KitShape({ part: pad, spot, bare: true, show: { keys: [5] } }));
  assert.equal(held.filter((one) => one.tag === "rect" && one.props.fill === "#ffd166").length, 1);
  const wide = model.applyOps(starter("lcd-screen"), [{ op: "add", kind: "servo", at: ["a41", "a42", "a43"] }]);
  assert.ok("circuit" in wide);
  const spots = geometry.offBoardSpots(wide.circuit);
  const gap = Math.abs(spots.get("srv1").x - spots.get("lcd1").x);
  assert.ok(gap >= geometry.kitBodies.lcd.width / 2 + geometry.kitBodies.servo.width / 2, `a wide screen and its neighbour don't overlap (${gap})`);
});

test("the keypad starter lets go of every row it isn't reading, so two keys held in one column never join a high pin to a low one", () => {
  const b = bench(starter("keypad"));
  b.go(0.2);
  b.press("kp1.1", true);
  b.press("kp1.5", true);
  const from = b.heard.length;
  b.go(1);
  const rows = b.heard.slice(from).filter((/** @type {any} */ event) => event.type === "frame").flatMap((/** @type {any} */ event) => event.pins.filter((/** @type {any} */ pin) => pin.gpio >= 2 && pin.gpio <= 5));
  assert.ok(rows.length > 20);
  assert.ok(rows.filter((/** @type {any} */ pin) => pin.mode === "in" && pin.pull === "up").length > rows.length * 0.8, `rows are inputs between readings: ${JSON.stringify(rows.slice(0, 4))}`);
  assert.equal(/value=1|\.on\(\)/.test(starter("keypad").code), false, "no row is ever driven high");
  assert.equal(b.state.error, null);
});

test("the screen's starter says what the real one's backlight needs", () => {
  assert.match(starters.find((/** @type {any} */ one) => one.id === "lcd-screen").about, /220 Ω in line with A/);
});
