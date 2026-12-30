// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const loop = await bundled("./src/circuits/run-loop.ts");
const scope = await bundled("./src/circuits/scope.ts");
const code = await bundled("./src/circuits/code-edit.ts");
const tilt = await bundled("./src/circuits/tilt.ts");
const runner = await bundled("./src/circuits/runner.ts");
const store = await bundled("./src/circuits/store.ts");
const layer = await bundled("./src/circuits/ui/run-layer.tsx");
const awaitedStarters = await bundled("./src/circuits/starters.ts");
const control = await bundled("./src/circuits/ui/run-controller.ts");

/** @param {string} letter @param {number} from @param {number} count @param {number} [step] */
const row = (letter, from, count, step = 1) => Array.from({ length: count }, (_, index) => `${letter}${from + index * step}`);
const pico = { id: "pico1", kind: "pico", at: [...row("c", 1, 20), ...row("h", 20, 20, -1)] };
/** @param {any[]} parts @param {string[][]} wires @param {string} [text] */
const circuitOf = (parts, wires, text = "") => ({ v: 1, board: "half", parts: [pico, ...parts], wires: wires.map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "blue" })), code: text });

function fakePico() {
  /** @type {any[]} */
  const sent = [];
  /** @type {any[]} */
  let pins = [];
  return {
    sent,
    /** @param {any[]} next */
    drive(next) {
      pins = next;
    },
    pins: () => pins,
    /** @param {number} gpio @param {0 | 1 | null} level */
    setInput: (gpio, level) => sent.push(["input", gpio, level]),
    /** @param {number} channel @param {number} volts */
    setAdc: (channel, volts) => sent.push(["adc", channel, Math.round(volts * 100) / 100]),
    /** @param {any} imu */
    setImu: (imu) => sent.push(["imu", imu]),
    /** @param {number[]} gpios */
    setStrips: (gpios) => sent.push(["strips", gpios]),
    setSensors: () => {},
    setAir: () => {},
  };
}

/** @param {number} gpio @param {Partial<{ mode: string; pull: string; level: number; duty: number; edges: number; use: string }>} more */
const pin = (gpio, more) => ({ gpio, mode: "in", pull: "none", level: 0, duty: 0, edges: 0, use: "gpio", ...more });

test("the wiring finds which pins stand alone, which drive a strip (straight or through a resistor) and where the sensor's two wires go", () => {
  const circuit = circuitOf(
    [
      { id: "px1", kind: "strip", at: ["j1", "a1", "a3"], count: 8 },
      { id: "r1", kind: "resistor", at: ["a2", "a22"], value: 330 },
      { id: "px2", kind: "strip", at: ["i1", "b22", "b3"], count: 4 },
      { id: "imu1", kind: "imu", at: row("a", 23, 8) },
    ],
    [
      ["a5", "b25"],
      ["a4", "b26"],
    ],
  );
  const wiring = loop.wiringOf(circuit);
  assert.equal(wiring.pico, "pico1");
  assert.deepEqual(wiring.strips, [
    { gpio: 0, part: "px1" },
    { gpio: 1, part: "px2" },
  ]);
  assert.deepEqual(wiring.imus, [{ part: "imu1", sda: 2, scl: 3, ad0: false }]);
  /** @param {number} gpio */
  const alone = (gpio) => wiring.gpios.find((/** @type {any} */ one) => one.gpio === gpio).alone;
  assert.equal(alone(0), false);
  assert.equal(alone(2), false);
  assert.equal(alone(15), true);
  assert.equal(wiring.gpios.length, 26);
  assert.deepEqual(loop.wiringOf({ v: 1, board: "half", parts: [], wires: [], code: "" }), { pico: null, gpios: [], strips: [], imus: [], sensors: [], air: { temp: 21, humidity: 45, lux: 150 } });
});

const gadgets = await bundled("./src/circuits/gadget-parts.ts");
const { limits } = await bundled("./src/circuits/model.ts");
const { kitMost } = await bundled("./src/circuits/kit-types.ts");

test("two motion sensors are both wired to the Pico, AD0 on 3V3 or on the sensor's own power moves one, and two at one address say so", () => {
  const tilts = [{ id: "imu1", kind: "imu", at: row("a", 21, 8) }, { id: "imu2", kind: "imu", at: row("j", 21, 8) }];
  const shared = [["a1", "c24"], ["a2", "c23"], ["b1", "h24"], ["b2", "h23"], ["j1", "tp1"], ["tp2", "b21"], ["j5", "bp5"], ["bp6", "i21"]];
  const loose = circuitOf(tilts, shared);
  assert.deepEqual(loop.wiringOf(loose).imus, [{ part: "imu1", sda: 0, scl: 1, ad0: false }, { part: "imu2", sda: 0, scl: 1, ad0: false }]);
  const words = "imu1 and imu2 both answer to 0x68 on the same two wires, so neither can be read. Wire one's AD0 pin to 3V3(OUT) to move it to 0x69.";
  assert.deepEqual(gadgets.tiltNotes(loose), [{ part: "imu1", words }, { part: "imu2", words: words.replace("imu1 and imu2", "imu2 and imu1") }]);
  const frame = runner.createRunner(loose).tick(0.01);
  const card = runner.plainReading(loose, frame, "imu1").lines;
  assert.deepEqual([card[0], card.filter((/** @type {string} */ line) => line.includes("both answer")).length], [words, 1], "its card says it first, and only its own");
  assert.equal(layer.decorationsOf(loose, frame)(tilts[1]).warn, true, "and the board marks it");
  const own = circuitOf(tilts, [...shared, ["i27", "bp7"]]);
  assert.deepEqual(loop.wiringOf(own).imus.map((/** @type {any} */ one) => one.ad0), [false, true]);
  assert.deepEqual(gadgets.tiltNotes(own), []);
  const rail = circuitOf(tilts, [...shared, ["b27", "bp7"]]);
  assert.deepEqual(loop.wiringOf(rail).imus.map((/** @type {any} */ one) => one.ad0), [true, false], "fed from 5 V, its AD0 still goes on 3V3");
  assert.deepEqual(loop.wiringOf(circuitOf(tilts, [...shared, ["b27", "c21"]])).imus.map((/** @type {any} */ one) => one.ad0), [true, false], "or on its own VCC");
  assert.deepEqual(gadgets.tiltNotes(circuitOf(tilts, [["a1", "c24"], ["a2", "c23"], ["a6", "h24"], ["a7", "h23"]])), [], "each on wires of its own is no clash");
  assert.deepEqual(loop.wiringOf(circuitOf(tilts, [["a1", "c24"], ["a2", "c23"], ["b1", "h24"], ["d1", "h23"]])).imus.map((/** @type {any} */ one) => one.part), ["imu1"], "both wires on one pin isn't wired");
  const both = circuitOf(tilts, [...shared, ["b27", "bp7"], ["i27", "bp8"]]);
  assert.match(gadgets.tiltNotes(both)[0].words, /both answer to 0x69 on the same two wires, so neither can be read\. Take the wire off one's AD0 pin to move it to 0x68\.$/);
  const port = fakePico();
  loop.createCosim().wire(port, loop.wiringOf(own), null);
  assert.deepEqual(port.sent.at(-1), ["imu", [{ id: "imu1", sda: 0, scl: 1, ad0: false, drift: true, seed: 1 }, { id: "imu2", sda: 0, scl: 1, ad0: true, drift: true, seed: 2 }]]);
  const asleep = fakePico();
  /** @type {any[]} */
  const sensors = [];
  Object.assign(asleep, { setSensors: (/** @type {any[]} */ list) => sensors.push(list.map((one) => one.kind)) });
  const wiring = { ...loop.wiringOf(own), sensors: [{ part: "sht1", kind: "sht40", sda: 0, scl: 1 }, { part: "lux1", kind: "bh1750", sda: 0, scl: 1 }] };
  loop.createCosim().wire(asleep, wiring, { ...frame, parts: [["imu1", 0], ["imu2", 3.3], ["sht1", 0], ["lux1", 3.3]].map(([id, volts]) => ({ id, volts })) });
  assert.deepEqual([asleep.sent.at(-1)[1].map((/** @type {any} */ one) => one.id), sensors], [["imu2"], [["bh1750"]]], "one with no power doesn't answer");
});

test("the simulated Pico works as many keypads, screens, servos and distance sensors as a circuit can hold", () => {
  assert.deepEqual(Object.values(kitMost), Array(4).fill(limits.parts));
});

test("each frame the runner gets the Pico's pins, and the Pico gets inputs only when they change: null where only the pin's own pull sets it, the runner's level where something outside does", () => {
  const circuit = circuitOf(
    [
      { id: "btn1", kind: "button", at: ["e25", "e27", "f25", "f27"] },
      { id: "r1", kind: "resistor", at: ["b16", "g5"], value: 10000 },
    ],
    [
      ["a19", "a25"],
      ["j27", "a3"],
    ],
  );
  const run = runner.createRunner(circuit);
  const wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  const port = fakePico();
  port.drive([pin(14, { pull: "up" }), pin(13, { pull: "up" }), pin(12), pin(15, { mode: "out", level: 1 })]);
  const step = () => {
    cosim.before(run, port);
    const frame = run.tick(0.01);
    cosim.after(frame, port, wiring);
    return frame;
  };
  const first = step();
  assert.equal(first.pins.find((/** @type {any} */ one) => one.gpio === 15).mode, "out");
  assert.deepEqual(port.sent.filter((one) => one[0] === "input" && one[1] >= 12 && one[1] <= 15), [
    ["input", 12, 1],
    ["input", 13, null],
    ["input", 14, null],
  ]);
  const before = port.sent.length;
  step();
  assert.equal(port.sent.length, before, "nothing changed, nothing sent");
  run.press("btn1", true);
  step();
  assert.deepEqual(port.sent.slice(before), [["input", 14, 0]]);
  run.press("btn1", false);
  step();
  assert.deepEqual(port.sent.slice(before + 1), [["input", 14, null]]);
  port.drive([pin(14), pin(13, { pull: "up" }), pin(12), pin(15, { mode: "out", level: 1 })]);
  step();
  assert.deepEqual(port.sent.slice(before + 2), [], "a pin whose pull is still changing is left to the Pico, not held at the runner's stale 0");
  assert.equal(loop.inputFor({ mode: "in", level: 1, amps: 1e-6 }, true), null);
  assert.equal(loop.inputFor({ mode: "in", level: 1, amps: 0 }, false), null);
  assert.equal(loop.inputFor({ mode: "in", level: 1, amps: -3.3e-7 }, false), 1);
  assert.equal(loop.inputFor({ mode: "in", level: 0, amps: 5.5e-5 }, false), 0);
});

test("the ADC pins get their volts, strips and the sensor are told to the Pico once, and decoded pixels reach the runner", () => {
  const circuit = circuitOf(
    [
      { id: "pot1", kind: "pot", at: ["a22", "a23", "a24"], value: 10000, set: 0.5 },
      { id: "px1", kind: "strip", at: ["j1", "a1", "a3"], count: 2 },
    ],
    [
      ["j5", "b22"],
      ["b3", "b24"],
      ["j10", "b23"],
    ],
  );
  const run = runner.createRunner(circuit);
  const wiring = loop.wiringOf(circuit);
  const cosim = loop.createCosim();
  const port = fakePico();
  port.drive([pin(26, {})]);
  cosim.wire(port, wiring, null);
  cosim.wire(port, wiring, null);
  assert.deepEqual(port.sent, [
    ["strips", [0]],
    ["imu", null],
  ]);
  cosim.before(run, port);
  const frame = run.tick(0.01);
  cosim.after(frame, port, wiring);
  const adc = port.sent.filter((one) => one[0] === "adc" && one[1] === 0);
  assert.equal(adc.length, 1);
  assert.equal(port.sent.filter((one) => one[0] === "adc").length, 3);
  assert.equal(adc[0][1], 0);
  assert.ok(Math.abs(adc[0][2] - 1.65) < 0.05, `half of 3.3 V, got ${adc[0][2]}`);
  cosim.after(run.tick(0.01), port, wiring);
  assert.equal(port.sent.filter((one) => one[0] === "adc").length, 3);
  assert.deepEqual(cosim.strips([{ gpio: 0, pixels: new Uint8Array([255, 0, 0, 0, 0, 255]) }, { gpio: 9, pixels: new Uint8Array(3) }], wiring, run), ["px1"]);
  const lit = run.tick(0.01).parts.find((/** @type {any} */ one) => one.id === "px1");
  assert.deepEqual(lit.rgb, [255, 0, 0, 0, 0, 255]);
  cosim.forget();
  cosim.wire(port, wiring, null);
  assert.deepEqual(port.sent.slice(-2), [
    ["strips", [0]],
    ["imu", null],
  ]);
});

test("a tick is the real time since the last frame, capped at 50 ms, and the bar's words are plain", () => {
  assert.equal(loop.tickSeconds(16), 0.016);
  assert.equal(loop.tickSeconds(400), 0.05);
  assert.equal(loop.tickSeconds(-5), 0);
  assert.deepEqual(loop.stepSizes, [0.001, 0.01, 0.1]);
  assert.equal(loop.clockWords(0.25), "250 ms");
  assert.equal(loop.clockWords(3.456), "3.46 s");
  assert.equal(loop.clockWords(75), "1 min 15 s");
  assert.equal(loop.paceWords(0.4), "running at 40%");
  assert.equal(loop.paceWords(0.97), null);
  assert.equal(loop.paceWords(null), null);
});

test("with a Pico running the circuit moves by the Pico's own simulated time, not the wall clock, and falls back when the Pico goes quiet", () => {
  const near = (/** @type {number} */ left, /** @type {number} */ right) => assert.ok(Math.abs(left - right) < 1e-9, `${left} against ${right}`);
  const clock = loop.createClock();
  assert.equal(clock.known(), false);
  near(clock.take(16, 1000), 0.016);
  near(clock.take(400, 1400), 0.05);
  clock.heard(10, 2000);
  assert.equal(clock.known(), true);
  assert.equal(clock.take(16, 2016), 0, "the first report only says where the Pico's clock is");
  clock.heard(10.033, 2033);
  near(clock.take(16, 2040), 0.033);
  assert.equal(clock.take(16, 2056), 0, "between two reports there is nothing to add");
  clock.heard(10.046, 2066);
  near(clock.take(16, 2072), 0.013);
  clock.heard(10.4, 2100);
  near(clock.take(250, 2110), loop.clockRules.mostCatchUp);
  near(clock.owed(), 0.354 - loop.clockRules.mostCatchUp);
  near(clock.take(16, 2126), 0.354 - loop.clockRules.mostCatchUp);
  assert.equal(clock.following(2100 + loop.clockRules.quietMs), true);
  assert.equal(clock.following(2101 + loop.clockRules.quietMs), false);
  near(clock.take(16, 2600), 0.016);
  clock.heard(11, 2610);
  assert.equal(clock.take(16, 2620), 0, "after falling back, the next report starts again rather than counting the gap twice");
  clock.heard(11.02, 2640);
  near(clock.takeAll(), 0.02);
  assert.equal(clock.takeAll(), 0);
  clock.resumed(9000);
  assert.equal(clock.following(9100), true, "after Play the page waits for the Pico rather than running ahead of it");
  assert.equal(clock.take(16, 9100), 0);
  clock.heard(11.05, 9120);
  near(clock.take(16, 9130), 0.03);
  clock.heard(0.2, 9200);
  assert.equal(clock.take(16, 9210), 0, "a restarted Pico's clock going back owes nothing");
  clock.heard(0.25, 9233);
  near(clock.take(16, 9240), 0.05);
  clock.forget();
  assert.equal(clock.known(), false);
  near(clock.take(20, 9300), 0.02);
  assert.deepEqual([loop.piecesFor(0.01), loop.piecesFor(0.05), loop.piecesFor(0.051), loop.piecesFor(0.2), loop.piecesFor(0.01, 6)], [1, 1, 2, 4, 6]);
  assert.ok(loop.clockRules.letGoAt < loop.clockRules.holdBackAt);
});

test("on a slow phone the circuit and the Pico end on the same simulated second", () => {
  const clock = loop.createClock();
  let pico = 3;
  let circuit = 0;
  let old = 0;
  let nextFrame = 0;
  let nextReport = 0;
  let lastFrame = 0;
  clock.heard(pico, 0);
  for (let now = 1; now <= 6000; now += 1) {
    pico += 0.0006;
    if (now >= nextReport) {
      nextReport = now + 33;
      clock.heard(pico, now);
    }
    if (now >= nextFrame) {
      nextFrame = now + 110;
      circuit += clock.take(now - lastFrame, now);
      old += loop.tickSeconds(now - lastFrame);
      lastFrame = now;
    }
  }
  const moved = pico - 3;
  assert.ok(Math.abs(moved - 3.6) < 1e-6);
  assert.ok(Math.abs(circuit + clock.owed() - moved) < 0.033 * 0.6 + 1e-9, `the circuit moved ${circuit + clock.owed()} s against the Pico's ${moved} s`);
  assert.ok(clock.owed() < loop.clockRules.holdBackAt);
  assert.ok(moved - old > 0.8, `capped wall time alone would have left the circuit at ${old} s`);
});

test("the scope's ring keeps the newest samples, reads between them and starts again when time goes back", () => {
  const trace = scope.createTrace(4);
  for (let index = 0; index < 6; index += 1) trace.push(index, index * 2, null);
  assert.equal(trace.size(), 4);
  assert.equal(trace.timeAt(0), 2);
  assert.deepEqual(trace.latest(), { time: 5, a: 10, b: null });
  assert.equal(trace.read(3.5, 0), 7);
  assert.equal(trace.read(99, 0), 10);
  assert.equal(trace.read(3.5, 1), null);
  assert.deepEqual(trace.range(3, 5), { low: 4, high: 10 });
  trace.push(5, 11, null);
  assert.equal(trace.size(), 4);
  assert.equal(trace.latest().a, 11);
  trace.push(1, 0, 0);
  assert.equal(trace.size(), 1);
  trace.clear();
  assert.equal(trace.latest(), null);
  assert.equal(trace.range(0, 1), null);
});

test("an RC charge read off the trace with two cursors gives the time constant", () => {
  const trace = scope.createTrace();
  const tau = 0.0848;
  for (let step = 0; step <= 500; step += 1) trace.push(step * 0.001, 7.7 * (1 - Math.exp(-(step * 0.001) / tau)), null);
  const view = scope.windowOf(0.5, 0.5);
  assert.deepEqual(view, { from: 0, to: 0.5 });
  let low = 0;
  let high = 300;
  for (let turn = 0; turn < 30; turn += 1) {
    const middle = (low + high) / 2;
    if (trace.read(scope.cursorTime(middle, 300, view), 0) > 7.7 * 0.632) high = middle;
    else low = middle;
  }
  assert.ok(Math.abs(scope.cursorTime(low, 300, view) - tau) < 0.001);
  assert.equal(scope.cursorTime(-20, 300, view), 0);
  assert.equal(scope.cursorTime(900, 300, view), 0.5);
  assert.deepEqual(scope.windowOf(3, 1), { from: 2, to: 3 });
});

test("the vertical scale is round numbers that hold the trace and always include zero", () => {
  assert.deepEqual(scope.niceScale(0, 7.7), { low: 0, high: 8, step: 2 });
  assert.deepEqual(scope.niceScale(0, 3.3), { low: 0, high: 4, step: 1 });
  assert.deepEqual(scope.niceScale(2, 2), { low: 0, high: 2, step: 0.5 });
  const both = scope.niceScale(-0.7, 5);
  assert.ok(both.low <= -0.7 && both.high >= 5);
  assert.equal(scope.timeBases[0], 0.01);
  assert.equal(scope.timeBases[scope.timeBases.length - 1], 10);
  assert.equal(scope.substeps(0.016, 10), 1);
  assert.equal(scope.substeps(0.016, 0.5), 8);
  assert.equal(scope.substeps(0.05, 0.01), 12);
  assert.equal(scope.spanWords(0.0847), "84.7 ms");
  assert.equal(scope.spanWords(0.5), "500 ms");
  assert.equal(scope.spanWords(1.356), "1.36 s");
  assert.equal(scope.baseWords(0.5), "500 ms");
  assert.deepEqual([[0, 0.02], [0.06, 0.02], [-0.025, 0.025], [0.25, 0.25], [-0.75, 0.25], [12.5, 2.5], [6, 2]].map(([volts, step]) => scope.axisWords(volts, step)), ["0 V", "60 mV", "-25 mV", "0.25 V", "-0.75 V", "12.5 V", "6 V"]);
});

test("Enter keeps the indentation and adds a level after a colon, even with a comment after it", () => {
  /** @param {string} text */
  const end = (text) => ({ text, start: text.length, end: text.length });
  assert.equal(code.keyEdit(end("while True:"), "enter").text, "while True:\n    ");
  assert.equal(code.keyEdit(end("    led.toggle()"), "enter").text, "    led.toggle()\n    ");
  assert.equal(code.keyEdit(end("    if x:  # why"), "enter").text, "    if x:  # why\n        ");
  assert.equal(code.keyEdit(end("x = 1"), "enter").text, "x = 1\n");
  const middle = code.keyEdit({ text: "    ab", start: 5, end: 5 }, "enter");
  assert.deepEqual(middle, { text: "    a\n    b", start: 10, end: 10 });
});

test("the key row indents to the next stop, dedents, indents a whole selection and types brackets where the cursor is", () => {
  assert.deepEqual(code.keyEdit({ text: "ab", start: 2, end: 2 }, "indent"), { text: "ab  ", start: 4, end: 4 });
  assert.deepEqual(code.keyEdit({ text: "", start: 0, end: 0 }, "indent"), { text: "    ", start: 4, end: 4 });
  assert.deepEqual(code.keyEdit({ text: "a\nb\n\nc", start: 0, end: 6 }, "indent"), { text: "    a\n    b\n\n    c", start: 4, end: 18 });
  assert.deepEqual(code.keyEdit({ text: "    a\n  b\nc", start: 6, end: 11 }, "dedent"), { text: "    a\nb\nc", start: 6, end: 9 });
  assert.deepEqual(code.keyEdit({ text: "        x", start: 9, end: 9 }, "dedent"), { text: "    x", start: 5, end: 5 });
  assert.deepEqual(code.keyEdit({ text: "x", start: 1, end: 1 }, "dedent"), { text: "x", start: 1, end: 1 });
  assert.deepEqual(code.keyEdit({ text: "f)", start: 1, end: 1 }, "("), { text: "f()", start: 2, end: 2 });
  assert.deepEqual(code.keyEdit({ text: "abc", start: 1, end: 2 }, "_"), { text: "a_c", start: 2, end: 2 });
  assert.deepEqual(code.keyRow.map((/** @type {any} */ one) => one.key), ["indent", "dedent", ".", ":", "(", ")", "[", "]", "=", '"', "#", "_"]);
});

test("an error lands on its line, kept inside the text, and the serial pane keeps the last 200 lines and counts the rest", () => {
  assert.deepEqual(code.placeOf("ab\ncd", 4), { line: 2, column: 2 });
  assert.equal(code.lineCount("a\nb\n"), 3);
  assert.equal(code.errorLine({ line: 2 }, "a\nb\nc"), 2);
  assert.equal(code.errorLine({ line: 10 }, "a\nb\nc"), 3);
  assert.equal(code.errorLine({ line: null }, "a"), null);
  assert.equal(code.errorLine(null, "a"), null);
  assert.equal(code.errorWords({ line: 3, message: "NameError: name 'x' isn't defined" }), "Line 3: NameError: name 'x' isn't defined");
  assert.equal(code.errorWords({ line: null, message: " " }), "The program stopped with an error.");
  let serial = code.emptySerial;
  serial = code.serialAdd(serial, "ab", 0);
  serial = code.serialAdd(serial, "c\r\nd\n", 0);
  assert.deepEqual(serial.lines, ["abc", "d"]);
  for (let index = 0; index < 250; index += 1) serial = code.serialAdd(serial, `${index}\n`, 0);
  assert.equal(serial.lines.length, 200);
  assert.equal(serial.lines[199], "249");
  assert.equal(serial.dropped, 52);
  assert.equal(code.serialAdd(serial, "", 7).dropped, 59);
  assert.equal(code.serialAdd(serial, "", 0), serial);
});

test("the phone's motion maps onto the chip's axes: flat reads one g up, tipping right puts gravity on x, and rates follow beta, gamma, alpha", () => {
  const flat = tilt.motionFromPhone({ gravity: { x: 0, y: 0, z: 9.80665 }, rate: { alpha: 0, beta: 0, gamma: 0 } });
  assert.deepEqual(flat, { ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 });
  const moving = tilt.motionFromPhone({ gravity: { x: 4.903325, y: -9.80665, z: 0 }, rate: { alpha: 30, beta: 10, gamma: 20 } });
  assert.deepEqual(moving, { ax: 0.5, ay: -1, az: 0, gx: 10, gy: 20, gz: 30 });
  assert.equal(tilt.motionFromPhone({ gravity: { x: 0, y: 0, z: -9.80665 }, rate: null }, true).az, 1);
  assert.deepEqual(tilt.motionFromPhone({ gravity: null, rate: null }), { ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 });
  assert.equal(tilt.motionFromPhone({ gravity: { x: 1e9, y: Number.NaN, z: 0 }, rate: { alpha: 1e9, beta: null, gamma: 0 } }).ax, 16);
  assert.equal(tilt.motionFromPhone({ gravity: { x: 0, y: 0, z: 0 }, rate: { alpha: 1e9, beta: null, gamma: 0 } }).gz, 2000);
});

test("the pad tips the sensor up to 60 degrees each way, keeps gravity at one g, turns a drag into a rate and the slider into twist", () => {
  const level = tilt.motionFromPad({ x: 0, y: 0, twist: 0 });
  assert.deepEqual(level, { ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 });
  const right = tilt.motionFromPad({ x: 1, y: 0, twist: 0.5 });
  assert.ok(Math.abs(right.ax - Math.sin(Math.PI / 3)) < 1e-9);
  assert.ok(Math.abs(right.az - 0.5) < 1e-9);
  assert.equal(right.gz, 125);
  const tipped = tilt.motionFromPad({ x: 0.3, y: -0.8, twist: 0 });
  assert.ok(Math.abs(Math.hypot(tipped.ax, tipped.ay, tipped.az) - 1) < 1e-9);
  const dragged = tilt.motionFromPad({ x: 0.5, y: 0, twist: 0 }, { x: 0, y: 0, twist: 0 }, 0.1);
  assert.equal(Math.round(dragged.gy), -300);
  assert.equal(dragged.gx, 0);
  const forward = tilt.motionFromPad({ x: 0, y: 0.5, twist: 0 }, { x: 0, y: 0, twist: 0 }, 0.1);
  assert.equal(Math.round(forward.gx), 300);
  assert.ok(forward.ay > 0);
  const over = tilt.motionFromPad({ x: 0, y: 0, twist: 0, palmUp: true });
  assert.deepEqual([over.ax, over.ay, over.az], [0, 0, -1]);
  assert.equal(tilt.dueAt(0, 10), false);
  assert.equal(tilt.dueAt(0, 17), true);
  assert.equal(tilt.motionWords(level)[0], "accel x +0.00  y +0.00  z +1.00 g");
});

test("dots go faster for more current on a log scale, stop below 10 microamps and run backwards for current the other way", () => {
  assert.equal(layer.dotSpeed(0), 0);
  assert.equal(layer.dotSpeed(0.000005), 0);
  assert.ok(layer.dotSpeed(0.001) > layer.dotSpeed(0.0001));
  assert.ok(layer.dotSpeed(0.015) > layer.dotSpeed(0.001));
  assert.equal(layer.dotSpeed(-0.015), -layer.dotSpeed(0.015));
  assert.equal(layer.dotSpeed(5), layer.dotRules.fastest);
  const ratio = (layer.dotSpeed(0.1) - layer.dotSpeed(0.01)) / (layer.dotSpeed(0.01) - layer.dotSpeed(0.001));
  assert.ok(Math.abs(ratio - 1) < 1e-9, "equal steps per decade");
});

test("decorations and dot currents come from a full run frame or from the lighter live frame alike", () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const circuit = starters.find((/** @type {any} */ one) => one.id === "one-led").circuit;
  const run = runner.createRunner(circuit);
  const frame = run.tick(0.05);
  const live = runner.toLiveFrame("0000a001", 1, true, 1, frame);
  for (const like of [frame, live]) {
    const decorate = layer.decorationsOf(circuit, like);
    const led = decorate(circuit.parts.find((/** @type {any} */ part) => part.id === "led1"));
    assert.ok(led.glow > 0.5 && led.glow <= 1);
    assert.equal(decorate(circuit.parts.find((/** @type {any} */ part) => part.id === "r1")), null);
    const amps = layer.dotAmps(circuit, like);
    assert.ok(amps.get("w1") > 0.01);
    assert.ok(amps.get("led1.a") > 0.01, "into the LED at its long leg");
    assert.ok(amps.get("led1.k") < -0.01, "out at the other");
    assert.ok(amps.get("bat1.p") < -0.01, "out of the battery's plus");
  }
  assert.equal(layer.decorationsOf(circuit, null)(circuit.parts[0]), null);
  const paths = layer.dotPaths(circuit, new Map([["bat1", { x: 60, y: -60 }]]));
  assert.deepEqual(paths.map((/** @type {any} */ path) => path.key).sort(), ["bat1.n", "bat1.p", "led1.a", "led1.k", "r1.a", "r1.b", "w1"]);
  for (const path of paths) assert.match(path.d, /^M-?[\d.]+ -?[\d.]+[QLC]/);
  const burnt = { parts: [{ id: "led1", amps: 0, state: "burnt", light: 0 }], wires: [], faults: [{ part: "led1" }] };
  assert.deepEqual(layer.decorationsOf(circuit, burnt)(circuit.parts.find((/** @type {any} */ part) => part.id === "led1")), { burnt: true, warn: true });
  const picoCircuit = circuitOf([{ id: "px1", kind: "strip", at: ["j1", "a1", "a3"], count: 2 }], []);
  const shown = layer.decorationsOf(picoCircuit, { parts: [{ id: "pico1", amps: 0, state: "ok" }, { id: "px1", amps: 0.02, state: "lit", rgb: [0, 9, 0, 0, 0, 0] }], wires: [], pins: [{ gpio: 25, level: 1, mode: "out" }] });
  assert.deepEqual(shown(picoCircuit.parts[0]), { glow: 1 });
  assert.deepEqual(shown(picoCircuit.parts[1]), { rgb: [0, 9, 0, 0, 0, 0] });
});

test("code goes into the circuit cleaned, as one undoable step, and the same text again is no step", () => {
  const start = store.initialState();
  const typed = store.setCode(start, "print(1)\r\nx​ = 2\n");
  assert.equal(typed.circuit.code, "print(1)\nx = 2\n");
  assert.equal(typed.past.length, 1);
  assert.equal(store.setCode(typed, "print(1)\nx = 2\n"), typed);
  assert.equal(store.undo(typed).circuit.code, "");
});


const cards = await bundled("./src/circuits/ui/run-cards.tsx");
const scopePanel = await bundled("./src/circuits/ui/scope-panel.tsx");

test("the volts up the side of the scope have room beside the trace, minus signs and all", () => {
  assert.ok(scopePanel.scopeLayout.left - 5 >= "-0.75 V".length * 5.5);
});

/** @param {any} circuit @param {number} seconds */
const ranFor = (circuit, seconds) => {
  const run = runner.createRunner(circuit);
  let frame = run.frame();
  for (let time = 0; time < seconds; time += 0.01) frame = run.tick(0.01);
  return frame;
};

test("the burn-out advice comes from the circuit: the resistor in line, the volts and the sum, or nothing in line at all", () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const one = starters.find((/** @type {any} */ starter) => starter.id === "one-led").circuit;
  const weak = { ...one, parts: one.parts.map((/** @type {any} */ part) => (part.id === "r1" ? { ...part, value: 10 } : part)) };
  const frame = ranFor(weak, 1);
  assert.equal(frame.parts.find((/** @type {any} */ part) => part.id === "led1").state, "burnt");
  const advice = cards.burnAdvice(weak, frame, "led1");
  assert.equal(advice.words, "There's a 10 Ω resistor (r1), but it needs at least about 350 Ω here: (9 − 2) V ÷ 20 mA.");
  assert.equal(advice.fix, "Change r1 to 470 Ω or more first.");
  assert.equal(cards.againWords(advice, true), "It'll burn out again straight away unless you change r1 to 470 Ω or more first.");
  assert.equal(cards.againWords(null, false), "It'll burn out again when it runs unless the cause is fixed.");
  assert.equal(advice.still, true);
  const fault = frame.faults.find((/** @type {any} */ one) => one.part === "led1");
  const said = cards.faultWhy(fault, advice);
  assert.match(said, /^It was getting \d+ mA and 30 mA is the most it's rated for\. There's a 10 Ω resistor/);
  assert.doesNotMatch(said, /wants a resistor in line|Fit a new one/);
  assert.doesNotMatch(cards.faultWhy(fault, null), /Fit a new one\.$/);
  const mended = { ...weak, parts: weak.parts.map((/** @type {any} */ part) => (part.id === "r1" ? { ...part, value: 470 } : part)) };
  assert.equal(cards.burnAdvice(mended, frame, "led1").still, false);
  const bare = { ...one, parts: one.parts.filter((/** @type {any} */ part) => part.id !== "r1"), wires: [...one.wires, { id: "w2", from: "tp8", to: "c8", colour: "red" }] };
  const naked = cards.burnAdvice(bare, ranFor(bare, 0.5), "led1");
  assert.equal(naked.words, "There's nothing to limit the current. It needs at least about 350 Ω in line here: (9 − 2) V ÷ 20 mA.");
  assert.equal(naked.fix, "Put a 470 Ω resistor in line with it first.");
  const pair = { ...weak, parts: [...weak.parts.map((/** @type {any} */ part) => (part.id === "r1" ? { ...part, at: ["tp8", "c7"] } : part)), { id: "r2", kind: "resistor", at: ["a7", "a8"], value: 22 }] };
  assert.match(cards.burnAdvice(pair, ranFor(pair, 1), "led1").words, /^There's 32 Ω in line \(r1 \+ r2\)/);
  const green = { ...bare, parts: bare.parts.map((/** @type {any} */ part) => (part.id === "led1" ? { ...part, colour: "green" } : part)) };
  assert.match(cards.burnAdvice(green, ranFor(green, 0.5), "led1").words, /\(9 − 2\.2\) V ÷ 20 mA/);
  assert.equal(cards.burnAdvice(weak, frame, "r1"), null);
  for (const colour of ["green", "yellow"]) {
    const lamp = { ...one, parts: one.parts.map((/** @type {any} */ part) => (part.id === "led1" ? { ...part, colour } : part.id === "r1" ? { ...part, value: 330 } : part)) };
    const said = cards.burnAdvice(lamp, ranFor(lamp, 0.5), "led1");
    const asked = Number(/at least about (\d+) Ω/.exec(said.words)?.[1]);
    assert.equal(said.still, 330 < asked, `${colour}: ${said.words}`);
    assert.doesNotMatch(said.words, /which is enough/, `${colour} with 330 Ω is short of ${asked} Ω`);
  }
});

test("the reading card's words: what to tap to change a part, how to work a button, and which parts a why-not names", () => {
  const led = { id: "led1", kind: "led", at: ["d8", "d12"] };
  assert.equal(cards.editWords(led), "Edit this LED");
  assert.equal(cards.editWords({ id: "r1", kind: "resistor", at: [] }), "Edit this resistor");
  assert.equal(cards.howWords({ id: "btn1", kind: "button", at: [] }, false), "Hold btn1 down to press it: keep your finger on it on the board.");
  assert.match(cards.howWords({ id: "btn1", kind: "button", at: [] }, true), /holding btn1/);
  assert.equal(cards.howWords(led, false), null);
  const circuit = { parts: [led, { id: "btn1", kind: "button", at: [] }, { id: "btn10", kind: "button", at: [] }, { id: "r1", kind: "resistor", at: [] }], wires: [] };
  assert.deepEqual(cards.culpritsOf(circuit, ["Button btn1 isn't pressed."], "led1"), ["btn1"]);
  assert.deepEqual(cards.culpritsOf(circuit, ["LED led1 is fine."], "led1"), []);
  assert.equal(cards.firstSentence("One. Two."), "One.");
  const cue = layer.holdCues(circuit, { parts: [{ id: "btn1", amps: 0, state: "ok" }], wires: [] }, true, new Set(["btn10"]));
  assert.deepEqual(cue, ["btn1"]);
  assert.deepEqual(layer.holdCues(circuit, { parts: [{ id: "btn1", amps: 0, state: "pressed" }], wires: [] }, true, new Set(["btn10"])), []);
  assert.deepEqual(layer.holdCues(circuit, { parts: [], wires: [] }, false, new Set()), []);
  const ring = layer.ringOf({ id: "led1", kind: "led", at: ["d8", "d12"] }, undefined, 5);
  assert.equal(ring.width, 2 * (9.5 + 5));
});

test("scope cursors: a tap puts cursor 1, then 2, then moves the nearer; a grab finds the cursor under the finger", () => {
  let cursors = /** @type {any} */ ([null, null]);
  cursors = scope.tapCursors(cursors, 0.2);
  assert.deepEqual(cursors, [0.2, null]);
  cursors = scope.tapCursors(cursors, 0.6);
  assert.deepEqual(cursors, [0.2, 0.6]);
  assert.deepEqual(scope.tapCursors(cursors, 0.5), [0.2, 0.5]);
  assert.deepEqual(scope.tapCursors(cursors, 0.25), [0.25, 0.6]);
  assert.equal(scope.nearestCursor(cursors, 0.21, 0.05), 0);
  assert.equal(scope.nearestCursor(cursors, 0.58, 0.05), 1);
  assert.equal(scope.nearestCursor(cursors, 0.4, 0.05), null);
  assert.deepEqual(scope.moveCursor(cursors, 1, 0.9), [0.2, 0.9]);
});

test("after a pause the window scrolls back through the history and zooms about a point, but never past either end", () => {
  const trace = scope.createTrace();
  for (let step = 0; step <= 8000; step += 1) trace.push(step * 0.001, 1, null);
  assert.equal(trace.size(), 8001, "the ring keeps more than the old 6,000");
  const history = scope.historyOf(trace);
  assert.deepEqual(history, { from: 0, to: 8 });
  const view = scope.windowOf(8, 1);
  assert.deepEqual(scope.panWindow(view, -3, history), { from: 4, to: 5 });
  assert.deepEqual(scope.panWindow(view, -30, history), { from: 0, to: 1 });
  assert.deepEqual(scope.panWindow(view, 5, history), { from: 7, to: 8 });
  const zoomed = scope.zoomWindow({ from: 4, to: 5 }, 0.5, 4.25, history);
  assert.ok(Math.abs(zoomed.from - 4.125) < 1e-9 && Math.abs(zoomed.to - 4.625) < 1e-9);
  const out = scope.zoomWindow({ from: 6, to: 8 }, 100, 7, history);
  assert.deepEqual(out, { from: 0, to: 60 });
  const tight = scope.zoomWindow({ from: 4, to: 5 }, 1e-6, 4.5, history);
  assert.ok(Math.abs(tight.to - tight.from - scope.spanLimits.least) < 1e-9);
  assert.deepEqual(scope.clampWindow({ from: 0, to: 1 }, null), { from: 0, to: 1 });
  assert.equal(scope.signedVoltsWords(5.4, (/** @type {number} */ volts) => `${volts} V`), "+5.4 V");
  assert.equal(scope.signedVoltsWords(-5.4, (/** @type {number} */ volts) => `${volts} V`), "−5.4 V");
});

test("τ comes out of an exponential between the cursors, wherever on the edge they sit, and not out of a ramp or a hump", () => {
  /** @param {(t: number) => number} curve @param {number} [until] */
  const traced = (curve, until = 1) => {
    const trace = scope.createTrace();
    for (let step = 0; step <= until * 1000; step += 1) trace.push(step * 0.001, curve(step * 0.001), null);
    return (/** @type {number} */ time) => trace.read(time, 0);
  };
  const tau = 0.1;
  const charge = traced((t) => (t < 0.3 ? 0.4 : 0.4 + 7.3 * (1 - Math.exp(-(t - 0.3) / tau))));
  for (const [one, two] of [[0.3, 0.9], [0.22, 0.95], [0.9, 0.25], [0.3, 0.45], [0.35, 0.8]]) {
    const fit = scope.exponentialFit(charge, one, two);
    assert.ok(fit !== null, `cursors at ${one} and ${two}`);
    assert.ok(Math.abs(fit.tau - tau) < tau * 0.03, `cursors at ${one} and ${two} gave τ ${fit.tau}`);
  }
  const fit = scope.exponentialFit(charge, 0.25, 0.95);
  assert.ok(Math.abs(fit.start - 0.3) < 0.006 && Math.abs(fit.settle - 7.7) < 0.05 && Math.abs(fit.at - 0.4) < 0.004);
  const fall = traced((t) => 5 * Math.exp(-t / 0.05), 0.5);
  assert.ok(Math.abs(scope.exponentialFit(fall, 0, 0.4).tau - 0.05) < 0.002);
  assert.equal(scope.exponentialFit(traced((t) => 2 * t), 0.1, 0.9), null, "a ramp");
  assert.equal(scope.exponentialFit(traced((t) => Math.sin(t * Math.PI) * 4), 0, 1), null, "a hump");
  assert.equal(scope.exponentialFit(traced(() => 3), 0, 1), null, "flat");
  assert.equal(scope.exponentialFit(traced((t) => 6 * Math.sqrt(t)), 0, 1), null, "a square root");
  assert.equal(scope.exponentialFit(traced((t) => 6 * (1 - (1 - t) ** 2)), 0, 1), null, "a parabola");
  assert.equal(scope.exponentialFit(charge, 0.5, 0.5), null);
});

test("on the Charge a capacitor starter, τ read off the scope's trace matches the charging resistance times C", () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const circuit = starters.find((/** @type {any} */ starter) => starter.id === "charge-a-capacitor").circuit;
  const run = runner.createRunner(circuit);
  const trace = scope.createTrace();
  const probe = { what: "strip", strip: "12b", hole: "h12" };
  assert.equal(scopePanel.probeWords(circuit, probe), "c1\u00a0+");
  assert.equal(scopePanel.probeWords(circuit, { what: "strip", strip: "14b", hole: "j14" }), "c1\u00a0−");
  assert.equal(scopePanel.probeWords(circuit, { what: "strip", strip: "tp", hole: "tp9" }), "+\u00a0rail");
  assert.equal(scopePanel.probeWords(circuit, { what: "strip", strip: "25t", hole: "a25" }), "a25");
  assert.equal(scopePanel.probeWords(circuit, { what: "part", part: "r1" }), "across r1");
  let frame = run.frame();
  for (let step = 0; step < 100; step += 1) {
    frame = run.tick(0.004);
    trace.push(frame.time, frame.strips["12b"] - frame.strips["14b"], null);
  }
  run.press("btn1", true);
  for (let step = 0; step < 300; step += 1) {
    frame = run.tick(0.004);
    trace.push(frame.time, frame.strips["12b"] - frame.strips["14b"], null);
  }
  const fit = scope.exponentialFit((/** @type {number} */ time) => trace.read(time, 0), 0.35, 1.5, scope.sampleAfterIn(trace));
  assert.ok(fit !== null);
  const rc = 220 * 0.00047;
  assert.ok(Math.abs(fit.tau - rc) < rc * 0.2, `τ ${fit.tau} s against RC ${rc} s`);
  const coarse = scope.createTrace();
  const again = runner.createRunner(circuit);
  for (let step = 0; step < 100; step += 1) {
    frame = again.tick(0.016);
    if (step === 6) again.press("btn1", true);
    if (step === 60) again.press("btn1", false);
    coarse.push(frame.time, frame.strips["12b"] - frame.strips["14b"], null);
  }
  const charging = scope.exponentialFit((/** @type {number} */ time) => coarse.read(time, 0), 0.05, 0.95, scope.sampleAfterIn(coarse));
  assert.ok(charging !== null && Math.abs(charging.tau - fit.tau) < fit.tau * 0.08, "16 ms samples, as at the longest time base, still give it");
  const emptying = scope.exponentialFit((/** @type {number} */ time) => coarse.read(time, 0), 0.97, 1.6, scope.sampleAfterIn(coarse));
  assert.ok(emptying !== null && Math.abs(emptying.tau - 1000 * 0.00047) < 0.47 * 0.1, `emptying through r2 and the LED: τ ${emptying?.tau}`);
});

test("the Pico's own LED on GP25 reaches the frame, the live frame and the board's glow, and is left out while the code hasn't driven it", () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const circuit = starters.find((/** @type {any} */ starter) => starter.id === "pico-blink").circuit;
  const board = circuit.parts.find((/** @type {any} */ part) => part.kind === "pico");
  const run = runner.createRunner(circuit);
  const idle = run.tick(1 / 60);
  assert.equal(idle.pins.some((/** @type {any} */ one) => one.gpio === 25), false);
  assert.equal(layer.decorationsOf(circuit, idle)(board)?.glow, undefined);
  run.setPins([pin(25, { mode: "out", level: 1 }), pin(15, { mode: "out", level: 0 })]);
  const lit = run.tick(1 / 60);
  assert.deepEqual(lit.pins.find((/** @type {any} */ one) => one.gpio === 25), { gpio: 25, volts: 3.3, amps: 0, mode: "out", level: 1 });
  assert.ok(layer.decorationsOf(circuit, lit)(board).glow > 0);
  const sent = runner.toLiveFrame("0123abcd", 1, true, 1, lit);
  assert.deepEqual(sent.pins.find((/** @type {any} */ one) => one.gpio === 25), { gpio: 25, mode: "out", level: 1 });
  assert.ok(layer.decorationsOf(circuit, sent)(board).glow > 0, "the wall glows it too");
  run.setPins([pin(25, { mode: "out", level: 0 })]);
  assert.equal(layer.decorationsOf(circuit, run.tick(1 / 60))(board)?.glow, undefined);
  run.setPins([pin(25, { mode: "out", use: "pwm", duty: 0.5, edges: 900 })]);
  assert.equal(run.tick(1 / 60).pins.find((/** @type {any} */ one) => one.gpio === 25).level, 0.5);
});

/** @returns {{ workers: any[], settle: () => Promise<void>, undo: () => void }} */
function fakeBrowser() {
  /** @type {any[]} */
  const workers = [];
  const saved = { fetch: globalThis.fetch, Worker: globalThis.Worker, document: globalThis.document, window: globalThis.window, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame };
  const at = /** @type {any} */ (globalThis);
  at.fetch = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) });
  at.Worker = class {
    constructor() {
      /** @type {any[]} */
      this.sent = [];
      /** @type {any} */
      this.onmessage = null;
      this.closed = false;
      workers.push(this);
    }
    /** @param {any} command */
    postMessage(command) {
      this.sent.push(command.type === "start" ? { type: "start" } : command);
    }
    terminate() {
      this.closed = true;
    }
  };
  at.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
  at.window = { setTimeout, clearTimeout };
  at.requestAnimationFrame = () => 1;
  at.cancelAnimationFrame = () => undefined;
  return {
    workers,
    settle: async () => {
      for (let turn = 0; turn < 10; turn += 1) await new Promise((done) => setTimeout(done, 0));
    },
    undo: () => Object.assign(globalThis, saved),
  };
}

/** @param {any} worker */
const runsOf = (worker) => worker.sent.filter((/** @type {any} */ one) => one.type === "run").map((/** @type {any} */ one) => one.code);

test("opening another circuit stops and resets a paused program, so Play runs the new circuit's own code; Jarvis's change and an undo on the same circuit don't", async () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const tilt = starters.find((/** @type {any} */ one) => one.id === "tilt-sensor").circuit;
  const night = starters.find((/** @type {any} */ one) => one.id === "night-light").circuit;
  const browser = fakeBrowser();
  try {
    const run = control.createRunController(tilt, { worker: "w.js", files: "f/" });
    run.setCircuit(tilt, " 0");
    run.play();
    await browser.settle();
    const worker = browser.workers[0];
    assert.deepEqual(runsOf(worker), [tilt.code]);
    worker.onmessage({ data: { type: "state", state: "running" } });
    const changed = { ...tilt, wires: tilt.wires.slice(0, -1) };
    run.setCircuit(changed, " 0");
    assert.deepEqual([run.snapshot().running, worker.sent.some((/** @type {any} */ one) => one.type === "stop")], [true, false], "Jarvis's change to the same circuit keeps it running");
    run.pause();
    run.setCircuit({ ...changed, code: `${tilt.code}\nprint(1)` }, " 0");
    assert.deepEqual([run.snapshot().mode, run.snapshot().pico.ranCode, worker.sent.some((/** @type {any} */ one) => one.type === "stop")], ["run", tilt.code, false], "an undo across a code change keeps the program; its words say the edits aren't running yet");
    const before = worker.sent.length;
    worker.onmessage({ data: { type: "frame", time: 1, text: "pitch 3.0 roll 1.0\n", dropped: 0, pins: [], strips: [], speed: 1 } });
    assert.equal(run.snapshot().pico.serial.lines.some((/** @type {string} */ line) => line.includes("pitch")), true);
    run.setCircuit(night, " 1");
    const shot = run.snapshot();
    assert.deepEqual(shot.pico.serial.lines, [], "Tilt's prints don't stay under Night light");
    assert.deepEqual([shot.mode, shot.running, shot.frame, shot.pico.ranCode, shot.pico.status, shot.pico.error], ["build", false, null, null, "ready", null]);
    assert.deepEqual(worker.sent.slice(before, before + 5).map((/** @type {any} */ one) => one.type), ["stop", "softReset", "pause", "restart", "pause"], "a soft reset keeps the pins as they were, so the old program's LEDs are cleared by a restart");
    run.play();
    assert.deepEqual(runsOf(worker), [tilt.code, night.code], "Play runs Night light's code, not Tilt's");
    assert.equal(run.snapshot().pico.ranCode, night.code);
    run.pause();
    run.setCircuit(night, "lesson-x 0");
    assert.equal(run.snapshot().mode, "build", "reopening the same starter, or starting a lesson, is a fresh opening too");
    run.dispose();
  } finally {
    browser.undo();
  }
});

test("a Pico that crashed is never given the next run: Play, Restart and a reset each start a new one", async () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const tilt = starters.find((/** @type {any} */ one) => one.id === "tilt-sensor").circuit;
  const browser = fakeBrowser();
  try {
    for (const again of ["runCode", "reset"]) {
      browser.workers.length = 0;
      const run = control.createRunController(tilt, { worker: "w.js", files: "f/" });
      run.play();
      await browser.settle();
      browser.workers[0].onmessage({ data: { type: "state", state: "running" } });
      browser.workers[0].onmessage({ data: { type: "fault", reason: "crash", message: "The Pico stopped." } });
      assert.equal(run.snapshot().pico.status, "failed");
      if (again === "reset") {
        run.reset();
        assert.equal(run.snapshot().pico.status, "idle");
        run.play();
      } else run.runCode();
      await browser.settle();
      assert.deepEqual([browser.workers.length, browser.workers[0].closed, runsOf(browser.workers[1])], [2, true, [tilt.code]], again);
      run.dispose();
    }
  } finally {
    browser.undo();
  }
});

test("a program that never stops printing doesn't hold the readings still", async () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const tilt = starters.find((/** @type {any} */ one) => one.id === "tilt-sensor").circuit;
  const browser = fakeBrowser();
  const real = performance.now;
  let now = 1_000;
  /** @type {((at: number) => void) | null} */
  let frame = null;
  try {
    performance.now = () => now;
    /** @type {any} */ (globalThis).requestAnimationFrame = (/** @type {(at: number) => void} */ work) => ((frame = work), 1);
    const run = control.createRunController(tilt, { worker: "w.js", files: "f/" });
    run.play();
    await browser.settle();
    const worker = browser.workers[0];
    worker.onmessage({ data: { type: "state", state: "running" } });
    /** @type {Set<number>} */
    const times = new Set();
    for (let turn = 1; turn <= 40; turn += 1) {
      now += 20;
      worker.onmessage({ data: { type: "frame", time: turn * 0.02, text: `line ${turn}\n`, dropped: 0, pins: [], strips: [], speed: 1 } });
      const work = frame;
      frame = null;
      work?.(now);
      times.add(run.snapshot().frame?.time ?? 0);
    }
    assert.ok(times.size >= 6, `the readings moved ${times.size} times in 0.8 s`);
    run.dispose();
  } finally {
    performance.now = real;
    browser.undo();
  }
});

test("a circuit opened while the Pico's firmware is still loading never gets the old circuit's code", async () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const tilt = starters.find((/** @type {any} */ one) => one.id === "tilt-sensor").circuit;
  const night = starters.find((/** @type {any} */ one) => one.id === "night-light").circuit;
  const blink = starters.find((/** @type {any} */ one) => one.id === "pico-blink").circuit;
  const browser = fakeBrowser();
  try {
    const run = control.createRunController(tilt, { worker: "w.js", files: "f/" });
    run.setCircuit(tilt, 1);
    run.play();
    assert.equal(run.snapshot().pico.status, "loading");
    run.setCircuit(night, 2);
    await browser.settle();
    const worker = browser.workers[0];
    assert.deepEqual([runsOf(worker), run.snapshot().pico.status], [[], "ready"]);
    run.play();
    assert.deepEqual(runsOf(worker), [night.code]);
    const again = control.createRunController(tilt, { worker: "w.js", files: "f/" });
    again.setCircuit(tilt, 1);
    again.play();
    again.setCircuit(blink, 2);
    again.play();
    await browser.settle();
    assert.deepEqual(runsOf(browser.workers[1]), [blink.code], "Play pressed again while it loads runs the open circuit's code");
    run.dispose();
    again.dispose();
  } finally {
    browser.undo();
  }
});

test("the pretend hub's reply chosen before the Pico loaded still reaches it when Reset is pressed while it loads", async () => {
  const { starters } = /** @type {any} */ (awaitedStarters);
  const tilt = starters.find((/** @type {any} */ one) => one.id === "tilt-sensor").circuit;
  const browser = fakeBrowser();
  try {
    const run = control.createRunController(tilt, { worker: "w.js", files: "f/" });
    run.setHubReply(2);
    run.play();
    run.reset();
    await browser.settle();
    run.play();
    const { sent } = browser.workers[0];
    const [reply, ran] = ["hub", "run"].map((type) => sent.findIndex((/** @type {any} */ one) => one.type === type));
    assert.ok(reply >= 0 && reply < ran, "before its code runs");
    assert.equal(sent[reply].reply, 2);
    run.dispose();
  } finally {
    browser.undo();
  }
});
