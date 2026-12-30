// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

/**
 * @typedef {readonly [number, number, number]} Vec
 * @typedef {{ id: string, part: string | null, role: string, kind: string, at: Vec, size: Vec, colour: string, finish: string, axis?: Vec, turn?: number, path?: Vec[], spots?: Vec[], tip?: Vec, hole?: string, text?: string, index?: number }} Solid
 * @typedef {{ id: string, kind: string, at: string[], value?: number, colour?: string, set?: number, count?: number }} Part
 * @typedef {{ v: 1, board: "half" | "full", parts: Part[], wires: { id: string, from: string, to: string, colour: string }[], code: string }} Circuit
 */

const here = new URL(".", import.meta.url).pathname;

/** @returns {Promise<any>} */
async function bundled() {
  const contents = ["model", "starters", "board3d", "board3d-view"].map((name) => `export * from "./src/circuits/${name}.js";`).join("\n");
  const built = await build({ stdin: { contents, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const lib = await bundled();
const top = 9.6;

/**
 * @param {string} kind
 * @param {Record<string, unknown>} [fields]
 * @param {"half" | "full"} [board]
 * @param {string} [anchor]
 * @param {number} [turn]
 * @returns {Circuit}
 */
function one(kind, fields = {}, board = "full", anchor = "c10", turn = 0) {
  const at = lib.footprint(kind, board, anchor, turn);
  assert.notEqual(at, null, `${kind} fits at ${anchor}`);
  const made = lib.applyOps(lib.emptyCircuit(board), [{ op: "add", kind, at, ...fields }]);
  assert.ok("circuit" in made, `${kind}: ${made.problem}`);
  return made.circuit;
}

/**
 * @param {Vec} a
 * @param {Vec} b
 * @param {string} words
 */
function same(a, b, words) {
  for (let axis = 0; axis < 3; axis += 1) assert.ok(Math.abs(a[axis] - b[axis]) < 1e-9, `${words}: ${a.join(",")} is not ${b.join(",")}`);
}

/**
 * @param {Circuit} circuit
 * @param {string} words
 */
function checkLegs(circuit, words) {
  /** @type {Solid[]} */
  const solids = lib.sceneOf(circuit);
  for (const part of circuit.parts) {
    const mine = solids.filter((solid) => solid.part === part.id);
    assert.ok(mine.some((solid) => solid.role !== "leg" && solid.role !== "lead"), `${words}: ${part.id} has a body`);
    part.at.forEach((hole, index) => {
      const legs = mine.filter((solid) => (solid.role === "leg" || solid.role === "lead") && solid.index === index);
      assert.equal(legs.length, 1, `${words}: ${part.id} has one leg for ${hole}`);
      const leg = legs[0];
      const spot = lib.holeSpot(circuit.board, hole);
      assert.equal(leg.hole, hole);
      same(/** @type {Vec} */ (leg.tip), spot, `${words}: ${part.id} leg ${index} tip`);
      if (leg.kind === "tube") same(/** @type {Vec[]} */ (leg.path)[/** @type {Vec[]} */ (leg.path).length - 1], spot, `${words}: ${part.id} leg ${index} path end`);
      else same([leg.at[0], leg.at[1] - leg.size[1] / 2, leg.at[2]], spot, `${words}: ${part.id} leg ${index} foot`);
    });
  }
}

/**
 * @param {Circuit} circuit
 * @param {string} words
 */
function checkClear(circuit, words) {
  /** @type {Solid[]} */
  const solids = lib.sceneOf(circuit);
  const half = lib.boardWidth(circuit.board) / 2;
  for (const solid of solids) {
    if (solid.part === null || solid.role === "leg" || solid.role === "lead" || solid.role === "wire") continue;
    const box = lib.boundsOf(solid);
    const inside = box.max[0] > -half + 1e-6 && box.min[0] < half - 1e-6 && box.max[2] > -27.5 + 1e-6 && box.min[2] < 27.5 - 1e-6;
    assert.ok(!inside || box.min[1] >= top - 1e-9, `${words}: ${solid.id} dips into the board (${box.min[1]})`);
    assert.ok(box.min[1] >= -1e-9, `${words}: ${solid.id} is under the table`);
  }
}

test("the board is a real breadboard's size", () => {
  for (const [board, width, holes] of /** @type {const} */ ([["half", 83, 420], ["full", 165, 882]])) {
    /** @type {Solid[]} */
    const solids = lib.sceneOf(lib.emptyCircuit(board));
    const body = solids.find((solid) => solid.role === "board");
    assert.deepEqual(body?.size, [width, 9.6, 55]);
    assert.deepEqual(body?.at, [0, 4.8, 0]);
    const grid = solids.find((solid) => solid.kind === "holes");
    assert.equal(grid?.spots?.length, holes);
    for (const spot of grid?.spots ?? []) assert.ok(Math.abs(spot[0]) < width / 2 - 2 && Math.abs(spot[2]) < 27.5 - 2 && spot[1] === top);
    assert.equal(solids.filter((solid) => solid.role === "rail").length, 4);
    assert.deepEqual(solids.filter((solid) => solid.role === "rail").map((solid) => solid.colour), ["#2f6fe0", "#d9382e", "#2f6fe0", "#d9382e"]);
  }
  same(lib.holeSpot("half", "a2"), [lib.holeSpot("half", "a1")[0] + 2.54, top, lib.holeSpot("half", "a1")[2]], "one pitch along");
  assert.ok(Math.abs(lib.holeSpot("half", "e1")[2] - lib.holeSpot("half", "f1")[2] - 7.62) < 1e-9, "the channel is three pitches");
  assert.ok(lib.holeSpot("half", "bn1")[2] < lib.holeSpot("half", "tp1")[2]);
});

test("every kind of part makes solids whose legs end exactly at their holes", () => {
  /** @type {Record<string, Record<string, unknown>[]>} */
  const variants = {
    battery: [{ value: 9 }, { value: 3 }, { value: 4.5 }, { value: 6 }],
    capacitor: [{ value: 1e-7 }, { value: 1e-5 }, { value: 4.7e-4 }],
    led: [{ colour: "red" }, { colour: "white" }],
    strip: [{ count: 1 }, { count: 8 }, { count: 60 }],
    switch: [{ set: 0 }, { set: 1 }],
  };
  for (const kind of lib.kinds) {
    for (const fields of variants[kind] ?? [{}]) {
      for (const board of /** @type {const} */ (["half", "full"])) {
        for (const turn of [0, 1, 2, 3]) {
          const anchor = kind === "button" ? "e10" : "c10";
          if (lib.footprint(kind, board, anchor, turn) === null) continue;
          const circuit = one(kind, fields, board, anchor, turn);
          const words = `${kind} ${JSON.stringify(fields)} on ${board} turn ${turn}`;
          checkLegs(circuit, words);
          checkClear(circuit, words);
        }
      }
    }
  }
});

test("a short resistor stands up and a long one lies down, banded by its value", () => {
  const long = { v: 1, board: "half", parts: [{ id: "r1", kind: "resistor", at: ["b2", "b7"], value: 4700 }], wires: [], code: "" };
  const short = { ...long, parts: [{ id: "r1", kind: "resistor", at: ["b2", "b3"], value: 4700 }] };
  /** @type {Solid[]} */
  const lying = lib.sceneOf(long);
  /** @type {Solid[]} */
  const standing = lib.sceneOf(short);
  same(/** @type {Vec} */ (lying.find((solid) => solid.role === "body")?.axis), [1, 0, 0], "lying along the row");
  assert.deepEqual(standing.find((solid) => solid.role === "body")?.axis, [0, 1, 0]);
  assert.deepEqual(lying.filter((solid) => solid.role === "band").map((solid) => solid.colour), ["#f2d21c", "#8b4fc0", "#d8372d", "#c9a23c"]);
  checkLegs(/** @type {Circuit} */ (short), "short resistor");
  checkClear(/** @type {Circuit} */ (short), "short resistor");
});

test("a diode's stripe is at the end of its second leg, lying down or standing up", () => {
  for (const at of [["b2", "b7"], ["b2", "b3"]]) {
    /** @type {Solid[]} */
    const solids = lib.sceneOf({ v: 1, board: "half", parts: [{ id: "d1", kind: "diode", at }], wires: [], code: "" });
    const [body, band] = ["body", "band"].map((role) => /** @type {Solid} */ (solids.find((solid) => solid.role === role)));
    const along = band.at.map((value, index) => value - body.at[index]).reduce((sum, value, index) => sum + value * /** @type {Vec} */ (body.axis)[index], 0);
    assert.ok(along > 0, `${at}`);
  }
});

test("fields change the shape: capacitor by value, switch by set, battery by volts, strip by count", () => {
  /** @param {Circuit} circuit @returns {Solid[]} */
  const scene = (circuit) => lib.sceneOf(circuit);
  assert.equal(scene(one("capacitor", { value: 1e-7 })).filter((solid) => solid.role === "stripe").length, 0);
  assert.equal(scene(one("capacitor", { value: 1e-5 })).filter((solid) => solid.role === "stripe").length, 1);
  const small = scene(one("capacitor", { value: 1e-5 })).find((solid) => solid.role === "body");
  const big = scene(one("capacitor", { value: 4.7e-4 })).find((solid) => solid.role === "body");
  assert.ok(/** @type {Solid} */ (big).size[0] > /** @type {Solid} */ (small).size[0]);
  const nub = (/** @type {number} */ set) => /** @type {Solid} */ (scene(one("switch", { set })).find((solid) => solid.role === "nub")).at[0];
  assert.ok(nub(0) < nub(1));
  for (const [volts, cells] of [[3, 2], [4.5, 3], [6, 4], [9, 0]]) assert.equal(scene(one("battery", { value: volts })).filter((solid) => solid.role === "cell").length, cells);
  for (const count of [1, 12, 60]) {
    const pixels = scene(one("strip", { count }, "half")).filter((solid) => solid.role === "pixel");
    assert.deepEqual(pixels.map((solid) => solid.index).sort((a, b) => Number(a) - Number(b)), Array.from({ length: count }, (_, index) => index));
    for (const pixel of pixels) assert.ok(Math.abs(pixel.at[2]) > 27.5, "the strip lies beside the board");
  }
  const led = scene(one("led", { colour: "blue" }));
  const dome = led.find((solid) => solid.role === "dome");
  assert.equal(dome?.colour, "#3b7df0");
  assert.equal(dome?.kind, "bulb");
  for (const role of ["post", "anvil", "cup"]) {
    const inner = /** @type {Solid} */ (led.find((solid) => solid.role === role));
    const box = lib.boundsOf(inner);
    const shell = lib.boundsOf(/** @type {Solid} */ (dome));
    assert.ok(box.min[1] >= shell.min[1] && box.max[1] <= shell.max[1] && Math.hypot(inner.at[0] - shell.min[0] - 2.9, inner.at[2] - shell.min[2] - 2.9) < 2.4, `the ${role} is inside the epoxy`);
  }
  const pp3 = scene(one("battery", { value: 9 }));
  for (const role of ["snap", "stud", "crown", "edge", "boot"]) assert.ok(pp3.some((solid) => solid.role === role), `the 9 V battery has its ${role}`);
  assert.deepEqual(pp3.filter((solid) => solid.kind === "decal").map((solid) => solid.text).sort(), ["pp3-side", "pp3-side", "pp3-top"]);
  assert.equal(pp3.filter((solid) => solid.role === "lead").length, 2, "two leads leave the snap");
  const pico = scene(one("pico", {}, "full", "c3"));
  for (const role of ["body", "socket", "chip", "lamp", "header"]) assert.ok(pico.some((solid) => solid.role === role), `the Pico has its ${role}`);
  assert.equal(pico.filter((solid) => solid.role === "leg").length, 40);
  const prints = pico.filter((solid) => solid.kind === "decal");
  assert.equal(prints.length, 1, "the Pico has one silkscreen");
  for (const [anchor, turn] of /** @type {const} */ ([["c3", 0], ["h22", 2]])) {
    const circuit = one("pico", {}, "full", anchor, turn);
    const print = /** @type {Solid} */ (scene(circuit).find((solid) => solid.kind === "decal"));
    const [origin, across, down] = /** @type {Vec[]} */ (print.spots);
    const pinOne = lib.holeSpot("full", circuit.parts[0].at[0]);
    const pinTwenty = lib.holeSpot("full", circuit.parts[0].at[19]);
    assert.ok((across[0] - origin[0]) * (pinOne[0] - pinTwenty[0]) + (across[2] - origin[2]) * (pinOne[2] - pinTwenty[2]) > 0, "the printing runs towards pin 1");
    const up = (down[2] - origin[2]) * (across[0] - origin[0]) - (down[0] - origin[0]) * (across[2] - origin[2]);
    assert.ok(up > 0, "and faces up, so the names read the right way round");
    const pinOneSide = (pinOne[0] - print.at[0]) * (down[0] - origin[0]) + (pinOne[2] - print.at[2]) * (down[2] - origin[2]);
    assert.ok(pinOneSide < 0, "pin 1 is where the real one has it, looking down with the USB end up: on the left");
    assert.equal(print.text, turn === 0 ? "pico-a" : "pico-b", "the words are turned to read from the front whichever way the USB points");
  }
  assert.deepEqual(lib.picoPinNames.slice(0, 3), ["GP0", "GP1", "GND"]);
  assert.equal(lib.picoPinNames.length, 40);
  const socket = /** @type {Solid} */ (pico.find((solid) => solid.role === "socket"));
  assert.ok(Math.abs(socket.at[0] - lib.holeSpot("full", "c3")[0]) < 1 && Math.abs(socket.at[0] - lib.holeSpot("full", "c22")[0]) > 40, "the USB socket is at the pin 1 end");
});

test("wires arc from hole to hole, higher when longer, and nothing but legs touches the board", () => {
  for (const starter of lib.starters) {
    checkLegs(starter.circuit, starter.id);
    checkClear(starter.circuit, starter.id);
    /** @type {Solid[]} */
    const solids = lib.sceneOf(starter.circuit);
    assert.equal(new Set(solids.map((solid) => solid.id)).size, solids.length, "ids are unique");
    for (const solid of solids) for (const value of [...solid.at, ...solid.size, ...(solid.path ?? []).flat()]) assert.ok(Number.isFinite(value), `${solid.id} is finite`);
    for (const wire of starter.circuit.wires) {
      const tube = /** @type {Solid} */ (solids.find((solid) => solid.part === wire.id));
      const path = /** @type {Vec[]} */ (tube.path);
      same(path[0], lib.holeSpot(starter.circuit.board, wire.from), "wire start");
      same(path[path.length - 1], lib.holeSpot(starter.circuit.board, wire.to), "wire end");
      assert.equal(tube.colour, lib.wireHex[wire.colour]);
      for (const point of path.slice(1, -1)) assert.ok(point[1] > top, "a wire stays above the board");
    }
  }
  const made = lib.applyOps(lib.emptyCircuit("full"), [{ op: "connect", from: "a1", to: "a3" }, { op: "connect", from: "b1", to: "b30" }, { op: "connect", from: "c1", to: "c60" }]);
  /** @type {Solid[]} */
  const wires = lib.sceneOf(made.circuit).filter((/** @type {Solid} */ solid) => solid.role === "wire");
  const peaks = wires.map((wire) => Math.max(...(wire.path ?? []).map((point) => point[1])));
  assert.ok(peaks[0] < peaks[1] && peaks[1] < peaks[2], `longer wires rise higher: ${peaks.join(", ")}`);
  assert.ok(peaks[0] - top >= 5 && peaks[2] - top <= 39);
});

/**
 * @param {readonly Vec[]} path
 * @returns {Vec[]}
 */
function sampled(path) {
  /** @type {Vec[]} */
  const out = [];
  for (let index = 0; index < path.length - 1; index += 1) {
    const [a, b] = [path[index], path[index + 1]];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.15));
    for (let step = 0; step < steps; step += 1) out.push([a[0] + ((b[0] - a[0]) * step) / steps, a[1] + ((b[1] - a[1]) * step) / steps, a[2] + ((b[2] - a[2]) * step) / steps]);
  }
  out.push(path[path.length - 1]);
  return out;
}

/**
 * @param {readonly Vec[]} one
 * @param {readonly Vec[]} two
 */
function closest(one, two) {
  let least = Infinity;
  for (const a of one) for (const b of two) {
    if (Math.abs(a[0] - b[0]) > least || Math.abs(a[2] - b[2]) > least) continue;
    least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  }
  return least;
}

/**
 * @param {Circuit} circuit
 * @param {string} words
 */
function checkUntangled(circuit, words) {
  /** @type {Solid[]} */
  const solids = lib.sceneOf(circuit);
  const tubes = solids.filter((solid) => solid.role === "wire" || solid.role === "lead").map((solid) => ({ id: solid.id, wire: solid.role === "wire", points: sampled(/** @type {Vec[]} */ (solid.path)) }));
  for (let one = 0; one < tubes.length; one += 1) {
    for (let two = one + 1; two < tubes.length; two += 1) {
      if (!tubes[one].wire && !tubes[two].wire) continue;
      const gap = closest(tubes[one].points, tubes[two].points);
      assert.ok(gap >= 1.3 + 0.05, `${words}: ${tubes[one].id} and ${tubes[two].id} touch (${gap.toFixed(2)} mm apart, the wire is 1.3 thick)`);
    }
  }
}

function denseWires() {
  let circuit = lib.emptyCircuit("half");
  /** @type {[string, string][]} */
  const tries = [];
  for (let column = 2; column <= 7; column += 1) tries.push([`a${column}`, `a${column + 6}`]);
  for (let column = 14; column <= 19; column += 1) tries.push([`b${column}`, `b${column + 5}`]);
  for (let column = 2; column <= 12; column += 2) tries.push([`c${column}`, `h${column + 3}`]);
  for (let column = 3; column <= 13; column += 2) tries.push([`d${column}`, `i${column}`]);
  for (let column = 2; column <= 28; column += 3) tries.push([`tp${column}`, `e${column}`]);
  for (let column = 2; column <= 28; column += 3) tries.push([`j${column}`, `bn${column + 1}`]);
  for (let column = 16; column <= 26; column += 2) tries.push([`g${column}`, `g${column + 3}`]);
  for (const [from, to] of tries) {
    const made = lib.applyOps(circuit, [{ op: "connect", from, to }]);
    if ("circuit" in made) circuit = made.circuit;
  }
  return circuit;
}

test("no two wires pass through each other, nor through a battery's or strip's leads", () => {
  for (const starter of lib.starters) checkUntangled(starter.circuit, starter.id);
  const dense = denseWires();
  assert.ok(dense.wires.length >= 45, `the dense board has ${dense.wires.length} wires`);
  checkUntangled(dense, "dense");
  const alike = lib.applyOps(lib.emptyCircuit("half"), [
    { op: "connect", from: "a2", to: "a8" },
    { op: "connect", from: "a3", to: "a9" },
    { op: "connect", from: "a4", to: "a10" },
    { op: "connect", from: "b5", to: "b11" },
  ]).circuit;
  checkUntangled(alike, "neighbours of one length");
  /** @type {Solid[]} */
  const shapes = lib.sceneOf(alike).filter((/** @type {Solid} */ solid) => solid.role === "wire");
  const peaks = shapes.map((wire) => Math.max(...(wire.path ?? []).map((point) => point[1])));
  const sideways = shapes.map((wire) => (wire.path ?? []).reduce((sum, point) => sum + point[2] - (wire.path ?? [])[0][2], 0));
  assert.equal(new Set(peaks.slice(0, 3).map((peak, index) => `${peak.toFixed(2)}|${sideways[index].toFixed(2)}`)).size, 3, "the three in one row each take their own height or lean");
  same(/** @type {Vec[]} */ (shapes[0].path)[0], lib.holeSpot("half", "a2"), "a routed wire still starts in its hole");
  const first = JSON.stringify(lib.sceneOf(lib.applyOps(lib.emptyCircuit("half"), [{ op: "connect", from: "a2", to: "a8" }]).circuit).find((/** @type {Solid} */ solid) => solid.role === "wire").path);
  assert.equal(JSON.stringify(shapes[0].path), first, "the first wire keeps its plain arc when later ones can move");
  /** @type {[number, number, number]} */
  const a = [0, 0, 0];
  assert.ok(Math.abs(lib.segmentGap(a, [10, 0, 0], [5, -5, 1], [5, 5, 1]) - 1) < 1e-9, "two crossing segments a millimetre apart");
  assert.ok(Math.abs(lib.segmentGap(a, [10, 0, 0], [12, 0, 0], [20, 0, 0]) - 2) < 1e-9);
});

test("a long strip folds into even rows joined by short wires, and starts beside its holes", () => {
  for (const [board, count, rows, each] of /** @type {const} */ ([["full", 30, 2, 15], ["full", 60, 3, 20], ["half", 60, 6, 10], ["half", 11, 1, 11], ["half", 12, 2, 6]])) {
    const circuit = one("strip", { count }, board, "c10");
    /** @type {Solid[]} */
    const solids = lib.sceneOf(circuit);
    const tapes = solids.filter((solid) => solid.role === "tape");
    assert.equal(tapes.length, rows, `${count} on the ${board} board: ${rows} rows`);
    for (const tape of tapes) assert.ok(Math.abs(tape.size[0] - each * 6.94) < 1e-6, `${count} on the ${board} board: ${each} a row`);
    const links = solids.filter((solid) => solid.role === "link");
    assert.equal(links.length, (rows - 1) * 3, "three short wires at each fold");
    for (let one = 0; one < links.length; one += 1) for (let two = one + 1; two < links.length; two += 1) assert.ok(closest(sampled(/** @type {Vec[]} */ (links[one].path)), sampled(/** @type {Vec[]} */ (links[two].path))) >= 1.1, "the fold wires don't touch");
    const pixels = solids.filter((solid) => solid.role === "pixel").sort((left, right) => (left.index ?? 0) - (right.index ?? 0));
    for (let index = 1; index < pixels.length; index += 1) {
      const step = Math.hypot(pixels[index].at[0] - pixels[index - 1].at[0], pixels[index].at[2] - pixels[index - 1].at[2]);
      assert.ok(Math.abs(step - 6.94) < 1e-6 || Math.abs(step - 11.5) < 1e-6, `pixel ${index} follows on from the last (${step})`);
    }
    assert.equal(solids.filter((solid) => solid.role === "arrow" && solid.kind === "decal").length, count, "an arrow by each pixel shows the way the data goes");
    const holes = circuit.parts[0].at.map((hole) => lib.holeSpot(board, hole)[0]);
    const middle = holes.reduce((sum, x) => sum + x, 0) / holes.length;
    const start = /** @type {Solid} */ (pixels[0]);
    assert.ok(Math.abs(start.at[0] - middle) < 12 || Math.abs(start.at[0]) > lib.boardWidth(board) / 2 - 40, `the strip starts near its holes (${start.at[0]} vs ${middle})`);
  }
});

test("printed labels map onto their own part of the picture", () => {
  assert.equal(lib.atlasFits(["pp3-top", "arrow"]), "small");
  assert.equal(lib.atlasFits(["pp3-top", "pico-b"]), "big");
  for (const [name, [x, y, width, height]] of Object.entries(lib.atlasRegions)) {
    const fit = name.startsWith("pico") || name.startsWith("imu") ? "big" : "small";
    const [wide, tall] = lib.atlasSizes[fit];
    assert.ok(x >= 0 && y >= 0 && x + width <= wide && y + height <= tall, `${name} is inside the ${fit} picture`);
    for (const [other, box] of Object.entries(lib.atlasRegions)) if (other !== name) assert.ok(x + width <= box[0] || box[0] + box[2] <= x || y + height <= box[1] || box[1] + box[3] <= y, `${name} and ${other} don't overlap`);
  }
  /** @type {Solid[]} */
  const decals = lib.sceneOf(one("battery", { value: 9 })).filter((/** @type {Solid} */ solid) => solid.kind === "decal");
  const mesh = lib.decalMesh(decals, lib.atlasSizes.small);
  assert.equal(mesh.positions.length, decals.length * 12);
  assert.equal(mesh.indices.length, decals.length * 6);
  for (let index = 0; index < mesh.uvs.length; index += 2) assert.ok(mesh.uvs[index] >= 0 && mesh.uvs[index] <= 1 && mesh.uvs[index + 1] >= 0 && mesh.uvs[index + 1] <= 1);
  const top = decals.findIndex((decal) => decal.text === "pp3-top");
  assert.deepEqual(mesh.normals.slice(top * 12, top * 12 + 3), [0, 1, 0], "the top label faces up");
});

test("on a phone held upright the board turns to run up the screen when that shows it bigger", () => {
  const tall = { fov: 36, aspect: 412 / 915 };
  for (const starter of lib.starters.filter((/** @type {any} */ one) => ["pico-blink", "practice"].includes(one.id))) {
    /** @type {Solid[]} */
    const solids = lib.sceneOf(starter.circuit);
    const corners = lib.cornersOf(solids);
    const bounds = lib.sceneBounds(solids);
    const plain = lib.homeView(corners, bounds, tall, { theta: lib.homeOrbit.theta, phi: lib.homeOrbit.phi });
    const home = lib.homeView(corners, bounds, tall);
    assert.ok(home.radius < plain.radius * 0.93, `${starter.id}: ${home.radius.toFixed(0)} mm away instead of ${plain.radius.toFixed(0)}`);
    assert.ok(home.theta < -1.3, "turned end-on");
  }
  const wide = lib.homeView(lib.cornersOf(lib.sceneOf(lib.starters[0].circuit)), lib.sceneBounds(lib.sceneOf(lib.starters[0].circuit)), { fov: 36, aspect: 915 / 412 });
  assert.ok(wide.theta > -1.3, "a wide screen keeps the usual three-quarter view");
});

test("the scene is the same every time and leaves the circuit alone", () => {
  /** @param {any} value @returns {any} */
  const frozen = (value) => {
    if (value && typeof value === "object") for (const each of Object.values(value)) frozen(each);
    return Object.freeze(value);
  };
  for (const starter of lib.starters) {
    const circuit = frozen(structuredClone(starter.circuit));
    assert.equal(JSON.stringify(lib.sceneOf(circuit)), JSON.stringify(lib.sceneOf(structuredClone(starter.circuit))));
  }
});

test("off-board parts sit beside the board without overlapping each other", () => {
  let circuit = lib.emptyCircuit("half");
  for (const [kind, at, fields] of /** @type {[string, string[], Record<string, unknown>][]} */ ([["battery", ["tp1", "tn1"], { value: 6 }], ["supply", ["tp3", "tn3"], { value: 1 }], ["motor", ["tp5", "tn5"], {}], ["strip", ["tp7", "tn7", "a7"], { count: 30 }], ["battery", ["bp1", "bn1"], { value: 9 }]])) {
    const made = lib.applyOps(circuit, [{ op: "add", kind, at, ...fields }]);
    assert.ok("circuit" in made, made.problem);
    circuit = made.circuit;
  }
  const slots = lib.offBoardSlots(circuit);
  assert.equal(slots.length, 5);
  for (const far of [-1, 1]) {
    const row = slots.filter((/** @type {{ far: number }} */ slot) => slot.far === far);
    for (let index = 1; index < row.length; index += 1) assert.ok(row[index].x - row[index].width / 2 >= row[index - 1].x + row[index - 1].width / 2 + 6.99, "a gap between neighbours");
    for (const slot of row) assert.ok(Math.abs(slot.z) - slot.depth / 2 >= 27.5 + 8.99, "clear of the board's edge");
  }
  checkLegs(circuit, "crowded");
  checkClear(circuit, "crowded");
});

test("tubes become one mesh with every index in range", () => {
  /** @type {Solid[]} */
  const tubes = lib.sceneOf(lib.starters[1].circuit).filter((/** @type {Solid} */ solid) => solid.kind === "tube");
  const mesh = lib.tubeMesh(tubes, 6);
  const points = tubes.reduce((sum, tube) => sum + (tube.path ?? []).length, 0);
  assert.equal(mesh.positions.length, points * 6 * 3);
  assert.equal(mesh.normals.length, mesh.positions.length);
  assert.equal(mesh.owner.length, points * 6);
  assert.equal(mesh.indices.length, tubes.reduce((sum, tube) => sum + ((tube.path ?? []).length - 1) * 6 * 6, 0));
  assert.ok(mesh.indices.every((/** @type {number} */ index) => Number.isInteger(index) && index >= 0 && index < points * 6));
  assert.ok(mesh.positions.every(Number.isFinite) && mesh.normals.every(Number.isFinite));
});

test("the camera keeps the whole scene in view and can't be lost", () => {
  for (const starter of lib.starters) {
    /** @type {Solid[]} */
    const solids = lib.sceneOf(starter.circuit);
    const bounds = lib.sceneBounds(solids);
    const corners = lib.cornersOf(solids);
    for (const aspect of [412 / 915, 915 / 412, 1]) {
      const lens = { fov: 36, aspect };
      const home = lib.homeView(corners, bounds, lens);
      const eye = lib.eyeOf(home);
      const target = [home.x, top, home.z];
      const forward = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]].map((value) => value / home.radius);
      const right = [-forward[2], 0, forward[0]].map((value) => value / Math.hypot(forward[0], forward[2]));
      const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
      const tall = Math.tan((36 * Math.PI) / 360);
      let widest = 0;
      for (const corner of corners) {
        const from = [corner[0] - eye[0], corner[1] - eye[1], corner[2] - eye[2]];
        const depth = from[0] * forward[0] + from[1] * forward[1] + from[2] * forward[2];
        assert.ok(depth > 1, "everything is in front of the camera");
        const across = Math.abs(from[0] * right[0] + from[2] * right[2]) / (depth * tall * aspect);
        const rise = Math.abs(from[0] * up[0] + from[1] * up[1] + from[2] * up[2]) / (depth * tall);
        assert.ok(across <= 1 + 1e-6 && rise <= 1 + 1e-6, `${starter.id} fits at aspect ${aspect}`);
        widest = Math.max(widest, across, rise);
      }
      assert.ok(widest > 0.8, `${starter.id} fills the view at aspect ${aspect} (${widest})`);
      assert.ok(eye[1] > 0, "the camera is above the table");
    }
    const lens = { fov: 36, aspect: 1 };
    const home = lib.homeView(corners, bounds, lens);
    const wild = lib.clampOrbit({ theta: 9, phi: 3, radius: 1e9, x: 1e6, z: -1e6 }, bounds, home.radius * 2.2);
    assert.ok(wild.phi <= 1.42 && wild.radius <= home.radius * 2.2 && wild.x === bounds.max[0] && wild.z === bounds.min[2]);
    assert.ok(lib.eyeOf(wild)[1] > top, "never below the table");
    const close = lib.clampOrbit({ theta: 0, phi: -2, radius: 0.001, x: 0, z: 0 }, bounds, home.radius * 2.2);
    assert.equal(close.radius, 28);
    assert.equal(close.phi, 0.08);
  }
  const start = { theta: 0, phi: 1, radius: 100, x: 0, z: 0 };
  assert.ok(lib.turned(start, 10, 0).theta < 0 && lib.turned(start, 0, 10).phi < 1);
  assert.equal(lib.zoomed(start, 0.5).radius, 50);
  const slid = lib.panned(start, 10, 0, 600, { fov: 36, aspect: 1 });
  assert.ok(slid.x < 0 && Math.abs(slid.z) < 1e-9, "dragging right carries the board right");
});

/**
 * @param {{ context?: unknown, throws?: boolean }} [how]
 */
function fakeCanvas(how = {}) {
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();
  const canvas = {
    style: /** @type {Record<string, string>} */ ({}),
    clientWidth: 412,
    clientHeight: 600,
    width: 300,
    height: 150,
    asked: /** @type {unknown[][]} */ ([]),
    /** @param {unknown[]} args */
    getContext(...args) {
      canvas.asked.push(args);
      if (how.throws) throw new Error("Example failure");
      return "context" in how ? how.context : {};
    },
    /** @param {string} name @param {Function} listener */
    addEventListener(name, listener) {
      listeners.set(name, (listeners.get(name) ?? new Set()).add(listener));
    },
    /** @param {string} name @param {Function} listener */
    removeEventListener(name, listener) {
      listeners.get(name)?.delete(listener);
    },
    setPointerCapture() {},
    /** @param {string} name @param {Record<string, unknown>} [event] */
    fire(name, event = {}) {
      let stopped = false;
      for (const listener of listeners.get(name) ?? []) listener({ type: name, pointerId: 1, pointerType: "touch", buttons: 1, shiftKey: false, timeStamp: 0, clientX: 0, clientY: 0, preventDefault: () => (stopped = true), ...event });
      return stopped;
    },
    count: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
  return canvas;
}

function fakeView() {
  const canvas = fakeCanvas();
  const renderer = {
    renders: 0,
    ratio: 0,
    sizes: /** @type {number[][]} */ ([]),
    disposed: 0,
    let: 0,
    world: /** @type {any} */ (null),
    info: { render: { calls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0 }, programs: null },
    capabilities: { getMaxAnisotropy: () => 1 },
    /** @param {number} value */
    setPixelRatio(value) {
      renderer.ratio = value;
    },
    setClearColor() {},
    /** @param {number} width @param {number} height */
    setSize(width, height) {
      renderer.sizes.push([width, height]);
    },
    /** @param {unknown} world */
    render(world) {
      renderer.renders += 1;
      renderer.world = world;
    },
    dispose() {
      renderer.disposed += 1;
    },
    forceContextLoss() {
      renderer.let += 1;
    },
  };
  /** @type {Map<number, () => void>} */
  const frames = new Map();
  let next = 0;
  const hooks = {
    renderer: () => renderer,
    /** @param {() => void} draw */
    frame(draw) {
      next += 1;
      frames.set(next, draw);
      return next;
    },
    /** @param {number} id */
    cancel(id) {
      frames.delete(id);
    },
    pixelRatio: 3,
  };
  const view = lib.createBoard3d(canvas, hooks);
  const run = () => {
    const due = [...frames.values()];
    frames.clear();
    for (const draw of due) draw();
    return due.length;
  };
  return { canvas, renderer, frames, view, run };
}

/**
 * @param {any} world
 * @returns {any[]}
 */
function everything(world) {
  /** @type {any[]} */
  const out = [];
  world.traverse((/** @type {any} */ one) => out.push(one));
  return out;
}

test("without WebGL there is no view and nothing throws", () => {
  assert.equal(lib.createBoard3d(fakeCanvas({ context: null })), null);
  assert.equal(lib.createBoard3d(fakeCanvas({ context: undefined })), null);
  let asked = 0;
  assert.equal(lib.createBoard3d(fakeCanvas({ context: null }), { renderer: () => (asked += 1) }), null);
  assert.equal(asked, 0, "no renderer is made without a context");
  assert.equal(lib.createBoard3d(fakeCanvas({ throws: true })), null);
  const canvas = fakeCanvas();
  assert.equal(lib.createBoard3d(canvas, { renderer: () => { throw new Error("Example failure"); } }), null);
  assert.equal(canvas.count(), 0, "no listeners are left on a canvas that can't draw");
  assert.equal(canvas.asked[0][0], "webgl2");
  assert.equal(lib.canDraw3d(), false, "no document here, so no 3D");
  assert.equal(lib.canDraw3d(), false);
});

test("it draws only when something changed, once a frame", () => {
  const { canvas, renderer, frames, view, run } = fakeView();
  assert.notEqual(view, null);
  assert.equal(renderer.ratio, 2, "the pixel ratio is capped at 2");
  assert.equal(canvas.style.touchAction, "none");
  assert.equal(frames.size, 0, "nothing to draw yet");
  view.resize();
  view.set(lib.starters[2].circuit);
  assert.equal(frames.size, 1, "one frame asked for");
  assert.equal(renderer.renders, 0, "and nothing drawn until it comes");
  assert.equal(run(), 1);
  assert.equal(renderer.renders, 1);
  assert.deepEqual(renderer.sizes, [[412, 600]]);
  assert.equal(frames.size, 0, "no loop");

  view.set(lib.starters[2].circuit);
  view.resize();
  view.decorate({});
  view.decorate({ led1: {}, btn1: { pressed: false }, nobody: { glow: 1 } });
  assert.equal(frames.size, 0, "no change, no frame");

  for (let step = 1; step <= 50; step += 1) view.decorate({ led1: { glow: step / 50 }, btn1: { pressed: step % 2 === 0 } });
  assert.equal(frames.size, 1, "fifty changes in one frame ask once");
  run();
  assert.equal(renderer.renders, 2);
  view.decorate({ led1: { glow: 1 }, btn1: { pressed: true } });
  assert.equal(frames.size, 0, "the same states again draw nothing");

  canvas.fire("pointerdown", { clientX: 100, clientY: 100 });
  assert.equal(frames.size, 0, "a touch alone draws nothing");
  for (let step = 1; step <= 20; step += 1) canvas.fire("pointermove", { clientX: 100 + step * 5, clientY: 100, timeStamp: step * 5 });
  canvas.fire("pointerup", { clientX: 200, clientY: 100, timeStamp: 120 });
  assert.equal(frames.size, 1, "a drag asks for one frame");
  run();
  assert.equal(renderer.renders, 3);

  canvas.clientWidth = 915;
  canvas.clientHeight = 412;
  view.resize();
  view.resize();
  assert.equal(frames.size, 1);
  run();
  assert.equal(renderer.renders, 4);
  assert.deepEqual(renderer.sizes[1], [915, 412]);
  assert.equal(view.stats().renders, 4);
});

/**
 * @param {any} mesh
 * @param {number} index
 */
function matrixOf(mesh, index) {
  return [...mesh.instanceMatrix.array.slice(index * 16, index * 16 + 16)];
}

/**
 * @param {any} mesh
 * @param {number} index
 */
function colourOf(mesh, index) {
  return [...mesh.instanceColor.array.slice(index * 3, index * 3 + 3)];
}

test("decorate lights LEDs, burns them, presses buttons, colours pixels and spins the motor", () => {
  const { renderer, view, run } = fakeView();
  let circuit = lib.starters[2].circuit;
  for (const op of [{ op: "add", kind: "strip", at: ["bp20", "j20", "bn20"], count: 4 }, { op: "add", kind: "motor", at: ["tp20", "tn20"] }]) circuit = lib.applyOps(circuit, [op]).circuit;
  view.resize();
  view.set(circuit);
  run();
  const all = () => everything(renderer.world);
  const lathes = () => all().filter((one) => one.isInstancedMesh && one.geometry?.type === "LatheGeometry" && one.material.side !== 2);
  const domes = () => lathes().find((one) => one.material.transparent && one.material.blending !== 2);
  const cores = () => lathes().find((one) => one.material.blending === 2);
  const broken = () => all().find((one) => one.isInstancedMesh && one.material.side === 2);
  assert.equal(lathes().length, 2, "the domes and their glow are one mesh each");
  assert.ok(domes().material.opacity < 1 && domes().material.depthWrite === false, "the epoxy is see-through");
  assert.equal(cores().visible, false, "an LED starts dark");
  assert.equal(broken(), undefined, "nothing burnt is made until something burns");
  const caps = () => all().find((one) => one.isInstancedMesh && one.geometry?.type === "CylinderGeometry" && one.count === 1 && one.material.type === "MeshPhongMaterial" && one.instanceColor && Math.abs(one.instanceColor.array[0] - 0.0116) < 0.2 && !one.material.transparent);
  const rest = matrixOf(caps(), 0)[13];
  const strip = () => all().filter((one) => one.isInstancedMesh && one.material.type === "MeshBasicMaterial" && one.count === 4 && !one.material.transparent)[0];
  assert.equal(strip().count, 4);
  const offPixel = colourOf(strip(), 0);
  const spinner = () => all().filter((one) => one.geometry?.type === "BoxGeometry" && !one.isInstancedMesh && one.isMesh)[0];
  const blur = () => all().filter((one) => one.geometry?.type === "CylinderGeometry" && !one.isInstancedMesh && one.isMesh)[0];
  const still = spinner().quaternion.x;
  assert.equal(blur().visible, false, "a still motor shows no blur");

  view.decorate({ led1: { glow: 0.2 } });
  const dim = colourOf(cores(), 0)[0];
  view.decorate({ led1: { glow: 1 }, btn1: { pressed: true }, px1: { rgb: [255, 0, 0, 0, 255, 0, 0, 0, 0] }, mot1: { spin: 1, whirl: 0.8 } });
  run();
  assert.ok(cores().visible && dim > 0 && colourOf(cores(), 0)[0] > dim, "more glow, more light from inside the dome");
  assert.ok(colourOf(domes(), 0)[0] > 0.5, "and the epoxy brightens");
  assert.ok(rest - matrixOf(caps(), 0)[13] >= 1.2 - 1e-9, `the cap goes down at least 1.2 mm (${rest - matrixOf(caps(), 0)[13]})`);
  assert.ok(Math.abs(rest - matrixOf(caps(), 0)[13] - lib.pressTravel) < 1e-6);
  const capTint = colourOf(caps(), 0);
  assert.ok(capTint[2] > 0.3 && capTint[2] > capTint[0] * 2, "and turns the studio's pressed blue");
  const colours = strip().instanceColor.array;
  assert.ok(colours[0] > 0.9 && colours[1] === 0 && colours[2] === 0, "the first pixel is red");
  assert.ok(colours[3] === 0 && colours[4] > 0.9, "the second is green");
  assert.deepEqual(colourOf(strip(), 2), offPixel, "a black pixel looks off");
  assert.deepEqual(colourOf(strip(), 3), offPixel, "a missing pixel looks off");
  assert.notEqual(spinner().quaternion.x, still, "the motor's flag turns");
  assert.equal(blur().visible, true, "and blurs while it spins fast");

  view.decorate({ led1: { glow: 1, burnt: true }, px1: { rgb: [0xff0000, 0x0000ff, 0, 0] } });
  assert.equal(cores().visible, false, "a burnt LED gives no light");
  assert.equal(domes().visible, false, "its clear dome is gone");
  assert.equal(matrixOf(domes(), 0)[0], 0);
  assert.equal(broken().visible, true, "a cracked, blackened one is there instead");
  assert.ok(matrixOf(broken(), 0)[0] > 1);
  assert.ok(colourOf(broken(), 0).every((value) => value < 0.25), "and it is dark");
  assert.equal(matrixOf(caps(), 0)[13], rest, "the button springs back when its state is gone");
  assert.ok(strip().instanceColor.array[5] > 0.9, "packed colours work too");
  view.decorate({ led1: { glow: Number.NaN } });
  assert.equal(cores().visible, false);
  assert.equal(broken().visible, false, "back to a whole LED");
  run();
});

test("a lost context stops drawing until it's back, and dispose lets go of everything", () => {
  const { canvas, renderer, frames, view, run } = fakeView();
  const added = canvas.count();
  assert.ok(added >= 8);
  view.resize();
  view.set(lib.starters[0].circuit);
  assert.equal(canvas.fire("webglcontextlost"), true, "the loss is held so the context can come back");
  assert.equal(frames.size, 0, "the waiting frame is dropped");
  view.decorate({ led1: { glow: 1 } });
  assert.equal(run(), 0);
  assert.equal(renderer.renders, 0);
  canvas.fire("webglcontextrestored");
  assert.equal(run(), 1);
  assert.equal(renderer.renders, 1);
  assert.equal(canvas.fire("wheel", { deltaY: 100 }), true, "the wheel zooms instead of scrolling the page");
  assert.equal(frames.size, 1);

  const disposed = { geometries: 0, materials: 0 };
  for (const one of everything(renderer.world)) {
    one.geometry?.addEventListener("dispose", () => (disposed.geometries += 1));
    one.material?.addEventListener?.("dispose", () => (disposed.materials += 1));
  }
  view.dispose();
  view.dispose();
  assert.equal(frames.size, 0, "the waiting frame is cancelled");
  assert.equal(canvas.count(), 0, "every listener is taken off");
  assert.equal(renderer.disposed, 1);
  assert.equal(renderer.let, 1, "the WebGL context is let go at once");
  assert.ok(disposed.geometries >= 6 && disposed.materials >= 6, `geometries ${disposed.geometries}, materials ${disposed.materials}`);
  view.set(lib.starters[1].circuit);
  view.decorate({ led1: { glow: 0.5 } });
  view.resize();
  assert.equal(run(), 0);
  assert.equal(renderer.renders, 1, "nothing is drawn after dispose");
});

test("double-tap goes back to the whole board and two fingers zoom", () => {
  const { canvas, renderer, frames, view, run } = fakeView();
  view.resize();
  view.set(lib.starters[0].circuit);
  run();
  const camera = () => {
    const before = renderer.renders;
    view.decorate({ led1: { glow: Math.random() + 0.01 } });
    run();
    assert.equal(renderer.renders, before + 1);
  };
  camera();
  canvas.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 300 });
  canvas.fire("pointerdown", { pointerId: 2, clientX: 200, clientY: 300 });
  canvas.fire("pointermove", { pointerId: 2, clientX: 300, clientY: 300 });
  assert.equal(frames.size, 1, "a pinch asks for a frame");
  canvas.fire("pointerup", { pointerId: 2, clientX: 300, clientY: 300 });
  canvas.fire("pointerup", { pointerId: 1, clientX: 100, clientY: 300 });
  run();
  assert.equal(frames.size, 0);
  canvas.fire("pointerdown", { clientX: 150, clientY: 150, timeStamp: 1000 });
  canvas.fire("pointerup", { clientX: 150, clientY: 150, timeStamp: 1050 });
  assert.equal(frames.size, 0, "one tap does nothing");
  canvas.fire("pointerdown", { clientX: 152, clientY: 151, timeStamp: 1200 });
  canvas.fire("pointerup", { clientX: 152, clientY: 151, timeStamp: 1250 });
  assert.equal(frames.size, 1, "the second tap resets the view");
  run();
  canvas.fire("pointerdown", { clientX: 150, clientY: 150, timeStamp: 2000 });
  canvas.fire("pointerup", { clientX: 150, clientY: 150, timeStamp: 2050 });
  canvas.fire("pointerdown", { clientX: 152, clientY: 151, timeStamp: 2200 });
  canvas.fire("pointerup", { clientX: 152, clientY: 151, timeStamp: 2250 });
  assert.equal(frames.size, 0, "already home, so nothing to draw");
});

test("two fingers go on zooming after a third touch comes and goes", () => {
  const { canvas, frames, view, run } = fakeView();
  view.resize();
  view.set(lib.starters[0].circuit);
  run();
  canvas.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 300 });
  canvas.fire("pointerdown", { pointerId: 2, clientX: 200, clientY: 300 });
  canvas.fire("pointerdown", { pointerId: 3, clientX: 350, clientY: 500 });
  canvas.fire("pointerup", { pointerId: 3, clientX: 350, clientY: 500 });
  run();
  assert.equal(frames.size, 0, "the third touch lifting moves nothing by itself");
  canvas.fire("pointermove", { pointerId: 2, clientX: 300, clientY: 300 });
  assert.equal(frames.size, 1);
});

test("the files keep the house rules", () => {
  const read = (/** @type {string} */ file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const view = read("./src/circuits/board3d-view.ts");
  const scene = read("./src/circuits/board3d.ts");
  const panel = read("./src/circuits/ui/board3d-panel.tsx");
  const types = read("./src/circuits/three-extra.d.ts");
  const css = read("./circuits-3d.css");
  assert.doesNotMatch(scene, /from "three"/, "the scene description never loads three");
  assert.doesNotMatch(scene, /board3d-view/);
  const probe = read("./src/circuits/can-3d.ts");
  assert.doesNotMatch(probe, /import /, "the cheap check loads nothing else");
  assert.match(probe, /if \(webgl !== null\) return webgl;/, "and is asked once");
  for (const source of [view, scene, panel, types, probe]) {
    assert.doesNotMatch(source, /(^|[^:"'`])\/\/|\/\*/m, "no comments");
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  }
  assert.doesNotMatch(css, /\/\*/);
  assert.equal((view.match(/requestAnimationFrame\(/g) ?? []).length, 1, "one place asks for a frame");
  assert.doesNotMatch(view, /setAnimationLoop|setInterval|setTimeout/);
  assert.doesNotMatch(view, /OrbitControls|three\/examples|three\/addons/);
  assert.match(view, /Math\.min\(2, /);
  assert.match(view, /renderer\.dispose\(\);\n\s*renderer\.forceContextLoss\(\);/);
  assert.match(panel, /This phone's browser can't draw 3D here, so the flat board is all there is\./);
  assert.match(panel, /export function Board3dPanel\(/);
  assert.match(panel, /export \{ canDraw3d \}/);
  assert.match(panel, /made\.dispose\(\)/);
  const classes = new Set([...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]));
  for (const name of classes) assert.match(name, /^cs-3d(-|$)/, `${name} starts cs-3d`);
  for (const name of new Set([...panel.matchAll(/class="([^"]+)"/g)].flatMap((match) => match[1].split(" ")))) assert.ok(classes.has(name), `${name} is in the stylesheet`);
  for (const block of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (!/\bdisplay:/.test(block[2]) || /\[hidden\]/.test(block[1])) continue;
    for (const selector of block[1].split(",").map((one) => one.trim())) assert.ok(css.includes(`${selector}[hidden]`), `${selector} can be hidden`);
  }
  assert.match(css, /\.cs-3d-canvas \{[^}]*touch-action: none;/);
});
