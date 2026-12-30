// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import * as fixtures from "./wall-look-fixtures/bench.js";
import { Pen } from "./wall-look-pen.js";

const here = new URL(".", import.meta.url).pathname;
const made = await build({ stdin: { contents: 'export * from "./src/bench/look.js"; export * from "./src/bench/running.js"; export { boardAt } from "./src/circuits/lesson-boards.js";', resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
/** @type {any} */
const lib = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
if (!("Path2D" in globalThis)) Object.assign(globalThis, { Path2D: class { arc() {} } });

const board = lib.boardAt("breadboard", 4);
const quiet = { kind: "words", need: null, mark: null, live: null, note: null, saw: null };
const settle = async () => {
  for (let one = 0; one < 6; one += 1) await Promise.resolve();
};

/** @param {any} [more] */
function drawOf(more = {}) {
  const { draw } = structuredClone(fixtures.empty).tabs[0].body;
  return { ...draw, thing: "circuit", id: "walk lesson-3", key: 5, circuit: board, frame: null, stale: false, apart: false, lit: { parts: [], joins: [] }, placed: { parts: board.parts.map((/** @type {any} */ part) => part.id), joins: board.wires.map((/** @type {any} */ wire) => wire.id) }, names: {}, ends: null, foot: ["Remove the wire."], listening: false, heard: null, steps: ["The parts", "One", "Two", "Three", "Short", "Unshort"], at: 5, ...more };
}

/** @param {any} [more] */
function pictureOf(more = {}) {
  return { circuit: { ...board, wires: board.wires.filter((/** @type {any} */ wire) => wire.id !== "w5") }, frame: { time: 1, running: true, parts: [{ id: "led1", state: "lit", light: 0.8, amps: 0.0149 }], wires: [], faults: [] }, running: true, lit: { parts: [], joins: [] }, names: {}, edits: 1, line: "Done, and running", said: "", screen: null, ...more };
}

function rig(picture = pictureOf(), load = null) {
  /** @type {{ words: string, x: number, y: number }[]} */
  const said = [];
  /** @type {any[]} */
  const lamps = [];
  /** @type {any[]} */
  const locks = [];
  /** @type {any} */
  const plain = { font: "", measureText: (/** @type {string} */ words) => ({ width: words.length * (Number(/ (\d+)px/.exec(plain.font)?.[1] ?? 20) * 0.55) }), fillText: (/** @type {string} */ words, /** @type {number} */ x, /** @type {number} */ y) => void said.push({ words, x, y }), createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }), createImageData: () => ({ data: new Uint8ClampedArray(4) }) };
  const context = /** @type {any} */ (new Proxy(plain, { get: (from, name) => (name in from ? from[name] : () => undefined), set: (from, name, value) => ((from[name] = value), true) }));
  const pen = /** @type {any} */ (new Pen(context, () => /** @type {any} */ ({ getContext: () => context })));
  const { lamp, lock } = pen;
  pen.lock = (/** @type {any[]} */ ...given) => (locks.push(given[4]), lock.apply(pen, given));
  pen.lamp = (/** @type {any[]} */ ...given) => (lamps.push(given), lamp.apply(pen, given));
  /** @type {any} */
  const now = { up: null, started: [], stopped: 0, passed: 0, loads: [], broken: false, arcs: 0, fills: 0, again: 0, tick: null, idle: false };
  pen.up = () => now.up;
  pen.again = () => void (now.again += 1);
  /** @type {number[]} */
  const faces = [];
  const { arc, face } = pen;
  pen.face = (/** @type {any[]} */ ...given) => (faces.push(given[2]?.a ?? 1), face.apply(pen, given));
  pen.arc = (/** @type {any[]} */ ...given) => ((now.arcs += 1), arc.apply(pen, given));
  plain.fill = () => void (now.fills += 1);
  const show = { picture: () => picture, pass: (/** @type {number} */ ms) => {
    if (now.broken) throw new Error("it broke");
    now.passed += ms;
  }, stop: () => void (now.stopped += 1), idle: () => now.idle };
  lib.runSeams({ load: load ?? (async (/** @type {number} */ tries) => (now.loads.push(tries), { startLesson: (/** @type {number} */ lesson, /** @type {number} */ step) => (now.started.push([lesson, step]), show) })), every: (/** @type {any} */ run) => ((now.tick = run), 1), stopEvery: () => void (now.tick = null) });
  const paint = (/** @type {any} */ draw, more = {}) => {
    said.length = 0;
    lamps.length = 0;
    locks.length = 0;
    now.up = { draw, guest: false, still: true };
    lib.look.paint(pen, { t: 6, tab: "bench", from: "bench", e: 1, a: 1, draw, draws: {}, body: {}, page: { guest: false }, flip: false, pick: null, still: true, spin: 0, look: null, ...more });
    return said.map((one) => one.words);
  };
  return { now, paint, said, lamps, locks, faces };
}

test("a lesson's step on the wall is started once and drawn as it runs, with its line, its current and its words", async () => {
  const wall = rig();
  const draw = drawOf();
  assert.ok(!wall.paint(draw).includes("Done, and running"), "the drawing is up while it loads");
  await settle();
  assert.equal(wall.now.again, 1);
  const words = wall.paint(draw);
  assert.deepEqual(wall.now.started, [[3, 5]]);
  assert.deepEqual(wall.now.loads, [0]);
  for (const one of ["Done, and running", "15 mA", "Remove the wire."]) assert.ok(words.includes(one), `${one}: ${words.join(", ")}`);
  assert.ok((wall.said.find((one) => one.words === "Done, and running")?.y ?? 0) > 200, "clear of the bar along the top");
  wall.now.tick();
  assert.equal(wall.now.passed, 250);
});

test("only a lesson's own step runs: not the parts, the pieces taken apart, a build, his open circuit or one the camera is on", async () => {
  const wall = rig();
  for (const more of [{ at: 0 }, { apart: true }, { id: "walk robot" }, { id: "open 1" }, { build: { ...quiet, note: "finding" } }, { build: { ...quiet, kind: "wire", mark: { holes: ["a1"], wire: null, part: null } } }]) {
    wall.paint(drawOf(more));
    await settle();
    assert.deepEqual([wall.now.started, lib.lessonGoing()], [[], ""], JSON.stringify(more));
  }
  wall.paint(drawOf({ build: quiet }));
  await settle();
  assert.deepEqual(wall.now.started, [[3, 5]], "a camera with nothing to say doesn't stop it");
  assert.ok(wall.paint(drawOf({ build: quiet })).includes("Done, and running"));
});

test("it stops when the page goes, when the step changes and when the camera starts, so nothing runs that isn't seen", async () => {
  for (const next of [null, { at: 4, key: 4 }, { id: "walk robot" }, { build: { ...quiet, note: "lost" } }]) {
    const wall = rig();
    wall.paint(drawOf());
    await settle();
    wall.now.up = next === null ? null : { draw: drawOf(next), guest: false, still: true };
    wall.now.tick();
    assert.deepEqual([wall.now.stopped, wall.now.tick, lib.lessonGoing()], [1, null, ""], JSON.stringify(next));
  }
});

test("a step left before it had loaded never starts", async () => {
  const wall = rig();
  wall.paint(drawOf());
  wall.now.up = null;
  wall.now.tick();
  await settle();
  assert.deepEqual([wall.now.started, lib.lessonGoing()], [[], ""]);
});

test("when it can't load the drawing is still there, and it asks again after a while by a new address", async () => {
  /** @type {number[]} */
  const asked = [];
  const good = rig();
  const wall = rig(pictureOf(), /** @type {any} */ (async (/** @type {number} */ tries) => {
    asked.push(tries);
    if (tries < 2) throw new Error("no file");
    return { startLesson: () => ({ picture: () => pictureOf(), pass() {}, stop() {}, idle: () => false }) };
  }));
  assert.equal(good.now.stopped, 0);
  wall.paint(drawOf());
  await settle();
  assert.ok(wall.paint(drawOf()).includes("Remove the wire."));
  assert.ok(!wall.paint(drawOf()).includes("Done, and running"));
  for (const [ticks, tries] of /** @type {[number, number[]][]} */ ([[7, [0]], [1, [0, 1]], [19, [0, 1]], [1, [0, 1, 2]]])) {
    for (let one = 0; one < ticks; one += 1) wall.now.tick();
    await settle();
    assert.deepEqual(asked, tries);
  }
  assert.ok(wall.paint(drawOf()).includes("Done, and running"));
});

test("a run that breaks is stopped and the drawing is still there", async () => {
  const wall = rig();
  wall.paint(drawOf());
  await settle();
  wall.now.broken = true;
  wall.now.tick();
  assert.equal(wall.now.stopped, 1);
  const words = wall.paint(drawOf());
  assert.deepEqual([words.includes("Remove the wire."), words.includes("Done, and running")], [true, false]);
});

test("being shown a wire lights it without starting the step again, and asking for the step again starts it only once it has paused", async () => {
  const wall = rig();
  wall.paint(drawOf());
  await settle();
  const asked = drawOf({ key: 6, lit: { parts: ["led1"], joins: [] }, names: { led1: "Red LED" } });
  wall.paint(asked);
  await settle();
  assert.deepEqual([wall.now.started.length, wall.now.stopped], [1, 0]);
  const shown = lib.runningDraw(asked, pictureOf({ lit: { parts: ["r1"], joins: [] }, names: { r1: "Resistor" } }));
  assert.deepEqual([shown.lit, shown.names], [{ parts: ["led1"], joins: [] }, { led1: "Red LED" }]);
  assert.ok(wall.paint(asked).includes("Red LED"));
  wall.now.idle = true;
  wall.paint(drawOf({ key: 7 }));
  await settle();
  assert.deepEqual([wall.now.started.length, wall.now.stopped], [2, 1]);
});

test("what's drawn over the page: the run's own names, a change that's seen as one, and never an old picture", () => {
  const shown = lib.runningDraw(drawOf({ stale: true, build: quiet }), pictureOf({ edits: 3, lit: { parts: ["r1"], joins: [] }, names: { r1: "Resistor" } }));
  assert.deepEqual([shown.lit, shown.names, shown.stale, shown.build], [{ parts: ["r1"], joins: [] }, { r1: "Resistor" }, false, undefined]);
  assert.notEqual(shown.key, lib.runningDraw(drawOf(), pictureOf({ edits: 2 })).key);
  assert.deepEqual(shown.placed.joins, ["w1", "w2", "w3", "w4"]);
});

test("a wall that's still is painted twice a second while a lesson runs, and left alone once it rests", async () => {
  const wall = rig();
  wall.paint(drawOf());
  await settle();
  const before = wall.now.again;
  for (let one = 0; one < 4; one += 1) wall.now.tick();
  assert.equal(wall.now.again - before, 2);
  wall.now.idle = true;
  for (let one = 0; one < 4; one += 1) wall.now.tick();
  assert.equal(wall.now.again - before, 2);
});

test("a strip's lights are lit in their own colours where they are, and what the Pico prints and its screen are shown", async () => {
  const strip = lib.boardAt("strip", 2);
  const id = strip.parts.find((/** @type {any} */ part) => part.kind === "strip").id;
  const wall = rig(pictureOf({ circuit: strip, frame: { time: 1, running: true, parts: [{ id, state: "lit", amps: 0.013, rgb: [255, 0, 0, 0, 0, 0, 0, 0, 40] }], wires: [], faults: [] }, said: "x".repeat(200), screen: "M0 0h1v1z" }));
  const draw = drawOf({ id: "walk lesson-9", at: 3, circuit: strip, placed: { parts: strip.parts.map((/** @type {any} */ part) => part.id), joins: strip.wires.map((/** @type {any} */ wire) => wire.id) } });
  wall.paint(draw);
  await settle();
  const words = wall.paint(draw);
  const [red, blue] = ["#ff0000", "#0000ff"].map((tone) => wall.lamps.filter((one) => one[3] === tone));
  assert.deepEqual([red.length, blue.length], [1, 1], "the one between is off");
  assert.ok(red[0][2] > blue[0][2], "and a dim one glows less");
  const tag = wall.said.find((one) => one.words === "13 mA");
  assert.ok(tag !== undefined && red[0][1] - tag.y > 0 && red[0][1] - tag.y < 200 && Math.abs(red[0][0] - tag.x) < 300, "the strip's current is by the strip, not over the board");
  assert.ok(words.some((one) => one.startsWith("Pico: xxx") && one.length < 100), "cut to fit");
});

test("a pressed button is ringed while it's down, and what's wrong is ringed in red", async () => {
  const keys = lib.boardAt("pico", 2);
  const id = keys.parts.find((/** @type {any} */ part) => part.kind === "button").id;
  const ringed = async (/** @type {string} */ state, /** @type {any[]} */ faults) => {
    const wall = rig(pictureOf({ circuit: keys, frame: { time: 1, running: true, parts: [{ id, state }], wires: [], faults } }));
    const draw = drawOf({ id: "walk lesson-7", at: 3, circuit: keys });
    wall.paint(draw);
    await settle();
    wall.paint(draw);
    return wall.locks;
  };
  assert.deepEqual([await ringed("pressed", []), await ringed("idle", []), await ringed("idle", [{ part: id }])], [["next"], [], ["bad"]]);
});

test("a motor turns, a buzzer sounds and a small screen is drawn large", async () => {
  const motor = lib.boardAt("transistor", 2);
  const id = motor.parts.find((/** @type {any} */ part) => part.kind === "buzzer").id;
  const drawnAs = async (/** @type {string} */ state, /** @type {string | null} */ screen = null) => {
    const wall = rig(pictureOf({ circuit: motor, screen, frame: { time: 1, running: true, parts: [{ id, state }], wires: [], faults: [] } }));
    const draw = drawOf({ id: "walk lesson-6", at: 3, circuit: motor });
    wall.paint(draw);
    await settle();
    wall.paint(draw);
    [wall.now.arcs, wall.now.fills] = [0, 0];
    wall.paint(draw);
    return [wall.now.arcs, wall.now.fills];
  };
  const [arcs, fills] = await drawnAs("off");
  assert.equal((await drawnAs("spinning"))[0], arcs + 3);
  assert.equal((await drawnAs("sounding"))[0], arcs + 3);
  assert.ok((await drawnAs("off", "M0 0h1v1z"))[1] > fills);
});

test("a board drawn a moment ago isn't worked out again while one turns into the next", () => {
  let reads = 0;
  const counted = (/** @type {string} */ colour) => ({ ...board, parts: board.parts.map((/** @type {any} */ part) => (part.id === "led1" ? Object.defineProperty({ ...part, colour }, "at", { enumerable: true, get: () => ((reads += 1), part.at) }) : part)) });
  const wall = rig();
  const [one, two] = ["red", "blue"].map((colour, index) => drawOf({ id: "walk robot", key: 20 + index, circuit: counted(colour) }));
  const cost = (/** @type {any} */ draw) => {
    reads = 0;
    wall.paint(draw);
    return reads;
  };
  const first = cost(one);
  cost(two);
  assert.ok(cost(one) < first, "kept");
});

test("the words along the top have room of their own over the drawing", async () => {
  const glowAt = async (/** @type {any} */ more) => {
    const wall = rig();
    const draw = drawOf(more);
    wall.paint(draw);
    await settle();
    wall.paint(draw);
    return Math.min(...wall.lamps.filter((one) => one[3] !== "watch").map((one) => one[1]));
  };
  const { circuit, frame } = pictureOf();
  assert.ok((await glowAt({})) > (await glowAt({ id: "walk robot", circuit, frame })) + 10);
});

test("nothing is dimmed when a part is ringed while a lesson runs", async () => {
  const faintest = async (/** @type {string[]} */ parts) => {
    const wall = rig(pictureOf({ edits: 10 + parts.length, lit: { parts, joins: [] } }));
    wall.paint(drawOf());
    await settle();
    wall.faces.length = 0;
    wall.paint(drawOf());
    return Math.min(...wall.faces);
  };
  const plain = await faintest([]);
  assert.ok(Number.isFinite(plain));
  assert.equal(await faintest(["r1"]), plain);
});

test("a part's name keeps clear of the current written beside it", async () => {
  const keys = lib.boardAt("pico", 2);
  const [button, light] = ["button", "led"].map((kind) => keys.parts.find((/** @type {any} */ part) => part.kind === kind).id);
  const wall = rig(pictureOf({ circuit: keys, frame: { time: 1, running: true, parts: [{ id: light, state: "lit", light: 0.8, amps: 0.002 }], wires: [], faults: [] }, lit: { parts: [button], joins: [] }, names: { [button]: "The long button" } }));
  const draw = drawOf({ id: "walk lesson-7", at: 3, circuit: keys });
  wall.paint(draw);
  await settle();
  wall.paint(draw);
  const [name, current] = ["The long button", "2 mA"].map((words) => wall.said.find((one) => one.words === words));
  assert.ok(name && current, JSON.stringify(wall.said));
  const wide = 15 * 42 * 0.55 / 2 + 4 * 30 * 0.55 / 2;
  assert.ok(Math.abs(name.x - current.x) >= wide || Math.abs(name.y - current.y) >= 40, JSON.stringify([name, current]));
  assert.equal(lib.clearOf([{ x: 100, y: 400, half: 30 }], 90, 395, 60, 200), 352);
  assert.equal(lib.clearOf([{ x: 400, y: 400, half: 30 }], 90, 395, 60, 200), 395);
});
