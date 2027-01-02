// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { filmed, finer, lensAt, seenAt, solidOf, viewOf } from "./scan-draw.js";

const here = new URL("./", import.meta.url);
const built = await build({ stdin: { contents: 'export * from "./point.ts"; export * from "./light-flow.ts"; export * from "./words.ts"; export { inkAt } from "./mat.ts"; export * from "./ui/light-panel.tsx"; export * as said from "../benchlight/camera-flow.ts";', resolveDir: new URL("./src/scan/", here).pathname, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", jsx: "automatic", jsxImportSource: "preact", absWorkingDir: here.pathname });
const S = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

/** @typedef {[number, number, number]} Three */
const screen = { width: 1920, height: 1080, nth: 1 };
/** @type {import("./scan-draw.js").Block[]} */
const blocks = [{ low: [-41, -27, 0], high: [41, 27, 9], colour: () => [225, 220, 210] }, { low: [-20, -10, 9], high: [30, 10, 24], colour: () => [60, 130, 80] }];
const solid = finer(solidOf(blocks), 3);
const scene = { ink: S.inkAt, blocks };
const phone = lensAt([60, -300, 280], [0, 0, 5], 0.05, 0.78, 800, 450);
const lamp = lensAt([-150, -420, 620], [0, 10, 0], 0.15, 1.4, 1920, 1080);
const film = filmed(scene, phone, lamp, 2);
/** @type {Three[]} */
const spots = [[-38, -24, 9], [38, 24, 9], [0, 0, 24], [28, -8, 24], [-30, 20, 9], [0, -60, 0]];

/** @param {(show: any) => any} taken @param {any} [over] */
function bench(taken, over = {}) {
  /** @type {any[]} */
  const shows = [];
  /** @type {any} */
  let now = { kind: "dark" };
  const deps = { show: async (/** @type {any} */ show) => (shows.push(show), (now = show), true), picture: async () => taken(now), tell: () => undefined, wanted: () => true, ...over };
  return { deps, shows };
}
/** @param {any} lined @param {typeof lamp} [real] */
function missed(lined, real = lamp) {
  return Math.max(...spots.map((at) => {
    const [want, beside, got] = [seenAt(real, at), seenAt(real, [at[0] + 1, at[1], at[2]]), S.onLamp(lined, at)];
    assert.ok(want !== null && beside !== null && got !== null);
    return Math.hypot(got.x - want.x, got.y - want.y) / Math.hypot(beside.x - want.x, beside.y - want.y);
  }));
}

test("a slanted light is lined up with a thing that isn't flat, to about 1 mm, on top and on the mat", async () => {
  /** @type {number[][]} */
  const told = [];
  const { deps, shows } = bench(film, { tell: (/** @type {number} */ done, /** @type {number} */ of) => told.push([done, of]) });
  const out = await S.lineUpLight(deps, screen, solid, null);
  assert.equal(out.ok, true, out.why);
  assert.ok(missed(out.lamp) < 1.2, `${missed(out.lamp)} mm`);
  assert.ok(out.off < 1, `${out.off}`);
  assert.equal(out.lamp.flip, false);
  assert.deepEqual(shows[0], { kind: "dark" });
  assert.ok(told.every(([done, of], n) => done === n + 1 && done <= of));
});

test("it won't guess: no mat, no light, a thing that's been moved, a screen that goes", async () => {
  const blank = { width: 800, height: 450, data: new Uint8ClampedArray(800 * 450 * 4).fill(90) };
  assert.deepEqual(await S.lineUpLight(bench(() => blank).deps, screen, solid, null), { ok: false, why: "mat" });
  const still = film({ kind: "dark" });
  assert.deepEqual(await S.lineUpLight(bench(() => still).deps, screen, solid, null), { ok: false, why: "unseen" });
  for (const by of [[15, 0, 0], [0, 12, 0]]) {
    const before = { ...solid, positions: solid.positions.map((v, i) => v + by[i % 3]) };
    assert.deepEqual(await S.lineUpLight(bench(film).deps, screen, before, null), { ok: false, why: "uneven" }, `moved ${by}`);
  }
  let left = 9;
  assert.deepEqual(await S.lineUpLight(bench(film, { show: async () => (left -= 1) > 0 }).deps, screen, solid, null), { ok: false, why: "stopped" });
  assert.deepEqual(await S.lineUpLight(bench(film, { wanted: () => false }).deps, screen, solid, null), { ok: false, why: "stopped" });
});

const exact = (/** @type {typeof lamp} */ one, flip = false) => ({ screen, ...viewOf(one), flip });
/** @param {typeof lamp} one @param {boolean} flip */
function pairsOf(one, flip) {
  return [-90, -45, 0, 45, 90].flatMap((x) => [-60, -20, 20, 60].map((y) => {
    const at = /** @type {Three} */ ([x, y, Math.abs(x) < 50 && Math.abs(y) < 30 ? 9 + (Math.abs(x) < 20 ? 15 : 0) : 0]);
    const spot = seenAt(one, at);
    assert.ok(spot !== null);
    return { x: flip ? 1920 - spot.x : spot.x, y: spot.y, at };
  }));
}

test("a picture the projector turns round for a mirror still lines up, and a few dots that went astray are left out", () => {
  const turned = S.fitLamp(pairsOf(lamp, true), screen);
  assert.equal(turned?.flip, true);
  const back = S.onLamp(turned, [0, 0, 24]);
  const want = seenAt(lamp, [0, 0, 24]);
  assert.ok(want !== null && Math.hypot(back.x - (1920 - want.x), back.y - want.y) < 1);
  const astray = pairsOf(lamp, false);
  for (const n of [3, 9, 16]) astray[n].x += 160;
  assert.ok(missed(S.fitLamp(astray, screen)) < 0.3);
  for (const pair of astray) pair.y += (pair.x * 7919) % 400;
  assert.equal(S.fitLamp(astray, screen), null);
  assert.equal(S.fitLamp(pairsOf(lamp, false).slice(0, 5), screen), null);
});

test("a spot in the thing's own shadow isn't one the light reaches, and one off the picture gets no dot", () => {
  const lined = exact(lamp);
  assert.equal(S.lampReaches(lined, solid, [0, 0, 24]), true);
  assert.equal(S.lampReaches(lined, solid, [0, -27, 5]), true);
  assert.equal(S.lampReaches(lined, solid, [0, 27, 3]), false);
  assert.equal(S.lampReaches(lined, solid, [0, 0, 0]), false);
  assert.equal(S.dotFor(lined, [2000, 0, 0], 3), null);
  const dot = S.dotFor(lined, [0, 0, 24], 3);
  const [want, edge] = [seenAt(lamp, [0, 0, 24]), seenAt(lamp, [3, 0, 24])];
  assert.ok(want !== null && edge !== null && dot !== null);
  assert.ok(Math.abs(dot.x * 1920 - want.x) < 0.01 && Math.abs(dot.y * 1080 - want.y) < 0.01);
  assert.ok(Math.abs(dot.r * 1080 - Math.hypot(edge.x - want.x, edge.y - want.y)) < 1.5, "about 3 mm");
});

test("the light's middle is found on the black and white mat, not pulled to the white", () => {
  const wide = 60;
  const before = Float32Array.from({ length: wide * wide }, (_, i) => (i % wide < 30 ? 20 : 180));
  const after = before.map((v, i) => (Math.hypot((i % wide) - 30, Math.floor(i / wide) - 30) < 9 ? v * 1.6 : v));
  const at = S.litMiddle(before, after, wide, wide, { x: 33, y: 30, wide: 18 });
  assert.ok(Math.abs(at.x - 30) < 1 && Math.abs(at.y - 30) < 0.5, `${at.x}`);
});

const from = { shift: [5, -3, 0.5], by: 1.01, lenses: [{ camera: 2, width: 800, height: 450, lens: { f: 1 } }] };
const made = { positions: Float32Array.of(0, 0, 0, 1.01, 0, 0, 0, 1.01, 0), indices: Uint32Array.of(0, 1, 2), from };

test("a tap on the model is turned back into a place on the mat, and only the same camera's zoom is used again", () => {
  assert.deepEqual(S.onMat(from, [1.01, 2.02, 0]).map((/** @type {number} */ v) => Math.round(v * 1e6) / 1e6), [6, -1, 0.5]);
  assert.deepEqual([...S.matSolid(made).positions].map((v) => Math.round(v * 1e4) / 1e4), [5, -3, 0.5, 6, -3, 0.5, 5, -2, 0.5]);
  assert.deepEqual(S.lensFor(from, 2, { width: 800, height: 450 }), { f: 1 });
  assert.equal(S.lensFor(from, 1, { width: 800, height: 450 }), null);
  assert.equal(S.lensFor(from, 2, { width: 450, height: 800 }), null);
});

/** @param {any} [over] */
function flowRig(over = {}) {
  /** @type {any[]} */
  const shows = [];
  const hub = { screen: /** @type {any} */ ({ ...screen }), painted: true, fail: /** @type {any} */ (null), ready: 0, lined: /** @type {any} */ ({ ok: true, lamp: "the lamp", off: 1.4 }), reach: true, dot: /** @type {any} */ ({ kind: "dot", x: 0.5, y: 0.5, r: 0.01 }), places: /** @type {any[]} */ ([]), lens: /** @type {any} */ (undefined) };
  const flow = S.createLightFlow({
    hub: {
      show: async (/** @type {any} */ show) => (shows.push(show), hub.fail ?? { ok: true, seq: shows.length, screen: hub.screen }),
      shown: async () => hub.fail ?? { ok: true, shown: hub.painted, screen: hub.screen },
    },
    sums: async () => ({
      lineUpLight: async (/** @type {any} */ deps, /** @type {any} */ _screen, /** @type {any} */ _solid, /** @type {any} */ lens) => {
        hub.lens = lens;
        deps.tell(1, 2);
        await deps.show(hub.dot);
        return hub.lined;
      },
      dotFor: (/** @type {any} */ _lamp, /** @type {any} */ at) => (hub.places.push(at), hub.dot),
      lampReaches: () => hub.reach,
    }),
    picture: async () => ({ width: 800, height: 450, data: new Uint8ClampedArray(0) }),
    camera: () => 2,
    leaveReady: () => void (hub.ready += 1),
    changed: () => undefined,
    ...over,
  });
  return { flow, hub, shows };
}

test("lined up, each tap lights that place, the light can go off, and leaving gives the screen back", async () => {
  const { flow, hub, shows } = flowRig();
  await flow.point([0, 0, 0]);
  assert.deepEqual(shows, [], "nothing's lit before it's lined up");
  assert.equal(await flow.lineUp(made), true);
  assert.deepEqual(hub.lens, { f: 1 });
  assert.deepEqual(shows.map((one) => one.kind), ["dark", "dot", "dark"]);
  assert.deepEqual([flow.view().ready, flow.view().wrong], [true, false]);
  assert.match(flow.view().words, /Tap the model.*about 1 mm out/);
  await flow.point([1.01, 2.02, 0]);
  assert.deepEqual([shows.at(-1), flow.view().lit, flow.view().words], [hub.dot, true, null]);
  assert.ok(Math.abs(hub.places[0][0] - 6) < 1e-9, "in the mat's own places");
  await flow.dark();
  assert.deepEqual([shows.at(-1), flow.view().lit, flow.view().ready], [{ kind: "dark" }, false, true]);
  flow.stop(null);
  flow.stop(null);
  assert.deepEqual([hub.ready, flow.view()], [1, S.noLight]);
});

test("a spot it can't reach puts the light out and says so", async () => {
  const { flow, hub, shows } = flowRig();
  await flow.lineUp(made);
  hub.reach = false;
  await flow.point([0, 0, 0]);
  assert.deepEqual([shows.at(-1), flow.view().lit, flow.view().words, flow.view().wrong], [{ kind: "dark" }, false, S.behindLightWords, true]);
  hub.dot = null;
  await flow.point([0, 0, 0]);
  assert.equal(flow.view().words, S.noLightThereWords);
  assert.equal(flow.view().ready, true);
});

test("no screen, a login that's gone, a screen that's changed and a light that went out are each said", async () => {
  const { flow, hub } = flowRig();
  hub.screen = null;
  assert.equal(await flow.lineUp(made), false);
  assert.deepEqual([flow.view().words, flow.view().ready, flow.view().busy], [S.said.noScreenWords, false, false]);
  hub.screen = { ...screen };
  hub.fail = { ok: false, words: "Log in.", login: true };
  await flow.lineUp(made);
  assert.deepEqual([flow.view().words, flow.view().login], ["Log in.", true]);
  hub.fail = null;
  hub.lined = { ok: false, why: "uneven" };
  assert.equal(await flow.lineUp(made), false);
  assert.equal(flow.view().words, S.lightWhys.uneven);
  hub.lined = { ok: true, lamp: {}, off: 0.2 };
  await flow.lineUp(made);
  await flow.point([0, 0, 0]);
  await flow.hold();
  assert.equal(flow.view().lit, true);
  hub.painted = false;
  await flow.hold();
  assert.deepEqual([flow.view().lit, flow.view().words, flow.view().ready], [false, S.said.wentOutWords, true]);
  hub.painted = true;
  hub.screen = { ...screen, nth: 2 };
  await flow.point([0, 0, 0]);
  assert.deepEqual([flow.view().words, flow.view().ready], [S.said.newSizeWords, false]);
});

test("leaving part way stops it, whatever comes back later", async () => {
  /** @type {any} */
  let done = null;
  const { flow, hub } = flowRig({ picture: () => new Promise((give) => (done = give)) });
  const going = flow.lineUp(made);
  for (let n = 0; n < 20; n += 1) await Promise.resolve();
  flow.stop("The camera went off.");
  done({ width: 800, height: 450, data: new Uint8ClampedArray(0) });
  assert.equal(await going, false);
  assert.deepEqual([flow.view().words, flow.view().wrong, flow.view().ready, hub.ready], ["The camera went off.", true, false, 1]);
});

test("the screen's handed back when he leaves while it's still being told what to show", async () => {
  /** @type {any} */
  let give = null;
  const { flow, hub } = flowRig({ hub: { show: () => new Promise((done) => (give = done)), shown: async () => ({ ok: true, shown: true, screen }) } });
  const going = flow.lineUp(made);
  flow.stop(null);
  give({ ok: true, seq: 1, screen });
  assert.equal(await going, false);
  assert.equal(hub.ready, 2, "once as he left and once after the late one landed");
});

test("it isn't ready if the last dot wouldn't go out", async () => {
  let shows = 0;
  const { flow } = flowRig({ hub: { show: async () => ((shows += 1) < 3 ? { ok: true, seq: shows, screen } : { ok: false, words: "Away.", login: false }), shown: async () => ({ ok: true, shown: true, screen }) } });
  assert.equal(await flow.lineUp(made), false);
  assert.deepEqual([flow.view().ready, flow.view().words], [false, "Away."]);
});

test("a thing with no level spots to check against is refused with its own reason, and soon", async () => {
  const cone = { positions: /** @type {number[]} */ ([]), indices: /** @type {number[]} */ ([]) };
  for (let n = 0; n <= 60; n += 1) for (let r = 0; r <= 40; r += 1) cone.positions.push(Math.cos((n * Math.PI) / 30) * r, Math.sin((n * Math.PI) / 30) * r, (40 - r) * 0.7);
  for (let n = 0; n < 60; n += 1) for (let r = 0; r < 40; r += 1) {
    const at = n * 41 + r;
    cone.indices.push(at, at + 1, at + 42, at, at + 42, at + 41);
  }
  const began = Date.now();
  const out = await S.lineUpLight(bench(film).deps, screen, cone, null);
  assert.equal(out.why, "shape");
  assert.ok(Date.now() - began < 8_000);
});

test("every reason has words, and the page keeps a light up only while one's lit", () => {
  for (const why of ["mat", "unseen", "few", "uneven", "shape", "stopped"]) assert.ok(S.lightWhys[why].length > 20, why);
  const page = readFileSync(new URL("src/scan/ui/scan-page.tsx", here), "utf8");
  assert.match(page, /if \(!light\.lit\) return;\n    const holding = window\.setInterval\(\(\) => void lamp\.hold\(\), holdEveryMs\);/);
  assert.match(page, /holdEveryMs = 30_000;/);
  assert.match(page, /const lining = lined\.current;[^]*?lamp\.stop\(lining \? words : null\);/);
});
