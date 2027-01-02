// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { drawn, flown, shownAt } from "./flight-draw.js";

const here = new URL("./", import.meta.url).pathname;
const built = await build({ stdin: { contents: 'export * from "./watch.ts"; export * from "./follow.ts"; export * from "./review.ts"; export { measure, traceOf } from "./measure.ts";', resolveDir: `${here}src/flight`, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
const F = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

const size = { width: 240, height: 426 };
const still = 14;
const shake = (/** @type {number} */ n, /** @type {number} */ by) => ({ turn: by * Math.sin(n / 7), tip: by * Math.sin(n / 5) });
const side = (/** @type {number} */ n) => /** @type {import("./flight-draw.js").Camera} */ ({ eye: [1.8, -3.9, 1.1], turn: 90 + shake(n, 0.5).turn, tip: -4 + shake(n, 0.5).tip, f: 230, width: size.height, height: size.width });
const behind = (/** @type {number} */ n) => /** @type {import("./flight-draw.js").Camera} */ ({ eye: [-0.5, 0.1, 1.5], turn: shake(n, 0.8).turn, tip: -14 + shake(n, 0.8).tip, f: 426 * 0.77, ...size });

/** @param {(n: number) => import("./flight-draw.js").Camera} camera @param {ReturnType<typeof flown>[]} throws */
function watched(camera, throws) {
  const { width, height } = camera(0);
  const watch = F.createWatch(width, height);
  let n = 0;
  const add = (/** @type {import("./flight-draw.js").Glider | null} */ glider) => {
    watch.add({ width, height, data: drawn(camera(n), glider) }, n / 30);
    n += 1;
  };
  for (const path of throws) {
    for (let k = 0; k < still; k += 1) add(null);
    for (const one of path) add({ at: [one.x, 0, one.h], nose: one.nose, facing: 0 });
    const last = path[path.length - 1];
    for (let k = 0; k < still; k += 1) add({ at: [last.x, 0, last.h], nose: 0, facing: 0 });
  }
  const out = watch.end();
  return { width, height, fps: 30, filmed: null, times: out.times, sheets: out.sheets, tracks: F.flightsIn(out.frames, width, height) };
}

const first = flown({ speed: 4.5, angle: 0, release: 1.5 });
const second = flown({ speed: 4, angle: 12, release: 1.4, droops: 0.25 });
const fromSide = watched(side, [first, second]);
const fromBehind = watched(behind, [first]);

/** @param {typeof fromSide} found @param {number} n @param {(n: number) => import("./flight-draw.js").Camera} camera @param {[number, number]} door @param {"side" | "behind"} view */
function withDoor(found, n, camera, door, view) {
  const track = found.tracks[n];
  const marks = { view, known: "door", size: null, eyeHeight: 150, landing: 0, frame: 5, from: shownAt(camera(5), [...door, 0]), to: shownAt(camera(5), [...door, 1.98]), placed: { from: true, to: true } };
  return F.measured(found, track, F.cutOf(track), marks, null);
}
const off = (/** @type {number} */ got, /** @type {number} */ want) => Math.abs(got - want) / want;

test("in a shaky video of two throws it finds both and nothing else, and knows it was filmed from the side", () => {
  assert.equal(fromSide.tracks.length, 2);
  fromSide.tracks.forEach((/** @type {any} */ track, /** @type {number} */ n) => {
    assert.equal(F.viewOf(track), "side");
    const began = still + (n === 0 ? 0 : first.length + still * 2);
    assert.ok(Math.abs(track.spots[track.start].frame - began) <= 2, `throw ${n + 1} began at ${track.spots[track.start].frame}, not ${began}`);
  });
});

test("from the side with a door marked, the distance and the time are within 4% of what was drawn, and a nose that dropped is told from one that didn't", () => {
  [first, second].forEach((path, n) => {
    const end = path[path.length - 1];
    const out = withDoor(fromSide, n, side, [1.5, 0], "side");
    assert.ok(out !== null);
    assert.ok(off(out.sums.distance, end.x) < 0.04, `${out.sums.distance} for ${end.x}`);
    assert.ok(Math.abs(out.sums.air - end.t) < 0.07, `${out.sums.air} for ${end.t}`);
    assert.ok(Math.abs(out.sums.distance - end.x) <= out.sums.spread, "and it's honest about how sure it is");
  });
  const [flat, up] = [0, 1].map((n) => withDoor(fromSide, n, side, [1.5, 0], "side").sums);
  assert.ok(off(flat.speed, 4.5) < 0.06 && off(up.speed, 4) < 0.08, `${flat.speed} and ${up.speed}`);
  assert.ok(Math.abs(flat.angle) < 4 && Math.abs(up.angle - 12) < 4, `${flat.angle} and ${up.angle}`);
  assert.ok(up.steepest > flat.steepest + 5, `${up.steepest} and ${flat.steepest}`);
});

test("from the side, a glider of a known length gives the distance with nothing marked, and says how sure it is", () => {
  [first, second].forEach((path, n) => {
    const track = fromSide.tracks[n];
    const marks = F.firstMarks(fromSide, track, "side", 220, null);
    assert.deepEqual([marks.known, marks.placed], ["craft", { from: true, to: true }]);
    const out = F.measured(fromSide, track, F.cutOf(track), marks, 220);
    const end = path[path.length - 1].x;
    assert.ok(off(out.sums.distance, end) < 0.2 && Math.abs(out.sums.distance - end) <= out.sums.spread, `${out.sums.distance} for ${end}, give or take ${out.sums.spread}`);
  });
});

test("held behind it, the one throw is found, and a door on the floor gives how far it got within a quarter", () => {
  assert.equal(fromBehind.tracks.length, 1);
  assert.equal(F.viewOf(fromBehind.tracks[0]), "behind");
  const end = first[first.length - 1];
  const out = withDoor(fromBehind, 0, behind, [3, -1], "behind");
  assert.ok(out !== null);
  assert.ok(off(out.sums.distance, end.x) < 0.25 && Math.abs(out.sums.distance - end.x) <= out.sums.spread, `${out.sums.distance} for ${end.x}, give or take ${out.sums.spread}`);
  assert.deepEqual([out.sums.angle, out.sums.dropAt, out.sums.steepest, out.sums.landSpeed], [null, null, null, null], "what can't be told from there isn't made up");
});

test("a shaky video of an empty room has no flight in it", () => {
  const watch = F.createWatch(size.width, size.height);
  for (let n = 0; n < 40; n += 1) watch.add({ ...size, data: drawn(behind(n * 2), null) }, n / 30);
  assert.deepEqual(F.flightsIn(watch.end().frames, size.width, size.height), []);
});
