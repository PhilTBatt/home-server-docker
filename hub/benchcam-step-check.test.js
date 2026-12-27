// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { laidFlat, spotIn } from "./benchcam-draw.js";

/** @typedef {import("./benchcam-draw.js").Drawing} Drawing */
/** @typedef {[number, number, number]} Rgb */

/** @param {string[]} files @returns {Promise<any>} */
async function bundled(files) {
  const here = new URL(".", import.meta.url).pathname;
  const built = await build({ stdin: { contents: files.map((file) => `export * from "./src/benchcam/${file}.ts";`).join("\n"), resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(/** @type {{ text: string }} */ (built.outputFiles[0]).text).toString("base64")}`);
}

const check = await bundled(["step-check", "wire-check", "flat", "bands", "board-find", "flatten"]);
const usual = 18;
const close = 26;
const noRails = { top: { x: 0, y: 0 }, bottom: { x: 0, y: 0 } };
/** @type {Record<string, Rgb>} */
const paints = { red: [200, 32, 34], black: [26, 27, 30], blue: [36, 84, 190], green: [34, 140, 62], yellow: [238, 206, 36], orange: [236, 118, 28], purple: [120, 66, 168], white: [236, 237, 238], silver: [150, 154, 160], beige: [214, 190, 140] };

/** @type {Map<string, Float32Array>} */
const drawnBefore = new Map();

/** @param {any[]} strokes @param {any} [how] */
function flatOf(strokes, how = {}) {
  const scale = how.scale ?? usual;
  const { width, height } = check.flatSize("half", scale);
  const key = `${scale}`;
  const { data, base } = laidFlat(board, scale, width, height, { noise: 4, ...how, strokes, under: drawnBefore.get(key) });
  drawnBefore.set(key, base);
  return { data, width, height, board: "half", scale, rails: noRails, missing: how.missing ?? [], eye: { x: 14, y: 9, z: 120 }, pitch: scale, light: true, sure: true };
}

/** @param {string} from @param {string} to @param {string} colour @param {number} [bow] @param {string[]} [past] */
function wire(from, to, colour, bow = 0.6, past) {
  const board = { columns: 30 };
  const [a, b] = [spotIn(board, past?.[0] ?? from), spotIn(board, past?.[1] ?? to)];
  const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const side = { x: (-(b.y - a.y) / long) * bow, y: ((b.x - a.x) / long) * bow };
  const line = Array.from({ length: 13 }, (_, index) => {
    const t = index / 12;
    return { x: a.x + (b.x - a.x) * t + side.x * 4 * t * (1 - t), y: a.y + (b.y - a.y) * t + side.y * 4 * t * (1 - t) };
  });
  return { line, thick: 0.29, colour: /** @type {Rgb} */ (paints[colour]) };
}

const old = [wire("b3", "b9", "green"), wire("tn12", "a14", "black"), wire("i20", "bp22", "red")];
const board = { columns: 30, strokes: old };
const before = check.lookBefore(flatOf([]));
const beforeClose = check.lookBefore(flatOf([], { scale: close }));
const circuit = { v: 1, board: "half", parts: [], wires: [], code: "" };

/** @param {any[]} strokes @param {any} step @param {any} [how] */
function verdict(strokes, step, how = {}) {
  return check.checkStep(how.scale === close ? beforeClose : before, flatOf(strokes, { seed: 5, light: 0.93, slope: 0.15, ...how }), step, how.circuit ?? circuit);
}

/** @param {string} from @param {string} to @param {string} colour */
const step = (from, to, colour) => ({ kind: "wire", need: null, mark: { holes: [from, to], wire: { from, to, colour }, part: null } });

test("the right wire in the right two holes is a tick, in every colour he can tell from the board", () => {
  for (const colour of ["red", "black", "yellow"]) assert.deepEqual(verdict([wire("d5", "h11", colour)], step("d5", "h11", colour)), { kind: "ticked" }, colour);
  assert.deepEqual(verdict([wire("bn26", "e24", "blue")], step("e24", "bn26", "blue"), { light: 0.6, slope: 0.4 }), { kind: "ticked" }, "either way round, in worse light");
});

test("one hole out, any way, is never a tick, and he names the hole", () => {
  for (const [hole, want, wrong] of [["h12", "h11", "end"], ["h10", "h11", "end"], ["g12", "h11", "end"], ["i10", "h11", "end"]]) {
    assert.deepEqual(verdict([wire("d5", /** @type {string} */ (hole), "red")], step("d5", "h11", "red")), { kind: "wrong", what: wrong, hole, want, colour: "red" });
  }
  assert.deepEqual(verdict([wire("d23", "tn21", "black")], step("d23", "tp21", "black")), { kind: "wrong", what: "end", hole: "tn21", want: "tp21", colour: "black" }, "the wrong rail");
  assert.deepEqual(verdict([wire("d23", "tp22", "blue")], step("d23", "tp21", "blue")), { kind: "unsure", why: "rail" }, "the right rail, along a bit");
});

test("a wire that only passes over the right holes, the wrong colour, or a second one the same is never a tick", () => {
  const passing = verdict([wire("d5", "d12", "red", 0, ["d4", "d13"])], step("d5", "d12", "red"));
  assert.equal(passing.kind, "wrong");
  assert.notEqual(verdict([wire("d5", "h11", "orange")], step("d5", "h11", "red")).kind, "ticked");
  assert.notEqual(verdict([wire("d5", "h11", "purple")], step("d5", "h11", "blue")).kind, "ticked");
  assert.deepEqual(verdict([wire("d5", "h11", "red"), wire("g16", "g25", "red")], step("d5", "h11", "red")), { kind: "unsure", why: "same-colour" });
  assert.equal(verdict([wire("d5", "h11", "white")], step("d5", "h11", "white")).kind, "unsure");
});

test("two wires the same colour that cross, or meet partway, are never a tick, though the right two holes are filled", () => {
  for (const [colour, to, from, end] of [["red", "h20", "c12", "i12"], ["blue", "h20", "e12", "f12"], ["black", "h20", "d12", "g14"], ["red", "d20", "d12", "b12"]]) {
    assert.deepEqual(verdict([wire("d5", to, colour), wire(from, end, colour, 0)], step("d5", to, colour)), { kind: "unsure", why: "crossing" }, `${colour}, d5 to ${to} with ${from} to ${end}`);
  }
});

test("nothing new is nothing, whatever the light's done", () => {
  assert.deepEqual(verdict([], step("d5", "h11", "red")), { kind: "nothing" });
  assert.deepEqual(verdict([], step("d5", "h11", "black"), { light: 0.55, slope: 0.5 }), { kind: "nothing" });
  assert.deepEqual(verdict([], step("d5", "h11", "white")), { kind: "nothing" });
});

test("a hand, a different board, a lost place or a far one is said, not guessed", () => {
  const right = [wire("d5", "h11", "red")];
  const now = flatOf(right);
  const ask = step("d5", "h11", "red");
  assert.deepEqual(check.checkStep(before, now, ask, circuit, { hand: true }), { kind: "unsure", why: "hand" });
  assert.deepEqual(check.checkStep(before, { ...now, sure: false }, ask, circuit), { kind: "unsure", why: "moved" });
  assert.deepEqual(check.checkStep(before, now, ask, { ...circuit, board: "full" }), { kind: "unsure", why: "moved" });
  assert.deepEqual(check.checkStep(before, { ...now, pitch: 8 }, ask, circuit), { kind: "unsure", why: "far" });
  assert.deepEqual(check.checkStep(before, now, { ...ask, kind: "check" }, circuit), { kind: "nothing" });
});

test("an end on a hole that was taken already, or lying between two, is never a tick", () => {
  assert.deepEqual(verdict([wire("b3", "h6", "red")], step("b3", "h6", "red")), { kind: "unsure", why: "covered" });
  const { line, ...rest } = wire("d5", "h11", "red", 0);
  assert.notEqual(verdict([{ line: [...line, { x: 10.5, y: 12 }], ...rest }], step("d5", "h11", "red")).kind, "ticked");
});

test("no tick while what was already in isn't where it was: the last wire taken out and used, or its end come into the next hole", () => {
  const right = wire("d5", "h11", "red");
  const ask = step("d5", "h11", "red");
  /** @param {any[]} was @param {any[]} is @param {any} [known] */
  const after = (was, is, known = circuit) => check.checkStep(check.lookBefore(flatOf(was)), flatOf([right, ...is], { seed: 5, light: 0.93, slope: 0.15 }), ask, known);
  const shifted = { kind: "unsure", why: "shifted" };
  assert.deepEqual(after([wire("g16", "g25", "red")], []), shifted, "the last red wire, out and used for this one");
  for (const colour of ["blue", "black"]) {
    const last = wire("g16", "g25", colour);
    assert.deepEqual(after([last], [last]), { kind: "ticked" }, `${colour}, still in`);
    assert.deepEqual(after([last], []), shifted, `${colour}, come right out`);
    for (const to of ["g26", "g24", "h25", "f25"]) assert.deepEqual(after([last], [wire("g16", to, colour)]), shifted, `${colour}, now in ${to}`);
  }
  const drawn = { ...circuit, wires: [{ id: "w1", from: "g16", to: "g25", colour: "blue" }] };
  const [last, swayed] = [wire("g16", "g25", "blue"), wire("g16", "g25", "blue", 0.8)];
  assert.deepEqual(after([last], [swayed], drawn), { kind: "ticked" }, "one that's swayed a little but is still in both its holes");
});

test("a hole joined to the right one is never called wrong and never ticked: it's fine, and he says so", () => {
  const joined = { kind: "unsure", why: "joined" };
  for (const hole of ["f11", "g11", "j11"]) assert.deepEqual(verdict([wire("d5", hole, "red")], step("d5", "h11", "red")), joined, hole);
  assert.deepEqual(verdict([wire("a5", "g11", "red")], step("d5", "h11", "red")), joined, "both ends along their own columns");
  assert.deepEqual(verdict([wire("a5", "h12", "red")], step("d5", "h11", "red")), { kind: "wrong", what: "end", hole: "h12", want: "h11", colour: "red" }, "one end fine, the other in the next column");
  assert.deepEqual(verdict([wire("d5", "e11", "red")], step("d5", "h11", "red")), { kind: "wrong", what: "end", hole: "e11", want: "h11", colour: "red" }, "across the gap isn't joined");
  assert.deepEqual(["b12 a12", "j7 f7", "e4 f4", "a4 a5", "tp4 tp4", "tp4 tp9", "a4 a4"].map((pair) => check.joinedTo(...pair.split(" "))), [true, true, false, false, false, false, false]);
});

test("a rail he hasn't seen is never named or ticked, only said to be unsure", () => {
  const missing = ["bp", "bn"].flatMap((row) => Array.from({ length: 30 }, (_, column) => `${row}${column + 1}`));
  const hidden = check.lookBefore(flatOf([], { missing }));
  /** @param {any} strokes @param {any} ask */
  const said = (strokes, ask) => check.checkStep(hidden, flatOf(strokes, { missing, seed: 5 }), ask, circuit);
  assert.deepEqual(said([wire("h24", "bn26", "blue")], step("h24", "bn26", "blue")), { kind: "unsure", why: "rail" });
  assert.equal(said([wire("h24", "bn26", "blue")], step("h24", "j26", "blue")).kind, "unsure");
  assert.deepEqual(said([wire("d5", "h11", "red")], step("d5", "h11", "red")), { kind: "ticked" });
});

test("black on a black board can't be told, so it's never a tick", () => {
  const black = { ...board, face: /** @type {Rgb} */ ([44, 45, 48]), hole: /** @type {Rgb} */ ([12, 12, 14]), print: null };
  const { width, height } = check.flatSize("half", usual);
  /** @param {any[]} strokes */
  const shot = (strokes) => ({ ...flatOf([]), data: laidFlat(black, usual, width, height, { noise: 3, strokes }).data });
  const was = check.lookBefore(shot([]));
  assert.notEqual(check.checkStep(was, shot([wire("d5", "h11", "black")]), step("d5", "h11", "black"), circuit).kind, "ticked");
});

/** @param {string} from @param {string} to @param {Rgb[]} bands */
function resistor(from, to, bands) {
  const [a, b] = [spotIn({ columns: 30 }, from), spotIn({ columns: 30 }, to)];
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  /** @param {number} along */
  const at = (along) => ({ x: (a.x + b.x) / 2 + ((b.x - a.x) / long) * along, y: (a.y + b.y) / 2 + ((b.y - a.y) / long) * along });
  const spots = [-0.82, -0.38, 0.06, 0.82];
  return [{ line: [a, b], thick: 0.12, colour: paints.silver }, { line: [at(-0.85), at(0.85)], thick: 0.42, colour: paints.beige }, ...bands.map((colour, index) => ({ line: [at(/** @type {number} */ (spots[index]) - 0.1), at(/** @type {number} */ (spots[index]) + 0.1)], thick: 0.02, colour, wide: 0.42 }))].map((one) => ("wide" in one ? across(one) : one));
}

/** @param {any} band */
function across(band) {
  const [p, q] = band.line;
  const long = Math.hypot(q.x - p.x, q.y - p.y);
  const [mx, my, sx, sy] = [(p.x + q.x) / 2, (p.y + q.y) / 2, -(q.y - p.y) / long, (q.x - p.x) / long];
  return { line: [{ x: mx - sx * 0.34, y: my - sy * 0.34 }, { x: mx + sx * 0.34, y: my + sy * 0.34 }], thick: 0.1, colour: band.colour };
}

/** @type {Record<string, Rgb>} */
const rings = { orange: [239, 125, 26], brown: [122, 74, 33], gold: [201, 162, 60], red: [216, 55, 45], black: [27, 27, 27] };
const three30 = ["orange", "orange", "brown", "gold"].map((name) => /** @type {Rgb} */ (rings[name]));
const kit = {
  ...circuit,
  parts: [
    { id: "r1", kind: "resistor", at: ["h5", "h9"], value: 330 },
    { id: "led1", kind: "led", at: ["d24", "d25"], colour: "green" },
  ],
};
/** @param {string} id */
const fit = (id) => {
  const part = /** @type {any} */ (kit.parts.find((one) => one.id === id));
  return { kind: "part", need: { kind: part.kind, name: "", look: "", value: part.value }, mark: { holes: part.at, wire: null, part: id } };
};

test("a resistor ticks only in its own holes with its own bands, and a hole along is named", () => {
  assert.deepEqual(verdict(resistor("h5", "h9", three30), fit("r1"), { circuit: kit, scale: close }), { kind: "ticked" });
  const tenK = ["brown", "black", "orange", "gold"].map((name) => /** @type {Rgb} */ (rings[name]));
  assert.equal(verdict(resistor("h5", "h9", tenK), fit("r1"), { circuit: kit, scale: close }).kind, "unsure");
  assert.deepEqual(verdict(resistor("h6", "h10", three30), fit("r1"), { circuit: kit, scale: close }), { kind: "wrong", what: "part", hole: "h6", want: "h5", colour: null });
  assert.deepEqual(verdict(resistor("g5", "g9", three30), fit("r1"), { circuit: kit, scale: close }), { kind: "unsure", why: "joined" }, "a row along, in the same two columns");
  assert.deepEqual(verdict([], fit("r1"), { circuit: kit, scale: close }), { kind: "nothing" });
  const onRail = { ...fit("r1"), mark: { holes: ["bp20", "h20"], wire: null, part: "r1" } };
  const railed = { ...kit, parts: [{ id: "r1", kind: "resistor", at: ["bp20", "h20"], value: 330 }] };
  assert.deepEqual(verdict(resistor("bp21", "h21", three30), onRail, { circuit: railed, scale: close }), { kind: "wrong", what: "part", hole: "h21", want: "h20", colour: null }, "a leg along the same rail is joined up the same, so it's the other one he names");
});

test("an LED is never a tick, since which leg is longer can't be seen from above", () => {
  const legs = [{ line: [spotIn({ columns: 30 }, "d24"), spotIn({ columns: 30 }, "d25")], thick: 0.12, colour: paints.silver }];
  const dome = { line: [{ x: 23.5, y: 6 }, { x: 23.501, y: 6 }], thick: 1, colour: paints.green };
  assert.equal(verdict([...legs, dome], fit("led1"), { circuit: kit, scale: close }).kind, "unsure");
});

test("only a resistor, a button and the Pico can ever tick: every other part in the studio, new ones too, is left to him however well it fits", async () => {
  const here = new URL(".", import.meta.url).pathname;
  const built = await build({ entryPoints: ["src/circuits/model.ts"], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  const model = await import(`data:text/javascript;base64,${Buffer.from(/** @type {{ text: string }} */ (built.outputFiles[0]).text).toString("base64")}`);
  const others = model.kinds.filter((/** @type {string} */ kind) => !["resistor", "button", "pico"].includes(kind));
  assert.ok(others.length >= 27, `${others.length} kinds`);
  for (const kind of others) {
    const legs = model.catalogue[kind].legs.length;
    const at = Array.from({ length: legs }, (_, index) => `${"dgbi"[Math.floor(index / 8)]}${5 + (index % 8)}`);
    const built = { ...circuit, parts: [{ id: "one", kind, at }] };
    const dots = at.map((hole) => spotIn({ columns: 30 }, hole)).map((spot) => ({ line: [spot, { x: spot.x + 0.001, y: spot.y }], thick: 0.32, colour: paints.black }));
    for (const colour of ["black", "blue", "green", "silver"]) {
      const slabs = [{ x0: 3.4, y0: 5.2, x1: 3.6 + Math.min(8, legs), y1: 12.6, colour: paints[colour] }];
      for (const how of [{ strokes: dots, slabs: [] }, { strokes: dots, slabs }]) assert.notEqual(verdict(how.strokes, { kind: "part", need: { kind, name: "", look: "", value: null }, mark: { holes: at, wire: null, part: "one" } }, { circuit: built, slabs: how.slabs }).kind, "ticked", `${kind}, ${colour}`);
    }
  }
});

const whole = {
  ...circuit,
  parts: [
    { id: "btn1", kind: "button", at: ["e14", "e16", "f14", "f16"] },
    { id: "pico1", kind: "pico", at: [..."ch"].flatMap((row) => Array.from({ length: 20 }, (_, index) => `${row}${row === "c" ? index + 1 : 20 - index}`)) },
  ],
};
/** @param {string} id @param {any[]} slabs @param {any[]} [strokes] */
const seated = (id, slabs, strokes = []) => {
  const part = /** @type {any} */ (whole.parts.find((one) => one.id === id));
  return verdict(strokes, { kind: "part", need: { kind: part.kind, name: "", look: "", value: null }, mark: { holes: part.at, wire: null, part: id } }, { circuit: whole, slabs });
};

test("a Pico ticks with its USB end the right way, says so when it's turned round, and is never a tick with that end not seen", () => {
  const green = { x0: -0.54, y0: 4.37, x1: 19.54, y1: 12.63, colour: paints.green };
  const chip = { x0: 8.1, y0: 7.1, x1: 10.9, y1: 9.9, colour: paints.black };
  /** @param {number} x0 */
  const plug = (x0) => ({ x0, y0: 7.1, x1: x0 + 2.2, y1: 9.9, colour: /** @type {Rgb} */ ([190, 192, 196]) });
  assert.deepEqual(seated("pico1", [plug(-1.05), chip, green]), { kind: "ticked" });
  assert.deepEqual(seated("pico1", [plug(17.85), chip, green]), { kind: "wrong", what: "way-round", hole: null, want: null, colour: null });
  assert.equal(seated("pico1", [chip, green]).kind, "unsure");
});

test("a button ticks with its dark cap seen, and a block with no cap over the same four holes never does", () => {
  const legs = ["14", "16"].map((column) => ({ line: [spotIn({ columns: 30 }, `e${column}`), spotIn({ columns: 30 }, `f${column}`)], thick: 0.13, colour: paints.silver }));
  const cap = { line: [{ x: 14, y: 8.5 }, { x: 14.001, y: 8.5 }], thick: 0.69, colour: paints.black };
  const [plate, rim] = [{ x0: 12.95, y0: 7.45, x1: 15.05, y1: 9.55, colour: paints.silver }, { x0: 12.82, y0: 7.32, x1: 15.18, y1: 9.68, colour: paints.black }];
  assert.deepEqual(seated("btn1", [plate, rim], [...legs, cap]), { kind: "ticked" });
  for (const colour of ["black", "blue", "beige", "silver", "red"]) assert.equal(seated("btn1", [{ x0: 12.7, y0: 6.7, x1: 15.3, y1: 10.3, colour: paints[colour] }]).kind, "unsure", `a plain ${colour} block`);
  assert.equal(seated("btn1", [rim], [...legs, cap]).kind, "unsure", "a button that's black all over is left to him");
});

test("the bands of a resistor are worked out for both the four and the five ring kinds", () => {
  assert.deepEqual(check.bandsFor(330, 2), ["orange", "orange", "brown"]);
  assert.deepEqual(check.bandsFor(330, 3), ["orange", "orange", "black", "black"]);
  assert.deepEqual(check.bandsFor(4700, 2), ["yellow", "violet", "red"]);
  assert.equal(check.bandsFor(0, 2), null);
  /** @param {(string | null)[]} names @param {number[]} spots */
  const seen = (names, spots) => names.map((name, index) => ({ name, at: spots[index] }));
  assert.equal(check.bandsMatch(seen(["gold", "brown", "orange", "orange"], [0.1, 0.5, 0.7, 0.9]), 330), true);
  assert.equal(check.bandsMatch(seen(["orange", null, "brown"], [0.1, 0.3, 0.5]), 330), false);
  assert.equal(check.bandsMatch(seen(["orange", "orange", "red"], [0.1, 0.3, 0.5]), 330), false);
  assert.equal(check.bandsMatch(seen(["red", "red", "brown"], [0.1, 0.3, 0.5]), 220), true);
  assert.equal(check.bandsMatch(seen(["brown", "red", "red"], [0.1, 0.3, 0.5]), 220), false, "that's a 1.2k, not a 220 the other way round");
});
