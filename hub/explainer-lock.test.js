// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { check } from "./explainer-check.mjs";
import { bundledText, manifold, source } from "./forge-rig.js";

const kit = await bundledText(`
export { readExplanation } from "./src/explainer/format.ts";
export { designFor, unpacked, valuesAt } from "./src/explainer/worked.ts";
export { createEngine } from "./src/forge/engine.ts";
export { runDesign } from "./src/forge/running.ts";
export { posesOf } from "./src/forge/motion.ts";
`);
const wasm = await manifold();
const engine = kit.createEngine(wasm);
const raw = JSON.parse(source("./explainer/lock.json"));
const kept = JSON.parse(source("./explainer/lock.kept.json"));
const read = kit.readExplanation(raw);
assert.equal(read.problem, undefined);
const { explanation, design } = read;
const life = explanation.scale;
const pins = [1, 2, 3, 4, 5];
const line = explanation.marks.find((/** @type {any} */ one) => one.id === "shear-line").from[2];
const touching = { deep: 0.03, volume: 0.06 };

/** @typedef {{ design: any, worked: any, built: any }} Lock */
/** @param {string} name @returns {Lock} */
const lockWith = (name) => {
  const made = kit.designFor(design, explanation.runs.find((/** @type {any} */ one) => one.name === name));
  const built = engine.build(made);
  assert.deepEqual(built.problems, []);
  return { design: made, worked: kit.unpacked(made, kept.runs[name], 4), built };
};
const locks = { right: lockWith("right"), wrong: lockWith("wrong") };
/** @param {Lock} lock @param {string} id */
const shapeOf = (lock, id) => lock.built.parts.find((/** @type {any} */ one) => one.id === id);
/** @param {Lock} lock @param {number} progress */
const at = (lock, progress) => kit.valuesAt(lock.worked, progress);
/** @param {Lock} lock */
const end = (lock) => at(lock, lock.worked.progress.at(-1));
/** @param {Lock} lock @param {number} pin @param {number} progress */
const topOf = (lock, pin, progress) => (shapeOf(lock, `key-pin-${pin}`).max[2] + at(lock, progress)[`key-pin-${pin}-slide`] - line) / life;
/** @param {any} solid @param {number} pin */
const cutUnder = (solid, pin) => {
  const { min, max } = shapeOf(locks.right, `key-pin-${pin}`);
  const slice = wasm.Manifold.cube([0.2, 100, 400], true).translate([(min[0] + max[0]) / 2, 0, 0]);
  const both = solid.intersect(slice);
  const top = both.boundingBox().max[2];
  both.delete();
  slice.delete();
  return Math.round(top * 100) / 100;
};
/**
 * @param {{ id: string, solid: any }[]} placed
 * @returns {{ pair: string, deep: number }[]}
 */
const overlaps = (placed) => {
  const boxes = placed.map((one) => one.solid.boundingBox());
  const out = [];
  for (let a = 0; a < placed.length; a += 1) for (let b = a + 1; b < placed.length; b += 1) {
    const [one, two] = [boxes[a], boxes[b]];
    if (/** @type {any} */ (placed[a]).id === /** @type {any} */ (placed[b]).id || [0, 1, 2].some((k) => one.min[k] > two.max[k] || one.max[k] < two.min[k])) continue;
    const both = /** @type {any} */ (placed[a]).solid.intersect(/** @type {any} */ (placed[b]).solid);
    const volume = both.isEmpty() ? 0 : both.volume();
    const deep = volume === 0 ? 0 : (2 * volume) / both.surfaceArea();
    both.delete();
    if (deep > touching.deep && volume > touching.volume) out.push({ pair: `${/** @type {any} */ (placed[a]).id} and ${/** @type {any} */ (placed[b]).id}`, deep });
  }
  for (const one of placed) one.solid.delete();
  return out;
};
/** @type {Promise<any> | null} */
let checked = null;
/** @returns {Promise<any>} */
const played = () => {
  for (const [name, lock] of Object.entries(locks)) assert.ok(lock.worked !== null, `the '${name}' run kept in lock.kept.json is from another version of the lock: work it out again`);
  checked ??= check(raw, kept);
  return checked;
};
const phase = (/** @type {string} */ joint, /** @type {number} */ from, /** @type {number} */ to) => ({ joint, by: "hand", from, to, rpm: 10 });
const inserting = design.drive[0];
/** @param {number} key */
const progressOf = (key) => (key - inserting.from) / (inserting.to - inserting.from);

/**
 * Drops the pins from a little above where they're kept and works a stretch of the run out from the shapes alone.
 * @param {any} made
 * @param {any} worked
 * @param {readonly string[]} parts
 * @param {any[]} drive
 * @param {number} [fine]
 */
const afresh = (made, worked, parts, drive, fine = 2) => {
  const from = kit.valuesAt(worked, drive[0].joint === "key-slide" ? progressOf(drive[0].from) : 1 + drive[0].from / 90);
  const above = 1.5;
  /** @type {Record<string, number>} */
  const lifted = {};
  const less = {
    ...made,
    parts: made.parts.filter((/** @type {any} */ one) => parts.includes(one.id)).map((/** @type {any} */ one) => {
      if (!/pin|driver/.test(one.id)) return one;
      const by = from[`${one.id}-slide`] + above;
      lifted[`${one.id}-slide`] = by;
      return { ...one, at: [one.at[0], one.at[1], one.at[2] + by] };
    }),
    joints: made.joints.filter((/** @type {any} */ one) => parts.includes(one.part)).map((/** @type {any} */ one) => (one.on === null || parts.includes(one.on) ? one : { ...one, on: null, ...(one.kind === "fixed" ? { kind: "slide", min: 0, max: 0 } : {}) })),
    drive,
  };
  const built = engine.build(less);
  const tape = kit.runDesign(built, less, () => 0, fine);
  built.free();
  const frames = tape.frames.map((/** @type {number[]} */ frame) => Object.fromEntries(tape.joints.map((/** @type {string} */ joint, /** @type {number} */ k) => [joint, /** @type {number} */ (frame[k]) + (lifted[joint] ?? 0)])));
  return { frames, stop: tape.stop };
};
/** @param {any} worked @param {{ frames: any[], stop: any }} fresh */
const compared = (worked, fresh) => {
  let count = 0;
  fresh.frames.slice(0, fresh.stop === null ? undefined : -1).forEach((frame) => {
    const turned = frame["plug-turn"] ?? 0;
    const was = kit.valuesAt(worked, turned > 0 ? 1 + turned / 90 : progressOf(frame["key-slide"] ?? 0));
    for (const [joint, value] of Object.entries(frame)) {
      if (!/pin|driver|bolt/.test(joint)) continue;
      const most = joint === "bolt-slide" ? 0.6 : 0.03;
      assert.ok(Math.abs(value - was[joint]) <= most, `with the key at ${frame["key-slide"] ?? 0} and the plug at ${turned}, ${joint} is kept as ${was[joint]} and the shapes say ${value}`);
      count += 1;
    }
  });
  return count;
};
const stack = (/** @type {number[]} */ ...which) => which.flatMap((one) => [`key-pin-${one}`, `driver-${one}`]);

test("the lock's film reads, what's kept beside it was worked out from this very design, and nothing about it looks wrong", async () => {
  const done = await played();
  assert.equal(done.problem, undefined);
  assert.deepEqual([done.found.filter((/** @type {any} */ one) => one.asked !== true), done.missing], [[], []]);
  assert.deepEqual(done.found.map((/** @type {any} */ one) => one.moment), ["it-jams"], "and the one thing it notes is the wrong key stopping, which is the point of it");
  assert.deepEqual(done.kept.runs, kept.runs, "nothing had to be worked out again");
  assert.deepEqual(Object.keys(kept.voice ?? {}).filter((id) => !explanation.moments.some((/** @type {any} */ one) => one.id === id)), [], "every line that's been timed is a moment that's there");
});

test("what's kept is what the shapes give: the pins dropped onto each key again, and pushed along by it, end up where the file says", () => {
  assert.ok(compared(locks.right.worked, afresh(locks.right.design, locks.right.worked, ["plug", "key", "key-pin-2"], [phase("key-slide", -95, -58)])) > 60, "the tip goes under pin two and lifts it");
  assert.ok(compared(locks.right.worked, afresh(locks.right.design, locks.right.worked, ["plug", "key", ...stack(...pins)], [phase("key-slide", -5, 0)])) > 100, "all five settle on the right key");
  const turning = afresh(locks.right.design, locks.right.worked, ["stand", "body", "plug", "cam", "bolt"], [phase("plug-turn", 0, 90)], 4);
  assert.equal(turning.stop, null);
  assert.ok(compared(locks.right.worked, turning) > 100, "the cam pulls the bolt");
  const wrong = afresh(locks.wrong.design, locks.wrong.worked, ["body", "plug", "key", ...stack(2, 4)], [phase("key-slide", -5, 0), phase("plug-turn", 0, 6)]);
  assert.ok(compared(locks.wrong.worked, wrong) > 40);
  assert.match(wrong.stop.say, /pin [24]/i, "and with the wrong key, fresh from the shapes, a pin stops it");
});

test("the right key puts the top of every lower pin on the line, to a twentieth of a millimetre of a real lock, and then the plug turns a quarter turn and the bolt draws back", () => {
  const lock = locks.right;
  for (const pin of pins) {
    assert.ok(Math.abs(topOf(lock, pin, 1)) <= 0.05 + 1e-6, `pin ${pin} is ${topOf(lock, pin, 1).toFixed(3)} mm off the line`);
    assert.ok(at(lock, 0)[`driver-${pin}-slide`] + shapeOf(lock, `driver-${pin}`).min[2] < line - life, `with no key, upper pin ${pin} hangs across the line`);
  }
  assert.equal(lock.worked.stop, null);
  assert.deepEqual([end(lock)["plug-turn"], end(lock)["key-slide"], lock.worked.progress.at(-1)], [90, 0, 2]);
  assert.ok(Math.abs(end(lock)["bolt-slide"]) / life > 5, `the bolt moves ${end(lock)["bolt-slide"] / life} mm`);
  assert.equal(at(lock, 1)["bolt-slide"], 0, "and not until the plug turns");
});

test("locked, the bolt sits in the door frame, and the right key draws it all the way out", () => {
  const [bolt, frame] = ["bolt", "frame"].map((id) => shapeOf(locks.right, id));
  const into = (/** @type {number} */ progress) => (frame.max[1] - bolt.min[1] - at(locks.right, progress)["bolt-slide"]) / life;
  assert.ok(into(2) < -1, `unlocked, it's ${-into(2)} mm clear of the frame`);
  assert.ok(into(0) > 1, `locked, only ${into(0).toFixed(2)} mm of it is in the frame`);
});

test("the wrong key has the same five cuts with two swapped, so one pin is over a millimetre too high, one is over a millimetre too low, and a pin is what stops the plug", () => {
  const [good, bad] = [locks.right, locks.wrong].map((lock) => pins.map((pin) => cutUnder(shapeOf(lock, "key").world, pin)));
  assert.deepEqual([...bad].sort(), [...good].sort(), "the very same cuts");
  assert.deepEqual(pins.filter((pin) => good[pin - 1] !== bad[pin - 1]), [2, 4], "with two and four swapped");
  assert.deepEqual([bad[1], bad[3]], [good[3], good[1]]);
  assert.ok(new Set(good).size >= 3, "and they aren't all the same height");
  const lock = locks.wrong;
  assert.ok(topOf(lock, 2, 1) > 1, `pin two is ${topOf(lock, 2, 1).toFixed(2)} mm too high`);
  assert.ok(topOf(lock, 4, 1) < -1, `pin four is ${topOf(lock, 4, 1).toFixed(2)} mm too low`);
  for (const pin of [1, 3, 5]) assert.ok(Math.abs(topOf(lock, pin, 1)) <= 0.05 + 1e-6, `pin ${pin} is still right`);
  assert.equal(at(lock, 1)["key-slide"], 0, "it goes all the way in");
  assert.ok(end(lock)["plug-turn"] < 1.5, `the plug gets ${end(lock)["plug-turn"]} degrees`);
  assert.equal(end(lock)["bolt-slide"], 0);
  const { stop } = lock.worked;
  assert.ok([stop.a, stop.b].some((id) => /^(key-pin|driver)-[24]$/.test(id)) && [stop.a, stop.b].every((id) => /^(key-pin|driver)-[24]$|^(body|plug)$/.test(id)), stop.say);
  assert.match(stop.say, /^It stops here: .*pin [24]/i);
});

test("nothing in the lock goes through anything else at any point of either run, until the wrong key's pin catches", () => {
  for (const [name, lock] of Object.entries(locks)) {
    const { frames, joints, stop } = lock.worked;
    const last = frames.length - (stop === null ? 1 : 2);
    for (let k = 0; k <= 24; k += 1) {
      const which = Math.round((last * k) / 24);
      const poses = kit.posesOf(lock.design, Object.fromEntries(joints.map((/** @type {string} */ joint, /** @type {number} */ one) => [joint, frames[which][one]])));
      const found = overlaps(lock.built.parts.map((/** @type {any} */ one) => ({ id: one.id, solid: one.local.transform(poses[one.id]) })));
      assert.deepEqual(found, [], `the ${name} key, ${lock.worked.progress[which]}`);
    }
  }
});

test("as the film plays it, between the frames that are kept, no part goes through another and no spring is squashed past solid", async () => {
  const { film } = await played();
  let looked = 0;
  for (const beat of film.beats) {
    if (beat.run.from === beat.run.to) continue;
    const caught = beat.run.name === "wrong" && beat.run.to === beat.run.reach;
    for (let k = 0; k <= 8; k += 1) {
      const state = film.at(beat.from + beat.act[0] + ((beat.act[1] - beat.act[0]) * (k + 0.31)) / 9, { aspect: 2 });
      const lock = locks[/** @type {"right" | "wrong"} */ (beat.run.name)];
      const shown = state.parts.filter((/** @type {any} */ one) => one.shape === one.id || one.shape.startsWith(`${beat.run.name}:`)).map((/** @type {any} */ one) => ({ id: one.id, solid: shapeOf(lock, one.id).local.transform(one.pose) }));
      const found = overlaps(shown).filter((one) => !(caught && /key-pin-2|driver-4/.test(one.pair)));
      assert.deepEqual(found, [], `${beat.moment.id}, ${state.into.toFixed(2)} s in`);
      looked += 1;
    }
  }
  assert.ok(looked >= 40, `${looked} moments looked at`);
  for (const coil of explanation.coils) {
    const solid = coil.turns * coil.wire;
    for (const lock of Object.values(locks)) for (const frame of lock.worked.frames) {
      const values = Object.fromEntries(lock.worked.joints.map((/** @type {string} */ joint, /** @type {number} */ k) => [joint, frame[k]]));
      const long = coil.to.at[2] - coil.from.at[2] - values[`${coil.from.part}-slide`];
      assert.ok(long > solid, `${coil.name} is ${long} mm long, and its wire takes up ${solid}`);
    }
  }
});

test("change one cut of the right key by a single step and it stops working, whichever way the step goes", () => {
  const key = design.parts.find((/** @type {any} */ one) => one.id === "key");
  const step = 0.585 * life;
  const blade = key.shape.of[0].of[0].outline;
  const bottom = Math.round((cutUnder(shapeOf(locks.right, "key").world, 3) - key.at[2]) * 100) / 100;
  const flat = blade.map((/** @type {number[]} */ point, /** @type {number} */ k) => ({ point, k })).filter((/** @type {any} */ one) => one.point[1] === bottom && one.point[0] > 60 && one.point[0] < 80);
  assert.equal(flat.length, 2, "the floor of cut three is two points of the key's outline");
  for (const [way, says] of /** @type {[number, RegExp][]} */ ([[-1, /Driver pin 3/i], [1, /Key pin 3/i]])) {
    const outline = blade.map((/** @type {number[]} */ point, /** @type {number} */ k) => (flat.some((/** @type {any} */ one) => one.k === k) ? [point[0], bottom + way * step] : point));
    const [first, ...bow] = key.shape.of;
    const shape = { ...key.shape, of: [{ ...first, of: [{ ...first.of[0], outline }, ...first.of.slice(1)] }, ...bow] };
    const changed = { ...design, parts: design.parts.map((/** @type {any} */ one) => (one.id === "key" ? { ...one, shape } : one)) };
    const settled = { ...locks.right.worked, frames: locks.right.worked.frames.map((/** @type {number[]} */ frame) => frame.map((value, k) => (/pin-3|driver-3/.test(locks.right.worked.joints[k]) ? value + Math.max(0, way * step) : value))) };
    const { stop, frames } = afresh(changed, settled, ["body", "plug", "key", ...stack(3)], [phase("key-slide", -3, 0), phase("plug-turn", 0, 6)]);
    const { frames: before } = afresh(design, locks.right.worked, ["body", "plug", "key", ...stack(3)], [phase("key-slide", -3, 0), phase("plug-turn", 0, 6)]);
    assert.match(stop?.say ?? "it turned", says);
    const seated = frames.find((/** @type {any} */ one) => one["key-slide"] === 0)["key-pin-3-slide"];
    assert.ok((seated * way) / life > 0.5, `the pin sits ${seated / life} mm out`);
    assert.equal(before.at(-1)["plug-turn"], 6, "the key as it is turns");
  }
});
