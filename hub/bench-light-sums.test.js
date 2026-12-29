// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { benchOf, lensAt, meets, seenAt } from "./bench-light-draw.js";
import { throughView, viewOf } from "./benchcam-draw.js";

/** @returns {Promise<any>} */
async function bundled() {
  const here = new URL(".", import.meta.url).pathname;
  const contents = ["benchlight/run", "benchlight/light", "benchlight/spot", "benchlight/fit", "benchlight/words", "benchcam/board-find", "benchcam/plane", "benchcam/flat"].map((file) => `export * from "./src/${file}.ts";`).join("\n");
  const built = await build({ stdin: { contents, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(/** @type {{ text: string }} */ (built.outputFiles[0]).text).toString("base64")}`);
}

const L = await bundled();
const screen = { width: 1920, height: 1080 };
const corners = ["a1", "a30", "j30", "j1"];
const pico = [{ x0: -0.5, y0: 4.4, x1: 19.5, y1: 12.6, colour: /** @type {[number, number, number]} */ ([30, 118, 62]) }];

/** @param {any} [over] */
function rig(over = {}) {
  const high = over.high ?? 3.35;
  const view = viewOf(1, over.at ?? { x: -14, y: -9 }, over.turn ?? 0.05);
  const back = L.backwards(view);
  const camera = lensAt(over.camera ?? [1, 3, 120], over.aim ?? [0, 0, 0], 0, 0.8 * (over.zoom ?? 2.4), 960, 540, over.bend ?? 0);
  const light = lensAt(over.light ?? [8, 190, 230], [2, -2, 0], 0, 1.35, screen.width, screen.height);
  const board = over.board === null ? null : { columns: 30, view, back, high, strokes: over.strokes, slabs: over.slabs };
  const bench = benchOf({ camera, light, board, room: over.room, strength: over.strength, noise: over.noise });
  /** @type {any} */
  let shown = { kind: "ready" };
  /** @type {any[]} */
  const shows = [];
  let taken = 0;
  /** @type {any} */
  const deps = {
    show: async (/** @type {any} */ show) => {
      shown = show;
      shows.push(show);
      return over.shows?.(shows.length) ?? true;
    },
    picture: async () => {
      taken += 1;
      return over.picture?.(taken, bench, shown) ?? bench.photo(shown, { drift: over.drift?.(taken) });
    },
    tell: () => undefined,
    wanted: over.wanted ?? (() => true),
  };
  /** @param {string} hole */
  const truly = (hole) => {
    const unit = L.unitOf(hole);
    const on = throughView(view, unit.x, unit.y);
    return /** @type {[number, number, number]} */ ([on.x, on.y, high]);
  };
  const find = () => {
    const taps = Object.fromEntries(corners.map((hole) => [hole, seenAt(camera, truly(hole))]));
    return L.findBoard(bench.photo({ kind: "dark" }).grey, 960, 540, taps, "half");
  };
  /** @param {any} show @param {string} hole */
  const landsOff = (show, hole) => {
    const middle = show.kind === "dot" ? show : { x: show.points.reduce((/** @type {number} */ sum, /** @type {any} */ one) => sum + one.x, 0) / show.points.length, y: show.points.reduce((/** @type {number} */ sum, /** @type {any} */ one) => sum + one.y, 0) / show.points.length };
    const at = meets(light, middle.x * screen.width, middle.y * screen.height, high);
    const want = truly(hole);
    return Math.hypot(at.x - want[0], at.y - want[1]);
  };
  return { deps, camera, light, bench, find, landsOff, shows, truly };
}

const holes = ["a1", "a30", "j1", "j30", "e15", "f8", "c22", "h26"];

/** @param {any} over */
async function lined(over) {
  const one = rig(over);
  const bench = await L.lineUpBench(one.deps, screen);
  assert.equal(bench.ok, true, bench.why);
  const found = one.find();
  assert.notEqual(found, null, "the board wasn't found");
  const board = await L.lineUpBoard(one.deps, screen, bench.bench, found);
  assert.equal(board.ok, true, board.why);
  return { ...one, bench: bench.bench, found, light2: board.light };
}

/** @param {any} one */
const worst = (one) => Math.max(...holes.map((hole) => one.landsOff(L.holeRing(one.light2, screen, one.found, hole), hole)));

test("a spot tapped in the picture is lit in that place on the table", async () => {
  const one = rig({ board: null });
  const done = await L.lineUpBench(one.deps, screen);
  assert.equal(done.ok, true, done.why);
  for (const [x, y] of [[200, 120], [480, 270], [760, 430]]) {
    const show = L.benchDot(done.bench, screen, { x, y });
    const lit = meets(one.light, show.x * screen.width, show.y * screen.height, 0);
    const want = meets(one.camera, /** @type {number} */ (x), /** @type {number} */ (y), 0);
    assert.ok(Math.hypot(lit.x - want.x, lit.y - want.y) < 0.3, `${Math.hypot(lit.x - want.x, lit.y - want.y)} holes out`);
  }
});

test("a slanted projector lights the right hole on top of the board, which the table's line-up alone misses", async () => {
  const one = await lined({});
  assert.ok(worst(one) < 0.4, `${worst(one)} holes out`);
  const bare = await L.lineUpBench(rig({ board: null }).deps, screen);
  const alone = Math.min(...holes.map((hole) => one.landsOff(L.benchDot(bare.bench, screen, L.holeSpot(one.found, hole)), hole)));
  assert.ok(alone > 1, `the table's line-up was only ${alone} out`);
});

test("it holds with a Pico and wires on the board", async () => {
  const one = await lined({ slabs: pico, strokes: [{ line: [{ x: 20, y: 0 }, { x: 22, y: 6 }], thick: 0.3, colour: [200, 32, 34] }] });
  assert.ok(worst(one) < 0.4, `${worst(one)} holes out`);
});

test("it holds as the camera slowly changes its brightness", async () => {
  const one = await lined({ drift: (/** @type {number} */ taken) => 1 + 0.15 * Math.sin(taken / 3) });
  assert.ok(worst(one) < 0.4, `${worst(one)} holes out`);
});

test("a board slid along the same table is still lit in the right hole with no new line-up", async () => {
  const one = await lined({});
  const moved = rig({ at: { x: -11, y: -7 }, turn: -0.08 });
  const found = moved.find();
  assert.notEqual(found, null);
  for (const hole of holes) assert.ok(moved.landsOff(L.holeRing(one.light2, screen, found, hole), hole) < 0.6, hole);
});

test("a phone knocked between finding the board and lining it up still lights the right hole once the board's seen again", async () => {
  const one = rig({});
  const found = one.find();
  const bench = await L.lineUpBench(one.deps, screen);
  const knocked = rig({ camera: [2.2, 3.5, 120], aim: [1.2, 0.5, 0] });
  const board = await L.lineUpBoard(knocked.deps, screen, bench.bench, found);
  assert.equal(board.ok, true, board.why);
  const again = knocked.find();
  for (const hole of holes) assert.ok(knocked.landsOff(L.holeRing(board.light, screen, again, hole), hole) < 0.6, hole);
});

test("a fit that's right for part of the board and wrong at a corner is refused", async () => {
  const one = rig({});
  const found = one.find();
  const bench = await L.lineUpBench(one.deps, screen);
  let dots = 0;
  const other = rig({ camera: [3, 3, 120], aim: [2, 0, 0] });
  const late = rig({ picture: (/** @type {number} */ taken, /** @type {any} */ own, /** @type {any} */ shown) => {
    if (shown.kind === "dot") dots += 1;
    return (dots > 21 ? other.bench : own).photo(shown);
  } });
  const done = await L.lineUpBoard(late.deps, screen, bench.bench, found);
  assert.ok(dots > 21, String(dots));
  assert.deepEqual(done, { ok: false, why: "uneven" });
});

test("checking a hole says how far out the light landed", async () => {
  const one = await lined({});
  const good = await L.checkHole(one.deps, screen, one.light2, one.found, "e15");
  assert.equal(good.ok, true);
  assert.ok(good.off < 0.4, String(good.off));
  const skewed = { ...one.light2, h: one.light2.h.map((/** @type {number} */ by, /** @type {number} */ index) => (index === 2 ? by + 30 : by)) };
  const bad = await L.checkHole(one.deps, screen, skewed, one.found, "e15");
  const truly = one.landsOff(L.holeDot(skewed, screen, one.found, "e15"), "e15");
  assert.ok(truly > 1 && Math.abs(bad.off - truly) < 0.4, `${bad.off} said, ${truly} true`);
});

test("a screen that never lights up, or a room too bright for it, is told as unseen", async () => {
  const one = rig({ board: null, strength: 0.01 });
  assert.deepEqual(await L.lineUpBench(one.deps, screen), { ok: false, why: "unseen" });
});

for (const knock of [11, 24, 38, 40]) {
  test(`a camera knocked after ${knock} pictures is refused or lined up where it is now, never where it was`, async () => {
    const other = rig({ board: null, camera: [14, -9, 118] });
    let last = 0;
    const one = rig({ board: null, picture: (/** @type {number} */ taken, /** @type {any} */ bench, /** @type {any} */ shown) => ((last = taken) > knock ? other.bench : bench).photo(shown) });
    const done = await L.lineUpBench(one.deps, screen);
    assert.ok(last > knock, `only ${last} pictures were taken`);
    if (!done.ok) return assert.equal(done.why, "uneven");
    const show = L.benchDot(done.bench, screen, { x: 480, y: 270 });
    const lit = meets(one.light, show.x * screen.width, show.y * screen.height, 0);
    const want = meets(other.camera, 480, 270, 0);
    assert.ok(Math.hypot(lit.x - want.x, lit.y - want.y) < 0.5);
  });
}

test("a screen or camera that goes part way stops it", async () => {
  assert.deepEqual(await L.lineUpBench(rig({ board: null, shows: (/** @type {number} */ count) => count < 5 }).deps, screen), { ok: false, why: "stopped" });
  assert.deepEqual(await L.lineUpBench(rig({ board: null, wanted: () => false }).deps, screen), { ok: false, why: "stopped" });
});

test("a light cut off by the picture's edge, two lights, and a whole room lit up are never one spot", () => {
  const blank = { grey: new Uint8Array(320 * 200).fill(60), width: 320, height: 200 };
  /** @param {number[][]} spots @param {number} [r] */
  const lit = (spots, r = 10) => ({ ...blank, grey: blank.grey.map((tone, at) => (spots.some(([x, y]) => Math.hypot((at % 320) - /** @type {number} */ (x), Math.floor(at / 320) - /** @type {number} */ (y)) < r) ? 200 : tone)) });
  const seen = L.newLight(blank, lit([[100, 80]]));
  assert.ok(Math.hypot(seen.x - 100, seen.y - 80) < 0.5);
  assert.equal(L.newLight(blank, lit([[2, 80]])), null);
  assert.equal(L.newLight(blank, lit([[100, 80], [220, 120]])), null);
  assert.equal(L.newLight(blank, lit([[160, 100]], 90)), null);
  assert.equal(L.newLight(blank, blank), null);
});

test("lights all in one line aren't enough to line up with", () => {
  const pairs = Array.from({ length: 8 }, (_, index) => ({ from: { x: index * 10, y: index * 5 }, to: { x: index * 20, y: index * 10 } }));
  assert.equal(L.fitMost(pairs, 5, 6, 0.6), null);
});

test("a place the screen can't reach is never lit somewhere else", async () => {
  const one = await lined({});
  assert.equal(L.benchDot({ h: [1, 0, 5_000, 0, 1, 0, 0, 0, 1] }, screen, { x: 10, y: 10 }), null);
  assert.equal(L.holeRing({ ...one.light2, h: [1, 0, 5_000, 0, 1, 0, 0, 0, 1] }, screen, one.found, "a1"), null);
  assert.equal(L.holeRing(one.light2, screen, { ...one.found, missing: ["a1"] }, "a1"), null);
});
