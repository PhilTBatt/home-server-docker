// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { breaking, bricks, CrossSection, engine, hookShape, made, madeOf, Manifold, model, near, newton, pose, pulls, screws, snap, snapHook, solid, stronger, sum, words, young } from "./forge-snap-rig.js";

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
  const got = snapHook(one);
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
