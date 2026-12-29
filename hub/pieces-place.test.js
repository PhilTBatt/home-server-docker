// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;

/** @returns {Promise<any>} */
async function bundled() {
  const contents = ["pieces/place", "pieces/show", "pieces/pictures", "pieces/for-bench", "model/crease", "model/pieces3d", "model/viewer3d"].map((name) => `export * from "./src/${name}.js";`).join("\n");
  const built = await build({ stdin: { contents, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const lib = await bundled();

/** @typedef {[number, number, number]} Vec */

/**
 * @param {string} id
 * @param {Vec} size
 * @param {Vec} [at]
 * @param {number} [yaw]
 */
function piece(id, size, at = [0, 0, 0], yaw = 0) {
  const max = /** @type {Vec} */ (at.map((one, axis) => one + size[axis]));
  return { id, name: `piece ${id}`, min: at, max, size, yaw, middle: /** @type {Vec} */ (at.map((one, axis) => one + size[axis] / 2)) };
}

/** @param {Record<string, unknown>} [more] */
const step = (more = {}) => ({ pieces: ["p1"], on: null, where: "start", way: "as-printed", stop: "piece", ...more });
const pieces = [piece("p1", [60, 40, 25]), piece("p2", [60, 40, 3], [70, 0, 0]), piece("p3", [56, 3, 3], [0, 50, 0], 30)];
const scene = { places: "rough", pieces, steps: [step(), step({ pieces: ["p2"], on: "p1", where: "above" }), step({ pieces: ["p3"], on: "p1", where: "back", way: "on-its-side" })] };

/** @param {any} poses @param {string} id */
const poseOf = (poses, id) => poses.poses.find((/** @type {any} */ one) => one.id === id);
/** @param {any} pose @param {Vec} half */
const boxOf = (pose, half) => ({ min: pose.at.map((/** @type {number} */ one, /** @type {number} */ axis) => one - half[axis]), max: pose.at.map((/** @type {number} */ one, /** @type {number} */ axis) => one + half[axis]) });

test("the scene from the hub is taken only as it should be", () => {
  assert.deepEqual(lib.readScene(structuredClone(scene)), scene);
  for (const bad of [null, {}, { ...scene, places: "sure" }, { ...scene, pieces: [] }, { ...scene, pieces: [{ ...pieces[0], id: "x" }] }, { ...scene, pieces: [{ ...pieces[0], min: [0, 0] }] }, { ...scene, pieces: [{ ...pieces[0], middle: [0, 0, NaN] }] }, { ...scene, steps: [step({ pieces: ["p9"] })] }, { ...scene, steps: [step({ on: "p9" })] }, { ...scene, steps: [step({ where: "toString" })] }, { ...scene, steps: [step({ way: "sideways" })] }, { ...scene, steps: Array.from({ length: 41 }, () => step()) }]) assert.equal(lib.readScene(bad), null, JSON.stringify(bad)?.slice(0, 90));
});

test("a rough build starts on the ground and each piece sits against the one it goes on: above, below, beside and inside", () => {
  const first = lib.posesAt(scene, 1);
  assert.deepEqual([poseOf(first, "p1").look, poseOf(first, "p1").at, poseOf(first, "p2").look, poseOf(first, "p3").look], ["now", [30, 0, 12.5], "later", "later"]);
  const second = lib.posesAt(scene, 2);
  assert.deepEqual([poseOf(second, "p1").look, poseOf(second, "p2").look, poseOf(second, "p2").at], ["done", "now", [30, 0, 26.5]], "the lid's underside is the box's top");
  assert.ok(poseOf(second, "p2").from[2] > 26.5 && poseOf(second, "p2").from[0] === 30, "it comes straight down");
  const third = lib.posesAt(scene, 3);
  assert.deepEqual(poseOf(third, "p3").at, [30, 21.5, 1.5], "behind the box, on the ground");
  assert.deepEqual(poseOf(third, "p3").tilt, { axis: "x", quarters: 1 });
  /** @param {string} where */
  const at = (where) => poseOf(lib.posesAt({ ...scene, steps: [step(), step({ pieces: ["p2"], on: "p1", where })] }, 2), "p2").at;
  assert.deepEqual([at("below"), at("left"), at("right"), at("front")], [[30, 0, -1.5], [-30, 0, 1.5], [90, 0, 1.5], [30, -40, 1.5]]);
  const inside = lib.posesAt({ ...scene, steps: [step(), step({ pieces: ["p3"], on: "p1", where: "inside" })] }, 2);
  assert.deepEqual([poseOf(inside, "p1").look, poseOf(inside, "p3").at[0], poseOf(inside, "p3").from[2] > 25], ["clear", 30, true], "the box goes see-through and the piece comes in from above it");
});

test("an assembled file's pieces go exactly where the file has them, whatever the steps guess", () => {
  const real = { ...scene, places: "real", pieces: [piece("p1", [60, 40, 25]), piece("p2", [60, 40, 3], [0, 0, 25]), piece("p3", [56, 3, 3], [2, 40, 22], 0)] };
  const third = lib.posesAt(real, 3);
  assert.deepEqual([poseOf(third, "p1").at, poseOf(third, "p2").at, poseOf(third, "p3").at], [[30, 20, 12.5], [30, 20, 26.5], [30, 41.5, 23.5]]);
  assert.deepEqual([poseOf(third, "p3").tilt.quarters, poseOf(third, "p3").yaw], [0, 0], "nothing is turned: it's the right way round already");
  assert.ok(poseOf(third, "p3").from[1] > 41.5, "it slides in from behind");
});

test("several pieces at once are shared out without sitting in each other, and stay on the piece below", () => {
  const four = [piece("p1", [100, 60, 5]), ...["p2", "p3", "p4", "p5"].map((id) => piece(id, [10, 10, 20]))];
  const feet = lib.posesAt({ places: "rough", pieces: four, steps: [step(), step({ pieces: ["p2", "p3", "p4", "p5"], on: "p1", where: "below" })] }, 2);
  const spots = ["p2", "p3", "p4", "p5"].map((id) => poseOf(feet, id).at);
  assert.deepEqual(spots.map((/** @type {Vec} */ one) => one[2]), [-10, -10, -10, -10]);
  assert.deepEqual(spots.map((/** @type {Vec} */ one) => `${one[0]},${one[1]}`).sort(), ["5,-25", "5,25", "95,-25", "95,25"], "one at each corner");
  const sides = [piece("p1", [90, 70, 5]), piece("p2", [60, 8, 40]), piece("p3", [60, 8, 40])];
  const both = lib.posesAt({ places: "rough", pieces: sides, steps: [step(), step({ pieces: ["p2", "p3"], on: "p1", where: "above" })] }, 2);
  assert.ok(Math.abs(poseOf(both, "p2").at[1] - poseOf(both, "p3").at[1]) >= 8, "long ones go side by side, not through each other");
});

/** @param {any} pose @param {any} one @param {string} way */
const spaceOf = (pose, one, way) => boxOf(pose, lib.halfAfter(one.size, lib.tiltOf(way, one.size)));
/** @param {any} a @param {any} b */
const overlap = (a, b) => [0, 1, 2].every((axis) => a.min[axis] < b.max[axis] - 0.02 && a.max[axis] > b.min[axis] + 0.02);

/**
 * @param {any} build
 * @returns {{ inside: string[], moved: string[] }}
 */
function troubleIn(build) {
  const sizes = new Map(build.pieces.map((/** @type {any} */ one) => [one.id, one]));
  /** @type {Map<string, { way: string, holders: string[] }>} */
  const put = new Map();
  /** @type {Map<string, string>} */
  const was = new Map();
  const inside = new Set();
  const moved = new Set();
  build.steps.forEach((/** @type {any} */ now, /** @type {number} */ index) => {
    for (const id of now.pieces) if (!put.has(id)) put.set(id, { way: now.way, holders: [...(put.get(now.on)?.holders ?? []), ...(now.where === "inside" ? [now.on] : [])] });
    const { poses } = lib.posesAt(build, index + 1);
    const there = poses.filter((/** @type {any} */ one) => put.has(one.id));
    for (const one of there) {
      const at = one.at.map((/** @type {number} */ value) => Math.round(value * 100) / 100).join(",");
      if (was.has(one.id) && was.get(one.id) !== at) moved.add(`${one.id} at step ${index + 1}`);
      was.set(one.id, at);
      for (const other of there) {
        if (one.id >= other.id || put.get(one.id)?.holders.includes(other.id) || put.get(other.id)?.holders.includes(one.id)) continue;
        if (overlap(spaceOf(one, sizes.get(one.id), put.get(one.id)?.way ?? ""), spaceOf(other, sizes.get(other.id), put.get(other.id)?.way ?? ""))) inside.add(`${one.id} in ${other.id}`);
      }
    }
  });
  return { inside: /** @type {string[]} */ ([...inside]), moved: /** @type {string[]} */ ([...moved]) };
}

test("two sides pushed onto the same base in two steps stand side by side, and the first never moves", () => {
  const stand = { places: "rough", pieces: [piece("p1", [90, 70, 5]), piece("p2", [60, 8, 40]), piece("p3", [60, 8, 40]), piece("p4", [80, 6, 70])], steps: [step(), step({ pieces: ["p2"], on: "p1", where: "above" }), step({ pieces: ["p3"], on: "p1", where: "above" }), step({ pieces: ["p4"], on: "p1", where: "back" })] };
  assert.deepEqual(troubleIn(stand), { inside: [], moved: [] });
  const last = lib.posesAt(stand, 4);
  assert.deepEqual([poseOf(last, "p2").at, poseOf(last, "p3").at], [[45, -31, 25], [45, 31, 25]], "one along each edge");
});

test("four legs put on one at a time end up one at each corner, as they do all at once", () => {
  const legs = ["p2", "p3", "p4", "p5"];
  const table = { places: "rough", pieces: [piece("p1", [100, 60, 5]), ...legs.map((id) => piece(id, [10, 10, 20]))], steps: [step(), ...legs.map((id) => step({ pieces: [id], on: "p1", where: "below" }))] };
  assert.deepEqual(troubleIn(table), { inside: [], moved: [] });
  const at = legs.map((id) => poseOf(lib.posesAt(table, 5), id).at);
  assert.deepEqual(at.map((/** @type {Vec} */ one) => `${one[0]},${one[1]},${one[2]}`).sort(), ["5,-25,-10", "5,25,-10", "95,-25,-10", "95,25,-10"]);
  assert.deepEqual(at, legs.map((id) => poseOf(lib.posesAt({ ...table, steps: [step(), step({ pieces: legs, on: "p1", where: "below" })] }, 2), id).at));
});

test("what doesn't fit beside the others goes on top of them, and a step about a piece that's on already leaves it be", () => {
  const box = { places: "rough", pieces: [piece("p1", [60, 40, 25]), piece("p2", [60, 40, 3]), piece("p3", [58, 38, 4]), piece("p4", [10, 10, 60])], steps: [step(), step({ pieces: ["p2"], on: "p1", where: "above" }), step({ pieces: ["p3"], on: "p1", where: "above" }), step({ pieces: ["p2"], on: "p1", where: "above" }), step({ pieces: ["p4"], on: "p1", where: "inside" }), step({ pieces: ["p2", "p3"], where: "above" })] };
  assert.deepEqual(troubleIn(box), { inside: [], moved: [] });
  const last = lib.posesAt(box, 6);
  assert.deepEqual([poseOf(last, "p2").at[2], poseOf(last, "p3").at[2], poseOf(last, "p2").look], [26.5, 30, "now"]);
});

test("whatever the steps say, no guessed piece is drawn inside another, and none moves once it's on", () => {
  let seed = 7;
  const roll = (/** @type {number} */ most) => ((seed = (seed * 48271) % 2147483647), seed % most);
  const wheres = ["above", "above", "above", "below", "left", "right", "front", "back", "inside"];
  const ways = ["as-printed", "upside-down", "on-its-side", "stood-up"];
  for (let round = 0; round < 300; round += 1) {
    const count = 2 + roll(12);
    const made = Array.from({ length: count }, (_, index) => {
      const [long, short] = [3 + roll(90), 3 + roll(90)].sort((a, b) => b - a);
      return piece(`p${index + 1}`, [long, short, 2 + roll(80)]);
    });
    /** @type {any[]} */
    const steps = [step({ pieces: ["p1"] })];
    for (let next = 2; next <= count; ) {
      const several = Math.min(count - next + 1, 1 + (roll(3) === 0 ? roll(4) : 0));
      const ids = Array.from({ length: several }, (_, index) => `p${next + index}`);
      const where = wheres[roll(wheres.length)];
      steps.push(step({ pieces: ids, on: where !== "inside" && roll(4) === 0 ? null : `p${1 + roll(Math.min(3, next - 1))}`, where, way: ways[roll(ways.length)] }));
      next += several;
    }
    assert.deepEqual(troubleIn({ places: "rough", pieces: made, steps }), { inside: [], moved: [] }, JSON.stringify(steps));
  }
});

test("a part put together first and then moved goes over in one piece", () => {
  const moved = { places: "rough", pieces: [piece("p1", [60, 40, 25]), piece("p2", [20, 20, 5]), piece("p3", [5, 5, 30])], steps: [step(), step({ pieces: ["p2"] }), step({ pieces: ["p3"], on: "p2", where: "above" }), step({ pieces: ["p2", "p3"], on: "p1", where: "above" })] };
  const before = lib.posesAt(moved, 3);
  assert.ok(poseOf(before, "p2").at[0] > 60, "it's started beside the box");
  const after = lib.posesAt(moved, 4);
  assert.deepEqual([poseOf(after, "p2").look, poseOf(after, "p3").look, poseOf(after, "p2").at, poseOf(after, "p2").from], ["now", "now", [30, 0, 27.5], poseOf(before, "p2").at]);
  assert.deepEqual(after.poses[2].at[2] - after.poses[1].at[2], before.poses[2].at[2] - before.poses[1].at[2], "and stays as it was");
  const onLegs = { ...moved, pieces: [...moved.pieces, piece("p4", [8, 8, 12])], steps: [step(), step({ pieces: ["p4"], on: "p1", where: "above" }), ...moved.steps.slice(1)] };
  assert.deepEqual(poseOf(lib.posesAt(onLegs, 5), "p2").at, [30, 0, 39.5], "it lands on what's there already, not through it");
});

test("what's still to come floats clear and faint, never so far that the build shrinks to nothing, and a piece in no step isn't drawn", () => {
  const rings = Array.from({ length: 40 }, (_, index) => piece(`p${index + 1}`, [20, 20, 6]));
  const tower = { places: "rough", pieces: rings, steps: rings.map((one, index) => step({ pieces: [one.id], on: index === 0 ? null : `p${index}`, where: index === 0 ? "start" : "above" })) };
  const early = lib.posesAt(tower, 1);
  const tall = early.bounds.max[2] - early.bounds.min[2];
  assert.ok(tall < 40 * 6 * 1.6, `${tall}`);
  assert.equal(early.poses.filter((/** @type {any} */ one) => one.look === "later").length, 39);
  const spare = lib.posesAt({ ...scene, steps: scene.steps.slice(0, 2) }, 1);
  assert.equal(poseOf(spare, "p3").look, "hidden");
  const dry = lib.posesAt({ ...scene, steps: [step(), step({ pieces: [], where: "start" }), step({ pieces: ["p2"], on: "p1", where: "above" })] }, 2);
  assert.deepEqual([poseOf(dry, "p1").look, poseOf(dry, "p2").look], ["done", "later"], "nothing's lit while the glue dries");
  assert.ok(lib.posesAt({ ...scene, steps: [] }, 1).poses.every((/** @type {any} */ one) => one.look === "done"));
});

test("after a step, only what's done is drawn: that's the picture a photo is held against", () => {
  const after = lib.afterStep(lib.posesAt(scene, 2));
  assert.deepEqual(after.poses.map((/** @type {any} */ one) => one.look), ["done", "now", "hidden"]);
  assert.deepEqual(poseOf(after, "p2").from, poseOf(after, "p2").at);
});

test("every way of standing a piece up keeps its size right", () => {
  assert.deepEqual([lib.halfAfter([60, 40, 10], lib.tiltOf("as-printed")), lib.halfAfter([60, 40, 10], lib.tiltOf("upside-down")), lib.halfAfter([60, 40, 10], lib.tiltOf("on-its-side")), lib.halfAfter([60, 40, 10], lib.tiltOf("stood-up"))], [[30, 20, 5], [30, 20, 5], [30, 5, 20], [5, 20, 30]]);
  assert.deepEqual([lib.halfAfter([12, 8, 60], lib.tiltOf("stood-up", [12, 8, 60])), lib.halfAfter([60, 40, 10], lib.tiltOf("stood-up", [60, 40, 10]))], [[6, 4, 30], [5, 20, 30]], "one that was printed standing up is stood up already");
  const post = { ...scene, pieces: [pieces[0], piece("p2", [12, 8, 60])], steps: [step(), step({ pieces: ["p2"], on: "p1", where: "above", way: "stood-up" })] };
  assert.deepEqual([poseOf(lib.posesAt(post, 2), "p2").tilt.quarters, poseOf(lib.posesAt(post, 2), "p2").at[2]], [0, 55], "so it isn't laid down");
});

function meshOf() {
  const positions = new Float32Array(pieces.flatMap((one) => [...one.min, one.max[0], one.min[1], one.min[2], one.min[0], one.max[1], one.min[2], one.min[0], one.min[1], one.max[2]]));
  const indices = new Uint32Array(pieces.flatMap((_, index) => [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3].map((corner) => corner + index * 4)));
  return { header: { v: 1, plate: 1, plates: [1], name: null, vertices: 12, triangles: 12, min: [0, 0, 0], max: [130, 53, 25], parts: pieces.map((one, index) => ({ name: one.name, colour: "#8c97a3", first: index * 12, count: 12 })) }, positions, indices };
}

/** @param {Record<string, unknown>} [more] */
function rig(more = {}) {
  /** @type {any[]} */
  const placed = [];
  /** @type {unknown[]} */
  const painted = [];
  const viewer = { setPieces: (/** @type {any} */ _mesh, /** @type {string[]} */ ids, /** @type {unknown} */ colour) => void painted.push(ids.join(","), colour), place: (/** @type {any} */ placings, /** @type {any} */ box) => void placed.push({ placings, box }), now() {}, look() {}, dispose: () => void painted.push("gone"), resize() {} };
  let at = 0;
  /** @type {Map<number, () => void>} */
  const frames = new Map();
  /** @type {{ work: () => void, ms: number }[]} */
  const later = [];
  let next = 0;
  const shower = lib.createShower(viewer, { scene, mesh: meshOf() }, { frame: (/** @type {() => void} */ draw) => (frames.set((next += 1), draw), next), cancel: (/** @type {number} */ id) => void frames.delete(id), now: () => at, later: (/** @type {() => void} */ work, /** @type {number} */ ms) => later.push({ work, ms }), forget: () => void (later.length = 0), ...more }, "#c8102e");
  const run = (/** @type {number} */ ms) => {
    for (let left = ms; left > 0; left -= 100) {
      at += 100;
      const due = [...frames.values()];
      frames.clear();
      for (const draw of due) draw();
    }
  };
  return { shower, placed, frames, later, run, painted };
}

test("a step's piece slides in, rests, slides twice more so he can catch it, then the page draws nothing at all", () => {
  const { shower, placed, frames, later, run } = rig();
  shower.show(2, "slide");
  const lit = (/** @type {number} */ index) => placed.at(index).placings.find((/** @type {any} */ one) => one.look === "now").at[2];
  assert.ok(lit(-1) > 26.5);
  run(2000);
  assert.equal(lit(-1), 26.5);
  assert.deepEqual([frames.size, later.length, later[0]?.ms], [0, 1, lib.restMs]);
  for (let again = 1; again < lib.slidesEach; again += 1) {
    const { work } = /** @type {{ work: () => void }} */ (later.pop());
    work();
    run(2000);
  }
  assert.deepEqual([frames.size, later.length], [0, 0], "no loop is left running");
  const drawn = placed.length;
  run(5000);
  assert.equal(placed.length, drawn);
});

test("with movement off the piece is drawn once, part way out, and a new step stops the last one's slide", () => {
  const { shower, placed, frames, later, run } = rig();
  shower.show(2, "still");
  assert.deepEqual([placed.length, frames.size, later.length], [1, 0, 0]);
  const half = placed[0].placings[1].at[2];
  assert.ok(half > 26.5 && half < lib.posesAt(scene, 2).poses[1].from[2]);
  shower.show(2, "slide");
  assert.equal(frames.size, 1);
  shower.show(3, "slide");
  assert.equal(frames.size, 1, "only the new one is moving");
  shower.stop();
  assert.equal(frames.size, 0);
  run(1000);
  shower.show(1, "after");
  assert.deepEqual(placed.at(-1).placings.map((/** @type {any} */ one) => one.look), ["now", "hidden", "hidden"]);
});

test("closing the drawing stops the slide and lets the 3D go, and it's drawn in the model's own colour", () => {
  const { shower, frames, later, painted } = rig();
  assert.deepEqual(painted, ["p1,p2,p3", "#c8102e"]);
  shower.show(2, "slide");
  assert.equal(frames.size, 1);
  shower.close();
  assert.deepEqual([frames.size, later.length, painted.at(-1)], [0, 0, "gone"]);
});

test("what's done is drawn in its filament's colour in three shades, but never one that could pass for the piece that's lit", () => {
  assert.deepEqual([lib.shadesOf(null), lib.shadesOf(undefined), lib.shadesOf("red")], [lib.doneShades, lib.doneShades, lib.doneShades]);
  const red = lib.shadesOf("#c8102e");
  assert.deepEqual([red[0], red.length, new Set(red).size], ["#c8102e", 3, 3]);
  for (const near of ["#ffb545", "#ff8f1c", "#f7a823"]) assert.deepEqual(lib.shadesOf(near), lib.doneShades, near);
  const bright = (/** @type {string} */ hex) => Math.max(...[1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16)));
  assert.ok(lib.shadesOf("#000000").every((/** @type {string} */ one) => bright(one) >= 0x44), "black is lifted so its shape still shows, and no shade of it is darker");
  assert.ok(lib.shadesOf("#ffffff").every((/** @type {string} */ one) => /^#[0-9a-f]{6}$/.test(one)));
});

test("a piece is only its own corners, with a crisp edge where its faces meet", () => {
  const mesh = meshOf();
  const { positions, indices } = lib.pieceShape(mesh, 12, 12);
  assert.deepEqual([positions.length, [...positions.slice(0, 3)], Math.max(...indices), indices.length], [12, pieces[1].min, 3, 12]);
  const made = lib.createPieces3d(mesh, ["p1", "p2", "p3"]);
  const { geometry, material } = made.group.children[1].children[0].children[0];
  assert.deepEqual([geometry.getAttribute("position").count, geometry.getAttribute("normal").count, material.flatShading], [12, 12, false], "each face has its own corners at a sharp edge");
  assert.equal(made.group.children.every((/** @type {any} */ one) => one.children[0].children.length === 1), true, "and no lines drawn over it");
});

test("the pieces are real shapes of their own in the 3D view, moved by what the page worked out and let go afterwards", () => {
  const made = lib.createPieces3d(meshOf(), ["p1", "p2", "p3"]);
  assert.equal(made.group.children.length, 3);
  made.place(lib.placingsAt(lib.posesAt(scene, 3), 1));
  const [first, , third] = made.group.children;
  assert.deepEqual([first.position.x, first.position.z, first.visible], [30, 12.5, true]);
  assert.ok(Math.abs(third.rotation.x - Math.PI / 2) < 1e-9 && Math.abs(third.children[0].rotation.z + Math.PI / 6) < 1e-9, "on its side, and turned back square from how it lay on the bed");
  assert.deepEqual(third.children[0].children[0].position.x, -pieces[2].middle[0]);
  const orange = third.children[0].children[0].material;
  assert.equal(`#${orange.color.getHexString()}`, lib.nowColour);
  let gone = 0;
  first.children[0].children[0].geometry.addEventListener("dispose", () => (gone += 1));
  made.dispose();
  assert.equal(gone, 1);
});

test("the picture for Claude has room for every piece with its number, and never grows past what's sent", () => {
  for (let count = 2; count <= 40; count += 1) {
    const sheet = lib.sheetFor(count);
    assert.ok(sheet.columns * sheet.rows >= count + 1, `${count}`);
    assert.ok(sheet.width <= 1568 && sheet.height <= 1568, `${count}: ${sheet.width} by ${sheet.height}`);
    assert.ok(sheet.tile >= 180, `${count}: ${sheet.tile}`);
  }
  assert.equal(lib.pieceLabel(pieces[0]), "p1  piece p1");
  const pen = { measureText: (/** @type {string} */ text) => ({ width: text.length * 10 }) };
  assert.deepEqual([lib.fitWords(pen, "short", 100), lib.fitWords(pen, "a much longer label", 100)], ["short", "a much lo…"]);
  const beside = lib.besideSize(1920, 1080);
  assert.ok(beside.photo.width + beside.drawing + 24 <= 1568 && Math.abs(beside.photo.width / beside.photo.height - 16 / 9) < 0.01);
});

/** @param {Record<string, any>} replies */
function hub(replies) {
  /** @type {any[]} */
  const asked = [];
  const get = async (/** @type {string} */ path, /** @type {any} */ ask) => {
    asked.push({ path, method: ask?.method ?? "GET", body: ask?.body === undefined ? undefined : JSON.parse(ask.body) });
    const reply = replies[`${ask?.method ?? "GET"} ${path}`];
    const [status, body] = typeof reply === "function" ? reply() : (reply ?? [404, { error: "none" }]);
    return new Response(body instanceof ArrayBuffer ? body : JSON.stringify(body), { status });
  };
  return { asked, get };
}

function meshBytes() {
  const { header, positions, indices } = meshOf();
  let words = JSON.stringify(header);
  while (words.length % 4 !== 0) words += " ";
  const out = new Uint8Array(8 + words.length + positions.byteLength + indices.byteLength);
  out.set([0x48, 0x48, 0x4d, 0x31]);
  new DataView(out.buffer).setUint32(4, words.length, true);
  out.set(new TextEncoder().encode(words), 8);
  out.set(new Uint8Array(positions.buffer), 8 + words.length);
  out.set(new Uint8Array(indices.buffer), 8 + words.length + positions.byteLength);
  return out.buffer;
}

test("the drawing is made from the hub's own two answers, keeps up when the phone's turned, and closing it lets go of all of it", async () => {
  const id = "0000000a";
  const { asked, get } = hub({ [`GET /api/pieces/${id}/scene`]: [200, scene], [`GET /api/pieces/${id}/mesh`]: [200, meshBytes()] });
  /** @type {{ turned: () => void, on: unknown, over: boolean }[]} */
  const watchers = [];
  class Watcher {
    /** @param {() => void} turned */
    constructor(turned) {
      this.one = { turned, on: /** @type {unknown} */ (null), over: false };
      watchers.push(this.one);
    }
    /** @param {unknown} on */
    observe(on) {
      this.one.on = on;
    }
    disconnect() {
      this.one.over = true;
    }
  }
  const sizes = /** @type {number[][]} */ ([]);
  let gone = 0;
  const canvas = { clientWidth: 380, clientHeight: 260, width: 0, height: 0, style: {}, getContext: () => ({}), addEventListener() {}, removeEventListener() {} };
  const renderer = { setPixelRatio() {}, setClearColor() {}, setSize: (/** @type {number} */ width, /** @type {number} */ height) => void sizes.push([width, height]), render() {}, dispose: () => void (gone += 1), forceContextLoss() {}, info: { render: { triangles: 0 }, memory: { geometries: 0 } } };
  Object.defineProperty(globalThis, "ResizeObserver", { value: Watcher, configurable: true });
  try {
    const view = { renderer: () => renderer, frame: () => 1, cancel() {} };
    const opened = await lib.openShower(canvas, id, { get, view, slide: { frame: () => 1, cancel() {}, now: () => 0 }, colour: "#c8102e" });
    assert.deepEqual([asked.map((one) => one.path), opened.scene.pieces.length, watchers.length, watchers[0].on === canvas], [[`/api/pieces/${id}/scene`, `/api/pieces/${id}/mesh`], 3, 1, true]);
    Object.assign(canvas, { clientWidth: 700, clientHeight: 260 });
    watchers[0].turned();
    assert.deepEqual(sizes, [[380, 260], [700, 260]]);
    opened.close();
    assert.deepEqual([watchers[0].over, gone], [true, 1]);
    const refused = hub({ [`GET /api/pieces/${id}/scene`]: [200, scene], [`GET /api/pieces/${id}/mesh`]: [422, { error: "That model has too much fine detail for the hub to take apart" }] });
    assert.deepEqual(await lib.openShower(canvas, id, { get: refused.get, view }), { failed: "not read", says: "That model has too much fine detail for the hub to take apart." });
    assert.deepEqual([watchers.length, gone], [1, 2], "nothing's left behind by one that couldn't be read");
  } finally {
    Reflect.deleteProperty(globalThis, "ResizeObserver");
  }
});

/** @param {number} [bytes] */
function drawingOn(bytes = 1000) {
  /** @type {string[]} */
  const written = [];
  const pen = new Proxy(/** @type {Record<string, any>} */ ({}), { get: (known, name) => (name === "fillText" ? (/** @type {string} */ words) => void written.push(words) : name === "measureText" ? (/** @type {string} */ words) => ({ width: words.length }) : (known[String(name)] ?? (() => {}))), set: (known, name, value) => ((known[String(name)] = value), true) });
  const canvas = () => ({ width: 0, height: 0, getContext: () => pen, toBlob: (/** @type {(blob: Blob) => void} */ done, /** @type {string} */ type) => done(new Blob([new Uint8Array(bytes)], { type })) });
  Object.defineProperty(globalThis, "document", { value: { createElement: canvas }, configurable: true });
  return written;
}

/** @param {any[]} calls */
function pretend(calls) {
  return async (/** @type {any} */ _canvas, /** @type {string} */ _id, /** @type {any} */ options) => (assert.deepEqual([options.colour, options.view], [undefined, { still: true, pixelRatio: 1 }], "what Claude is sent is always in the plain greys"), { scene, only: (/** @type {string | null} */ id) => void calls.push(id), show: (/** @type {number} */ step, /** @type {string} */ how) => void calls.push([step, how]), close: () => void calls.push("gone"), viewer: { look() {}, now() {} } });
}

test("asking for the steps draws every piece on one picture, sends it once with the maker's words, waits, and lets the drawing go", async () => {
  const id = "0000000a";
  const written = drawingOn();
  let working = 0;
  const { asked, get } = hub({ [`GET /api/pieces/${id}`]: () => [200, { places: "rough", claude: { working: asked.length > 1 && (working += 1) < 3, failed: null } }], [`POST /api/pieces/${id}/write`]: [202, { work: "x" }] });
  /** @type {any[]} */
  const calls = [];
  assert.deepEqual(await lib.writeSteps(id, "1. Fit the lid", { get, shower: pretend(calls), wait: async () => {} }), { ok: true });
  assert.deepEqual([calls, written], [[null, "p1", "p2", "p3", "gone"], ["All of it, as it's printed", "p1  piece p1", "p2  piece p2", "p3  piece p3"]]);
  const posts = asked.filter((one) => one.method === "POST");
  assert.deepEqual([posts.length, posts[0].body.words, Buffer.from(posts[0].body.picture, "base64").length], [1, "1. Fit the lid", 1000]);
});

test("one look that doesn't get through while Claude writes the steps isn't the end of it", async () => {
  const id = "0000000a";
  drawingOn();
  const told = [[200, { places: "rough", claude: { working: false, failed: null } }], [202, {}], null, [502, { error: "x" }], [200, { claude: { working: true } }], [200, { claude: { working: false, failed: null } }]];
  const get = async () => {
    const next = /** @type {any} */ (told.shift());
    if (next === null) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(next[1]), { status: next[0] });
  };
  assert.deepEqual(await lib.writeSteps(id, null, { get, shower: pretend([]), wait: async () => {} }), { ok: true });
  assert.equal(told.length, 0);
});

test("the drawing beside his photo says so when it's only roughly right", () => {
  assert.deepEqual([lib.stepHeading("rough", 12), lib.stepHeading("real", 12)], ["DRAWING: roughly how it looks, step 12", "DRAWING: how it should look after step 12"]);
  assert.match(readFileSync(new URL("./src/pieces/for-bench.ts", import.meta.url), "utf8"), /stepHeading\(shower\.scene\.places, step\)/);
});

test("when it can't ask, it says plainly why, and nothing is sent without a picture", async () => {
  const id = "0000000a";
  drawingOn();
  const about = { places: "rough", claude: { working: false, failed: null } };
  const { asked, get } = hub({ [`GET /api/pieces/${id}`]: [200, about] });
  assert.deepEqual(await lib.writeSteps(id, null, { get, shower: async () => ({ failed: "no 3d", says: "" }), wait: async () => {} }), { ok: false, says: lib.noPicturesSays });
  assert.equal(asked.some((one) => one.method === "POST"), false);
  drawingOn(5_000_000);
  assert.deepEqual(await lib.writeSteps(id, null, { get, shower: pretend([]), wait: async () => {} }), { ok: false, says: lib.noPicturesSays }, "a picture too big to send isn't sent");
  drawingOn();
  const refused = hub({ [`GET /api/pieces/${id}`]: [423, { error: "The hub's locked down" }] });
  assert.deepEqual(await lib.writeSteps(id, null, { get: refused.get, shower: pretend([]) }), { ok: false, says: "The hub's locked down." });
  const failed = hub({ [`GET /api/pieces/${id}`]: [200, { ...about, claude: { working: false, failed: "Claude couldn't be reached. Try again shortly" } }], [`POST /api/pieces/${id}/write`]: [202, {}] });
  assert.deepEqual(await lib.writeSteps(id, null, { get: failed.get, shower: pretend([]), wait: async () => {} }), { ok: false, says: "Claude couldn't be reached. Try again shortly." });
  const full = hub({ [`GET /api/pieces/${id}`]: [200, about], [`POST /api/pieces/${id}/write`]: [429, { error: "At most 60 pictures a day go to Claude" }] });
  assert.deepEqual(await lib.writeSteps(id, null, { get: full.get, shower: pretend([]), wait: async () => {} }), { ok: false, says: "At most 60 pictures a day go to Claude." });
  const never = hub({ [`GET /api/pieces/${id}`]: [200, { ...about, claude: { working: true, failed: null } }], [`POST /api/pieces/${id}/write`]: [202, {}] });
  assert.deepEqual(await lib.writeSteps(id, null, { get: never.get, shower: pretend([]), wait: async () => {} }), { ok: false, says: lib.tooLongSays });
  assert.deepEqual(await lib.writeSteps(id, null, { get: async () => { throw new Error("away"); }, shower: pretend([]) }), { ok: false, says: lib.notReachedSays });
});

test("three only loads when a drawing is wanted, and the drawing code never loads it itself", () => {
  for (const name of ["place", "show", "pictures", "for-bench"]) assert.doesNotMatch(readFileSync(new URL(`./src/pieces/${name}.ts`, import.meta.url), "utf8"), /^import (?!type)[^;]*(viewer3d|pieces3d|"three)/m, name);
  assert.match(readFileSync(new URL("./src/pieces/show.ts", import.meta.url), "utf8"), /await import\("\.\.\/model\/viewer3d\.js"\)/);
});
