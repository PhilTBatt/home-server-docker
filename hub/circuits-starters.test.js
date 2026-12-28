// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {import("./src/circuits/model.js").Circuit} Circuit
 * @typedef {import("./src/circuits/runner.js").RunFrame} RunFrame
 * @typedef {import("./src/circuits/pico-protocol.js").PicoEvent} PicoEvent
 * @typedef {import("./src/circuits/pico-protocol.js").PinReport} PinReport
 * @typedef {import("./src/circuits/pico-protocol.js").Motion} Motion
 */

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

const model = await bundled("./src/circuits/model.ts");
const running = await bundled("./src/circuits/runner.ts");
const loop = await bundled("./src/circuits/run-loop.ts");
const engine = await bundled("./src/circuits/pico-engine.ts");
/** @type {{ starters: readonly { id: string, name: string, about: string, circuit: Circuit }[] }} */
const { starters } = await bundled("./src/circuits/starters.ts");
const bootrom = readFileSync(new URL("bootrom-b1.bin", folder));
const firmware = readFileSync(new URL("micropython-rp2-pico-v1.29.0.bin", folder));
const notes = readFileSync(new URL("../docs/circuits.md", import.meta.url), "utf8");

const picoStarters = ["pico-blink", "button-and-led", "fading-led", "rainbow-strip", "tilt-sensor", "night-light"];

/** @param {string} id */
function starter(id) {
  const found = starters.find((one) => one.id === id);
  assert.ok(found, `there is a ${id} starter`);
  return found;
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
 * @param {Circuit} circuit
 * @param {Motion} [motion]
 */
function bench(circuit, motion = { ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 }) {
  const pico = bootedPico();
  const runner = running.createRunner(circuit);
  const wiring = loop.wiringOf(circuit);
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
  };
  const state = { text: "", error: /** @type {string | null} */ (null), running: false, frame: /** @type {RunFrame} */ (runner.frame()), time: 0, pins, faults: /** @type {string[]} */ ([]) };
  let taken = heard.length;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        for (const pin of event.pins) pins[pin.gpio] = pin;
        state.text += event.text;
        cosim.strips(event.strips, wiring, runner);
      } else if (event.type === "ended") {
        state.running = false;
        if (event.error !== null) state.error = event.error.message;
      } else if (event.type === "state" && event.state === "running") {
        state.running = true;
      }
    }
  };
  cosim.wire(port, wiring, null);
  pico.setMotion(motion);
  pico.run(circuit.code);
  const api = {
    state,
    runner,
    /** @param {Motion} next */
    motion(next) {
      pico.setMotion(next);
    },
    /** @param {string} id */
    reading(id) {
      return state.frame.parts.find((part) => part.id === id);
    },
    /**
     * @param {number} seconds
     * @param {(frame: RunFrame) => void} [each]
     */
    go(seconds, each) {
      const step = 1 / 60;
      for (let gone = 0; gone < seconds - 1e-9; gone += step) {
        pico.advance(step);
        drain();
        cosim.before(runner, port);
        const frame = runner.tick(step);
        cosim.after(frame, port, wiring);
        cosim.wire(port, wiring, frame);
        state.frame = frame;
        state.time = frame.time;
        for (const fault of frame.faults) if (!state.faults.includes(`${fault.part} ${fault.kind}`)) state.faults.push(`${fault.part} ${fault.kind}`);
        each?.(frame);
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

test("every starter passes readCircuit, unchanged", () => {
  assert.ok(starters.length >= 12);
  for (const one of starters) {
    const read = model.readCircuit(one.circuit);
    assert.ok("circuit" in read, `${one.id}: ${"problem" in read ? read.problem : ""}`);
    assert.deepEqual(read.circuit, one.circuit);
  }
  assert.equal(new Set(starters.map((one) => one.id)).size, starters.length, "ids are unique");
  assert.equal(new Set(starters.map((one) => one.name)).size, starters.length, "names are unique");
});

test("the Pico starters each have code and a full board, and are listed in the notes", () => {
  for (const id of picoStarters) {
    const one = starter(id);
    assert.equal(one.circuit.board, "full", id);
    assert.ok(one.circuit.parts.some((part) => part.kind === "pico"), `${id} has a Pico`);
    assert.ok(one.circuit.code.trim() !== "", `${id} has code`);
    assert.ok(notes.includes(one.name), `docs/circuits.md lists ${one.name}`);
  }
});

test("each description is one dry, plain sentence or two, with no exclamation marks and British spelling", () => {
  for (const one of starters) {
    assert.ok(!/!/.test(one.about), `${one.id} has no exclamation mark`);
    assert.ok(!/\bcolor|\bcenter\b|\bmeter\b/i.test(one.about), `${one.id} spells it the British way`);
    assert.ok(/^[A-Z].*\.$/.test(one.about), `${one.id} starts with a capital and ends with a full stop`);
    assert.ok(one.about.length <= 140, `${one.id} is short: ${one.about.length}`);
    assert.ok(!one.about.includes("\n"), `${one.id} is one line`);
  }
});

/** @param {Circuit} circuit */
function netsOf(circuit) {
  /** @type {Map<string, string>} */
  const parent = new Map();
  /** @param {string} one @returns {string} */
  const find = (one) => {
    let at = one;
    while (parent.has(at)) at = /** @type {string} */ (parent.get(at));
    return at;
  };
  /** @param {string} a @param {string} b */
  const join = (a, b) => {
    if (find(a) !== find(b)) parent.set(find(a), find(b));
  };
  for (const wire of circuit.wires) join(model.stripOf(wire.from), model.stripOf(wire.to));
  for (const part of circuit.parts) if (part.kind === "button") join(model.stripOf(part.at[0]), model.stripOf(part.at[2]));
  for (const part of circuit.parts) if (part.kind === "button") join(model.stripOf(part.at[1]), model.stripOf(part.at[3]));
  const pico = /** @type {import("./src/circuits/model.js").Part} */ (circuit.parts.find((part) => part.kind === "pico"));
  /** @param {string} hole */
  const net = (hole) => find(model.stripOf(hole));
  /** @param {string} name */
  const pin = (name) => model.picoPins.filter((/** @type {any} */ one) => one.name === name).map((/** @type {any} */ one) => net(pico.at[one.pin - 1]));
  /** @param {string} id @param {string} leg */
  const leg = (id, leg) => {
    const part = /** @type {import("./src/circuits/model.js").Part} */ (circuit.parts.find((one) => one.id === id));
    return net(part.at[model.catalogue[part.kind].legs.indexOf(leg)]);
  };
  return { net, pin, leg, ground: new Set([...pin("GND"), ...pin("AGND")]) };
}

test("the Pico starters are wired as their descriptions say", () => {
  for (const id of picoStarters) {
    const { circuit } = starter(id);
    const nets = netsOf(circuit);
    for (const led of circuit.parts.filter((part) => part.kind === "led")) {
      assert.ok(nets.ground.has(nets.leg(led.id, "k")), `${id}: ${led.id}'s cathode goes to a Pico GND`);
      const feed = circuit.parts.filter((part) => part.kind === "resistor" && (nets.leg(part.id, "a") === nets.leg(led.id, "a") || nets.leg(part.id, "b") === nets.leg(led.id, "a")));
      assert.equal(feed.length, 1, `${id}: ${led.id} has one resistor in series`);
      assert.ok((feed[0].value ?? 0) >= 220, `${id}: of 220 Ω or more`);
      const other = nets.leg(feed[0].id, "a") === nets.leg(led.id, "a") ? nets.leg(feed[0].id, "b") : nets.leg(feed[0].id, "a");
      const gpios = [...circuit.code.matchAll(/Pin\((\d+), Pin\.OUT\)|PWM\(Pin\((\d+)\)\)/g)].map((found) => found[1] ?? found[2]);
      assert.ok(gpios.some((gpio) => nets.pin(`GP${gpio}`).includes(other)), `${id}: ${led.id}'s resistor goes to a pin the code drives (${gpios.join(", ")})`);
    }
  }
  const blink = netsOf(starter("pico-blink").circuit);
  assert.ok(blink.pin("GP15").includes(blink.leg("r1", "a")));
  const button = netsOf(starter("button-and-led").circuit);
  assert.ok(button.pin("GP14").includes(button.leg("btn1", "a1")), "the button's first side is on GP14");
  assert.ok(button.ground.has(button.leg("btn1", "a2")), "its other side is on GND, so a press joins GP14 to GND");
  const strip = netsOf(starter("rainbow-strip").circuit);
  assert.ok(strip.pin("VBUS").includes(strip.leg("px1", "v")), "the strip takes 5 V from VBUS");
  assert.ok(strip.pin("GP0").includes(strip.leg("r1", "b")) && strip.leg("r1", "a") === strip.leg("px1", "d"), "GP0 reaches DIN through r1");
  assert.ok(!strip.pin("GP0").includes(strip.leg("px1", "d")) && starter("rainbow-strip").circuit.parts.find((part) => part.id === "r1")?.value === 330, "and not around it");
  assert.ok(strip.ground.has(strip.leg("px1", "g")));
  assert.deepEqual(loop.wiringOf(starter("rainbow-strip").circuit).strips, [{ gpio: 0, part: "px1" }]);
  const tilt = netsOf(starter("tilt-sensor").circuit);
  assert.ok(tilt.pin("3V3(OUT)").includes(tilt.leg("imu1", "vcc")), "the MPU-6050's VCC is on 3V3");
  assert.ok(tilt.ground.has(tilt.leg("imu1", "gnd")));
  assert.deepEqual(loop.wiringOf(starter("tilt-sensor").circuit).imus, [{ part: "imu1", sda: 4, scl: 5, ad0: false }]);
  const night = netsOf(starter("night-light").circuit);
  assert.ok(night.pin("GP26").includes(night.leg("ldr1", "b")) && night.pin("GP26").includes(night.leg("r2", "a")), "the divider's middle is GP26");
  assert.ok(night.pin("3V3(OUT)").includes(night.leg("ldr1", "a")), "the light sensor is on the 3V3 side");
  assert.ok(night.ground.has(night.leg("r2", "b")) && starter("night-light").circuit.parts.find((part) => part.id === "r2")?.value === 10000, "and 10 kΩ to GND");
});

test("the runner solves every starter without faults, the Pico ones with their pins driven both ways", () => {
  for (const one of starters) {
    const runner = running.createRunner(one.circuit);
    let frame = runner.frame();
    for (let step = 0; step < 30; step += 1) frame = runner.tick(1 / 60);
    assert.equal(frame.solved, true, `${one.id}: ${frame.words}`);
    assert.deepEqual(frame.faults, [], `${one.id} has no faults`);
    if (!picoStarters.includes(one.id)) continue;
    for (const level of /** @type {const} */ ([0, 1])) {
      runner.setPins(Array.from({ length: 30 }, (_, gpio) => ({ gpio, mode: /** @type {const} */ ("out"), pull: /** @type {const} */ ("none"), level, duty: level, edges: 0, use: /** @type {const} */ ("gpio") })).filter((pin) => [0, 15, 16, 25].includes(pin.gpio)));
      for (let step = 0; step < 30; step += 1) frame = runner.tick(1 / 60);
      assert.equal(frame.solved, true, `${one.id} at level ${level}: ${frame.words}`);
      assert.deepEqual(frame.faults, [], `${one.id} at level ${level} has no faults`);
    }
  }
});

test("Pico blink: GP15 toggles every half second, the LED with it, and GP25 takes turns", () => {
  const run = bench(starter("pico-blink").circuit);
  run.go(0.8);
  /** @type {{ at: number, level: number }[]} */
  const changes = [];
  /** @type {number | null} */
  let was = null;
  let opposite = 0;
  let samples = 0;
  run.go(3.2, (frame) => {
    const level = run.state.pins[15].level;
    if (level !== was) changes.push({ at: frame.time, level });
    was = level;
    samples += 1;
    if (run.state.pins[25].level !== level) opposite += 1;
  });
  assert.equal(run.state.error, null);
  const gaps = changes.slice(2).map((change, index) => change.at - changes[index + 1].at);
  assert.ok(gaps.length >= 4, `GP15 changed ${changes.length} times`);
  for (const gap of gaps) assert.ok(Math.abs(gap - 0.5) <= 0.1, `GP15 toggles every 0.5 s: ${gaps.map((one) => one.toFixed(2)).join(", ")}`);
  const litNow = run.reading("led1")?.state === "lit";
  assert.equal(litNow, run.state.pins[15].level === 1, "the LED follows GP15");
  assert.ok(opposite / samples > 0.85, `GP25 is the opposite of GP15 most of the time (${opposite}/${samples})`);
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

test("Button and LED: the LED follows the button, and the code says so", () => {
  const run = bench(starter("button-and-led").circuit);
  run.go(0.6);
  assert.equal(run.state.error, null);
  assert.equal(run.reading("led1")?.state, "off", "dark before the press");
  for (let turn = 0; turn < 2; turn += 1) {
    run.runner.press("btn1", true);
    run.go(0.3);
    assert.equal(run.reading("led1")?.state, "lit", "lit while held");
    assert.equal(run.state.pins[16].level, 1);
    run.runner.press("btn1", false);
    run.go(0.3);
    assert.equal(run.reading("led1")?.state, "off", "dark once let go");
  }
  assert.deepEqual(linesOf(run.state.text), ["pressed", "released", "pressed", "released"]);
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

test("Fading LED: the PWM duty on GP15 rises and falls, and the light with it", () => {
  const run = bench(starter("fading-led").circuit);
  run.go(0.5);
  /** @type {{ at: number, duty: number, light: number }[]} */
  const seen = [];
  run.go(2.5, (frame) => seen.push({ at: frame.time, duty: run.state.pins[15].duty, light: frame.parts.find((part) => part.id === "led1")?.light ?? 0 }));
  assert.equal(run.state.error, null);
  assert.equal(run.state.pins[15].use, "pwm");
  const duties = seen.map((one) => one.duty);
  assert.ok(Math.max(...duties) > 0.8 && Math.min(...duties) < 0.05, `the duty swings from ${Math.min(...duties)} to ${Math.max(...duties)}`);
  assert.ok(new Set(duties.map((duty) => duty.toFixed(2))).size >= 15, "in many small steps");
  const lights = seen.map((one) => one.light);
  assert.ok(Math.max(...lights) > 3 * Math.min(...lights) && Math.max(...lights) > 0.05, `the LED brightens and dims: ${Math.min(...lights)} to ${Math.max(...lights)}`);
  let turns = 0;
  let low = false;
  for (const duty of duties) {
    if (duty < 0.1) low = true;
    else if (duty > 0.9 && low) {
      low = false;
      turns += 1;
    }
  }
  assert.ok(turns >= 1 && turns <= 2, `one or two breaths in 2.5 s: ${turns}`);
  let jumps = 0;
  for (let index = 1; index < duties.length; index += 1) if (Math.abs(duties[index] - duties[index - 1]) > 0.12) jumps += 1;
  assert.equal(jumps, 0, "smoothly, with no jumps in the duty");
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

test("Rainbow strip: 8 pixels decode, all lit, changing, and well inside the USB port's budget", () => {
  const run = bench(starter("rainbow-strip").circuit);
  /** @type {string[]} */
  const looks = [];
  let most = 0;
  run.go(2.5, (frame) => {
    const pixels = frame.parts.find((part) => part.id === "px1")?.rgb ?? [];
    if (pixels.length > 0) looks.push(pixels.join(","));
    most = Math.max(most, Math.abs(frame.parts.find((part) => part.id === "px1")?.amps ?? 0));
  });
  assert.equal(run.state.error, null);
  const last = run.reading("px1")?.rgb ?? [];
  assert.equal(last.length, 24, "eight pixels decoded");
  const pixels = Array.from({ length: 8 }, (_, index) => last.slice(index * 3, index * 3 + 3));
  for (const pixel of pixels) assert.ok(pixel.reduce((sum, value) => sum + value, 0) > 0, "every pixel is lit");
  assert.ok(new Set(pixels.map((pixel) => pixel.join(","))).size === 8, "in eight different colours");
  assert.ok(new Set(looks).size >= 20, `the colours move: ${new Set(looks).size} different frames`);
  assert.ok(most > 0.05 && most < 0.065, `the strip draws ${most.toFixed(3)} A`);
  assert.ok(running.stripAmps(8, new Uint8Array(24).fill(80)) < 0.45, "even all white at LEVEL stays under 450 mA");
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

/**
 * @param {string} text
 * @returns {{ pitch: number, roll: number }[]}
 */
function angles(text) {
  return linesOf(text).flatMap((line) => {
    const found = /^pitch (-?\d+\.\d) roll (-?\d+\.\d)$/.exec(line);
    return found === null ? [] : [{ pitch: Number(found[1]), roll: Number(found[2]) }];
  });
}

test("Tilt sensor: pitch and roll follow the motion, and the LED lights past 30°", () => {
  const run = bench(starter("tilt-sensor").circuit);
  run.go(1);
  assert.equal(run.state.error, null);
  const flat = angles(run.state.text).slice(-2);
  assert.ok(flat.length === 2, `it prints pitch and roll: ${JSON.stringify(run.state.text.slice(-80))}`);
  for (const one of flat) assert.ok(Math.abs(one.pitch) < 3 && Math.abs(one.roll) < 3, `flat reads about 0, 0: ${JSON.stringify(one)}`);
  assert.equal(run.reading("led1")?.state, "off", "dark when flat");
  const tilt = (/** @type {number} */ degrees, /** @type {"ax" | "ay"} */ axis) => {
    const radians = (degrees * Math.PI) / 180;
    run.motion({ ax: 0, ay: 0, gx: 0, gy: 0, gz: 0, [axis]: Math.sin(radians), az: Math.cos(radians) });
    const from = run.state.text.length;
    run.go(0.8);
    return { last: angles(run.state.text.slice(from)).at(-1), led: run.reading("led1")?.state };
  };
  const small = tilt(20, "ay");
  assert.ok(small.last !== undefined && Math.abs(small.last.pitch - 20) < 3, `20° of pitch reads ${JSON.stringify(small.last)}`);
  assert.equal(small.led, "off", "20° is not enough");
  const big = tilt(40, "ay");
  assert.ok(big.last !== undefined && Math.abs(big.last.pitch - 40) < 3, `40° of pitch reads ${JSON.stringify(big.last)}`);
  assert.equal(big.led, "lit", "40° of pitch lights the LED");
  const rolled = tilt(-45, "ax");
  assert.ok(rolled.last !== undefined && Math.abs(rolled.last.roll + 45) < 3 && Math.abs(rolled.last.pitch) < 3, `45° of roll reads ${JSON.stringify(rolled.last)}`);
  assert.equal(rolled.led, "lit", "so does 45° of roll the other way");
  const back = tilt(0, "ax");
  assert.equal(back.led, "off", "and it goes out when level again");
  assert.deepEqual(run.state.faults, []);
  run.stop();
});

test("Night light: the LED is off in the light and on in the dark", () => {
  const circuit = starter("night-light").circuit;
  const run = bench(circuit);
  run.go(1);
  assert.equal(run.state.error, null);
  const bright = linesOf(run.state.text).at(-1) ?? "";
  assert.match(bright, /^light \d+$/);
  assert.ok(Number(bright.split(" ")[1]) > 30000, `a bright reading: ${bright}`);
  assert.equal(run.reading("led1")?.state, "off", "off in the light");
  run.runner.setCircuit({ ...circuit, parts: circuit.parts.map((part) => (part.id === "ldr1" ? { ...part, set: 0.2 } : part)) });
  const from = run.state.text.length;
  run.go(1);
  const dark = linesOf(run.state.text.slice(from)).at(-1) ?? "";
  assert.ok(Number(dark.split(" ")[1]) < 5000, `a dark reading: ${dark}`);
  assert.equal(run.reading("led1")?.state, "lit", "on in the dark");
  assert.deepEqual(run.state.faults, []);
  run.stop();
});
