// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { standInCanvas } from "./wall-look-canvas-rig.js";
import * as fixtures from "./wall-look-fixtures/bench-live.js";
import { drawn } from "./wall-look-fixtures/drawn.js";
import { Pen } from "./wall-look-pen.js";

const here = new URL(".", import.meta.url).pathname;
const made = await build({ stdin: { contents: ["look", "together", "slab", "order"].map((name) => `export * from "./src/bench/${name}.js";`).join("\n") + '\nexport { buildOf } from "./src/bench/build.js";', resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
/** @type {any} */
const lib = await import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString("base64")}`);
if (!("Path2D" in globalThis)) Object.assign(globalThis, { Path2D: class { arc() {} } });

const drawOf = (/** @type {any} */ page) => page.tabs.find((/** @type {any} */ tab) => tab.id === "bench").body.draw;
const joined = (/** @type {any} */ page) => lib.joinedOf(lib.buildOf(drawOf(page)), drawOf(page).outline);
const tidy = joined(fixtures.pieceAbove);
const one = (/** @type {any} */ stage, /** @type {string} */ id) => stage.laid.find((/** @type {any} */ laid) => laid.id === id);
const box = (/** @type {any} */ laid, at = laid.at) => [0, 1, 2].map((axis) => [at[axis] - laid.half[axis], at[axis] + laid.half[axis]]);
const touch = (/** @type {any} */ a, /** @type {any} */ b) => a.every((/** @type {number[]} */ [low, high], /** @type {number} */ axis) => (low ?? 0) < b[axis][1] - 0.02 && (high ?? 0) > b[axis][0] + 0.02);

/** @param {any} page @param {Partial<any>} [more] @param {Pen} [pen] */
function painted(page, more = {}, pen) {
  const { context, calls } = standInCanvas();
  const mine = pen ?? new Pen(context, () => /** @type {any} */ ({ width: 1920, height: 1080, getContext: () => context }));
  const body = page.tabs.find((/** @type {any} */ tab) => tab.id === "bench").body;
  const f = { t: 6, tab: "bench", from: "bench", e: 1, a: 1, draw: body.draw, draws: {}, body, page, flip: false, pick: null, still: false, spin: 0, look: null, ...more };
  lib.look.paint(mine, f);
  return { pen: mine, calls, f };
}

test("a piece printed at an angle is known by its own length and turn, and a layer's height by where it starts", () => {
  const handle = lib.lieOf(fixtures.tidy.pieces[4]);
  assert.ok(Math.abs(handle.size[0] - 50) < 0.3 && Math.abs(handle.size[1] - 10) < 0.3 && handle.size[2] === 6, JSON.stringify(handle));
  assert.ok(Math.abs(handle.yaw - 30) <= 0.5);
  assert.deepEqual([lib.lowOf({ layers: [{ z: 50, loops: [] }, { z: 60, loops: [] }] }), lib.lowOf({ layers: [{ z: 5, loops: [] }] })], [40, 0]);
});

test("a piece is turned the way the phone turns it: over, on its side and stood up", () => {
  const turned = (/** @type {any} */ tilt, yaw = 0) => lib.turnedBy({ tilt, yaw }, [1, 2, 3]).map((/** @type {number} */ value) => Math.round(value * 1e6) / 1e6 + 0);
  assert.deepEqual(turned({ axis: "x", quarters: 0 }), [1, 2, 3]);
  assert.deepEqual(turned({ axis: "x", quarters: 1 }), [1, -3, 2]);
  assert.deepEqual(turned({ axis: "x", quarters: 2 }), [1, -2, -3]);
  assert.deepEqual(turned({ axis: "y", quarters: 1 }), [3, 2, -1]);
  assert.deepEqual(turned({ axis: "x", quarters: 0 }, 90), [2, -1, 3]);
});

test("each step has the pieces already on in their places, the one to add lifted clear of them, and nothing of what's still to come", () => {
  const ids = fixtures.tidy.pieces.map((piece) => piece.id);
  for (let at = 1; at <= 6; at += 1) {
    const stage = lib.stageAt(tidy, at);
    assert.deepEqual(stage.laid.map((/** @type {any} */ laid) => laid.id), ids.slice(0, at), `step ${at}`);
    const now = one(stage, `p${at}`);
    assert.equal(now.look, "now");
    for (const other of stage.laid) if (other !== now) assert.equal(touch(box(now, now.from), box(other)), false, `step ${at}: ${now.id} is lifted clear of ${other.id}`);
  }
  const lid = one(lib.stageAt(tidy, 3), "p3");
  assert.equal(lid.tilt.quarters, 2, "the lid's turned over");
  assert.ok(Math.abs(lid.at[2] - lid.half[2] - 40) < 0.1, "and sits on the box");
  assert.equal(one(lib.stageAt(tidy, 2), "p1").look, "clear", "a box is see-through while something goes in it");
  assert.equal(one(lib.stageAt(tidy, 3), "p1").look, "done");
  assert.deepEqual(lib.stageAt(tidy, 7).laid.filter((/** @type {any} */ laid) => laid.look === "now"), [], "a step with no piece lights none");
  const real = joined(fixtures.putting(3, { places: "real", steps: drawOf(fixtures.pieceAbove).build.goes.steps }));
  assert.deepEqual(one(lib.stageAt(real, 3), "p3").at.map(Math.round), [45, 100, 3], "a model made with its pieces in place keeps them there");
  assert.deepEqual(one(lib.stageAt(real, 5), "p5").half.slice(0, 2).map(Math.round), [24, 17], "and takes up the room it does as it lies");
});

test("the piece goes home and lifts off again three times, smoothly, then stays lifted with its place marked", () => {
  assert.deepEqual([lib.shareAt(-1), lib.shareAt(0), lib.shareAt(3), lib.shareAt(6.9), lib.shareAt(lib.slideCycle * lib.slideTimes + 0.1), lib.shareAt(1e6)], [0, 0, 1, 0, 0, 0]);
  let homes = 0;
  for (let t = 0, was = 0; t < 40; t += 0.06) {
    const now = lib.shareAt(t);
    assert.ok(Math.abs(now - was) < 0.13, `a jump at ${t}`);
    if (now === 1 && was < 1) homes += 1;
    was = now;
  }
  assert.equal(homes, 3);
});

test("what's inside a box is painted between its slices, and an opening is left open to see in", () => {
  const { pen } = painted(fixtures.pieceAbove, { still: true });
  pen.kept.delete("together");
  const real = pen.k;
  pen.makeCanvas = () => /** @type {any} */ ({ getContext: () => real });
  let holed = 0;
  Object.assign(real, { fill: (/** @type {string | undefined} */ how) => void (how === "evenodd" && (holed += 1)) });
  painted(fixtures.pieceAbove, { still: true }, pen);
  assert.ok(holed >= 2 * (9 + 7), `${holed} rings: nine slices of the box and seven of the drawer are hollow`);
  const boxes = [{ id: "cup", min: [0, 0, 0], max: [100, 100, 40] }, { id: "pin", min: [30, 30, 0], max: [60, 60, 30] }, { id: "lid", min: [0, 0, 40], max: [100, 100, 46] }, { id: "far", min: [0, -80, 0], max: [40, -20, 90] }];
  assert.deepEqual(lib.furthestFirst(boxes, [0.4, 0.6, 0.6]).map((/** @type {string[]} */ some) => [...some].sort().join("+")), ["far", "cup+pin", "lid"]);
  const [cup, , , far] = boxes;
  assert.deepEqual([[0.4, 0.6, 0.6], [0.4, -0.6, 0.6]].flatMap((view) => [lib.nearer(cup, far, view), lib.nearer(far, cup, view)]), [1, -1, -1, 1]);
  assert.deepEqual(lib.furthestFirst(boxes, [0.4, -0.6, 0.6]).map((/** @type {string[]} */ some) => some.length), [2, 1, 1]);
  assert.equal(lib.furthestFirst(boxes, [0.4, -0.6, 0.6]).at(-1)[0], "far", "from the other side it's in front");
});

test("from one step to the next nothing jumps: the drawing starts where it was, and the old one fades", () => {
  const { pen } = painted(fixtures.pieceAbove, { t: 10 });
  const before = { ...pen.view };
  painted(fixtures.pieceOnTop, { t: 10.05 }, pen);
  for (const key of /** @type {const} */ (["S", "ox", "oy", "p"])) assert.ok(Math.abs(pen.view[key] - before[key]) < Math.abs(before[key]) * 0.04 + 0.02, key);
  painted(fixtures.pieceOnTop, { t: 20 }, pen);
  assert.ok(Math.abs(pen.view.S - before.S) + Math.abs(pen.view.oy - before.oy) > 0.5, "and ends where it should");
});

test("a build the drawing can't place is the model as it lies on the plate, with this step's piece lit", () => {
  const steps = drawOf(fixtures.pieceAbove).build.goes.steps;
  for (const goes of [null, { places: "sure", steps }, { places: "rough", steps: [] }, { places: "rough", steps: [...steps, { pieces: ["p9"], on: null, where: "above", way: "as-printed" }] }, { places: "rough", steps: [{ ...steps[0], where: "toString" }] }, { places: "rough", steps: "three" }]) {
    const page = fixtures.putting(3, goes);
    assert.equal(joined(page), null, JSON.stringify(goes)?.slice(0, 60));
    assert.ok(drawn(lib.look, page, "bench").words.includes("Lid"));
  }
});

test("once it's done moving it rests only where a whole picture is dear, and never while a step is new", () => {
  const real = performance.now;
  const rests = (/** @type {number} */ each, /** @type {any} */ page) => {
    let at = 0;
    performance.now = () => (at += each);
    try {
      const { pen } = painted(page, { t: 100 });
      const { f } = painted(page, { t: 102 }, pen);
      return [103, 140].map((t) => lib.look.rests({ ...f, t })).concat(lib.look.rests({ ...f, t: 140, draw: { ...f.draw } }));
    } finally {
      performance.now = real;
    }
  };
  assert.deepEqual(rests(20, fixtures.pieceFront), [false, true, false], "it's only ever about what was painted last");
  assert.deepEqual(rests(1, fixtures.pieceBelow), [false, false, false], "a quick screen goes on turning it");
});
