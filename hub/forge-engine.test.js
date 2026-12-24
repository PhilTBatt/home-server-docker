// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bundled, manifold, part } from "./forge-rig.js";

const model = await bundled("./src/forge/model.ts");
const { createEngine, keyOf, mostTriangles } = await bundled("./src/forge/engine.ts");
const outlines = await bundled("./src/forge/outlines.ts");
const engine = createEngine(await manifold());

/**
 * @param {any[]} parts
 * @param {any} [more]
 */
function design(parts, more = {}) {
  const read = model.readDesign({ ...model.emptyDesign(), parts, ...more });
  assert.equal(read.problem, undefined);
  return read.design;
}

/** @param {number} a @param {number} b @param {number} within */
const close = (a, b, within) => assert.ok(Math.abs(a - b) <= within, `${a} is not within ${within} of ${b}`);

test("each solid comes out the size it was asked for, sitting on its own underside's middle", () => {
  const built = engine.build(design([
    part("box", { kind: "box", size: [40, 30, 20] }),
    part("cyl", { kind: "cylinder", r: 10, h: 20 }),
    part("ball", { kind: "sphere", r: 8 }),
    part("cone", { kind: "cone", r: 10, top: 0, h: 15 }),
    part("wedge", { kind: "wedge", size: [20, 10, 15] }),
    part("hook", { kind: "extrude", h: 12, outline: [[0, 0], [30, 0], [30, 20], [24, 20], [24, 6], [0, 6]] }),
    part("word", { kind: "text", text: "A1", size: 14, h: 2 }),
  ]));
  assert.deepEqual(built.problems, []);
  /** @type {Record<string, any>} */
  const by = Object.fromEntries(built.parts.map((/** @type {any} */ one) => [one.id, one]));
  close(by.box.volume, 24000, 0.5);
  assert.deepEqual([by.box.min, by.box.max], [[-20, -15, 0], [20, 15, 20]]);
  close(by.cyl.volume, Math.PI * 100 * 20, 30);
  close(by.ball.volume, (4 / 3) * Math.PI * 512, 120);
  assert.deepEqual([by.ball.min[2], Math.round(by.ball.max[2])], [0, 16]);
  close(by.cone.volume, (Math.PI * 100 * 15) / 3, 30);
  close(by.wedge.volume, 1500, 0.5);
  assert.deepEqual([by.wedge.min, by.wedge.max], [[-10, -5, 0], [10, 5, 15]]);
  close(by.hook.volume, (30 * 6 + 6 * 14) * 12, 0.5);
  assert.ok(by.word.volume > 100 && by.word.max[2] === 2);
  built.free();
});

test("cutting takes away, joining adds once, a row and a ring repeat, and named sizes are worked out", () => {
  const built = engine.build(design([
    part("case", { kind: "cut", of: [{ kind: "box", size: ["w", 40, 25] }, { kind: "box", size: ["w-2*wall", "40-2*wall", 25], at: [0, 0, "wall"] }] }),
    part("both", { kind: "join", of: [{ kind: "box", size: [10, 10, 10] }, { kind: "box", size: [10, 10, 10], at: [5, 0, 0] }] }),
    part("row", { kind: "repeat", count: 4, step: [12, 0, 0], of: { kind: "box", size: [10, 10, 10] } }),
    part("ring", { kind: "ring", count: 6, around: "z", of: { kind: "box", size: [4, 4, 4], at: [20, 0, 0] } }),
    part("meet", { kind: "meet", of: [{ kind: "box", size: [10, 10, 10] }, { kind: "box", size: [10, 10, 10], at: [5, 0, 0] }] }),
  ], { sizes: [{ name: "w", value: 60 }, { name: "wall", value: 2 }] }));
  /** @type {Record<string, any>} */
  const by = Object.fromEntries(built.parts.map((/** @type {any} */ one) => [one.id, one]));
  close(by.case.volume, 60 * 40 * 25 - 56 * 36 * 23, 0.5);
  close(by.both.volume, 1500, 0.5);
  close(by.row.volume, 4000, 0.5);
  assert.deepEqual([by.row.min[0], by.row.max[0]], [-5, 41]);
  close(by.ring.volume, 6 * 64, 0.5);
  close(by.ring.max[0], 22, 0.01);
  close(by.meet.volume, 500, 0.5);
  built.free();
});

test("rounding a box, a cylinder and an outline takes a little off the corners and keeps the size", () => {
  const sharp = engine.build(design([part("box", { kind: "box", size: [40, 30, 20] }), part("cyl", { kind: "cylinder", r: 10, h: 20 }), part("out", { kind: "extrude", h: 5, outline: [[0, 0], [20, 0], [20, 20], [0, 20]] })]));
  const round = engine.build(design([part("box", { kind: "box", size: [40, 30, 20], round: 3 }), part("cyl", { kind: "cylinder", r: 10, h: 20, round: 2 }), part("out", { kind: "extrude", h: 5, round: 4, outline: [[0, 0], [20, 0], [20, 20], [0, 20]] })]));
  for (let at = 0; at < 3; at += 1) {
    assert.ok(round.parts[at].volume < sharp.parts[at].volume - 5 && round.parts[at].volume > sharp.parts[at].volume * 0.9, round.parts[at].id);
    for (let k = 0; k < 3; k += 1) close(round.parts[at].max[k] - round.parts[at].min[k], sharp.parts[at].max[k] - sharp.parts[at].min[k], 0.05);
  }
  close(round.parts[2].volume, (400 - (16 - Math.PI * 4) * 4) * 5, 6);
  sharp.free();
  round.free();
});

test("a gear's teeth reach its tip circle, a ring gear's teeth point in, and the rack, ratchet and cam are the sizes asked for", () => {
  const built = engine.build(design([
    part("gear", { kind: "gear", teeth: 20, module: 2, h: 8, bore: 3 }),
    part("ring", { kind: "gear", teeth: 40, module: 2, h: 8, bore: 0, inside: true }),
    part("rack", { kind: "rack", teeth: 10, module: 2, h: 8, back: 4 }),
    part("ratchet", { kind: "ratchet", teeth: 12, r: 20, depth: 4, h: 6, bore: 3 }),
    part("cam", { kind: "cam", r: 12, lift: 8, h: 6, bore: 3 }),
  ]));
  assert.deepEqual(built.problems, []);
  /** @type {Record<string, any>} */
  const by = Object.fromEntries(built.parts.map((/** @type {any} */ one) => [one.id, one]));
  close(by.gear.max[0], 22, 0.02);
  close(by.gear.volume, Math.PI * 20 * 20 * 8, 900);
  assert.ok(by.ring.max[0] > 42.5 + 5, "the ring has a rim outside its teeth");
  close(by.rack.max[0] - by.rack.min[0], 10 * Math.PI * 2, 0.01);
  close(by.rack.max[1], 2, 0.001);
  close(by.rack.min[1], -2.5 - 4, 0.001);
  close(by.ratchet.max[0], 20, 0.01);
  close(by.cam.max[0], 12, 0.01);
  close(by.cam.min[0], -20, 0.05);
  close(outlines.pitchRadius(20, 2), 20, 1e-9);
  built.free();
});

test("two gears at the right spacing don't touch through a whole turn, and overlap when pushed 1.5 mm too close", async () => {
  const wasm = await manifold();
  const pose = await bundled("./src/forge/pose.ts");
  const built = engine.build(design([part("a", { kind: "gear", teeth: 20, module: 2, h: 8, bore: 3 }), part("b", { kind: "gear", teeth: 40, module: 2, h: 8, bore: 3 })]));
  const [a, b] = built.parts;
  /** @param {number} spacing */
  const worst = (spacing) => {
    let most = 0;
    for (let step = 0; step < 36; step += 1) {
      const angle = step * 1;
      const turnedA = a.local.transform(pose.rotation("z", angle));
      const turnedB = b.local.transform(pose.multiply(pose.translation([spacing, 0, 0]), pose.rotation("z", 180 + 180 / 40 - angle / 2)));
      const both = turnedA.intersect(turnedB);
      most = Math.max(most, both.volume());
      for (const one of [turnedA, turnedB, both]) one.delete();
    }
    return most;
  };
  assert.ok(worst(60) < 0.01, `overlap at the right spacing: ${worst(60)}`);
  assert.ok(worst(58.5) > 1, "pushed together, the teeth overlap");
  assert.ok(wasm !== null);
  built.free();
});

test("what's drawn has a normal for every corner, and a part that hasn't changed is kept from one build to the next", () => {
  const first = design([part("box", { kind: "box", size: [40, 30, 20] }), part("cyl", { kind: "cylinder", r: 10, h: 20 })]);
  const built = engine.build(first);
  const drawn = engine.draw(built.parts[1]);
  assert.equal(drawn.positions.length, drawn.normals.length);
  assert.equal(drawn.indices.length % 3, 0);
  for (let at = 0; at < drawn.normals.length; at += 3) close(Math.hypot(drawn.normals[at], drawn.normals[at + 1], drawn.normals[at + 2]), 1, 0.01);
  const moved = model.applyOps(first, [{ op: "move", id: "box", at: [50, 0, 0] }, { op: "set", id: "cyl", path: [], key: "h", value: 30 }]).design;
  assert.equal(keyOf(moved, moved.parts[0]), keyOf(first, first.parts[0]));
  assert.notEqual(keyOf(moved, moved.parts[1]), keyOf(first, first.parts[1]));
  const boxBefore = built.parts[0].local;
  const again = engine.build(moved, built);
  assert.equal(again.parts[0].local, boxBefore, "the moved box is the same solid, only placed elsewhere");
  assert.deepEqual([again.parts[0].min[0], again.parts[0].max[0]], [30, 70]);
  close(again.parts[1].volume, Math.PI * 100 * 30, 45);
  again.free();
});

test("a part that comes out as nothing, or takes the design past the triangle limit, is named and left out without stopping the rest", () => {
  const built = engine.build(design([part("gone", { kind: "cut", of: [{ kind: "box", size: [10, 10, 10] }, { kind: "box", size: [20, 20, 30], at: [0, 0, -5] }] }), part("ok", { kind: "box", size: [10, 10, 10] })]));
  assert.deepEqual(built.problems, [{ id: "gone", problem: "Example gone came out as nothing: what's cut away is all of it." }]);
  assert.deepEqual(built.parts.map((/** @type {any} */ one) => one.id), ["ok"]);
  built.free();
  assert.ok(mostTriangles >= 100000);
  const heavy = engine.build(design(Array.from({ length: 30 }, (_one, at) => part(`g${at}`, { kind: "repeat", count: 12, step: [0, 0, 9], of: { kind: "gear", teeth: 120, module: 1, h: 8, bore: 2, at: [0, 0, 0] } }))));
  assert.ok(heavy.problems.length > 0 && /triangles/.test(heavy.problems[0].problem));
  heavy.free();
});
