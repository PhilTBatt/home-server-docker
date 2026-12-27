// @ts-check
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { bundled, bundledText, manifold, part, source } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const { createEngine } = await bundled("./src/forge/engine.ts");
const bricks = await bundled("./src/forge/bricks.ts");
const faces = await bundled("./src/forge/faces.ts");
const breaking = await bundled("./src/forge/breaking.ts");
const words = await bundled("./src/forge/breakwords.ts");
const stronger = await bundled("./src/forge/stronger.ts");
const screws = await bundled("./src/forge/screws.ts");
const pose = await bundled("./src/forge/pose.ts");
const panel = await bundled("./src/forge/ui/break-panel.tsx");
const picture = await bundled("./src/forge/ui/layer-picture.tsx");
const view3d = await bundled("./src/forge/view3d.ts");
const client = await bundled("./src/forge/worker-client.ts");
const wasm = await manifold();
const engine = createEngine(wasm);
const { Manifold, CrossSection } = wasm;

const newton = 9.81;
const young = 2680;
const solid = 999;
const hookShape = { kind: "extrude", outline: [[0, 0], [30, 0], [30, 14], [25, 14], [25, 5], [5, 5], [5, 45], [0, 45]], h: 15 };

/** @param {any} shape @param {any} [more] */
function made(shape, more = {}) {
  const read = model.readDesign({ ...model.emptyDesign(), parts: [{ ...part("it", shape), ...more }] });
  assert.equal(read.problem, undefined);
  const built = engine.build(read.design);
  assert.deepEqual(built.problems, []);
  return { design: read.design, one: built.parts[0], free: () => built.free() };
}

/** @param {any} lump @param {any} [rest] */
function madeOf(lump, rest = pose.identity) {
  const world = lump.transform(rest);
  const box = world.boundingBox();
  return { id: "it", key: "it", local: lump, world, rest, min: box.min, max: box.max, volume: lump.volume(), area: lump.surfaceArea(), triangles: lump.numTri() };
}

/** @param {any} one @param {any} asked @param {{ cells?: number, walls?: number }} [how] */
function sum(one, asked, { cells = screws.snapLimits.cells, walls = solid } = {}) {
  /** @type {{ delete(): void }[]} */
  const bin = [];
  const marks = breaking.marksOf(one, { way: null, spot: false, ...asked });
  const got = breaking.sumOf(one.world, one.volume, cells, walls, marks, one.rest, bin);
  for (const thing of bin) thing.delete();
  return got;
}

/** @param {any} got */
function pulls(got) {
  let most = 0;
  let least = 0;
  let tip = 0;
  for (let node = 0; node < got.counts.length; node += 1) {
    if (got.counts[node] === 0) continue;
    const [first, , third] = breaking.principal(got.stress, node * 6);
    if (first > most) {
      most = first;
      tip = node;
    }
    least = Math.min(least, third);
  }
  const grid = got.mesh.nodeOf.indexOf(tip);
  const { n, h, origin } = got.lattice;
  const at = [grid % (n[0] + 1), Math.floor(grid / (n[0] + 1)) % (n[1] + 1), Math.floor(grid / ((n[0] + 1) * (n[1] + 1)))].map((cell, k) => origin[k] + cell * h[k]);
  return { most, least, at };
}

/** @param {any} one @param {any} [ask] */
function snap(one, ask = {}) {
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false, ...ask });
  return breaking.snapOf(one, { part: "it", held: marks.held.map((/** @type {any} */ patch) => patch.pick), push: marks.push?.pick ?? null, way: marks.way, spot: marks.spot, walls: 2, quick: false, ...ask }, () => engine.draw(one));
}

/** @param {number} got @param {number} want @param {number} within @param {string} what */
const near = (got, want, within, what) => assert.ok(Math.abs(got / want - 1) <= within, `${what}: ${got.toFixed(3)} against ${want.toFixed(3)}, ${((got / want - 1) * 100).toFixed(1)}% out`);

test("a beam held at one end bends and strains as the textbook says, however few bricks it's cut into", () => {
  for (const [long, wide, thick, cells] of [[60, 12, 6, 500], [60, 12, 6, 10000], [100, 10, 5, 10000], [37, 9.3, 3.3, 10000]]) {
    const one = madeOf(Manifold.cube([long, wide, thick]));
    const got = sum(one, { held: [{ at: [0, wide / 2, thick / 2], facing: [-1, 0, 0] }], push: { at: [long, wide / 2, thick / 2], facing: [1, 0, 0] }, way: [0, 0, -1] }, { cells });
    const name = `${long} by ${wide} by ${thick} mm in ${got.mesh.cells.length} bricks`;
    near(got.droop, (4 * newton * long ** 3) / (young * wide * thick ** 3), 0.04, `${name}, how far it bends`);
    const { most, at } = pulls(got);
    near(most, (6 * newton * (long - at[0])) / (wide * thick ** 2), 0.12, `${name}, the pull ${at[0].toFixed(1)} mm out`);
  }
});

test("one brick thick is enough for a flat strip: the brick's own bending shapes do the work", () => {
  const n = [50, 10, 1];
  const h = [1, 1, 2];
  const lattice = { n, h, origin: [0, 0, 0], stiff: new Float32Array(500).fill(1) };
  const mesh = bricks.meshOf(lattice);
  const brick = bricks.brickOf(h, bricks.isotropic(young, 0.35));
  const held = new Uint8Array(mesh.nodes);
  const push = new Float64Array(mesh.nodes * 3);
  for (let z = 0; z <= 1; z += 1) for (let y = 0; y <= 10; y += 1) {
    held[mesh.nodeOf[51 * (y + 11 * z)]] = 1;
    push[mesh.nodeOf[50 + 51 * (y + 11 * z)] * 3 + 2] = (-newton * (y % 10 === 0 ? 0.5 : 1)) / 20;
  }
  const bent = bricks.bend(lattice, mesh, brick, held, push);
  assert.ok(bent.settled && bent.steps < 25, `${bent.steps} steps`);
  near(-bent.moves[mesh.nodeOf[50 + 51 * 5] * 3 + 2], (4 * newton * 50 ** 3) / (young * 10 * 8), 0.04, "how far it bends");
});

test("a plate with a hole pulls hardest at the hole, by the handbook's factor", () => {
  const [wide, thick, across] = [40, 4, 12];
  const lump = Manifold.cube([80, wide, thick]).subtract(Manifold.cylinder(thick + 2, across / 2, across / 2, 64).translate([40, wide / 2, -1]));
  const got = sum(madeOf(lump), { held: [{ at: [0, wide / 2, 2], facing: [-1, 0, 0] }], push: { at: [80, wide / 2, 2], facing: [1, 0, 0] }, way: [1, 0, 0] });
  const share = across / wide;
  const factor = (2 + (1 - share) ** 3) / (1 - share);
  const { most, at } = pulls(got);
  near(most, (newton / (wide * thick)) * factor, 0.12, "the pull at the hole");
  assert.ok(Math.abs(Math.hypot(at[0] - 40, at[1] - 20) - 6) < 1.3 && Math.abs(at[0] - 40) < 2, `it's at the side of the hole, not at ${at}`);
  assert.equal(breaking.bendsOf(got), false, "it's pulled, not bent");
});

test("a round hook is pulled apart on its inside, as curved-beam theory says", () => {
  for (const [inside, outside] of [[10, 16], [15, 25]]) {
    const wide = 8;
    const thick = outside - inside;
    const ring = CrossSection.circle(outside, 128).subtract(CrossSection.circle(inside, 128)).intersect(CrossSection.square([2 * outside + 2, outside + 1]).translate([-outside - 1, -outside - 1]));
    const lump = ring.add(CrossSection.square([thick, 30]).translate([-outside, 0])).add(CrossSection.square([thick, 6]).translate([inside, 0])).extrude(wide);
    const middle = (inside + outside) / 2;
    const got = sum(madeOf(lump), { held: [{ at: [-middle, 30, wide / 2], facing: [0, 1, 0] }], push: { at: [middle, 6, wide / 2], facing: [0, 1, 0] }, way: [0, -1, 0] });
    const neutral = thick / Math.log(outside / inside);
    const area = thick * wide;
    const want = newton / area + (newton * 2 * middle * (neutral - inside)) / (area * (middle - neutral) * inside);
    const { most, at } = pulls(got);
    near(most, want, 0.15, `the pull inside a ${inside} mm hook`);
    assert.ok(Math.abs(Math.hypot(at[0], Math.min(0, at[1])) - inside) < 1.5, `it's on the inside, not at ${at}`);
    assert.ok(breaking.bendsOf(got));
  }
});

test("at a sharp inside corner the answer hardly depends on how small the bricks are", () => {
  const lump = new CrossSection([[0, 0], [30, 0], [30, 5], [5, 5], [5, 45], [0, 45]]).extrude(15);
  const lows = [1000, 4000, 14000].map((cells) => breaking.closest(sum(madeOf(lump), { held: [{ at: [0, 20, 7], facing: [-1, 0, 0] }], push: { at: [29, 5, 7], facing: [0, 1, 0] }, spot: true }, { cells }), 2, true).low);
  assert.ok(Math.max(...lows) / Math.min(...lows) < 1.2, lows.map((one) => one.toFixed(1)).join(", "));
  const plain = (screws.plastic.along.pull * screws.plastic.home) / ((newton * 20 * 6) / (15 * 25));
  near(/** @type {number} */ (lows[2]), plain, 0.15, "and it's close to the plain sum for the arm");
});

/** @param {any} lump @param {number} up @param {any} [more] */
const pushedDown = (lump, up, more = {}) => snap(madeOf(lump), { held: [{ at: [0, 0, 0], facing: [0, 0, -1] }], push: { at: [0, 0, up], facing: [0, 0, 1] }, way: [0, 0, -1], ...more });

test("the same arm holds about the same whatever size of plate it stands on", () => {
  /** @param {[number, number, number]} size @param {[number, number]} [off] @param {any} [post] */
  const stood = (size, off = [0, 0], post = Manifold.cube([12, 12, 60], true)) => pushedDown(Manifold.cube(size, true).translate([off[0], off[1], size[2] / 2]).add(post.translate([0, 0, size[2] + 30])), size[2] + 60, { way: [-1, 0, 0] });
  const small = stood([60, 60, 6]);
  assert.ok(small.low > 2 && small.low < 3.5, `${small.low}`);
  for (const size of [[150, 100, 10], [220, 200, 20]]) {
    const got = stood(/** @type {any} */ (size));
    near(got.low, small.low, 0.3, `on a ${size.join(" by ")} mm plate, the low end`);
    assert.ok(got.high > small.high * 0.75 && got.high < small.high * 2, `${got.high} against ${small.high}`);
  }
  const rod = () => Manifold.cylinder(70, 7.9, 7.9, 48, true);
  const [foot, slab] = [stood([22, 22, 4], [0, 0], rod().translate([0, 0, 5])), stood([196, 147, 17.5], [-5, -2.5], rod().translate([0, 0, 5]))];
  near(slab.low, foot.low, 0.35, "a round arm that isn't lined up with the bricks, on a big plate");
  assert.match(stood([200, 150, 20]).cant, /^Two goes at the sum, one coarse and one fine, didn't agree/, "and where the bricks are too big to tell, it says so");
});

test("what counts is the outside of the part, however much thinner than a brick its walls are", () => {
  const n = [5, 5, 5];
  const lattice = { n, h: [4, 4, 4], origin: [0, 0, 0], stiff: new Float32Array(125) };
  const full = new Float32Array(125).fill(1);
  for (let at = 0; at < 125; at += 5) full[at] = 0.3;
  const counted = Array.from(full, (_one, cell) => breaking.outermost(lattice, full, cell));
  const at = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => counted[x + 5 * (y + 5 * z)];
  assert.deepEqual([at(0, 2, 2), at(1, 2, 2), at(2, 2, 2), at(4, 2, 2), at(2, 0, 2), at(2, 2, 4)], [false, true, false, true, true, true], "a brick with only a sliver of the part in it is left out, and the one behind it stands in");
});

test("a tall thin thing pushed on its end folds long before it breaks, at Euler's load", () => {
  for (const [wide, deep, tall] of [[4, 4, 150], [8, 8, 200], [30, 2, 80]]) {
    const euler = (Math.PI ** 2 * young * ((wide * deep ** 3) / 12)) / (4 * tall ** 2) / newton;
    const lump = Manifold.cube([wide, deep, tall], true).translate([0, 0, tall / 2]);
    const name = `${wide} by ${deep} by ${tall} mm`;
    const full = pushedDown(lump, tall, { walls: solid, quick: true });
    assert.equal(full.by, "fold", name);
    near(full.folds, euler, 0.05, `${name}, solid`);
    assert.ok(full.low < euler && euler < full.high, `${full.low} to ${full.high} kg has ${euler} in it`);
    const got = pushedDown(lump, tall);
    assert.ok(got.by === "fold" && got.folds > euler * 0.5 && got.folds < euler * 1.05, `${name}, two walls and infill: ${got.folds}`);
    for (const kg of words.loads) {
      const { answer, head, say } = words.verdictOf(got, kg);
      if (kg * 2 > got.low) assert.notEqual(answer, "fine", `${name} at ${kg} kg`);
      if (kg >= got.low) assert.match(head, /^[\d.]+ k?g (would|could) fold it$/, `${name} at ${kg} kg`);
      assert.match(say, /^It'd bow out sideways and fold at .+, before it broke/);
    }
    for (const way of got.ways) assert.ok(way.low <= got.low * 1.001 && way.high <= got.high * 1.001, `${way.id}: turning it over doesn't stop it folding`);
    const bowed = got.look.moves;
    let [side, along] = [0, 0];
    for (let at = 0; at < bowed.length; at += 3) {
      side = Math.max(side, Math.hypot(bowed[at], bowed[at + 1]));
      along = Math.max(along, Math.abs(bowed[at + 2]));
    }
    assert.ok(side > along * 5, "the picture bows out sideways");
    near(Math.min(...got.look.near) * got.low, 1, 0.02, "and all of it goes red together");
    assert.match(words.moveWords(got, 1), /not how far/);
  }
});

test("if two goes don't agree on how soon it folds, or one never settled, it says it can't tell", () => {
  const post = Manifold.cube([200, 150, 20], true).translate([0, 0, 10]).add(Manifold.cube([12, 12, 120], true).translate([0, 0, 80]));
  assert.match(pushedDown(post, 140).cant, /^It might bow out sideways and fold before it broke, and two goes at the sum didn't agree on how soon/);
  const each = (/** @type {number} */ at, settled = true) => ({ at, settled });
  assert.deepEqual([breaking.apartBy(each(3), each(3)), breaking.apartBy(each(2), each(3)), breaking.apartBy(each(3), each(2))], [1, 1.5, 1.5]);
  assert.deepEqual([breaking.apartBy(each(1), each(3)), breaking.apartBy(each(3, false), each(3)), breaking.apartBy(each(3), each(3, false))], [null, null, null]);
});

test("a blade pushed on its edge turns over sideways at the textbook's load, and a pull never folds anything", () => {
  const [long, tall, thick] = [100, 12, 2];
  const lump = Manifold.cube([long, thick, tall], true).translate([long / 2, 0, tall / 2]);
  const held = [{ at: [0, 0, tall / 2], facing: [-1, 0, 0] }];
  const push = { at: [long, 0, tall / 2], facing: [1, 0, 0] };
  const twist = (young / 2.7) * ((tall * thick ** 3) / 3) * (1 - (0.63 * thick) / tall);
  const want = (4.013 * Math.sqrt(young * ((tall * thick ** 3) / 12) * twist)) / long ** 2 / newton;
  const got = snap(madeOf(lump), { held, push, way: [0, 0, -1], walls: solid });
  near(got.folds, want, 0.1, "the load that turns it over");
  assert.equal(got.by, "fold");
  const pulled = snap(madeOf(lump), { held, push, way: [1, 0, 0] });
  assert.ok(pulled.by !== "fold" && pulled.folds > pulled.low * 100, `${pulled.folds}`);
});

test("a thin strut under an open bracket folds, somewhere between Euler's load for loose ends and for fixed ones", () => {
  /** @param {[number, number]} a @param {[number, number]} b @param {number} thick */
  const bar = (a, b, thick) => {
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [x, y] = [(-(b[1] - a[1]) * thick) / far / 2, ((b[0] - a[0]) * thick) / far / 2];
    return new CrossSection([[a[0] + x, a[1] + y], [a[0] - x, a[1] - y], [b[0] - x, b[1] - y], [b[0] + x, b[1] + y]]);
  };
  const flat = new CrossSection([[-5, -10], [0, -10], [0, 80], [-5, 80]]).add(bar([-1, 70], [110, 35], 3)).add(bar([-1, 0], [110, 35], 3)).add(new CrossSection([[104, 28], [116, 28], [116, 42], [104, 42]]));
  const got = snap(madeOf(flat.extrude(4)), { held: [{ at: [-5, 30, 2], facing: [-1, 0, 0] }], push: { at: [110, 42, 2], facing: [0, 1, 0] }, way: [0, -1, 0], quick: true });
  const strut = Math.hypot(110, 35);
  const loose = ((Math.PI ** 2 * young * ((4 * 3 ** 3) / 12)) / strut ** 2) * ((2 * 35) / strut) / newton;
  assert.equal(got.by, "fold");
  assert.ok(got.folds > loose && got.folds < loose * 4, `${got.folds} kg, between ${loose} and ${loose * 4}`);
});

test("a hook, a bracket and a shelf pushed the usual way break first, and the answer is the one it'd have been without folding", () => {
  const { one, free } = made(hookShape);
  const bolt = (/** @type {number} */ y, /** @type {number} */ z) => Manifold.cylinder(7, 2.25, 2.25, 32, true).transform(pose.rotation("y", 90)).translate([0, y, z]);
  const gusset = new CrossSection([[0, 0], [40, 0], [0, 40]]).extrude(4).transform(pose.rotation("x", 90)).translate([2.5, 2, 5]);
  const bracket = Manifold.cube([5, 30, 70], true).translate([0, 0, 35]).add(Manifold.cube([80, 30, 5], true).translate([42.5, 0, 2.5])).add(gusset).subtract(bolt(8, 60)).subtract(bolt(-8, 60)).subtract(bolt(0, 15));
  for (const [name, thing] of [["hook", one], ["bracket", madeOf(bracket)], ["shelf", madeOf(Manifold.cube([150, 30, 4]))]]) {
    const got = snap(thing, { quick: true });
    const plain = snap(thing, { quick: true, stout: true });
    assert.ok(got.by !== "fold" && got.folds > got.low * 4, `${name}: folds at ${got.folds}, breaks from ${got.low}`);
    assert.deepEqual([got.low, got.high, got.by], [plain.low, plain.high, plain.by], name);
    assert.equal(stronger.stout(got), true, `${name}: so the changes it tries needn't look again`);
  }
  assert.equal(stronger.stout({ by: "fold", folds: 1, low: 0.8 }), false);
  assert.equal(stronger.stout({ by: "layers", folds: 10, low: 5 }), false, "near enough to matter once it's thicker or longer");
  free();
});

test("the hook from the tray: held at its back, pushed inside its arm, and it goes at the inside corner", () => {
  const { one, free } = made(hookShape);
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
  assert.deepEqual([marks.guessed, marks.held.map((/** @type {any} */ patch) => patch.words), marks.push.words, marks.way], [true, ["the left side, 15 by 45 mm"], "an inside face looking back, 15 by 20 mm", [0, -1, 0]]);
  const got = snap(one);
  assert.equal(got.cant, undefined);
  assert.match(got.where, /^in the inside corner, \d mm from where it's held$/);
  assert.ok(got.bends && got.low > 7 && got.low < 20 && got.high > got.low * 1.8 && got.high < 80, `${got.low} to ${got.high} kg`);
  assert.ok(got.spread >= 1 && got.spread < screws.snapLimits.spread);
  assert.equal(got.by, "plastic");
  const [now, side, over] = got.ways;
  assert.deepEqual(got.ways.map((/** @type {any} */ way) => way.id), ["now", "side", "over"]);
  assert.ok(now.low > side.low * 1.5 && now.low >= over.low, "flat on the bed its layers run along the pull");
  assert.equal(now.low, got.low);
  const { positions, normals, indices, moves, near: heat } = got.look;
  assert.ok(positions.length === normals.length && positions.length === moves.length && heat.length === positions.length / 3 && indices.length % 3 === 0 && indices.length / 3 <= screws.snapLimits.drawn);
  const hottest = heat.indexOf(Math.max(...heat));
  assert.ok(Math.hypot(positions[hottest * 3] - 5, positions[hottest * 3 + 1] - 5) < 3, "the reddest place drawn is the corner");
  near(Math.max(...heat) * got.low * got.spread, 1, 0.12, "red at its reddest is where the low end of the range begins");
  let furthest = 0;
  for (let at = 0; at < moves.length; at += 3) if (positions[at] < 0.01) furthest = Math.max(furthest, Math.hypot(moves[at], moves[at + 1], moves[at + 2]));
  assert.ok(furthest < got.droop * 0.02, "the face it's held by stays put");
  free();
});

test("stood on its end the same hook is weaker, the better way up is found, and turning it that way gives that answer", () => {
  const { one, design, free } = made(hookShape, { turn: [0, -90, 0] });
  const got = snap(one);
  const best = [...got.ways].sort((a, b) => b.low - a.low)[0];
  assert.equal(got.by, "layers");
  assert.equal(best.id, "side");
  assert.ok(best.low > got.low * 1.5);
  const turned = model.applyOps(design, [{ op: "turn", id: "it", turn: best.turn }, { op: "move", id: "it", at: best.at }]);
  assert.equal(turned.problem, undefined);
  const again = engine.build(turned.design);
  const box = again.parts[0].world.boundingBox();
  assert.ok(Math.abs(box.min[2]) < 0.02 && Math.abs(box.max[2] - 15) < 0.02, "it lies flat on the bed");
  near(snap(again.parts[0]).low, best.low, 0.2, "the promise and the answer");
  again.free();
  free();
});

test("the angles for a turned part are the ones the design format uses", () => {
  for (const turn of [[0, 0, 0], [90, 0, 0], [0, 90, 0], [0, -90, 0], [30, 20, 10], [-120, 45, 170]]) {
    for (const more of [pose.identity, pose.rotation("x", 90), pose.rotation("y", -90)]) {
      const want = pose.multiply(more, pose.turned(turn));
      const got = pose.turned(breaking.turnsOf(want));
      want.forEach((/** @type {number} */ value, /** @type {number} */ at) => assert.ok(Math.abs(value - got[at]) < 1e-3, `${turn} turned`));
    }
  }
});

test("twice as thick holds about four times as much, more walls hold more, and it's the same every time", () => {
  const plank = (/** @type {number} */ thick) => madeOf(Manifold.cube([80, 20, thick]));
  const about = { held: [{ at: [0, 10, 1], facing: [-1, 0, 0] }], push: { at: [80, 10, 1], facing: [1, 0, 0] }, way: [0, 0, -1] };
  const lowOf = (/** @type {any} */ got) => breaking.closest(got, 2, true).low;
  near(lowOf(sum(plank(6), about)) / lowOf(sum(plank(3), about)), 4, 0.2, "twice as thick");
  const block = madeOf(Manifold.cube([60, 16, 16]));
  const held = { held: [{ at: [0, 8, 8], facing: [-1, 0, 0] }], push: { at: [60, 8, 8], facing: [1, 0, 0] }, way: [0, 0, -1] };
  const [two, four, all] = [2, 4, solid].map((walls) => lowOf(sum(block, held, { walls })));
  assert.ok(two * 1.15 < four && four * 1.05 < all, `${two}, ${four} and ${all} kg`);
  assert.equal(lowOf(sum(block, held, { walls: 2 })), two);
});

test("it says it can't tell rather than guess", () => {
  const block = madeOf(Manifold.cube([40, 10, 10]));
  const end = { at: [0, 5, 5], facing: [-1, 0, 0] };
  assert.match(snap(block, { held: [], push: end }).cant, /where it's held/);
  assert.match(snap(block, { held: [end], push: null }).cant, /where it's pushed/);
  assert.match(snap(block, { held: [end], push: end }).cant, /right where it's held/);
  const apart = madeOf(Manifold.cube([10, 10, 10]).add(Manifold.cube([10, 10, 10]).translate([30, 0, 0])));
  assert.match(snap(apart, { held: [end], push: { at: [40, 5, 5], facing: [1, 0, 0] } }).cant, /isn't joined to where it's held/);
  const crumb = madeOf(Manifold.cube([40, 10, 10]).add(Manifold.cube([3, 3, 3]).translate([60, 0, 0])));
  assert.match(snap(crumb, { held: [end], push: { at: [63, 1.5, 1.5], facing: [1, 0, 0] } }).cant, /What's pushed isn't joined/, "however small the loose bit is");
  const spare = madeOf(Manifold.cube([40, 10, 10]).add(Manifold.cube([20, 10, 10]).translate([60, 0, 0])));
  assert.match(snap(spare, { held: [end], push: { at: [40, 5, 5], facing: [1, 0, 0] }, way: [0, 0, -1] }).cant, /isn't joined to where it's held/, "a loose bit nobody pushed");
  /** @param {number} thick @param {number} degrees */
  const ramp = (thick, degrees) => {
    const [across, up] = [Math.cos((degrees * Math.PI) / 180) * 30, Math.sin((degrees * Math.PI) / 180) * 30];
    const lump = Manifold.cube([60, 20, thick], true).transform(pose.rotation("y", degrees)).add(Manifold.cube([10, 20, 10], true).translate([-across, 0, up])).add(Manifold.cube([10, 20, 10], true).translate([across, 0, -up]));
    return snap(madeOf(lump), { held: [{ at: [-across - 5, 0, up], facing: [-1, 0, 0] }], push: { at: [across + 5, 0, -up], facing: [1, 0, 0] }, way: [0, 0, -1] });
  };
  for (const [thick, degrees] of [[1, 45], [1.7, 20], [2.2, 35]]) assert.match(ramp(thick, degrees).cant ?? "a figure", new RegExp(`pulled hardest where it's only about ${thick} mm thick`), `a ${thick} mm skin at ${degrees} degrees isn't given a figure`);
  assert.equal(ramp(3, 20).cant, undefined, "and one thick enough is");
  assert.ok(screws.snapLimits.spread <= 1.6);
  assert.equal(faces.guessOf(faces.facesOf(breaking.skinOf(Manifold.sphere(20, 64)))), null, "a ball has no face to start from");
});

test("a face is what a finger means by it: a whole side, a whole hole, never half of one", () => {
  const lump = Manifold.cube([40, 20, 6]).subtract(Manifold.cylinder(10, 2.25, 2.25, 48).translate([10, 10, -2]));
  const all = faces.facesOf(breaking.skinOf(lump));
  const holes = all.faces.filter((/** @type {any} */ face) => face.kind === "hole");
  assert.equal(holes.length, 1);
  near(holes[0].area, Math.PI * 4.5 * 6, 0.01, "the whole wall of the hole");
  near(holes[0].across, 4.5, 0.02, "how wide it is");
  assert.equal(all.faces.length, 7);
  const top = faces.faceAt(all, { at: [30, 5, 6], facing: [0, 0, 1] });
  assert.equal(faces.faceWords(all, top, [0, 0, 1]), "the top, 20 by 40 mm");
  assert.equal(faces.faceAt(all, { at: [30, 5, 6], facing: [0, 0.8, 0.6] }), null, "nothing there faces that way");
  const inHole = faces.faceAt(all, { at: [12.2, 10, 3], facing: [-1, 0, 0] });
  assert.equal(faces.faceWords(all, inHole, [0, 0, 0]), "the 4.5 mm hole");
  const eased = new CrossSection([[0, 0], [30, 0], [30, 5], [5, 5], [5, 45], [0, 45]]).offset(-2, "Round", 2, 24).offset(4, "Round", 2, 24).offset(-2, "Round", 2, 24).extrude(15);
  const kinds = faces.facesOf(breaking.skinOf(eased)).faces.map((/** @type {any} */ face) => face.kind);
  assert.ok(kinds.includes("round") && !kinds.includes("hole"), "a rounded inside corner isn't a hole to hang it by");
  assert.deepEqual(faces.guessOf(all).held.length, 1, "a screw hole is the first guess at what holds it");
  assert.equal(faces.faceWords(all, faces.faceAt(all, faces.guessOf(all).held[0]), [0, 0, 0]), "the 4.5 mm hole");
});

test("the answer: fine with room to spare, can't tell when it's close, a problem once it could go", () => {
  const found = { part: "it", low: 6, high: 14, where: "in the inside corner, 6 mm from where it's held", droop: 0.1, long: 50, stress: 2, spread: 1.1, box: { min: [0, 0, 0], max: [1, 1, 1] } };
  assert.deepEqual([1, 3, 3.1, 5.9, 6, 13, 14, 25].map((kg) => words.verdictOf(found, kg).answer), ["fine", "fine", "unknown", "unknown", "problem", "problem", "problem", "problem"]);
  assert.match(words.verdictOf(found, 10).say, /6 to 14 kg to break it, so 10 kg is too close\. It'd go in the inside corner/);
  const floppy = { ...found, droop: 3 };
  assert.deepEqual([1, 1.6, 2, 8, 9, 25].map((kg) => words.verdictOf(floppy, kg).answer), ["fine", "fine", "unknown", "unknown", "problem", "problem"], "past a tenth of its length the sum isn't right any more");
  for (const kg of [1, 1.6, 2, 9, 25]) assert.doesNotMatch(words.verdictOf(floppy, kg).say, /to break it|14/, `${kg} kg: no breaking figure for a part that folds up first`);
  assert.match(words.verdictOf(floppy, 9).say, /bend right over/);
  assert.equal(words.verdictOf({ ...found, droop: 0.9 }, 2).answer, "fine");
  assert.equal(words.verdictOf({ ...found, droop: 0.9 }, 4).answer, "unknown");
  assert.deepEqual([[0.3, 0.8], [6.04, 14.2], [9.96, 31], [30, 80], [60, 90], [2, 2.02]].map(([low, high]) => words.rangeWords(low, high)), ["300 g to 800 g", "6 to 14 kg", "10 to 31 kg", "30 kg or more", "over 50 kg", "about 2 kg"]);
  assert.deepEqual([0.2, 1, 2, 10].map(words.likeWords), ["about a phone", "about a bag of sugar", "about a 2 litre bottle of water", "about a packed rucksack"]);
  assert.equal(words.slowWords(found, 2), null);
  assert.match(words.slowWords(found, 5), /slowly give.*10 MPa/);
  assert.ok(Math.max(...words.loads) <= 25, "nothing near a person's weight is offered");
});

test("it's one check in the list, in words the hub will take, and it always says what it's not for", () => {
  const explain = source("../api/src/modules/forge/explain.ts");
  const pattern = new RegExp(/const sayPattern = \/(.+)\/u;/.exec(explain)?.[1] ?? "never", "u");
  const idPattern = new RegExp(/const checkId = \/(.+)\/;/.exec(explain)?.[1] ?? "never");
  assert.match(explain, /const groups: readonly string\[\] = \[[^\]]*"snap"/);
  const { one, free } = made(hookShape);
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
  const found = snap(one);
  for (const name of ["Hook", "A name as long as a part can have, 40 on", "Caf\u00e9 hook"]) for (const kg of [0.2, 2, 12, 25]) for (const got of [found, { ...found, by: "fold", low: 1.2, high: 1.9, where: "" }, { cant: "Two goes at the sum, one coarse and one fine, didn't agree, so there's something in this shape too small for it to see." }]) {
    const [check, ...others] = words.snapCheck(name, marks, got, kg);
    assert.deepEqual([others.length, check.group, check.parts], [0, "snap", ["it"]]);
    assert.match(check.say, pattern);
    assert.match(check.id, idPattern);
    assert.match(check.say, /\. Rough, and not for holding a person up\.$/, "a long one is cut at the end of a sentence, never in the middle of a word");
  }
  assert.deepEqual(words.snapCheck("Hook", marks, null, 2), []);
  assert.match(words.neverWords, /holds a person up/);
  assert.match(words.neverWords, /could hurt someone/);
  const dock = source("./src/forge/ui/break-panel.tsx");
  assert.match(dock, /\{picking === null \? <p class="fg-snap-never">\{neverWords\}<\/p> : null\}/, "the warning is on the check itself, above the answer");
  assert.ok(dock.indexOf("fg-snap-never") < dock.indexOf("fg-verdict"));
  free();
});

test("the change it suggests was tried with the same sum, and one that closes up a hole isn't offered", () => {
  const { one, design, free } = made(hookShape);
  const before = snap(one);
  const changes = stronger.changesFor(design, design.parts[0], 2);
  assert.deepEqual(changes.map((/** @type {any} */ change) => change.id), ["walls", "-h", "-fat", "-round"]);
  const list = changes.map((/** @type {any} */ change) => {
    const next = change.ops.length === 0 ? { design } : model.applyOps(design, change.ops);
    assert.equal(next.problem, undefined, change.words);
    const built = engine.build(next.design);
    const after = snap(built.parts[0], { walls: change.walls, quick: true });
    built.free();
    assert.equal(after.cant, undefined);
    return stronger.tried(change, before, after);
  });
  for (const each of list) assert.ok(each.gain > 0.8, `${each.words}: ${each.gain}`);
  const fat = list.find((/** @type {any} */ each) => each.id === "-fat");
  assert.ok(fat.gain > 1.25 && fat.gain < 2.1, `arms of 7 mm for 5: ${fat.gain}`);
  const [first] = stronger.ranked(list);
  const next = first.ops.length === 0 ? { design } : model.applyOps(design, first.ops);
  const built = engine.build(next.design);
  const best = stronger.proved(first, before, snap(built.parts[0], { walls: first.walls }));
  built.free();
  assert.ok(best.gain >= stronger.leastGain, "it holds up on the finer sum too");
  assert.equal(stronger.proved(first, before, { ...before, loops: before.loops + 1 }).gain, 0);
  assert.match(stronger.gainWords(best), /it'd take about \d(\.\d)? times as much before it breaks, for (\d+% more|about the same) plastic\.$/);
  assert.deepEqual(stronger.ranked(list.map((/** @type {any} */ each) => ({ ...each, gain: 1.1 }))), [], "a small gain isn't worth saying");
  assert.equal(stronger.tried(changes[0], { rough: 1, used: 1, loops: 1 }, { low: 3, used: 1, loops: 0 }).gain, 0, "a hole that no longer goes through");
  assert.deepEqual(stronger.fatter([[0, 0], [10, 0], [10, 4], [0, 4]], 1), [[-1, -1], [11, -1], [11, 5], [-1, 5]]);
  assert.deepEqual(stronger.fatter([[0, 4], [10, 4], [10, 0], [0, 0]], 1), [[-1, 5], [11, 5], [11, -1], [-1, -1]], "either way round");
  free();
});

test("a named size is changed by its name, and a sum of sizes is left alone", () => {
  const read = model.readDesign({ ...model.emptyDesign(), sizes: [{ name: "wall", value: 3 }], parts: [part("it", { kind: "box", size: ["wall", 20, "wall*2"] })] });
  const changes = stronger.changesFor(read.design, read.design.parts[0], 6);
  assert.deepEqual(changes.map((/** @type {any} */ change) => [change.words, change.ops[0]]), [["Make wall 4 mm instead of 3", { op: "size", name: "wall", value: 4 }], ["Make it 25 mm deep instead of 20", { op: "set", id: "it", path: [], key: "size.1", value: 25 }]]);
});

test("the way it's pushed: into the face, away, or sideways, and sideways goes round all four", () => {
  const push = { at: [0, 0, 0], facing: [0, 0, 1] };
  assert.deepEqual([[0, 0, -1], [0, 0, 1], [1, 0, 0], null].map((way) => panel.wayKind({ held: [], push, way, spot: false })), ["in", "out", "side", "in"]);
  const seen = new Set();
  let way = null;
  for (let turn = 0; turn < 4; turn += 1) {
    way = panel.sideways(push.facing, way);
    assert.equal(panel.wayKind({ held: [], push, way, spot: false }), "side");
    seen.add(way.map(Math.round).join());
  }
  assert.equal(seen.size, 4);
  const yaw = panel.yawFor({ held: [{ at: [0, 0, 0], facing: [-1, 0, 0] }], push: { at: [90, 0, 2], facing: [0, 0, 1] }, way: [0, 0, -1], spot: false }, pose.identity);
  assert.ok(Math.abs(Math.sin((yaw * Math.PI) / 180)) > 0.8, `a shelf is looked at from its side, where the bend shows, not end on: ${yaw}`);
});

test("the little pictures draw the layers level whichever way up the part is", () => {
  const { one, free } = made(hookShape);
  const got = snap(one);
  for (const way of got.ways) {
    const facets = picture.facetsOf(got.plain, way.pose);
    const lines = facets.flatMap((/** @type {any} */ facet) => facet.lines);
    assert.ok(facets.length > 20 && lines.length > 20, way.id);
    for (let at = 1; at < facets.length; at += 1) assert.ok(facets[at].far >= facets[at - 1].far, "far ones first");
  }
  free();
});

test("every figure the sum leans on names a page somebody opened", () => {
  const { plastic, sources } = screws;
  assert.deepEqual([plastic.along, plastic.across], [{ pull: 39, most: 59, bend: 76 }, { pull: 17, most: 35, bend: 68 }]);
  for (const id of ["pla", "bond", "infill", "corner", "creep"]) assert.match(sources[id].url, /^https:\/\//, id);
  assert.ok(plastic.home <= 0.8, "a print at home is never taken to be as good as a test piece");
  assert.ok(plastic.across.pull < plastic.along.pull && plastic.across.bend < plastic.along.bend, "layers pull apart before plastic tears");
});

test("the range is widened by just as much as the coarse go and the fine one differ", () => {
  const { one, free } = made(hookShape);
  const got = snap(one);
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
  const about = { held: marks.held.map((/** @type {any} */ patch) => patch.pick), push: marks.push.pick, way: marks.way, spot: marks.spot };
  const [coarse, fine] = [screws.snapLimits.quick, screws.snapLimits.cells].map((cells) => {
    const each = sum(one, about, { cells, walls: 2 });
    return breaking.closest(each, 2, breaking.bendsOf(each));
  });
  const apart = Math.max(coarse.low / fine.low, fine.low / coarse.low);
  assert.ok(apart > 1.1, `this hook is one they differ on: ${apart}`);
  near(got.spread, apart, 0.001, "how far apart they came out");
  near(got.low, fine.low / apart, 0.001, "the low end");
  near(got.high, fine.high * apart, 0.001, "the high end");
  free();
});

test("a part with too much detail, or a thin frame right across the bed, can't be told, and says why", () => {
  const { one, free } = made(hookShape);
  const { detail, grid } = screws.snapLimits;
  assert.match(snap({ ...one, triangles: detail + 1 }).cant, /more than 40,000 little flat faces.*too much for a phone/);
  assert.equal(snap({ ...one, triangles: detail }, { quick: true }).cant, undefined);
  assert.ok(detail <= 40000 && grid <= 4e6, "both were measured: about 250 MB on top at most");
  const [big, thick] = [250, 1.6];
  const far = (big - thick) / 2;
  const bars = [[-far, -far], [-far, far], [far, -far], [far, far]].flatMap(([a, b]) => [Manifold.cube([big, thick, thick], true).translate([0, a, b]), Manifold.cube([thick, big, thick], true).translate([a, 0, b]), Manifold.cube([thick, thick, big], true).translate([a, b, 0])]);
  const frame = madeOf(Manifold.union(bars));
  assert.match(snap(frame, { held: [{ at: [0, -far, -big / 2], facing: [0, 0, -1] }], push: { at: [0, far, big / 2], facing: [0, 0, 1] }, way: [0, 0, -1] }).cant, /thin shape spread over a lot of space/);
  free();
});

test("what's said on the check never has a long tail of decimals, at any load", () => {
  const found = { part: "it", by: "plastic", low: 6, high: 14, where: "on the top, 6 mm from where it's held", stress: 2, spread: 1.1 };
  assert.equal(words.moveWords({ ...found, droop: 0.375, long: 100 }, 10), "It bends about 3.8 mm there, drawn 3 times bigger.");
  assert.equal(words.moveWords({ ...found, droop: 0.375, long: 100 }, 25), "It bends about 9.4 mm there, drawn 3 times bigger.");
  assert.equal(words.moveWords({ ...found, droop: 0.15, long: 100, low: 1, high: 2 }, 25), "It bends about 3.8 mm there, drawn 9.3 times bigger.");
  let odd = 0;
  for (const droop of [0.0007, 0.013, 0.09, 0.15, 0.31, 0.77, 2.9]) for (const long of [37, 100, 163]) for (const low of [0.7, 1, 6]) for (const by of ["plastic", "fold"]) for (const kg of words.loads) {
    const each = { ...found, by, droop, long, low, high: low * 2.3 };
    if (!Number.isInteger(words.drawnBy(each, kg))) odd += 1;
    for (const said of [words.moveWords(each, kg), words.verdictOf(each, kg).head, words.verdictOf(each, kg).say]) assert.doesNotMatch(said, /\d\.\d\d|NaN|Infinity|undefined/, said);
  }
  assert.ok(odd > 100, "plenty of them needed rounding");
  const dock = source("./src/forge/ui/break-panel.tsx");
  assert.match(dock, /\{moveWords\(seen, kg\)\}/);
  assert.equal(dock.match(/drawnBy\(/g)?.length, 1, "how much bigger is only ever said through moveWords");
});

test("letting go of a face drops that one and keeps one added while the worker was busy", () => {
  /** @param {number} x @returns {any} */
  const pickAt = (x) => ({ at: [x, 5, 0], facing: [0, 0, -1] });
  /** @param {number} x @returns {any} */
  const face = (x) => ({ words: "", pick: pickAt(x), tris: new Float32Array([x - 5, 0, 0, x - 5, 10, 0, x + 5, 10, 0, x - 5, 0, 0, x + 5, 10, 0, x + 5, 0, 0]) });
  const [first, second, fresh] = [pickAt(0), pickAt(20), pickAt(40)];
  const marks = { held: [face(0), face(20)] };
  const elsewhere = { at: [3, 8, 0], facing: [0, 0, -1] };
  assert.deepEqual(panel.heldAfter([first, second, fresh], marks, elsewhere), [second, fresh], "tapped somewhere else on the first face");
  assert.deepEqual(panel.heldAfter([first, elsewhere, fresh], marks, pickAt(0)), [fresh], "both taps on that face go");
  assert.deepEqual(panel.heldAfter([first, second], marks, fresh), [first, second, fresh]);
  assert.deepEqual(panel.heldAfter([second], marks, first), [second, first], "one let go of a moment ago can be held again");
  assert.deepEqual(panel.heldAfter([first, fresh], null, fresh), [first], "with nothing back from the worker yet");
  assert.equal(panel.heldAfter([0, 20, 40, 60, 80, 100].map(pickAt), null, pickAt(120)).length, 6);
});

test("the bent part stands in for the real one, moved and coloured by the load, and goes when it's over", () => {
  /** @type {any} */
  let world = null;
  const renderer = { setPixelRatio() {}, setClearColor() {}, setSize() {}, dispose() {}, forceContextLoss() {}, render: (/** @type {any} */ scene) => (world = scene) };
  const view = view3d.createView3d(/** @type {any} */ ({}), () => renderer);
  const shape = { positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), indices: new Uint32Array([0, 1, 2]) };
  const meshes = () => {
    view.render();
    /** @type {any[]} */
    const all = [];
    world.traverse((/** @type {any} */ one) => one.isMesh && all.push(one));
    return all;
  };
  view.setCam({ yaw: 0, pitch: 30, dist: 200, target: [0, 0, 0] });
  const before = new Set(meshes());
  view.setParts([{ id: "it", colour: "grey", drawn: { id: "it", ...shape }, pose: pose.identity }, { id: "other", colour: "grey", drawn: { id: "other", ...shape }, pose: pose.identity }]);
  const [mine, other] = meshes().filter((one) => !before.has(one));
  const plain = new Set(meshes());
  const look = { ...shape, moves: new Float32Array([0, 0, 0, 0, 0, -0.1, 0, 0, -0.2]), near: new Float32Array([0, 0.1, 0.2]) };
  const held = [new Float32Array([0, 0, 0, 0, 10, 0, 10, 0, 0])];
  const strain = { id: "it", pose: pose.identity, look, kg: 2, drawn: 5, held, push: held[0], at: [0, 10, 0], way: [0, 0, -1], long: 10, inwards: true, yaw: null };
  view.setStrain(strain);
  const [bent] = meshes().filter((one) => !plain.has(one) && one.geometry.getAttribute("color") !== undefined);
  assert.deepEqual([mine.visible, other.visible], [false, true], "only the part being pushed is swapped");
  const heights = () => [2, 5, 8].map((at) => Number(bent.geometry.getAttribute("position").array[at].toFixed(4)));
  assert.deepEqual(heights(), [0, -1, -2], "how far it moves, times the load, times how much bigger it's drawn");
  const colours = () => {
    const want = new Float32Array(3);
    words.heatOf(0.2 * strain.kg, want, 0);
    return [want, bent.geometry.getAttribute("color").array.slice(6, 9)];
  };
  assert.deepEqual(...colours());
  const added = meshes().filter((one) => !plain.has(one)).length;
  assert.equal(added, 3, "the bent part, where it's held, and the arrow");
  strain.kg = 5;
  view.setStrain({ ...strain });
  assert.deepEqual(heights(), [0, -2.5, -5], "more load, more bend, from the same sum");
  assert.deepEqual(...colours());
  assert.equal(meshes().filter((one) => !plain.has(one)).length, added, "nothing is left behind");
  view.setStrain({ ...strain, look: null });
  assert.equal(mine.visible, true, "while it's being worked out the real part shows");
  view.setStrain(null);
  assert.deepEqual([mine.visible, meshes().filter((one) => !plain.has(one)).length], [true, 0]);
  view.dispose();
  const stage = source("./src/forge/ui/stage.tsx");
  assert.match(stage, /view\.current\?\.setStrain\(strain === null \? null : \{ \.\.\.strain, drawn: strain\.drawn \* grown\.current\.by \}\)/);
});

const settleFor = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));

test("closing the check stops everything: no edit sets it off again, and opening it works it out afresh", async () => {
  const world = /** @type {any} */ (globalThis);
  const kept = { window: world.window, document: world.document };
  world.window = globalThis;
  world.document ??= {};
  const page = await bundledText('export { h, render } from "preact"; export { breakPanel, settleMs } from "./src/forge/ui/break-panel.tsx";');
  const { design, one, free } = made(hookShape);
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
  const answered = { part: "it", by: "plastic", folds: 900, low: 6, high: 14, rough: 6, used: 1, loops: 0, spread: 1, where: "on the top, 1 mm from where it's held", droop: 0.1, long: 50, stress: 2, box: { min: [0, 0, 0], max: [1, 1, 1] }, ways: [], look: null, plain: null, walls: 2 };
  /** @type {{ kind: string, ask: any, stop: AbortSignal, answer: () => void }[]} */
  const asked = [];
  const about = (/** @type {string} */ kind, /** @type {any} */ reply) => (/** @type {any} */ _design, /** @type {any} */ ask, /** @type {AbortSignal} */ stop) => new Promise((done) => asked.push({ kind, ask, stop, answer: () => done(reply) }));
  const forge = { mark: about("mark", { kind: "marked", marks }), snap: about("snap", { kind: "snapped", found: answered, ms: 1 }) };
  const context = { design, forge, boxes: {}, built: null, tried: /** @type {any[]} */ ([]), state: { opened: 0, tool: null, selected: null }, edit() {} };
  /** @type {any} */
  let mine = null;
  const Probe = () => {
    context.tried = [];
    mine = page.breakPanel.use(context);
    return null;
  };
  const root = /** @type {any} */ ({ childNodes: [], firstChild: null, ownerDocument: world.document, insertBefore() {}, appendChild() {}, removeChild() {} });
  const draw = () => page.render(page.h(Probe, { at: Math.random() }), root);
  const quiet = async () => {
    draw();
    await settleFor(page.settleMs + 180);
  };
  const last = () => /** @type {(typeof asked)[number]} */ (asked.at(-1));
  const openUpToTheSum = async () => {
    const from = asked.length;
    mine.open("it");
    for (let turn = 0; turn < 20 && (asked.length === from || last().kind !== "snap"); turn += 1) {
      if (asked.length > from) last().answer();
      await quiet();
    }
    assert.equal(last().kind, "snap");
  };
  try {
    await quiet();
    assert.equal(asked.length, 0, "nothing runs until it's opened");
    await openUpToTheSum();
    assert.deepEqual([last().ask.quick, last().stop.aborted, mine.busy], [false, false, true]);
    mine.close();
    await quiet();
    assert.deepEqual([last().stop.aborted, mine.part, mine.busy], [true, null, false], "what was running is dropped");
    const count = asked.length;
    last().answer();
    for (const at of [[1, 0, 0], [2, 0, 0], [3, 0, 0]]) {
      context.design = { ...design, parts: [{ ...design.parts[0], at }] };
      await quiet();
    }
    assert.equal(asked.length, count, "edits with it closed ask for nothing");
    await openUpToTheSum();
    last().answer();
    await quiet();
    assert.deepEqual([mine.found, last().ask.quick, last().ask.stout, context.tried.length], [answered, true, true, 1], "an answer, and it's gone on to the changes, which skip the folding");
    const trying = last();
    mine.close();
    await quiet();
    assert.ok(trying.stop.aborted && context.tried.length === 1, "the changes stop too, and the answer stays in the list");
    context.design = design;
    await quiet();
    assert.deepEqual([mine.found, context.tried.length], [null, 0], "until the part changes, when it's no longer true");
    const before = asked.length;
    mine.open("it");
    await quiet();
    assert.ok(asked.length > before && !last().stop.aborted, "opening it again starts afresh");
  } finally {
    page.render(null, root);
    Object.assign(world, kept);
    free();
  }
});

test("a sum that's been dropped stops at its next step in the worker, one that never started doesn't start, and what's behind them goes ahead", async () => {
  const world = /** @type {any} */ (globalThis);
  const kept = { self: world.self, cuts: world.cuts };
  const home = mkdtempSync(join(tmpdir(), "forge-worker-"));
  copyFileSync(new URL("./node_modules/manifold-3d/manifold.js", import.meta.url), join(home, "real.js"));
  copyFileSync(new URL("./node_modules/manifold-3d/manifold.wasm", import.meta.url), join(home, "forge-manifold.wasm"));
  writeFileSync(join(home, "package.json"), '{ "type": "module" }');
  writeFileSync(join(home, "forge-manifold.js"), 'import real from "./real.js"; export default async () => { const wasm = await real({ locateFile: () => new URL("forge-manifold.wasm", import.meta.url).pathname }); const { setup } = wasm; wasm.setup = () => { setup(); const kind = Object.getPrototypeOf(wasm.Manifold.cube(1)); const { slice } = kind; kind.slice = function (...from) { globalThis.cuts += 1; return slice.apply(this, from); }; }; return wasm; };');
  world.cuts = 0;
  /** @type {any[]} */
  const posted = [];
  /** @type {any} */
  const near = { onmessage: null, onerror: null, terminate() {}, postMessage: (/** @type {any} */ message) => void setTimeout(() => world.self.onmessage({ data: structuredClone(message) }), 0) };
  world.self = { onmessage: null, location: { href: pathToFileURL(join(home, "forge-worker.js")).href }, postMessage: (/** @type {any} */ message) => void (posted.push(message), setTimeout(() => near.onmessage({ data: message }), 0)) };
  try {
    await bundled("./src/forge-worker.tsx");
    const forge = client.createForge(() => near);
    const { design, one, free } = made(hookShape);
    const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false });
    free();
    const ask = { part: "it", held: [marks.held[0].pick], push: marks.push.pick, way: marks.way, spot: false, walls: 2, quick: false };
    const whole = await forge.snap(design, ask);
    const all = world.cuts;
    assert.ok(whole.kind === "snapped" && whole.found.low > 0 && all > 20, `${all} cuts`);
    world.cuts = 0;
    posted.length = 0;
    const [running, queued] = [new AbortController(), new AbortController()];
    const first = forge.snap(design, ask, running.signal);
    const second = forge.snap(design, ask, queued.signal);
    const build = forge.build(design);
    queued.abort();
    while (world.cuts === 0) await settleFor(0);
    running.abort();
    assert.deepEqual([(await first).kind, (await second).kind], ["failed", "failed"], "nobody is left waiting for them");
    assert.equal((await build).kind, "built");
    assert.deepEqual(posted.map((one) => one.body.kind), ["built"]);
    assert.ok(world.cuts > 0 && world.cuts < all * 0.6, `${world.cuts} cuts of the ${all} a whole answer takes`);
    const late = new AbortController();
    late.abort();
    assert.equal((await forge.snap(design, ask, late.signal)).kind, "failed", "dropped before it was asked");
    assert.equal(posted.length, 1);
  } finally {
    Object.assign(world, kept);
    rmSync(home, { recursive: true, force: true });
  }
});
