// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {typeof import("./src/circuits/runner.js")} RunnerModule
 * @typedef {typeof import("./src/circuits/model.js")} Model
 * @typedef {typeof import("./src/circuits/ratings.js")} Ratings
 * @typedef {import("./src/circuits/runner.js").Runner} Runner
 * @typedef {import("./src/circuits/runner.js").RunFrame} RunFrame
 * @typedef {import("./src/circuits/runner.js").PartReading} PartReading
 * @typedef {import("./src/circuits/model.js").Circuit} Circuit
 * @typedef {import("./src/circuits/model.js").Op} Op
 * @typedef {import("./src/circuits/model.js").Netlist} Netlist
 * @typedef {import("./src/circuits/pico-protocol.js").PinReport} PinReport
 */

const here = new URL(".", import.meta.url).pathname;

/**
 * @param {string} entry
 * @param {"browser" | "node"} [platform]
 * @returns {Promise<any>}
 */
async function bundled(entry, platform = "browser") {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", platform, write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @type {RunnerModule} */
const runner = await bundled("./src/circuits/runner.ts");
/** @type {Model} */
const model = await bundled("./src/circuits/model.ts");
/** @type {Ratings} */
const { ratings } = await bundled("./src/circuits/ratings.ts");
/** @type {{ starters: readonly { id: string, circuit: Circuit }[] }} */
const { starters } = await bundled("./src/circuits/starters.ts");
/** @type {{ readFrame(value: unknown): unknown, frameMost: Record<string, number>, frameMostBytes: number }} */
const live = await bundled("../api/src/modules/circuits/live.ts", "node");

const sixtieth = 1 / 60;

/**
 * @param {readonly Op[]} ops
 * @param {"half" | "full"} [board]
 * @returns {Circuit}
 */
function made(ops, board = "half") {
  const result = model.applyOps(model.emptyCircuit(board), ops);
  if ("problem" in result) throw new Error(result.problem);
  return result.circuit;
}

/**
 * @param {number} [volts]
 * @returns {Op}
 */
function battery(volts = 9) {
  return { op: "add", kind: "battery", at: ["tp1", "tn1"], value: volts };
}

/**
 * @param {RunFrame} frame
 * @param {string} id
 * @returns {PartReading}
 */
function part(frame, id) {
  const found = frame.parts.find((one) => one.id === id);
  assert.ok(found, `${id} is in the frame`);
  return found;
}

/**
 * @param {Runner} running
 * @param {number} seconds
 * @param {number} [each]
 * @returns {RunFrame}
 */
function run(running, seconds, each = sixtieth) {
  let frame = running.frame();
  for (let ticks = Math.round(seconds / each); ticks > 0; ticks -= 1) frame = running.tick(each);
  return frame;
}

/**
 * @param {number} gpio
 * @param {Partial<PinReport>} [fields]
 * @returns {PinReport}
 */
function pin(gpio, fields = {}) {
  return { gpio, mode: "out", pull: "none", level: 1, duty: 1, edges: 0, use: "gpio", ...fields };
}

/**
 * @param {number} gpio
 * @param {number} duty
 * @param {number} [edges]
 * @returns {PinReport}
 */
function pwm(gpio, duty, edges = 200) {
  return pin(gpio, { level: duty >= 0.5 ? 1 : 0, duty, edges, use: "pwm" });
}

/**
 * @param {number} actual
 * @param {number} wanted
 * @param {number} fraction
 * @param {string} [what]
 */
function near(actual, wanted, fraction, what = "") {
  assert.ok(Math.abs(actual - wanted) <= Math.abs(wanted) * fraction + 1e-12, `${what} ${actual} is within ${fraction * 100}% of ${wanted}`);
}

/**
 * @param {RunFrame} frame
 * @param {string} kind
 */
function faultOf(frame, kind) {
  return frame.faults.find((fault) => fault.kind === kind);
}

/**
 * @param {string} colour
 * @param {number} volts
 * @param {number} ohms
 * @returns {number}
 */
function ledAmps(colour, volts, ohms) {
  const led = /** @type {Record<string, { is: number, n: number, rs: number }>} */ (model.models.led)[colour];
  const thermal = (1.38064852e-23 / 1.6021766208e-19) * 300.15;
  let low = 0;
  let high = volts / ohms;
  for (let round = 0; round < 200; round += 1) {
    const amps = (low + high) / 2;
    const needs = amps * (ohms + led.rs) + led.n * thermal * Math.log(amps / led.is + 1);
    if (needs > volts) high = amps;
    else low = amps;
  }
  return (low + high) / 2;
}

const ledOn9 = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 330 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }, { op: "connect", from: "a9", to: "tn9" }]);

const picoOps = /** @type {Op[]} */ ([{ op: "add", kind: "pico", at: /** @type {string[]} */ (model.footprint("pico", "half", "c1", 0)) }]);

/**
 * @param {number} column
 * @param {number} ohms
 * @param {number} to
 * @param {string} [colour]
 * @returns {Op[]}
 */
function ledFromTop(column, ohms, to, colour = "red") {
  return /** @type {Op[]} */ ([
    { op: "add", kind: "resistor", at: [`a${column}`, `a${to}`], value: ohms },
    { op: "add", kind: "led", at: [`b${to}`, `b${to + 1}`], colour },
    { op: "connect", from: `a${to + 1}`, to: `tn${to + 1}` },
  ]);
}

const picoGround = /** @type {Op} */ ({ op: "connect", from: "a3", to: "tn3" });
const picoLed = made([...picoOps, picoGround, ...ledFromTop(20, 330, 22)]);

test("the runner has no DOM, timers or worker in it", async () => {
  const { readFileSync } = await import("node:fs");
  for (const file of ["runner.ts", "ratings.ts", "units.ts"]) {
    const source = readFileSync(new URL(`./src/circuits/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\bdocument\.|\bwindow\.|setTimeout|setInterval|requestAnimationFrame|Worker|Date\.now|Math\.random|performance\./);
    assert.doesNotMatch(source, /^\s*\/\/|\s\/\/\s|\/\*/m);
  }
});

test("an LED with 330 Ω on 9 V reads about 21 mA and is fine", () => {
  const running = runner.createRunner(ledOn9);
  const frame = run(running, 0.5);
  const led = part(frame, "led1");
  near(led.amps, ledAmps("red", 9, 330 + 1.7 + 0.02), 0.005, "amps");
  near(led.amps, 0.021, 0.02, "amps");
  assert.equal(led.state, "lit");
  assert.equal(led.light, 1);
  assert.equal(frame.solved, true);
  assert.equal(frame.words, null);
  assert.deepEqual(frame.faults, []);
  near(frame.time, 0.5, 1e-9, "time");
  const said = runner.plainReading(ledOn9, frame, "led1");
  assert.equal(said.title, "LED led1");
  assert.match(said.lines[0], /^This LED is getting 21 mA, which is fine/);
  assert.match(said.lines[1], /^2 V across it, 21 mA through it, 42 mW\.$/);
  near(part(frame, "bat1").amps, led.amps, 1e-6, "battery gives what the LED takes");
  near(part(frame, "r1").volts, led.amps * 330, 1e-6, "resistor volts");
  assert.deepEqual(frame.wires.map((wire) => wire.id), ["w1"]);
  near(/** @type {{ amps: number }} */ (frame.wires[0]).amps, led.amps, 1e-6, "wire amps");
  assert.deepEqual(runner.whyNot(ledOn9, frame), ["Everything that can light, spin or sound is doing so."]);
  assert.deepEqual(runner.whyNot(ledOn9, frame, "led1"), ["LED led1 is lit: it's getting 21 mA."]);
  for (let ticks = 0; ticks < 3600; ticks += 1) running.tick(sixtieth);
  assert.equal(part(running.frame(), "led1").state, "lit");
  assert.ok(/** @type {number} */ (part(running.frame(), "led1").heat) < 0.6);
});

test("a dimmer LED is fine and says so plainly", () => {
  const circuit = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 560 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }, { op: "connect", from: "a9", to: "tn9" }]);
  const frame = run(runner.createRunner(circuit), 0.1);
  assert.match(runner.plainReading(circuit, frame, "led1").lines[0], /^This LED is getting 13 mA, which is fine\.$/);
  const light = /** @type {number} */ (part(frame, "led1").light);
  near(light, (part(frame, "led1").amps / 0.02) ** 0.6, 1e-9, "light");
  assert.ok(light > 0.7 && light < 0.8);
});

test("an LED straight across 9 V flashes, burns out at once and stays open until mended", () => {
  const circuit = made([battery(), { op: "add", kind: "led", at: ["tp5", "tn5"], colour: "red" }]);
  const running = runner.createRunner(circuit);
  const flash = running.tick(sixtieth);
  assert.equal(part(flash, "led1").state, "lit");
  assert.equal(part(flash, "led1").light, 1);
  assert.equal(part(flash, "led1").heat, 1);
  assert.ok(part(flash, "led1").amps > 1);
  assert.match(runner.plainReading(circuit, flash, "led1").lines[0], /which is too much\. It won't last\.$/);
  assert.equal(running.frame(), flash);
  const after = running.tick(sixtieth);
  assert.equal(part(after, "led1").state, "burnt");
  assert.equal(part(after, "led1").light, 0);
  assert.ok(Math.abs(part(after, "led1").amps) < 1e-5);
  const fault = faultOf(after, "led-burnt");
  assert.ok(fault);
  assert.equal(fault.part, "led1");
  assert.equal(fault.rating, "ledMaxAmps");
  assert.equal(fault.words, "LED led1 has burnt out.");
  assert.match(fault.why, /^It was getting 1\.2 A and 30 mA is the most it's rated for\./);
  const later = run(running, 5);
  assert.equal(part(later, "led1").state, "burnt");
  assert.match(runner.whyNot(circuit, later, "led1")[0], /burnt out/);
  assert.match(runner.plainReading(circuit, later, "led1").lines[0], /^This LED has burnt out\. Fit a new one\.$/);
  running.mend("led1");
  assert.equal(part(running.frame(), "led1").state, "lit");
  assert.deepEqual(running.frame().faults, []);
  running.tick(sixtieth);
  assert.equal(part(running.tick(sixtieth), "led1").state, "burnt");
  running.mend();
  assert.equal(part(running.frame(), "led1").state, "lit");
});

test("an LED a little over its limit lasts a few seconds, then burns", () => {
  const circuit = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 150 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }, { op: "connect", from: "a9", to: "tn9" }]);
  const running = runner.createRunner(circuit);
  const first = running.tick(sixtieth);
  const amps = part(first, "led1").amps;
  assert.ok(amps > 0.04 && amps < 0.05);
  const over = (amps / 0.03) ** 2;
  const expected = -runner.runnerRules.ledHeatSeconds * Math.log(1 - 1 / over);
  assert.ok(expected > 1.5 && expected < 4);
  let burntAt = -1;
  let last = 0;
  for (let ticks = 0; ticks < 600 && burntAt < 0; ticks += 1) {
    const frame = running.tick(sixtieth);
    const led = part(frame, "led1");
    if (led.state === "burnt") burntAt = frame.time;
    else {
      assert.ok(/** @type {number} */ (led.heat) >= last);
      last = /** @type {number} */ (led.heat);
    }
  }
  near(burntAt, expected, 0.03, "burn time");
  assert.match(/** @type {{ why: string }} */ (faultOf(running.frame(), "led-burnt")).why, /^It was getting 4\d mA/);
});

test("an LED exactly at its limit never burns, and a white one has the lower limit", () => {
  const red = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 240 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }, { op: "connect", from: "a9", to: "tn9" }]);
  const running = runner.createRunner(red);
  const frame = run(running, 60, 0.25);
  assert.ok(part(frame, "led1").amps < 0.03 && part(frame, "led1").amps > 0.027);
  assert.equal(part(frame, "led1").state, "lit");
  const white = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 200 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "white" }, { op: "connect", from: "a9", to: "tn9" }]);
  const other = runner.createRunner(white);
  const start = other.tick(sixtieth);
  assert.ok(part(start, "led1").amps > 0.025 && part(start, "led1").amps < 0.03);
  const end = run(other, 60, 0.25);
  assert.equal(part(end, "led1").state, "burnt");
  assert.equal(/** @type {{ rating: string }} */ (faultOf(end, "led-burnt")).rating, "ledMaxAmpsWhite");
});

test("a resistor past a quarter watt heats, smokes, keeps conducting and recovers", () => {
  const circuit = made([battery(), { op: "add", kind: "button", at: ["e10", "e12", "f10", "f12"] }, { op: "connect", from: "tp10", to: "a10" }, { op: "add", kind: "resistor", at: ["g12", "bn12"], value: 100 }, { op: "connect", from: "bn20", to: "tn20" }]);
  const running = runner.createRunner(circuit);
  assert.equal(part(run(running, 1), "r1").heat, 0);
  running.press("btn1", true);
  const first = running.tick(sixtieth);
  const watts = part(first, "r1").watts;
  near(watts, (9 / 101.811) ** 2 * 100, 0.01, "watts");
  assert.equal(part(first, "r1").state, "ok");
  assert.match(runner.plainReading(circuit, first, "r1").lines[0], /more than its quarter watt/);
  const expected = -runner.runnerRules.resistorHeatSeconds * Math.log(1 - 0.25 / watts);
  let smokedAt = -1;
  for (let ticks = 0; ticks < 600 && smokedAt < 0; ticks += 1) {
    const frame = running.tick(sixtieth);
    if (part(frame, "r1").state === "smoking") smokedAt = frame.time - 1;
  }
  near(smokedAt, expected, 0.05, "smoke time");
  const smoking = running.frame();
  assert.equal(part(smoking, "r1").heat, 1);
  near(part(smoking, "r1").watts, watts, 1e-6, "it still conducts");
  const fault = faultOf(smoking, "resistor-hot");
  assert.ok(fault);
  assert.equal(fault.rating, "resistorWatts");
  assert.equal(fault.words, "Resistor r1 is smoking.");
  assert.match(fault.why, /^It's turning 0\.7\d? W into heat and it's a quarter-watt part\./);
  assert.match(runner.plainReading(circuit, smoking, "r1").lines[0], /^This resistor is smoking: 0\.7\d? W in a quarter-watt part\.$/);
  run(running, 5);
  running.press("btn1", false);
  assert.equal(part(run(running, 1), "r1").state, "smoking");
  const cooled = run(running, 4);
  assert.equal(part(cooled, "r1").state, "ok");
  assert.equal(faultOf(cooled, "resistor-hot"), undefined);
  assert.ok(/** @type {number} */ (part(cooled, "r1").heat) < 0.5);
  running.press("btn1", true);
  run(running, 3);
  assert.equal(part(running.frame(), "r1").state, "smoking");
  running.mend("r1");
  assert.equal(part(running.frame(), "r1").state, "ok");
  assert.equal(part(running.frame(), "r1").heat, 0);
});

test("a resistor at exactly its rating never smokes", () => {
  const circuit = made([{ op: "add", kind: "supply", at: ["tp1", "tn1"], value: 2 }, { op: "add", kind: "resistor", at: ["tp5", "tn5"], value: 101 }]);
  const frame = run(runner.createRunner(circuit), 60, 0.25);
  assert.ok(part(frame, "r1").watts < 0.25 && part(frame, "r1").watts > 0.24);
  assert.equal(part(frame, "r1").state, "ok");
  assert.ok(/** @type {number} */ (part(frame, "r1").heat) > 0.95);
});

test("a wire across a battery is caught as a short", () => {
  const circuit = made([battery(), { op: "connect", from: "tp5", to: "tn5" }]);
  const frame = runner.createRunner(circuit).tick(sixtieth);
  const fault = faultOf(frame, "short");
  assert.ok(fault);
  assert.equal(fault.part, "bat1");
  assert.equal(fault.rating, "shortOhms");
  assert.equal(fault.words, "Battery bat1 is shorted.");
  assert.match(fault.why, /next to no resistance \(0\.02 Ω\), so 5\.2 A is pouring straight through/);
  near(part(frame, "bat1").amps, 9 / 1.72, 1e-6, "short amps");
  const said = runner.plainReading(circuit, frame, "bat1").lines;
  assert.match(said[0], /^This battery is giving 5\.2 A at 0\.1 V\.$/);
  assert.match(said[1], /A typical breadboard clip is good for about 1 A\./);
  assert.ok(said.some((line) => line.startsWith("Battery bat1 is shorted.")));
  const lamp = made([battery(), { op: "connect", from: "tp5", to: "tn5" }, { op: "add", kind: "resistor", at: ["tp8", "a8"], value: 330 }, { op: "add", kind: "led", at: ["b8", "tn8"], colour: "red" }]);
  assert.deepEqual(runner.whyNot(lamp, runner.createRunner(lamp).tick(sixtieth)), ["Battery bat1 is shorted. Nothing else gets any power until that's put right."]);
});

test("the short rule is an outside path under 1 Ω, not just a heavy load", () => {
  const heavy = made([battery(6), { op: "add", kind: "resistor", at: ["tp5", "tn5"], value: 2 }]);
  assert.equal(faultOf(runner.createRunner(heavy).tick(sixtieth), "short"), undefined);
  const dead = made([battery(6), { op: "add", kind: "pot", at: ["c5", "c6", "c7"], value: 100, set: 0 }, { op: "connect", from: "tp5", to: "a5" }, { op: "connect", from: "a6", to: "tn6" }]);
  const frame = runner.createRunner(dead).tick(sixtieth);
  assert.equal(faultOf(frame, "short"), undefined);
  near(part(frame, "bat1").volts / part(frame, "bat1").amps, 1.04, 1e-6, "outside path");
  const through = made([battery(6), { op: "add", kind: "switch", at: ["c5", "c6", "c7"], set: 0 }, { op: "connect", from: "tp5", to: "a5" }, { op: "connect", from: "a6", to: "tn6" }]);
  assert.ok(faultOf(runner.createRunner(through).tick(sixtieth), "short"));
  assert.equal(faultOf(runner.createRunner(ledOn9).tick(sixtieth), "short"), undefined);
});

test("a USB supply asked for too much folds back and says so", () => {
  const circuit = made([{ op: "add", kind: "supply", at: ["tp1", "tn1"], value: 1 }, { op: "add", kind: "resistor", at: ["tp5", "tn5"], value: 2 }]);
  const frame = runner.createRunner(circuit).tick(sixtieth);
  const fault = faultOf(frame, "supply-limited");
  assert.ok(fault);
  assert.equal(fault.part, "usb1");
  assert.equal(fault.words, "USB supply usb1 can't give that much: it's holding back at 1 A.");
  assert.match(fault.why, /^The circuit wants more than 1 A, so the voltage has sagged to 2 V\./);
  near(part(frame, "usb1").amps, 1, 1e-6, "held at its limit");
  assert.equal(faultOf(frame, "short"), undefined);
  const easy = made([{ op: "add", kind: "supply", at: ["tp1", "tn1"], value: 1 }, { op: "add", kind: "resistor", at: ["tp5", "tn5"], value: 100 }]);
  assert.deepEqual(runner.createRunner(easy).tick(sixtieth).faults, []);
  const shorted = made([{ op: "add", kind: "supply", at: ["tp1", "tn1"], value: 1 }, { op: "connect", from: "tp5", to: "tn5" }]);
  const dead = runner.createRunner(shorted).tick(sixtieth);
  assert.ok(faultOf(dead, "short"));
  assert.equal(faultOf(dead, "supply-limited"), undefined);
});

test("why not: the LED is the wrong way round", () => {
  const circuit = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 330 }, { op: "add", kind: "led", at: ["a9", "b5"], colour: "red" }, { op: "connect", from: "b9", to: "tn9" }]);
  const frame = runner.createRunner(circuit).tick(sixtieth);
  assert.equal(part(frame, "led1").state, "off");
  assert.deepEqual(runner.whyNot(circuit, frame), ["LED led1 is the wrong way round: there's 9 V pushing against it and it only lets current through one way. Turn it round."]);
  assert.match(runner.plainReading(circuit, frame, "led1").lines[0], /wrong way round/);
});

test("why not: the button isn't pressed, the switch is the other way, the transistor's button isn't pressed", () => {
  const byId = new Map(starters.map((starter) => [starter.id, starter.circuit]));
  const button = /** @type {Circuit} */ (byId.get("light-up-button"));
  const running = runner.createRunner(button);
  assert.deepEqual(runner.whyNot(button, running.tick(sixtieth)), ["Button btn1 isn't pressed."]);
  assert.match(runner.plainReading(button, running.frame(), "btn1").lines[0], /^This button isn't pressed, so it's a gap\./);
  running.press("btn1", true);
  assert.equal(part(running.frame(), "btn1").state, "pressed");
  assert.equal(part(running.frame(), "led1").state, "lit");
  assert.deepEqual(runner.whyNot(button, running.frame()), ["Everything that can light, spin or sound is doing so."]);
  running.press("btn1", false);
  assert.equal(part(running.frame(), "led1").state, "off");
  const two = /** @type {Circuit} */ (byId.get("two-leds"));
  assert.deepEqual(runner.whyNot(two, runner.createRunner(two).tick(sixtieth)), ["Switch sw1 is sending the current the other way."]);
  const motor = /** @type {Circuit} */ (byId.get("transistor-switch"));
  const reasons = runner.whyNot(motor, runner.createRunner(motor).tick(sixtieth));
  assert.equal(reasons[0], "Button btn1 isn't pressed.");
  assert.match(reasons[1], /^Transistor q1 is off: its base is at/);
});

test("why not: the resistor is huge, with the real current", () => {
  const circuit = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 1e6 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }, { op: "connect", from: "a9", to: "tn9" }]);
  const frame = runner.createRunner(circuit).tick(sixtieth);
  const amps = part(frame, "led1").amps;
  assert.ok(amps > 7e-6 && amps < 8e-6);
  assert.deepEqual(runner.whyNot(circuit, frame), ["Resistor r1 is 1 MΩ, so only 7.5 µA flows. LED led1 needs about 0.5 mA before you'd see it. Use a much smaller resistor."]);
  const dim = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 100000 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }, { op: "connect", from: "a9", to: "tn9" }]);
  assert.match(runner.whyNot(dim, runner.createRunner(dim).tick(sixtieth))[0], /^Resistor r1 is 100 kΩ, so only 0\.07\d? mA flows\./);
});

test("why not: no way back, nothing connected, no power, too little voltage", () => {
  const open = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 330 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }]);
  assert.deepEqual(runner.whyNot(open, runner.createRunner(open).tick(sixtieth)), ["There's no path from the minus side of LED led1 (hole b9) back to the battery, so the current has nowhere to go."]);
  const headless = made([battery(), { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }, { op: "connect", from: "a9", to: "tn9" }]);
  assert.deepEqual(runner.whyNot(headless, runner.createRunner(headless).tick(sixtieth)), ["There's no path from the plus side of LED led1 (hole b5) to anything that gives power."]);
  const loose = made([battery(), { op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }]);
  assert.match(runner.whyNot(loose, runner.createRunner(loose).tick(sixtieth))[0], /isn't connected to anything that gives power/);
  const alone = made([{ op: "add", kind: "led", at: ["b5", "b9"], colour: "red" }]);
  assert.match(runner.whyNot(alone, runner.createRunner(alone).tick(sixtieth))[0], /^There's nothing on the board to power LED led1/);
  const weak = made([battery(3), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 100 }, { op: "add", kind: "led", at: ["b5", "b9"], colour: "white" }, { op: "connect", from: "a9", to: "tn9" }, { op: "add", kind: "resistor", at: ["tp20", "tn20"], value: 2 }]);
  const frame = run(runner.createRunner(weak), 0.1);
  assert.equal(part(frame, "led1").state, "off");
  assert.match(runner.whyNot(weak, frame, "led1")[0], /^Only 2\.\d V is on offer and a white LED needs about 2\.\d V before it lights\.$/);
  const same = made([battery(), { op: "add", kind: "led", at: ["tp5", "tp9"], colour: "red" }]);
  assert.match(runner.whyNot(same, runner.createRunner(same).tick(sixtieth))[0], /^There's no path|^Both legs/);
  assert.deepEqual(runner.whyNot(model.emptyCircuit(), runner.createRunner(model.emptyCircuit()).tick(sixtieth)), ["There's nothing on the board that lights, spins or sounds yet."]);
  assert.deepEqual(runner.whyNot(open, runner.createRunner(open).frame(), "nope1"), ["There's no part by that name on the board."]);
});

test("a Pico pin drives an LED: high lights it, low doesn't, and why-not blames the pin", () => {
  const running = runner.createRunner(picoLed);
  const idle = running.tick(sixtieth);
  assert.equal(part(idle, "led1").state, "off");
  assert.equal(idle.pins.length, 26);
  running.setPins([pin(15, { level: 1 })]);
  const high = running.tick(sixtieth);
  const expected = ledAmps("red", 3.3, 40 + 330 + 0.02 + 0.02 + 0.001);
  near(part(high, "led1").amps, expected, 0.005, "LED amps");
  assert.equal(part(high, "led1").state, "lit");
  const gp15 = /** @type {{ gpio: number, volts: number, amps: number, mode: string, level: number }} */ (high.pins.find((one) => one.gpio === 15));
  near(gp15.amps, expected, 0.005, "pin gives it");
  near(gp15.volts, 3.3 - expected * 40, 0.005, "pin volts");
  assert.equal(gp15.mode, "out");
  assert.equal(gp15.level, 1);
  assert.deepEqual(high.faults, []);
  near(part(high, "pico1").amps, expected, 0.01, "the Pico's total");
  running.setPins([pin(15, { level: 0, duty: 0 })]);
  const low = running.tick(sixtieth);
  assert.equal(part(low, "led1").state, "off");
  assert.ok(Math.abs(part(low, "led1").amps) < 1e-6);
  assert.deepEqual(runner.whyNot(picoLed, low), ["GP15 is low (0 V), so nothing is pushing current through LED led1. The code has to set that pin high."]);
  running.setPins([]);
  assert.deepEqual(runner.whyNot(picoLed, running.tick(sixtieth)), ["GP15 isn't driving anything, so nothing is pushing current through LED led1. The code has to make that pin an output and set it high."]);
  assert.match(runner.plainReading(picoLed, high, "pico1").lines.join(" "), /GP15 is at 3\.1 V, giving 3\.\d mA\./);
});

test("PWM blends the LED's light and current by duty, not by averaged voltage", () => {
  const on = ledAmps("red", 3.3, 40 + 330 + 0.02 + 0.02 + 0.001);
  const running = runner.createRunner(picoLed);
  /** @type {number[]} */
  const lights = [];
  for (const duty of [0.25, 0.5, 0.75]) {
    running.setPins([pwm(15, duty)]);
    const frame = running.tick(sixtieth);
    const led = part(frame, "led1");
    near(led.amps, duty * on, 0.005, `amps at ${duty}`);
    near(/** @type {number} */ (led.light), ((duty * on) / 0.02) ** 0.6, 0.005, `light at ${duty}`);
    near(led.watts, duty * part(runner.createRunner(picoLed).frame(), "led1").watts + duty * on * part(frameAtHigh(), "led1").volts, 0.01, `watts at ${duty}`);
    assert.equal(led.state, "lit");
    const gp15 = /** @type {{ volts: number, amps: number, level: number }} */ (frame.pins.find((one) => one.gpio === 15));
    near(gp15.amps, duty * on, 0.005, "pin amps");
    assert.equal(gp15.level, duty);
    lights.push(/** @type {number} */ (led.light));
  }
  assert.ok(/** @type {number} */ (lights[0]) < /** @type {number} */ (lights[1]) && /** @type {number} */ (lights[1]) < /** @type {number} */ (lights[2]));
  const averaged = ledAmps("red", 3.3 * 0.5, 370.041);
  assert.ok(averaged < 0.2 * 0.5 * on, "feeding the averaged voltage would leave it nearly dark");
  running.setPins([pwm(15, 0)]);
  assert.equal(part(running.tick(sixtieth), "led1").state, "off");
  running.setPins([pwm(15, 1)]);
  near(part(running.tick(sixtieth), "led1").amps, on, 0.005, "full duty");
  running.setPins([pin(15, { level: 1, duty: 0.3, edges: 9, use: "gpio" })]);
  near(part(running.tick(sixtieth), "led1").amps, 0.3 * on, 0.005, "a pin toggled fast by code is blended too");
  running.setPins([pin(15, { level: 1, duty: 0.3, edges: 2, use: "gpio" })]);
  near(part(running.tick(sixtieth), "led1").amps, on, 0.005, "a slow pin is just its level");
});

function frameAtHigh() {
  const running = runner.createRunner(picoLed);
  running.setPins([pin(15)]);
  return running.frame();
}

const threeLeds = made([...picoOps, picoGround, ...ledFromTop(20, 330, 22), ...ledFromTop(19, 470, 24, "green"), ...ledFromTop(17, 220, 26, "yellow"), ...ledFromTop(16, 330, 28)]);

test("three PWM pins at once are each blended; a fourth is averaged", () => {
  const running = runner.createRunner(threeLeds);
  const expect = { led1: ledAmps("red", 3.3, 370.041), led2: ledAmps("green", 3.3, 510.041), led3: ledAmps("yellow", 3.3, 260.041), led4: ledAmps("red", 3.3, 370.041) };
  running.setPins([pwm(15, 0.2), pwm(14, 0.5), pwm(13, 0.9)]);
  const frame = running.tick(sixtieth);
  near(part(frame, "led1").amps, 0.2 * expect.led1, 0.01, "led1");
  near(part(frame, "led2").amps, 0.5 * expect.led2, 0.01, "led2");
  near(part(frame, "led3").amps, 0.9 * expect.led3, 0.01, "led3");
  assert.equal(part(frame, "led4").state, "off");
  const ground = /** @type {{ amps: number }} */ (frame.wires.find((wire) => wire.id === "w1"));
  near(Math.abs(ground.amps), 0.2 * expect.led1 + 0.5 * expect.led2 + 0.9 * expect.led3, 0.01, "the ground wire carries the blend of all three");
  running.setPins([pwm(15, 0.2, 500), pwm(14, 0.5, 400), pwm(13, 0.9, 300), pwm(12, 0.5, 100)]);
  const four = running.tick(sixtieth);
  near(part(four, "led1").amps, 0.2 * expect.led1, 0.01, "led1 of four");
  near(part(four, "led2").amps, 0.5 * expect.led2, 0.01, "led2 of four");
  near(part(four, "led3").amps, 0.9 * expect.led3, 0.01, "led3 of four");
  near(part(four, "led4").amps, ledAmps("red", 1.65, 370.041), 0.02, "the least busy pin is fed its averaged voltage");
  running.setPins([pwm(15, 0.2, 100), pwm(14, 0.5, 400), pwm(13, 0.9, 300), pwm(12, 0.5, 500)]);
  const swapped = running.tick(sixtieth);
  near(part(swapped, "led4").amps, 0.5 * expect.led4, 0.01, "the busiest three are the ones split");
  near(part(swapped, "led1").amps, ledAmps("red", 0.66, 370.041), 0.05, "led1 is now the averaged one");
  assert.ok(four.parts.every((one) => Number.isFinite(one.amps)));
});

test("PWM into a capacitor: the charge follows the averaged level and the LED is still blended", () => {
  const circuit = made([...picoOps, picoGround, { op: "add", kind: "resistor", at: ["a20", "a22"], value: 1000 }, { op: "add", kind: "capacitor", at: ["b22", "tn22"], value: 1e-4 }, ...ledFromTop(19, 330, 25)]);
  const running = runner.createRunner(circuit);
  running.setPins([pwm(15, 0.5), pwm(14, 0.5)]);
  const frame = run(running, 2);
  near(part(frame, "c1").volts, 1.65, 0.01, "capacitor settles at the averaged voltage");
  near(part(frame, "led1").amps, 0.5 * ledAmps("red", 3.3, 370.041), 0.01, "LED blended");
  const early = run(runner.createRunner(circuit), 0);
  assert.ok(Math.abs(part(early, "c1").volts) < 1e-9);
  running.setPins([pwm(15, 0.9), pwm(14, 0.5)]);
  near(part(run(running, 2), "c1").volts, 0.9 * 3.3, 0.01, "a new duty moves the charge");
  const smoothed = made([...picoOps, picoGround, { op: "add", kind: "resistor", at: ["a20", "a22"], value: 100 }, { op: "add", kind: "capacitor", at: ["b22", "tn22"], value: 1e-3 }, { op: "add", kind: "resistor", at: ["c22", "c25"], value: 330 }, { op: "add", kind: "led", at: ["b25", "tn25"], colour: "red" }]);
  const smooth = runner.createRunner(smoothed);
  smooth.setPins([pwm(15, 0.8)]);
  const settled = run(smooth, 3);
  const held = part(settled, "c1").volts;
  assert.ok(held > 2.2 && held < 2.64);
  near(part(settled, "led1").amps, ledAmps("red", held, 330), 0.03, "behind a big capacitor the LED sees the smoothed voltage, not the pulses");
  const unsmoothed = 0.8 * ledAmps("red", 3.3, 470.041);
  assert.ok(Math.abs(part(settled, "led1").amps - unsmoothed) > 0.1 * unsmoothed, `${part(settled, "led1").amps} differs from the pulsed ${unsmoothed}`);
  near(part(settled, "r1").amps, part(settled, "led1").amps, 0.05, "and the pin's resistor carries the same on average");
});

test("a pin asked for too much current gets pin-over", () => {
  const circuit = made([...picoOps, picoGround, { op: "add", kind: "led", at: ["a20", "a22"], colour: "red" }, { op: "connect", from: "b22", to: "tn22" }]);
  const running = runner.createRunner(circuit);
  running.setPins([pin(15)]);
  const frame = running.tick(sixtieth);
  const amps = ledAmps("red", 3.3, 40.041);
  assert.ok(amps > 0.012);
  const fault = faultOf(frame, "pin-over");
  assert.ok(fault);
  assert.equal(fault.part, "pico1");
  assert.equal(fault.rating, "pinMaxAmps");
  assert.match(fault.words, /^GP15 is being asked for 3\d mA\.$/);
  assert.match(fault.why, /12 mA is the strongest drive setting a Pico pin has/);
  assert.ok(runner.plainReading(circuit, frame, "pico1").lines.some((line) => line.startsWith("GP15 is being asked for")));
  assert.equal(faultOf(run(runner.createRunner(picoLed), 0.1), "pin-over"), undefined);
  running.setPins([pwm(15, 0.2)]);
  const pulsed = running.tick(sixtieth);
  assert.ok(part(pulsed, "led1").amps < 0.012);
  assert.ok(faultOf(pulsed, "pin-over"), "the peak counts, not the average");
});

test("more than 50 mA across the pins together gets pin-over", () => {
  /** @type {Op[]} */
  const ops = [...picoOps, picoGround];
  const columns = [20, 19, 17, 16, 15, 14];
  columns.forEach((column, index) => {
    ops.push({ op: "add", kind: "resistor", at: [`a${column}`, `a${21 + index}`], value: 270 });
    ops.push({ op: "connect", from: `b${21 + index}`, to: `tn${21 + index}` });
  });
  const circuit = made(ops);
  const running = runner.createRunner(circuit);
  running.setPins([15, 14, 13, 12, 11, 10].map((gpio) => pin(gpio)));
  const frame = running.tick(sixtieth);
  const total = frame.faults.find((fault) => fault.rating === "pinsTotalAmps");
  assert.ok(total);
  assert.equal(total.kind, "pin-over");
  assert.match(total.words, /^The Pico's pins are giving 6\d mA between them\.$/);
  assert.equal(frame.faults.filter((fault) => fault.rating === "pinMaxAmps").length, 0);
  running.setPins([15, 14, 13, 12].map((gpio) => pin(gpio)));
  assert.deepEqual(running.tick(sixtieth).faults, []);
});

test("5 V on a GPIO gets pin-over, with why 5 V on a 3.3 V pin is bad", () => {
  const circuit = made([...picoOps, picoGround, { op: "connect", from: "j1", to: "a20" }]);
  const running = runner.createRunner(circuit);
  const frame = running.tick(sixtieth);
  const fault = frame.faults.find((one) => one.rating === "pinMaxVolts");
  assert.ok(fault);
  assert.equal(fault.kind, "pin-over");
  assert.equal(fault.words, "GP15 has 5 V on it.");
  assert.match(fault.why, /^Pico pins run at 3\.3 V and 3\.8 V is the chip's absolute maximum\./);
  assert.match(fault.why, /can kill the pin/);
  const safe = made([...picoOps, picoGround, { op: "connect", from: "j5", to: "a20" }]);
  assert.deepEqual(runner.createRunner(safe).tick(sixtieth).faults, []);
  const battery9 = made([...picoOps, picoGround, battery(), { op: "connect", from: "tp20", to: "a20" }]);
  assert.match(/** @type {{ words: string }} */ (runner.createRunner(battery9).tick(sixtieth).faults.find((one) => one.rating === "pinMaxVolts")).words, /^GP15 has 9 V on it\.$/);
});

test("the 3V3 pin over 300 mA and a shorted 3V3 pin are both caught", () => {
  const heavy = made([...picoOps, picoGround, { op: "add", kind: "resistor", at: ["j5", "bn5"], value: 5 }, { op: "connect", from: "bn30", to: "tn30" }]);
  const frame = runner.createRunner(heavy).tick(sixtieth);
  const fault = frame.faults.find((one) => one.rating === "pico3v3Amps");
  assert.ok(fault);
  assert.equal(fault.kind, "pin-over");
  assert.equal(fault.words, "The Pico's 3V3 pin is at its limit of 300 mA.");
  const dead = made([...picoOps, picoGround, { op: "connect", from: "j5", to: "tn5" }]);
  const short = faultOf(runner.createRunner(dead).tick(sixtieth), "short");
  assert.ok(short);
  assert.equal(short.part, "pico1");
  assert.equal(short.words, "The Pico's 3V3 pin is shorted.");
  const usb = made([...picoOps, picoGround, { op: "add", kind: "resistor", at: ["j1", "bn1"], value: 5 }, { op: "connect", from: "bn30", to: "tn30" }]);
  const limited = faultOf(runner.createRunner(usb).tick(sixtieth), "supply-limited");
  assert.ok(limited);
  assert.equal(limited.rating, "usbAmps");
  assert.equal(limited.words, "The Pico's USB power can't give that much: it's holding back at 500 mA.");
});

test("a button with a pull-up reads back through frame.pins", () => {
  const circuit = made([...picoOps, { op: "add", kind: "button", at: ["e24", "e26", "f24", "f26"] }, { op: "connect", from: "a19", to: "a24" }, { op: "connect", from: "j26", to: "j18" }]);
  const running = runner.createRunner(circuit);
  running.setPins([pin(14, { mode: "in", pull: "up", level: 1, duty: 1 })]);
  const read = () => /** @type {{ volts: number, amps: number, mode: string, level: number }} */ (running.tick(sixtieth).pins.find((one) => one.gpio === 14));
  const released = read();
  near(released.volts, 3.3, 0.01, "released");
  assert.equal(released.level, 1);
  assert.equal(released.mode, "in");
  running.press("btn1", true);
  const pressedDown = read();
  assert.ok(Math.abs(pressedDown.volts) < 0.01);
  assert.equal(pressedDown.level, 0);
  near(pressedDown.amps, 3.3 / 60000, 0.01, "the pull-up's trickle");
  running.press("btn1", false);
  assert.equal(read().level, 1);
  running.setPins([pin(14, { mode: "in", pull: "down", level: 0, duty: 0 })]);
  assert.ok(Math.abs(read().volts) < 0.01);
  running.press("nope1", true);
  running.press("pico1", true);
  assert.equal(part(running.frame(), "pico1").state, "ok");
});

test("an input held between the thresholds keeps its last level", () => {
  const circuit = made([...picoOps, picoGround, { op: "add", kind: "pot", at: ["d24", "d25", "d26"], value: 10000, set: 0 }, { op: "connect", from: "j5", to: "a24" }, { op: "connect", from: "a26", to: "tn26" }, { op: "connect", from: "a25", to: "a20" }]);
  const running = runner.createRunner(circuit);
  const level = (/** @type {number} */ set) => {
    running.setCircuit(/** @type {{ circuit: Circuit }} */ (model.applyOps(circuit, [{ op: "set", id: "pot1", set }])).circuit);
    return /** @type {{ level: number }} */ (running.tick(sixtieth).pins.find((one) => one.gpio === 15)).level;
  };
  assert.equal(level(0), 1);
  assert.equal(level(0.5), 1);
  assert.equal(level(0.9), 0);
  assert.equal(level(0.5), 0);
  assert.equal(level(0.2), 1);
});

test("a pot feeds an ADC pin the voltage its wiper is at", () => {
  const circuit = made([...picoOps, picoGround, { op: "add", kind: "pot", at: ["d24", "d25", "d26"], value: 10000, set: 0.25 }, { op: "connect", from: "j5", to: "a24" }, { op: "connect", from: "a26", to: "tn26" }, { op: "connect", from: "a25", to: "j10" }]);
  const running = runner.createRunner(circuit);
  const adc = () => /** @type {{ volts: number }} */ (running.tick(sixtieth).pins.find((one) => one.gpio === 26)).volts;
  near(adc(), 3.3 * 0.75, 0.005, "quarter turn");
  running.setCircuit(/** @type {{ circuit: Circuit }} */ (model.applyOps(circuit, [{ op: "set", id: "pot1", set: 0.8 }])).circuit);
  near(adc(), 3.3 * 0.2, 0.005, "most of the way");
  near(running.probe("10b"), 3.3 * 0.2, 0.005, "probe");
  assert.equal(runner.plainStrip(running.frame(), "10b"), "Column 10 (f–j) is at 0.66 V.");
  assert.equal(runner.plainStrip(running.frame(), "tn"), "The bottom − rail is at 0 V.");
  assert.equal(runner.plainStrip(running.frame(), "bp"), "Nothing is plugged into the top + rail.");
  assert.equal(running.probe("bp"), 0);
});

test("an RC charge follows its time constant within 2% over time", () => {
  const circuit = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 1000 }, { op: "add", kind: "capacitor", at: ["b5", "tn5"], value: 1e-4 }]);
  const running = runner.createRunner(circuit);
  assert.ok(Math.abs(part(running.frame(), "c1").volts) < 0.001);
  const tau = 1001.7 * 1e-4;
  let worst = 0;
  for (let ticks = 1; ticks <= 60; ticks += 1) {
    const frame = running.tick(sixtieth);
    const wanted = 9 * (1 - Math.exp(-frame.time / tau));
    worst = Math.max(worst, Math.abs(part(frame, "c1").volts - wanted) / wanted);
  }
  assert.ok(worst < 0.02, `worst error ${worst}`);
  near(part(running.frame(), "c1").volts, 9, 0.001, "full after ten time constants");
  const stepped = runner.createRunner(circuit);
  near(part(stepped.tick(tau), "c1").volts, 9 * (1 - Math.exp(-1)), 0.02, "one big step of one time constant");
  assert.match(runner.plainReading(circuit, stepped.frame(), "c1").lines[0], /^This capacitor is holding 5\.\d V and filling at 3\.\d mA\.$/);
});

test("edits while running keep the capacitor's charge and the burnt LED", () => {
  const circuit = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 1000 }, { op: "add", kind: "capacitor", at: ["b5", "tn5"], value: 1e-4 }, { op: "add", kind: "led", at: ["tp12", "tn12"], colour: "red" }]);
  const running = runner.createRunner(circuit);
  const before = run(running, 0.2);
  assert.equal(part(before, "led1").state, "burnt");
  const held = part(before, "c1").volts;
  assert.ok(held > 7);
  const edited = /** @type {{ circuit: Circuit }} */ (model.applyOps(circuit, [{ op: "set", id: "r1", value: 1e6 }, { op: "add", kind: "resistor", at: ["c20", "c24"], value: 470 }]));
  running.setCircuit(edited.circuit);
  const after = running.frame();
  near(part(after, "c1").volts, held, 0.001, "charge kept");
  assert.equal(part(after, "led1").state, "burnt");
  assert.equal(after.parts.length, 5);
  near(after.time, 0.2, 1e-9, "time kept");
  near(part(running.tick(sixtieth), "c1").volts, held, 0.01, "and it carries on from there");
  const swapped = /** @type {{ circuit: Circuit }} */ (model.applyOps(edited.circuit, [{ op: "remove", id: "led1" }, { op: "add", kind: "led", at: ["tp12", "a12"], colour: "red" }]));
  running.setCircuit(swapped.circuit);
  assert.equal(part(running.frame(), "led1").state, "burnt");
  const gone = /** @type {{ circuit: Circuit }} */ (model.applyOps(edited.circuit, [{ op: "remove", id: "led1" }]));
  running.setCircuit(gone.circuit);
  running.setCircuit(edited.circuit);
  assert.equal(part(running.frame(), "led1").state, "lit");
  running.reset();
  const fresh = running.frame();
  assert.equal(fresh.time, 0);
  assert.ok(Math.abs(part(fresh, "c1").volts) < 0.001);
});

test("a strip's current follows the pixels it is sent", () => {
  const circuit = made([{ op: "add", kind: "supply", at: ["tp1", "tn1"], value: 2 }, { op: "add", kind: "strip", at: ["tp5", "a10", "tn5"], count: 8 }]);
  const running = runner.createRunner(circuit);
  const idle = running.tick(sixtieth);
  near(part(idle, "px1").amps, 0.008, 0.01, "idle");
  assert.equal(part(idle, "px1").state, "off");
  assert.deepEqual(part(idle, "px1").rgb, new Array(24).fill(0));
  assert.match(runner.whyNot(circuit, idle)[0], /^LED strip px1 has power but hasn't been sent any colours\./);
  running.setStrip("px1", new Uint8Array(24).fill(255));
  const white = running.tick(sixtieth);
  near(part(white, "px1").amps, 0.48 * (part(white, "px1").volts / 5), 1e-6, "full white");
  near(part(white, "px1").amps, 0.48, 0.02, "about 60 mA each");
  assert.equal(part(white, "px1").state, "lit");
  assert.equal(part(white, "px1").light, 1);
  const half = new Uint8Array(24);
  for (let index = 0; index < 12; index += 3) half[index] = 255;
  running.setStrip("px1", half);
  const red = running.tick(sixtieth);
  near(part(red, "px1").amps, 0.008 + 4 * (0.059 / 3), 0.01, "four red pixels");
  assert.deepEqual(part(red, "px1").rgb?.slice(0, 6), [255, 0, 0, 255, 0, 0]);
  assert.match(runner.plainReading(circuit, red, "px1").lines[0], /^This strip is lit and drawing 8\d mA\./);
  running.setStrip("px1", new Uint8Array(300).fill(255));
  assert.equal(part(running.tick(sixtieth), "px1").rgb?.length, 24);
  running.setStrip("px1", null);
  near(part(running.tick(sixtieth), "px1").amps, 0.008, 0.01, "back to idle");
  running.setStrip("nope1", new Uint8Array(3));
  const big = made([{ op: "add", kind: "supply", at: ["tp1", "tn1"], value: 3 }, { op: "add", kind: "strip", at: ["tp5", "a10", "tn5"], count: 60 }]);
  const bright = runner.createRunner(big);
  bright.setStrip("px1", new Uint8Array(180).fill(255));
  const frame = bright.tick(sixtieth);
  assert.ok(faultOf(frame, "supply-limited"));
  assert.ok(runner.plainReading(big, frame, "px1").lines.some((line) => /typical breadboard clip is good for about 1 A/.test(line)));
  const starved = made([battery(3), { op: "add", kind: "strip", at: ["tp5", "a10", "tn5"], count: 8 }]);
  const dark = runner.createRunner(starved);
  dark.setStrip("px1", new Uint8Array(24).fill(255));
  assert.equal(part(dark.tick(sixtieth), "px1").state, "off");
  assert.match(runner.whyNot(starved, dark.frame())[0], /A typical WS2812B strip needs about 3\.5 V/);
});

test("a switch says which leg it's passing to as the board looks, whichever way round it's been turned", () => {
  for (const [at, set, side] of /** @type {[string[], number, string][]} */ ([[["c10", "c11", "c12"], 0, "left"], [["c10", "c11", "c12"], 1, "right"], [["c12", "c11", "c10"], 0, "right"], [["c12", "c11", "c10"], 1, "left"]])) {
    const out = at[set === 1 ? 2 : 0] ?? "";
    const circuit = /** @type {any} */ ({ v: 1, board: "half", parts: [{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, { id: "sw1", kind: "switch", at, set }, { id: "r1", kind: "resistor", at: [out.replace("c", "a"), "tn20"], value: 1000 }], wires: [{ id: "w1", from: "tp11", to: "a11", colour: "red" }], code: "" });
    const run = runner.createRunner(circuit);
    run.tick(0.01);
    assert.match(runner.plainReading(circuit, run.tick(0.01), "sw1").lines[0] ?? "", new RegExp(`^This switch is passing 9 mA to its ${side} leg\\.$`), `${at} at ${set}`);
  }
});

test("a switch's volts are the ones across the contact its current goes through, not across its gap", () => {
  for (const set of [0, 1]) {
    const [on, off] = set === 1 ? ["a12", "a10"] : ["a10", "a12"];
    const circuit = /** @type {any} */ ({ v: 1, board: "half", parts: [{ id: "bat1", kind: "battery", at: ["tp3", "tn3"], value: 9 }, { id: "sw1", kind: "switch", at: ["c10", "c11", "c12"], set }, { id: "r1", kind: "resistor", at: [on, "tn20"], value: 1000 }], wires: [{ id: "w1", from: "tp11", to: "a11", colour: "red" }, { id: "w2", from: "tn13", to: off, colour: "black" }], code: "" });
    const switched = part(runner.createRunner(circuit).tick(0.01), "sw1");
    assert.ok(switched.amps > 0.008);
    assert.ok(switched.volts > 0 && switched.volts < 0.01, `${switched.volts} V at ${set}`);
    near(switched.volts * switched.amps, switched.watts, 1e-6, "volts times amps is the watts");
  }
});

test("a motor spins up and a buzzer sounds", () => {
  const circuit = made([battery(6), { op: "add", kind: "motor", at: ["tp5", "tn5"] }, { op: "add", kind: "buzzer", at: ["tp10", "tn10"] }]);
  const running = runner.createRunner(circuit);
  const start = running.frame();
  assert.equal(part(start, "mot1").state, "off");
  assert.ok(part(start, "mot1").amps < 0.1);
  const early = running.tick(sixtieth);
  const later = run(running, 2);
  assert.equal(part(later, "mot1").state, "spinning");
  assert.ok(/** @type {number} */ (part(later, "mot1").light) > /** @type {number} */ (part(early, "mot1").light));
  assert.ok(/** @type {number} */ (part(later, "mot1").light) > 0.9);
  assert.ok(part(later, "mot1").amps > 0.05 && part(later, "mot1").amps < 0.1);
  assert.match(runner.plainReading(circuit, later, "mot1").lines[0], /^This motor is spinning at about 9\d% of full speed on \d\d mA\.$/);
  assert.equal(part(later, "bz1").state, "sounding");
  assert.match(runner.plainReading(circuit, later, "bz1").lines[0], /^This buzzer is sounding on 30 mA\./);
  const quiet = made([battery(3), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 100 }, { op: "add", kind: "buzzer", at: ["b5", "tn5"] }]);
  const frame = runner.createRunner(quiet).tick(sixtieth);
  assert.equal(part(frame, "bz1").state, "off");
  assert.match(runner.whyNot(quiet, frame)[0], /^Resistor r1 is 100 Ω, which leaves buzzer bz1 only 2 V\. It wants 3 V or more\.$/);
  const onPin = made([...picoOps, picoGround, { op: "add", kind: "motor", at: ["a20", "tn20"] }]);
  const pinned = runner.createRunner(onPin);
  pinned.setPins([pin(15)]);
  const feeble = run(pinned, 0.5);
  assert.ok(faultOf(feeble, "pin-over"));
  assert.ok(/** @type {number} */ (part(feeble, "mot1").light) < 0.5);
  const throughResistor = made([...picoOps, picoGround, { op: "add", kind: "resistor", at: ["a20", "a24"], value: 470 }, { op: "add", kind: "motor", at: ["b24", "tn20"] }]);
  const held = runner.createRunner(throughResistor);
  held.setPins([pin(15)]);
  const stuck = run(held, 0.5);
  assert.equal(part(stuck, "mot1").state, "off");
  assert.match(runner.whyNot(throughResistor, stuck).join(" "), /^Motor mot1 is hanging off GP15\. .* Let the pin switch a transistor and the transistor run the motor\.$/);
});

test("an electrolytic in backwards is marked", () => {
  const circuit = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 100 }, { op: "add", kind: "capacitor", at: ["tn5", "b5"], value: 1e-4 }]);
  const frame = run(runner.createRunner(circuit), 0.5);
  const fault = faultOf(frame, "reversed-cap");
  assert.ok(fault);
  assert.equal(fault.part, "c1");
  assert.equal(fault.rating, "capReverseVolts");
  assert.equal(fault.words, "Capacitor c1 is in backwards.");
  assert.match(fault.why, /^It's an electrolytic with 9 V the wrong way across it\./);
  const ceramic = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 100 }, { op: "add", kind: "capacitor", at: ["tn5", "b5"], value: 1e-7 }]);
  assert.deepEqual(run(runner.createRunner(ceramic), 0.5).faults, []);
  const right = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 100 }, { op: "add", kind: "capacitor", at: ["b5", "tn5"], value: 1e-4 }]);
  assert.deepEqual(run(runner.createRunner(right), 0.5).faults, []);
});

test("an NPN carrying more than 500 mA is caught", () => {
  const ops = (/** @type {number} */ load) => /** @type {Op[]} */ ([battery(6), { op: "add", kind: "npn", at: ["c10", "c11", "c12"] }, { op: "connect", from: "a10", to: "tn10" }, { op: "add", kind: "resistor", at: ["tp11", "a11"], value: 100 }, { op: "add", kind: "resistor", at: ["tp12", "a12"], value: load }]);
  const circuit = made(ops(4));
  const frame = runner.createRunner(circuit).tick(sixtieth);
  const fault = faultOf(frame, "transistor-over");
  assert.ok(fault);
  assert.equal(fault.part, "q1");
  assert.equal(fault.rating, "npnMaxAmps");
  assert.ok(part(frame, "q1").amps > 0.5);
  assert.match(fault.words, /^Transistor q1 is carrying (\d\d\d mA|1(\.\d)? A)\.$/);
  assert.match(fault.why, /^A PN2222A is good for 500 mA through its collector\./);
  const gentle = runner.createRunner(made(ops(100))).tick(sixtieth);
  assert.equal(faultOf(gentle, "transistor-over"), undefined);
  assert.equal(part(gentle, "q1").state, "ok");
  const legs = gentle.legs.filter((leg) => leg.part === "q1");
  assert.deepEqual(legs.map((leg) => leg.leg), ["e", "b", "c"]);
  assert.ok(/** @type {{ amps: number }} */ (legs[0]).amps < 0 && /** @type {{ amps: number }} */ (legs[1]).amps > 0 && /** @type {{ amps: number }} */ (legs[2]).amps > 0);
});

test("a MOSFET switches a load from a Pico pin", () => {
  const circuit = made([...picoOps, picoGround, battery(6), { op: "add", kind: "nmos", at: ["d24", "d25", "d26"] }, { op: "connect", from: "a20", to: "a24" }, { op: "connect", from: "a26", to: "tn26" }, { op: "add", kind: "motor", at: ["tp25", "b25"] }]);
  const running = runner.createRunner(circuit);
  const off = run(running, 0.5);
  assert.equal(part(off, "m1").state, "off");
  assert.equal(part(off, "mot1").state, "off");
  const reasons = runner.whyNot(circuit, off);
  assert.match(reasons.join(" "), /GP15 isn't driving anything\. The code has to make that pin an output and set it high\./);
  running.setPins([pin(15, { level: 0, duty: 0 })]);
  assert.match(runner.whyNot(circuit, run(running, 0.1)).join(" "), /GP15 is low \(0 V\)\. The code has to set that pin high\./);
  assert.match(reasons.join(" "), /MOSFET m1 is off: its gate is at 0 V/);
  running.setPins([pin(15)]);
  const on = run(running, 2);
  assert.equal(part(on, "m1").state, "ok");
  assert.equal(part(on, "mot1").state, "spinning");
  assert.deepEqual(on.faults, []);
});

test("legs carry the current into each part and every strip balances", () => {
  for (const starter of starters) {
    const running = runner.createRunner(starter.circuit);
    running.press("btn1", true);
    balanced(starter.circuit, run(running, 0.3), starter.id);
  }
  const running = runner.createRunner(threeLeds);
  running.setPins([pwm(15, 0.2), pwm(14, 0.5), pin(13), pin(12, { mode: "in", pull: "up" })]);
  balanced(threeLeds, running.tick(sixtieth), "pico");
  assert.equal(running.frame().legs.filter((leg) => leg.part === "pico1").length, 40);
});

/**
 * @param {Circuit} circuit
 * @param {RunFrame} frame
 * @param {string} what
 */
function balanced(circuit, frame, what) {
  /** @type {Map<string, number>} */
  const sums = new Map();
  /** @type {Map<string, number>} */
  const sizes = new Map();
  const add = (/** @type {string} */ hole, /** @type {number} */ amps) => {
    const strip = model.stripOf(hole);
    sums.set(strip, (sums.get(strip) ?? 0) + amps);
    sizes.set(strip, Math.max(sizes.get(strip) ?? 0, Math.abs(amps)));
  };
  for (const one of circuit.parts) {
    const legs = model.catalogue[one.kind].legs;
    let into = 0;
    legs.forEach((leg, index) => {
      const found = frame.legs.find((entry) => entry.part === one.id && entry.leg === leg);
      assert.ok(found, `${one.id}.${leg}`);
      into += found.amps;
      add(/** @type {string} */ (one.at[index]), found.amps);
    });
    assert.ok(Math.abs(into) < 1e-6, `${what}: ${one.id} takes in as much as it gives out (${into})`);
  }
  for (const wire of circuit.wires) {
    const found = /** @type {{ amps: number }} */ (frame.wires.find((entry) => entry.id === wire.id));
    add(wire.from, found.amps);
    add(wire.to, -found.amps);
  }
  for (const [strip, sum] of sums) assert.ok(Math.abs(sum) < 1e-6 + 1e-6 * /** @type {number} */ (sizes.get(strip)), `${what}: strip ${strip} balances (${sum})`);
}

test("the same inputs give the same frames", () => {
  const play = () => {
    const running = runner.createRunner(/** @type {Circuit} */ (starters.find((starter) => starter.id === "charge-a-capacitor")?.circuit));
    /** @type {string[]} */
    const frames = [];
    for (let ticks = 0; ticks < 120; ticks += 1) {
      if (ticks === 10) running.press("btn1", true);
      if (ticks === 70) running.press("btn1", false);
      frames.push(JSON.stringify(running.tick(sixtieth)));
    }
    return frames;
  };
  assert.deepEqual(play(), play());
  const pwmPlay = () => {
    const running = runner.createRunner(threeLeds);
    /** @type {string[]} */
    const frames = [];
    for (let ticks = 0; ticks < 30; ticks += 1) {
      running.setPins([pwm(15, ticks / 30), pwm(14, 0.5), pin(13, { level: ticks % 2 === 0 ? 1 : 0 })]);
      frames.push(JSON.stringify(running.tick(sixtieth)));
    }
    return frames;
  };
  assert.deepEqual(pwmPlay(), pwmPlay());
  const chargePlay = () => {
    const circuit = made([...picoOps, picoGround, { op: "add", kind: "resistor", at: ["a20", "a22"], value: 100 }, { op: "add", kind: "capacitor", at: ["b22", "tn22"], value: 1e-3 }, ...ledFromTop(19, 330, 25), ...ledFromTop(17, 330, 27)]);
    const running = runner.createRunner(circuit);
    running.setPins([pwm(15, 0.7), pwm(14, 0.4), pwm(13, 0.9)]);
    /** @type {string[]} */
    const frames = [];
    for (let ticks = 0; ticks < 40; ticks += 1) frames.push(JSON.stringify(running.tick(sixtieth)));
    const last = /** @type {RunFrame} */ (JSON.parse(/** @type {string} */ (frames[39])));
    assert.ok(part(last, "c1").volts > 1.5);
    near(part(last, "led1").amps, 0.4 * ledAmps("red", 3.3, 370.041), 0.01, "led1 while the capacitor is still filling");
    balanced(circuit, last, "charging");
    return frames;
  };
  assert.deepEqual(chargePlay(), chargePlay());
});

test("an unsolvable or odd tick never throws and zeroes the readings", () => {
  const running = runner.createRunner(ledOn9);
  for (const seconds of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1e-12, 1000]) assert.ok(running.tick(seconds).parts.length === 3);
  assert.ok(running.frame().time <= 2 * runner.runnerRules.mostSeconds);
  const empty = runner.createRunner(model.emptyCircuit());
  const frame = empty.tick(sixtieth);
  assert.deepEqual(frame.parts, []);
  assert.equal(frame.solved, true);
  running.setPins(/** @type {any} */ ([null, { gpio: 99, mode: "out", pull: "none", level: 1, duty: 1, edges: 0, use: "gpio" }, pin(25), pin(15, { duty: Number.NaN })]));
  assert.ok(running.tick(sixtieth).solved);
});

test("when the solver gives up the frame says so, zeroes the readings and recovers", async () => {
  /** @type {typeof import("./src/circuits/solver.js")} */
  const solver = await bundled("./src/circuits/solver.ts");
  let broken = false;
  const sentence = "The simulator could not find voltages that settle for this circuit.";
  const flaky = (/** @type {import("./src/circuits/model.js").Netlist} */ netlist) => {
    const real = solver.createSim(netlist);
    /** @type {import("./src/circuits/solver.js").Unsolved} */
    const given = { ok: false, why: "did-not-settle", words: sentence };
    return { ...real, dc: () => (broken ? given : real.dc()), step: (/** @type {number} */ seconds) => (broken ? given : real.step(seconds)) };
  };
  const circuit = made([battery(), { op: "add", kind: "led", at: ["tp5", "tn5"], colour: "red" }, { op: "add", kind: "resistor", at: ["tp8", "a8"], value: 1000 }, { op: "add", kind: "capacitor", at: ["b8", "tn8"], value: 1e-4 }, { op: "add", kind: "button", at: ["e20", "e22", "f20", "f22"] }, ...picoOps.map((op) => ({ ...op, at: /** @type {string[]} */ (model.footprint("pico", "full", "c30", 0)) }))], "full");
  const running = runner.createRunner(circuit, flaky);
  run(running, 0.2);
  running.press("btn1", true);
  assert.equal(part(running.frame(), "led1").state, "burnt");
  broken = true;
  const frame = running.tick(sixtieth);
  assert.equal(frame.solved, false);
  assert.equal(frame.words, sentence);
  assert.deepEqual(frame.faults.map((fault) => fault.kind), ["led-burnt"]);
  for (const one of frame.parts) assert.deepEqual([one.volts, one.amps, one.watts], [0, 0, 0], one.id);
  assert.equal(part(frame, "led1").state, "burnt");
  assert.equal(part(frame, "btn1").state, "pressed");
  assert.equal(part(frame, "r1").state, "off");
  assert.ok(frame.wires.every((wire) => wire.amps === 0) && frame.legs.every((leg) => leg.amps === 0) && frame.pins.every((one) => one.volts === 0 && one.amps === 0));
  assert.ok(Object.values(frame.strips).every((volts) => volts === 0));
  assert.deepEqual(runner.whyNot(circuit, frame), [sentence]);
  assert.deepEqual(runner.plainReading(circuit, frame, "r1"), { title: "Resistor r1", lines: [sentence] });
  assert.equal(runner.plainStrip(frame, "tp"), `No reading for the bottom + rail: ${sentence}`);
  assert.equal(running.probe("tp"), 0);
  assert.ok(live.readFrame(JSON.parse(JSON.stringify(runner.toLiveFrame("0123abcd", 1, true, null, frame)))));
  broken = false;
  const back = running.tick(sixtieth);
  assert.equal(back.solved, true);
  assert.equal(back.words, null);
  assert.ok(part(back, "c1").volts > 7);
});

/**
 * @param {number} seed
 * @returns {() => number}
 */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {() => number} random
 * @param {number} wanted
 * @returns {Circuit}
 */
function randomCircuit(random, wanted) {
  const board = random() < 0.3 ? "full" : "half";
  const holes = model.holesOf(board);
  const pick = (/** @type {readonly any[]} */ list) => list[Math.floor(random() * list.length)];
  let circuit = model.emptyCircuit(board);
  const attempt = (/** @type {Op} */ op) => {
    const result = model.applyOps(circuit, [op]);
    if (!("problem" in result)) circuit = result.circuit;
  };
  attempt(random() < 0.5 ? { op: "add", kind: "battery", at: ["tp1", "tn1"], value: pick([3, 4.5, 6, 9]) } : { op: "add", kind: "supply", at: ["tp1", "tn1"], value: pick([0.5, 1, 2, 3]) });
  if (random() < 0.5) attempt({ op: "add", kind: "pico", at: /** @type {string[]} */ (model.footprint("pico", board, "c2", 0)) });
  for (let tries = 0; tries < wanted * 4 && circuit.parts.length < wanted; tries += 1) {
    const kind = pick(model.kinds);
    const entry = model.catalogue[kind];
    /** @type {string[] | null} */
    let at;
    if (entry.footprint === "lead") at = entry.legs.map(() => pick(holes));
    else if (entry.footprint === "flex" && random() < 0.5) at = [pick(holes), pick(holes)];
    else at = model.footprint(kind, board, pick(holes), pick([0, 1, 2, 3]));
    if (at === null) continue;
    /** @type {Record<string, unknown>} */
    const op = { op: "add", kind, at };
    if (entry.values) op.value = pick(entry.values);
    else if (entry.range) op.value = Number((entry.range[0] * (entry.range[1] / entry.range[0]) ** random()).toPrecision(2));
    if (entry.fields.includes("set")) op.set = kind === "switch" ? pick([0, 1]) : Math.round(random() * 100) / 100;
    if (entry.fields.includes("colour")) op.colour = pick(model.ledColours);
    if (entry.fields.includes("count")) op.count = 1 + Math.floor(random() * 60);
    attempt(/** @type {Op} */ (op));
  }
  const rails = ["tp", "tn", "bp", "bn"];
  for (let tries = 0; tries < wanted * 2; tries += 1) {
    const from = random() < 0.4 ? `${pick(rails)}${1 + Math.floor(random() * 30)}` : pick(holes);
    attempt({ op: "connect", from, to: pick(holes) });
  }
  return circuit;
}

/**
 * @param {RunFrame} frame
 */
function finite(frame) {
  for (const one of frame.parts) {
    assert.ok(Number.isFinite(one.volts) && Number.isFinite(one.amps) && Number.isFinite(one.watts), `${one.id} has finite readings`);
    if (one.light !== undefined) assert.ok(one.light >= 0 && one.light <= 1);
    if (one.heat !== undefined) assert.ok(one.heat >= 0 && one.heat <= 1);
  }
  for (const wire of frame.wires) assert.ok(Number.isFinite(wire.amps));
  for (const leg of frame.legs) assert.ok(Number.isFinite(leg.amps));
  for (const strip in frame.strips) assert.ok(Number.isFinite(frame.strips[strip]));
  for (const one of frame.pins) assert.ok(Number.isFinite(one.volts) && Number.isFinite(one.amps) && one.level >= 0 && one.level <= 1);
  for (const fault of frame.faults) {
    assert.ok(fault.rating in ratings, fault.rating);
    assert.match(fault.words, /^[A-Z].*\.$/);
    assert.match(fault.why, /^[A-Z0-9].*\.$/);
    assert.doesNotMatch(`${fault.words} ${fault.why}`, /!|NaN|undefined|Infinity/);
  }
  if (!frame.solved) {
    assert.equal(typeof frame.words, "string");
    assert.ok(frame.parts.every((one) => one.volts === 0 && one.amps === 0 && one.watts === 0));
  }
}

test("500 random circuits run for 50 frames each without a throw, and every frame suits the wall", () => {
  const random = seeded(20261216);
  const uses = /** @type {const} */ (["gpio", "pwm", "i2c", "pio", "none"]);
  let frames = 0;
  let unsolved = 0;
  let faults = 0;
  let accepted = 0;
  for (let round = 0; round < 500; round += 1) {
    const circuit = randomCircuit(random, 3 + Math.floor(random() * 22));
    const running = runner.createRunner(circuit);
    const buttons = circuit.parts.filter((one) => one.kind === "button").map((one) => one.id);
    const stripsHere = circuit.parts.filter((one) => one.kind === "strip");
    const hasPico = circuit.parts.some((one) => one.kind === "pico");
    for (let ticks = 0; ticks < 50; ticks += 1) {
      for (const id of buttons) if (random() < 0.1) running.press(id, random() < 0.5);
      if (hasPico && random() < 0.3) {
        /** @type {PinReport[]} */
        const reports = [];
        for (let count = Math.floor(random() * 7); count > 0; count -= 1) {
          const out = random() < 0.7;
          reports.push({ gpio: Math.floor(random() * 30), mode: out ? "out" : "in", pull: /** @type {"up" | "down" | "none"} */ (["up", "down", "none"][Math.floor(random() * 3)]), level: random() < 0.5 ? 1 : 0, duty: Math.round(random() * 100) / 100, edges: Math.floor(random() * 12), use: uses[Math.floor(random() * uses.length)] ?? "gpio" });
        }
        running.setPins(reports);
      }
      for (const strip of stripsHere) if (random() < 0.1) running.setStrip(strip.id, random() < 0.2 ? null : Uint8Array.from({ length: (strip.count ?? 1) * 3 }, () => Math.floor(random() * 256)));
      if (random() < 0.02) running.mend();
      if (random() < 0.01) running.reset();
      const frame = running.tick(random() < 0.9 ? sixtieth : random() * 0.2);
      finite(frame);
      frames += 1;
      if (!frame.solved) unsolved += 1;
      faults += frame.faults.length;
      const sent = runner.toLiveFrame("0123abcd", 1 + round, ticks % 2 === 0, ticks % 3 === 0 ? null : random(), frame);
      assert.ok(live.readFrame(JSON.parse(JSON.stringify(sent))) !== null, `round ${round} tick ${ticks} is accepted by the API`);
      accepted += 1;
      if (ticks === 49) {
        for (const one of circuit.parts) {
          const said = runner.plainReading(circuit, frame, one.id);
          assert.ok(said.lines.length > 0 && said.lines.every((line) => /^[A-Z0-9-].*\.$/.test(line) && !/!|NaN|undefined|Infinity/.test(line)), `${one.id}: ${said.lines.join(" | ")}`);
        }
        const reasons = [...runner.whyNot(circuit, frame), ...circuit.parts.flatMap((one) => runner.whyNot(circuit, frame, one.id))];
        assert.ok(reasons.length > 0 && reasons.every((line) => /^[A-Z].*\.$/.test(line) && !/!|NaN|undefined|Infinity/.test(line)), reasons.join(" | "));
        for (const strip in frame.strips) assert.match(runner.plainStrip(frame, strip), /^(Column \d+ \((a–e|f–j)\)|The (top|bottom) [+−] rail) is at -?[\d.]+ m?V\.$|^No reading/);
      }
    }
  }
  assert.equal(frames, 25000);
  assert.equal(accepted, 25000);
  assert.ok(faults > 100, `the fuzz reaches the fault rules (${faults})`);
  assert.ok(unsolved < frames * 0.02, `${unsolved} unsolved frames`);
});

test("the live frame matches the API's rules exactly, at its limits too", () => {
  assert.deepEqual({ parts: runner.liveLimits.parts, wires: runner.liveLimits.wires, faults: runner.liveLimits.faults, pins: runner.liveLimits.pins, rgb: runner.liveLimits.rgb }, { ...live.frameMost });
  assert.equal(runner.liveLimits.bytes, live.frameMostBytes);
  const running = runner.createRunner(picoLed);
  running.setPins([pwm(15, 0.5), pin(14, { mode: "in", pull: "up" })]);
  const frame = running.tick(sixtieth);
  const sent = runner.toLiveFrame("0123abcd", 7, true, 0.98765, frame);
  assert.deepEqual(Object.keys(sent).sort(), ["faults", "id", "parts", "pins", "rev", "running", "speed", "wires"]);
  assert.equal(sent.speed, 0.9877);
  assert.equal(sent.rev, 7);
  const led = /** @type {{ id: string, volts: number, amps: number, watts: number, state: string, light?: number }} */ (sent.parts.find((one) => one.id === "led1"));
  assert.deepEqual(Object.keys(led).sort(), ["amps", "id", "light", "state", "volts", "watts"]);
  assert.equal(led.amps, Number(part(frame, "led1").amps.toPrecision(4)));
  assert.equal(String(led.volts).replace(/[-.]/g, "").replace(/^0+/, "").length <= 4, true);
  assert.deepEqual(sent.pins.find((one) => one.gpio === 15), { gpio: 15, mode: "out", level: 0.5 });
  assert.deepEqual(sent.pins.find((one) => one.gpio === 14), { gpio: 14, mode: "in", level: 1 });
  assert.equal(sent.pins.length, 26);
  assert.ok(live.readFrame(JSON.parse(JSON.stringify(sent))));
  /** @type {RunFrame} */
  const wild = {
    time: 1,
    solved: true,
    words: null,
    parts: [
      { id: "led1", volts: 1e9, amps: -1e9, watts: Number.NaN, state: "lit", light: 7, heat: 0.5 },
      { id: "led1", volts: 0, amps: 0, watts: 0, state: "off" },
      { id: "px1", volts: 5, amps: 1, watts: Number.POSITIVE_INFINITY, state: "lit", rgb: Array.from({ length: 400 }, (_, index) => index * 1.5 - 20) },
    ],
    wires: Array.from({ length: 300 }, (_, index) => ({ id: `w${1 + (index % 200)}`, amps: 123456.789 })),
    legs: [],
    strips: {},
    faults: Array.from({ length: 60 }, (_, index) => ({ part: `led${1 + (index % 30)}`, kind: /** @type {const} */ ("led-burnt"), words: "Example.", why: "Example.", rating: "ledMaxAmps" })),
    pins: [...Array.from({ length: 40 }, (_, index) => ({ gpio: index, volts: 9, amps: 0, mode: /** @type {const} */ ("in"), level: 5 })), { gpio: 3, volts: 0, amps: 0, mode: /** @type {const} */ ("out"), level: 0 }, { gpio: 1.5, volts: 0, amps: 0, mode: /** @type {const} */ ("out"), level: 0 }],
  };
  const clamped = runner.toLiveFrame("0123abcd", 0, false, 3, wild);
  assert.deepEqual(clamped.parts[0], { id: "led1", volts: 100, amps: -100, watts: 0, state: "lit", light: 1 });
  assert.equal(clamped.parts.length, 2);
  assert.equal(clamped.parts[1]?.rgb?.length, 180);
  assert.ok(clamped.parts[1]?.rgb?.every((value) => Number.isInteger(value) && value >= 0 && value <= 255));
  assert.equal(clamped.wires.length, 160);
  assert.equal(clamped.wires[0]?.amps, 100);
  assert.equal(clamped.faults.length, 20);
  assert.equal(clamped.pins.length, 29);
  assert.equal(clamped.rev, 1);
  assert.equal(clamped.speed, 1);
  assert.ok(live.readFrame(JSON.parse(JSON.stringify(clamped))));
  /** @type {RunFrame} */
  const heavy = { time: 0, solved: true, words: null, parts: Array.from({ length: 60 }, (_, index) => ({ id: `px${index + 1}`, volts: 4.987, amps: 3.456, watts: 17.23, state: /** @type {const} */ ("lit"), light: 0.4567, rgb: new Array(180).fill(255) })), wires: [], legs: [], strips: {}, faults: [], pins: [] };
  const trimmed = runner.toLiveFrame("0123abcd", 2, true, null, heavy);
  assert.ok(JSON.stringify(trimmed).length <= live.frameMostBytes);
  assert.ok(live.readFrame(JSON.parse(JSON.stringify(trimmed))));
});

test("a tick on a 40-part circuit is quick", () => {
  /** @type {Op[]} */
  const ops = [battery(), { op: "connect", from: "tn60", to: "bn60" }, { op: "connect", from: "tp61", to: "bp61" }];
  for (let index = 0; index < 13; index += 1) {
    const column = 2 + index * 4;
    ops.push({ op: "add", kind: "resistor", at: [`tp${column}`, `a${column}`], value: 330 + index * 100 });
    ops.push({ op: "add", kind: "led", at: [`b${column}`, `b${column + 2}`], colour: model.ledColours[index % 5] });
    ops.push({ op: "add", kind: index % 2 === 0 ? "capacitor" : "resistor", at: [`c${column + 2}`, `tn${column + 2}`], value: index % 2 === 0 ? 1e-5 : 100 });
    if (index % 2 === 0) ops.push({ op: "connect", from: `a${column + 2}`, to: `tn${column + 3}` });
  }
  const still = made(ops.filter((op) => !("kind" in op && op.kind === "capacitor")).concat(Array.from({ length: 7 }, (_, index) => /** @type {Op} */ ({ op: "add", kind: "resistor", at: [`g${2 + index * 4}`, `g${4 + index * 4}`], value: 1000 }))), "full");
  const moving = made(ops, "full");
  assert.equal(moving.parts.length, 40);
  assert.equal(still.parts.length, 40);
  const withPico = made([...picoOps, picoGround, battery(), ...Array.from({ length: 4 }, (_, index) => ledFromTop([20, 19, 17, 16][index] ?? 20, 330, 22 + index * 2)).flat(), ...Array.from({ length: 13 }, (_, index) => /** @type {Op[]} */ ([{ op: "add", kind: "resistor", at: [`tp${32 + index * 2}`, `a${32 + index * 2}`], value: 470 }, { op: "add", kind: "led", at: [`b${32 + index * 2}`, `tn${33 + index * 2}`], colour: "green" }])).flat(), { op: "add", kind: "capacitor", at: ["tp60", "tn60"], value: 1e-4 }], "full");
  assert.equal(withPico.parts.length, 37);
  /** @type {Record<string, number>} */
  const measured = {};
  const time = (/** @type {string} */ name, /** @type {Runner} */ running, /** @type {(tick: number) => void} */ each) => {
    for (let ticks = 0; ticks < 50; ticks += 1) {
      each(ticks);
      running.tick(sixtieth);
    }
    const started = performance.now();
    for (let ticks = 0; ticks < 300; ticks += 1) {
      each(ticks);
      running.tick(sixtieth);
    }
    measured[name] = (performance.now() - started) / 300;
  };
  time("still", runner.createRunner(still), () => {});
  time("capacitors", runner.createRunner(moving), () => {});
  const fading = runner.createRunner(withPico);
  time("pico, three pins fading, a capacitor", fading, (tick) => fading.setPins([pwm(15, (tick % 100) / 100), pwm(14, 0.5), pwm(13, ((tick * 7) % 100) / 100)]));
  if (process.env.CIRCUITS_TIMES) console.log(JSON.stringify(measured));
  for (const name in measured) assert.ok(/** @type {number} */ (measured[name]) < 20, `${name}: ${measured[name]} ms a tick`);
});

const solverModule = await bundled("./src/circuits/solver.ts");

const pwmMotorOps = /** @type {Op[]} */ ([
  ...picoOps,
  picoGround,
  { op: "add", kind: "resistor", at: ["a20", "a24"], value: 1000 },
  { op: "add", kind: "npn", at: ["d23", "d24", "d25"] },
  { op: "connect", from: "b23", to: "tn23" },
  { op: "connect", from: "j1", to: "bp1" },
  { op: "add", kind: "motor", at: ["bp10", "c25"] },
  { op: "add", kind: "diode", at: ["e25", "bp25"] },
]);

test("PWM through a transistor into a motor: the speed falls roughly in proportion to the duty", () => {
  const circuit = made(pwmMotorOps);
  const speedAt = (/** @type {ReturnType<typeof pin>} */ report) => {
    const running = runner.createRunner(circuit);
    running.setPins([report]);
    return /** @type {number} */ (part(run(running, 2), "mot1").light);
  };
  const steady = speedAt(pin(15));
  const full = speedAt(pwm(15, 1));
  const half = speedAt(pwm(15, 0.5));
  const fifth = speedAt(pwm(15, 0.2));
  assert.ok(steady > 0.7, `full speed ${steady}`);
  near(full, steady, 0.02, "full duty is the same as the pin held high");
  assert.ok(half / full > 0.3 && half / full < 0.6, `half duty gives ${half / full} of full speed`);
  assert.ok(fifth / full > 0.04 && fifth / full < 0.2, `a fifth gives ${fifth / full} of full speed`);
  const running = runner.createRunner(circuit);
  running.setPins([pwm(15, 0.5)]);
  const frame = run(running, 2);
  const motor = part(frame, "mot1");
  assert.ok(motor.amps > 0.01 && motor.amps < 0.05, `the motor's mean current ${motor.amps}`);
  assert.equal(frame.solved, true);
  assert.equal(frame.words, null);
  running.setPins([pin(15)]);
  const after = run(running, 1);
  near(/** @type {number} */ (part(after, "mot1").light), steady, 0.02, "taking PWM away hands the speed back to the ordinary run");
});

/**
 * @param {readonly number[]} values
 * @param {number} floor
 */
function turnsIn(values, floor) {
  let turns = 0;
  let last = 0;
  for (let index = 1; index < values.length; index += 1) {
    const change = /** @type {number} */ (values[index]) - /** @type {number} */ (values[index - 1]);
    if (Math.abs(change) <= floor) continue;
    if (last !== 0 && Math.sign(change) !== last) turns += 1;
    last = Math.sign(change);
  }
  return turns;
}

test("PWM into a motor settles without flicker when the duty falls, where a start from rest settles", () => {
  const circuit = made(pwmMotorOps);
  const fromRest = (/** @type {number} */ duty) => {
    const running = runner.createRunner(circuit);
    running.setPins([pwm(15, duty)]);
    return part(run(running, 4), "mot1");
  };
  const running = runner.createRunner(circuit);
  for (const duty of [0.75, 0.5, 0.2, 0, 0.5]) {
    running.setPins([pwm(15, duty)]);
    /** @type {number[]} */
    const speeds = [];
    /** @type {number[]} */
    const amps = [];
    for (let ticks = 0; ticks < 240; ticks += 1) {
      const motor = part(running.tick(sixtieth), "mot1");
      speeds.push(/** @type {number} */ (motor.light));
      amps.push(motor.amps);
    }
    assert.equal(turnsIn(speeds, 1e-9), 0, `duty ${duty}: the speed moves one way only`);
    assert.ok(turnsIn(amps, 1e-5) <= 1, `duty ${duty}: the current turns at most once, not every frame (${turnsIn(amps, 1e-5)} turns)`);
    for (let index = 1; index < amps.length; index += 1) assert.ok(Math.abs(/** @type {number} */ (amps[index]) - /** @type {number} */ (amps[index - 1])) < 0.002 || index < 60, `duty ${duty}: no jump in the current after the first second, frame ${index}`);
    const last = /** @type {number} */ (speeds.at(-1));
    if (duty === 0) assert.ok(last < 0.001, `duty 0 lets the motor run down, ${last}`);
    else {
      const rested = fromRest(duty);
      near(last, /** @type {number} */ (rested.light), 0.005, `duty ${duty}: speed against a start from rest`);
      near(/** @type {number} */ (amps.at(-1)), rested.amps, 0.005, `duty ${duty}: current against a start from rest`);
    }
  }
});

test("PWM into a motor at low duty from rest reads the same at 1/60 s ticks as at 1/6000 s ticks", () => {
  const circuit = made(pwmMotorOps);
  for (const duty of [0.1, 0.05]) {
    const coarse = runner.createRunner(circuit);
    const fine = runner.createRunner(circuit);
    coarse.setPins([pwm(15, duty)]);
    fine.setPins([pwm(15, duty)]);
    let seconds = 0;
    for (const until of [0.25, 0.5, 1, 2]) {
      const rough = part(run(coarse, until - seconds), "mot1");
      const exact = part(run(fine, until - seconds, 1 / 6000), "mot1");
      seconds = until;
      const speed = /** @type {number} */ (rough.light);
      const wanted = /** @type {number} */ (exact.light);
      assert.ok(Math.abs(speed - wanted) <= 0.03 * wanted + 1e-5, `duty ${duty} at ${until} s: speed ${speed} against ${wanted}`);
      assert.ok(Math.abs(rough.amps - exact.amps) <= 0.03 * Math.abs(exact.amps) + 1e-6, `duty ${duty} at ${until} s: current ${rough.amps} against ${exact.amps}`);
    }
  }
});

test("PWM into a motor: the transistor, the flyback diode and the motor agree on the current in every frame", () => {
  const withDiode = made(pwmMotorOps);
  const inSeries = made(pwmMotorOps.filter((op) => !("kind" in op && op.kind === "diode")));
  for (const circuit of [withDiode, inSeries]) {
    const running = runner.createRunner(circuit);
    let moved = 0;
    for (const duty of [0.75, 0.5, 0.1, 0.05, 0, 1, 0.3]) {
      running.setPins([pwm(15, duty)]);
      for (let ticks = 0; ticks < 60; ticks += 1) {
        const frame = running.tick(sixtieth);
        const motor = part(frame, "mot1").amps;
        const transistor = part(frame, "q1").amps;
        const diode = circuit === withDiode ? part(frame, "d1").amps : 0;
        assert.ok(Math.abs(motor - transistor - diode) <= 1e-6 + 1e-4 * Math.abs(motor), `duty ${duty}: motor ${motor}, transistor ${transistor}, diode ${diode}`);
        moved = Math.max(moved, motor);
      }
    }
    assert.ok(moved > 0.01, `the motor drew current, ${moved}`);
  }
});

test("PWM through a resistor into a capacitor charges along the averaged curve", () => {
  const circuit = made([...picoOps, picoGround, { op: "add", kind: "resistor", at: ["a20", "a22"], value: 10000 }, { op: "add", kind: "capacitor", at: ["b22", "tn22"], value: 1e-4 }]);
  const running = runner.createRunner(circuit);
  running.setPins([pwm(15, 0.3)]);
  const tau = 10040.041 * 1e-4;
  let seconds = 0;
  for (const until of [0.25, 0.5, 1, 3]) {
    const frame = run(running, until - seconds);
    seconds = until;
    near(part(frame, "c1").volts, 0.3 * 3.3 * (1 - Math.exp(-until / tau)), 0.02, `at ${until} s`);
  }
});

test("performance guard: three fading PWM pins with a motor and two capacitors, and a settled circuit", () => {
  const picoAt = [...Array.from({ length: 20 }, (_, index) => `c${index + 1}`), ...Array.from({ length: 20 }, (_, index) => `h${20 - index}`)];
  const read = model.readCircuit({
    v: 1,
    board: "full",
    parts: [
      { id: "pico1", kind: "pico", at: picoAt },
      { id: "r1", kind: "resistor", at: ["a20", "a25"], value: 1000 },
      { id: "q1", kind: "npn", at: ["e24", "e25", "e26"] },
      { id: "mot1", kind: "motor", at: ["b30", "b26"] },
      { id: "d1", kind: "diode", at: ["c26", "c30"] },
      { id: "r2", kind: "resistor", at: ["a19", "a31"], value: 1000 },
      { id: "c2", kind: "capacitor", at: ["b31", "b40"], value: 1e-4 },
      { id: "r3", kind: "resistor", at: ["a17", "a29"], value: 1000 },
      { id: "c3", kind: "capacitor", at: ["b29", "b41"], value: 4.7e-4 },
    ],
    wires: [["a24", "a18"], ["j1", "a30"], ["a40", "tn40"], ["a41", "tn41"], ["b18", "tn18"]].map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "blue" })),
    code: "",
  });
  assert.ok("circuit" in read);
  let solves = 0;
  const running = runner.createRunner(read.circuit, (/** @type {Netlist} */ net) => {
    const sim = solverModule.createSim(net);
    return { ...sim, dc: () => {
      solves += 1;
      return sim.dc();
    } };
  });
  const fade = (/** @type {number} */ tick) => [pwm(15, 0.3 + 0.6 * Math.abs((tick % 120) / 60 - 1)), pwm(14, (tick % 100) / 100), pwm(13, ((tick * 7) % 100) / 100)];
  for (let tick = 0; tick < 60; tick += 1) {
    running.setPins(fade(tick));
    running.tick(sixtieth);
  }
  solves = 0;
  let most = 0;
  const started = performance.now();
  for (let tick = 60; tick < 360; tick += 1) {
    const before = solves;
    running.setPins(fade(tick));
    assert.equal(running.tick(sixtieth).solved, true);
    most = Math.max(most, solves - before);
  }
  const each = (performance.now() - started) / 300;
  if (process.env.CIRCUITS_TIMES) console.log(JSON.stringify({ fadingMs: each, solvesEach: solves / 300, mostSolves: most }));
  assert.ok(solves / 300 < 200, `${solves / 300} combination solves a tick (about 50 expected)`);
  assert.ok(most < 600, `${most} combination solves in the worst tick (about 140 expected)`);
  assert.ok(each < 12, `${each} ms a tick (about 2 ms expected)`);
  const settled = runner.createRunner(made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 1000 }, { op: "add", kind: "capacitor", at: ["b5", "tn5"], value: 1e-5 }, ...ledFromTop(8, 330, 10)]));
  run(settled, 2);
  const quiet = performance.now();
  for (let tick = 0; tick < 600; tick += 1) settled.tick(sixtieth);
  const still = (performance.now() - quiet) / 600;
  if (process.env.CIRCUITS_TIMES) console.log(JSON.stringify({ settledMs: still }));
  assert.ok(still < 0.1, `${still} ms a tick for a settled circuit (about 0.01 ms expected)`);
});

test("two motors starting on a 0.5 A USB supply beside PWM pins show no false short: each frame's readings are at the accepted point", () => {
  const picoAt = [...Array.from({ length: 20 }, (_, index) => `c${index + 1}`), ...Array.from({ length: 20 }, (_, index) => `h${20 - index}`)];
  const read = model.readCircuit({
    v: 1,
    board: "full",
    parts: [
      { id: "pico1", kind: "pico", at: picoAt },
      { id: "usb1", kind: "supply", at: ["tp56", "tn56"], value: 0.5 },
      { id: "mot1", kind: "motor", at: ["tp8", "tn47"] },
      { id: "mot2", kind: "motor", at: ["tp52", "i38"] },
    ],
    wires: [],
    code: "",
  });
  assert.ok("circuit" in read);
  const running = runner.createRunner(read.circuit);
  running.setPins([pwm(16, 0.05, 30), pwm(8, 0.917, 30)]);
  for (let frame = 0; frame < 60; frame += 1) {
    const now = running.tick(1 / 60);
    assert.deepEqual(now.faults.map((fault) => `${fault.kind} ${fault.part}`), [], `frame ${frame}`);
    assert.ok(part(now, "usb1").volts > 4.9, `frame ${frame}: the supply stays up at ${part(now, "usb1").volts} V`);
    assert.ok(part(now, "mot1").amps <= 0.5, `frame ${frame}: ${part(now, "mot1").amps} A`);
  }
  const open = model.readCircuit({ v: 1, board: "full", parts: [{ id: "pico1", kind: "pico", at: picoAt }, { id: "usb1", kind: "supply", at: ["tp50", "tn50"], value: 0.5 }, { id: "mot1", kind: "motor", at: ["tp42", "i31"] }], wires: [], code: "" });
  assert.ok("circuit" in open);
  const loose = runner.createRunner(open.circuit);
  loose.setPins([pwm(28, 0.9, 30), pin(13)]);
  for (let frame = 0; frame < 4; frame += 1) {
    if (frame === 1) loose.setPins([pwm(28, 0, 30), pin(13)]);
    const volts = part(loose.tick(1 / 60), "mot1").volts;
    assert.ok(Math.abs(volts) < 1e-6, `frame ${frame}: a motor with one leg in an empty strip reads ${volts} V`);
  }
});

test("a settled circuit doesn't freeze a floating node at a solve's rounding noise", () => {
  const read = model.readCircuit({
    v: 1,
    board: "full",
    parts: [
      { id: "m1", kind: "nmos", at: ["a58", "a59", "a60"] },
      { id: "c1", kind: "capacitor", at: ["h51", "h55"], value: 1e-6 },
      { id: "q1", kind: "npn", at: ["c61", "c62", "c63"] },
      { id: "btn1", kind: "button", at: ["e61", "e63", "f61", "f63"] },
    ],
    wires: [
      { id: "w1", from: "j63", to: "d59", colour: "blue" },
      { id: "w2", from: "c60", to: "c44", colour: "blue" },
    ],
    code: "",
  });
  assert.ok("circuit" in read);
  const running = runner.createRunner(read.circuit);
  running.tick(1 / 60);
  for (let frame = 1; frame < 40; frame += 1) {
    const now = running.tick(1 / 60);
    for (const id of ["m1", "q1"]) assert.ok(Math.abs(part(now, id).volts) < 1e-6, `frame ${frame}: ${id} reads ${part(now, id).volts} V with nothing driving it`);
  }
});

test("a step that runs out of solves splits the next ticks and says the run is approximate", () => {
  const circuit = made([battery(), { op: "add", kind: "resistor", at: ["tp5", "a5"], value: 5000 }, { op: "add", kind: "capacitor", at: ["b5", "tn5"], value: 1e-6 }]);
  let steps = 0;
  const tight = runner.createRunner(circuit, (/** @type {Netlist} */ net) => {
    const sim = solverModule.createSim(net, { maxSolves: 3 });
    return { ...sim, step: (/** @type {number} */ seconds) => {
      steps += 1;
      return sim.step(seconds);
    } };
  });
  const first = tight.tick(sixtieth);
  assert.equal(first.solved, true);
  assert.equal(first.words, runner.approximateWords);
  const before = steps;
  tight.tick(sixtieth);
  assert.equal(steps - before, 2, "the next tick is taken in two pieces");
  const easy = runner.createRunner(circuit).tick(sixtieth);
  assert.equal(easy.words, null);
  assert.match(runner.approximateWords, /^Running approximately: [^.]+\.$/);
});

test("an LED's heat follows its mean current, so short strong pulses don't burn it", () => {
  const circuit = made([...picoOps, picoGround, battery(), { op: "add", kind: "resistor", at: ["a20", "a24"], value: 1000 }, { op: "add", kind: "npn", at: ["d23", "d24", "d25"] }, { op: "connect", from: "b23", to: "tn23" }, { op: "add", kind: "resistor", at: ["tp27", "a27"], value: 68 }, { op: "add", kind: "led", at: ["b27", "b25"], colour: "red" }]);
  const pulsed = runner.createRunner(circuit);
  pulsed.setPins([pwm(15, 0.2)]);
  const frame = run(pulsed, 30, 0.25);
  const led = part(frame, "led1");
  assert.ok(led.amps > 0.015 && led.amps < 0.025, `mean ${led.amps}`);
  assert.notEqual(led.state, "burnt");
  const held = runner.createRunner(circuit);
  held.setPins([pin(15)]);
  assert.ok(part(held.tick(sixtieth), "led1").amps > 0.08, "each pulse is over 80 mA");
  assert.equal(part(run(held, 30, 0.25), "led1").state, "burnt");
});

test("the hub's explain module uses the runner's and the ratings' numbers", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../api/src/modules/circuits/explain.ts", import.meta.url), "utf8");
  const read = (/** @type {string} */ name) => {
    const found = new RegExp(`export const ${name} = ([0-9.e-]+);`).exec(source);
    assert.ok(found, `${name} is in explain.ts`);
    return Number(found[1]);
  };
  assert.equal(read("litFromAmps"), runner.runnerRules.litAmps);
  assert.equal(read("ledMostAmps"), ratings.ledMaxAmps.value);
  assert.equal(read("ledMostAmpsWhite"), ratings.ledMaxAmpsWhite.value);
  assert.equal(read("resistorMostWatts"), ratings.resistorWatts.value);
  assert.equal(read("spinningAbove"), runner.runnerRules.spinAbove);
  assert.equal(read("motorFullRpm"), ratings.motorRpm.value);
  assert.match(source, /Math\.abs\(solved\.speeds\[part\.id\] \?\? 0\) \/ fullSpin > spinningAbove/);
  assert.match(source, /const fullSpin = \(motorFullRpm \* 2 \* Math\.PI\) \/ 60;/);
});

test("a button's facing legs are always joined and a press joins its two columns: reading, legs and why-not", () => {
  const circuit = made([battery(), { op: "add", kind: "button", at: ["e10", "e12", "f10", "f12"] }, { op: "connect", from: "tp10", to: "a10" }, { op: "add", kind: "resistor", at: ["j12", "j16"], value: 1000 }, { op: "add", kind: "led", at: ["i16", "i18"], colour: "red" }, { op: "connect", from: "j18", to: "tn18" }]);
  const running = runner.createRunner(circuit);
  const up = running.tick(sixtieth);
  assert.ok(part(up, "btn1").volts > 8, `the gap holds the battery's voltage, not ${part(up, "btn1").volts}`);
  assert.equal(part(up, "led1").state, "off");
  assert.deepEqual(runner.whyNot(circuit, up, "led1"), ["Button btn1 isn't pressed."]);
  running.press("btn1", true);
  const down = running.tick(sixtieth);
  const amps = part(down, "led1").amps;
  assert.equal(part(down, "led1").state, "lit");
  near(part(down, "btn1").amps, amps, 1e-6, "the press carries the LED's current");
  const legs = down.legs.filter((leg) => leg.part === "btn1").map((leg) => [leg.leg, leg.amps]);
  assert.deepEqual(legs.map(([leg]) => leg), ["a1", "a2", "b1", "b2"]);
  near(/** @type {number} */ (legs[0]?.[1]), amps, 1e-6, "in at a1");
  assert.ok(Math.abs(/** @type {number} */ (legs[1]?.[1])) < 1e-9 && Math.abs(/** @type {number} */ (legs[2]?.[1])) < 1e-9);
  near(/** @type {number} */ (legs[3]?.[1]), -amps, 1e-6, "out at b2");
  const always = made([battery(), { op: "add", kind: "button", at: ["e10", "e12", "f10", "f12"] }, { op: "connect", from: "tp10", to: "a10" }, { op: "add", kind: "resistor", at: ["j10", "j16"], value: 1000 }, { op: "add", kind: "led", at: ["i16", "i18"], colour: "red" }, { op: "connect", from: "j18", to: "tn18" }]);
  assert.equal(part(runner.createRunner(always).tick(sixtieth), "led1").state, "lit");
  const across = made([battery(), { op: "add", kind: "button", at: ["e10", "e12", "f10", "f12"] }, { op: "connect", from: "tp10", to: "a10" }, { op: "add", kind: "resistor", at: ["d12", "d16"], value: 1000 }, { op: "add", kind: "led", at: ["c16", "c18"], colour: "red" }, { op: "connect", from: "a18", to: "tn18" }]);
  const waiting = runner.createRunner(across).tick(sixtieth);
  assert.equal(part(waiting, "led1").state, "off");
  assert.deepEqual(runner.whyNot(across, waiting, "led1"), ["Button btn1 isn't pressed."]);
});
