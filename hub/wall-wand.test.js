// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { pointerIdleMs, pointerShown } from "./wall-cards.js";
import { orbitSlots } from "./wall-logic.js";
import { backoffMostMs, backoffMs, dropBox, dropPath, ease, flingMs, flingState, freshGestures, holdLit, holdMostMs, nextPollMs, orbitAngles, pageBox, pointable, pointingOf, readGesture, readWand, seenMost, seenSince, settleMs, spinMs, spinNow, spunSlots, stageSpot, twistSpin, unchangedGapMs, wandAddress, wandOn } from "./wall-wand.js";

const orbit = { cx: 640, cy: 375, rx: 440, ry: 245 };

/**
 * @param {Record<string, unknown>} fields
 * @returns {Record<string, unknown>}
 */
function answer(fields = {}) {
  return { seq: 5, at: "2026-11-28T18:00:00.000Z", x: 0, y: 0, active: true, gestures: [], ...fields };
}

test("the wand is on only when the picture says exactly true", () => {
  assert.equal(wandOn({ wand: true }), true);
  for (const picture of [{ wand: "true" }, { wand: 1 }, {}, null, undefined, [true], { remote: true }]) assert.equal(wandOn(picture), false);
});

test("aim maps from -1..1 onto the 1280 by 720 stage and is clamped", () => {
  assert.deepEqual(stageSpot(0, 0), { x: 640, y: 360 });
  assert.deepEqual(stageSpot(-1, -1), { x: 0, y: 0 });
  assert.deepEqual(stageSpot(1, 1), { x: 1280, y: 720 });
  assert.deepEqual(stageSpot(0.5, -0.5), { x: 960, y: 180 });
  assert.deepEqual(stageSpot(4, -9), { x: 1280, y: 0 });
});

test("a wand answer is read strictly, dropping only the odd gestures", () => {
  const read = readWand(answer({ gestures: [{ seq: 7, kind: "tap" }, { seq: 6, kind: "twist", turns: 0.25 }, { seq: 8, kind: "wave" }, { seq: 9, kind: "twist" }, { seq: 10, kind: "flick-up", page: "Server!" }, { seq: 11, kind: "flick-up", page: "server" }, null, { seq: 1.5, kind: "tap" }] }));
  assert.ok(read !== null);
  assert.equal(read.dropped, 5);
  assert.deepEqual(read.view.gestures.map((one) => one.seq), [6, 7, 11]);
  assert.deepEqual(read.view.gestures[2], { seq: 11, kind: "flick-up", page: "server", turns: 0 });
  for (const bad of [null, [], "x", answer({ seq: "5" }), answer({ seq: 1.2 }), answer({ at: 5 }), answer({ active: "yes" }), answer({ gestures: {} })]) assert.equal(readWand(bad), null);
});

test("a wand answer with an odd aim keeps its gestures but stops aiming", () => {
  const read = readWand(answer({ x: Number.NaN, gestures: [{ seq: 3, kind: "tap" }] }));
  assert.ok(read !== null);
  assert.equal(read.view.active, false);
  assert.equal(read.view.gestures.length, 1);
  assert.equal(readWand(answer({ x: 3, y: -3 }))?.view.x, 1);
  assert.equal(readWand(answer({ x: 3, y: -3 }))?.view.y, -1);
});

test("each gesture kind is read, and twist turns are clamped", () => {
  assert.deepEqual(readGesture({ seq: 1, kind: "twist", turns: 4 }), { seq: 1, kind: "twist", page: null, turns: 1 });
  assert.deepEqual(readGesture({ seq: 1, kind: "twist", turns: -4 }), { seq: 1, kind: "twist", page: null, turns: -1 });
  for (const kind of ["tap", "flick-down", "hold-start", "hold-end"]) assert.deepEqual(readGesture({ seq: 2, kind, page: "server", turns: 1 }), { seq: 2, kind, page: null, turns: 0 });
  assert.equal(readGesture({ seq: 2, kind: "flick-up" }), null);
  assert.equal(readGesture({ seq: 2, kind: "flick-up", page: "x".repeat(41) }), null);
  assert.equal(readGesture({ seq: 2, kind: "twist", turns: Infinity }), null);
});

test("gestures already waiting when the wall starts are never acted on", () => {
  const gestures = [{ seq: 1, kind: /** @type {const} */ ("tap"), page: null, turns: 0 }];
  const first = freshGestures(gestures, [], true);
  assert.deepEqual(first.fresh, []);
  assert.deepEqual(first.seen, ["1:tap"]);
  const again = freshGestures([...gestures, { seq: 2, kind: "twist", page: null, turns: 0.5 }], first.seen, false);
  assert.deepEqual(again.fresh.map((one) => one.seq), [2]);
  assert.deepEqual(freshGestures(gestures, again.seen, false).fresh, []);
});

test("the gestures seen are capped", () => {
  const many = Array.from({ length: 100 }, (_, i) => ({ seq: i, kind: /** @type {const} */ ("tap"), page: null, turns: 0 }));
  const kept = freshGestures(many, [], false);
  assert.equal(kept.fresh.length, 100);
  assert.equal(kept.seen.length, seenMost);
  assert.equal(kept.seen.at(-1), "99:tap");
});

test("what's pointed at goes in the query as kind:key, or none", () => {
  assert.equal(pointingOf({ kind: "item", key: "train" }), "item:train");
  assert.equal(pointingOf({ kind: "card", key: "server" }), "card:server");
  assert.equal(pointingOf({ kind: "firefly", key: "2" }), "firefly:2");
  assert.equal(pointingOf({ kind: "tab", key: "memory" }), "tab:memory");
  assert.equal(pointingOf({ kind: "spot", key: "home-server" }), "spot:spot", "what's in a drawing is never named to the hub");
  assert.equal(pointingOf({ kind: "more", key: "more" }), "more:more");
  assert.deepEqual([pointingOf({ kind: "place", key: "play" }), pointingOf({ kind: "page", key: "music" }), pointingOf({ kind: "mail", key: "mail" })], ["place:play", "page:music", "mail:mail"]);
  assert.equal(pointingOf({ kind: "fit", key: "fit" }), "none:");
  assert.equal(pointingOf(null), "none:");
  assert.equal(pointingOf({ kind: "item", key: "a&b=c" }), "none:");
  assert.equal(pointingOf({ kind: "item", key: "k".repeat(65) }), "none:");
  assert.equal(wandAddress(12, "item:train"), "/api/wall/wand?after=12&pointing=item%3Atrain");
  assert.equal(wandAddress(-1, "none:"), "/api/wall/wand?after=-1&pointing=none%3A");
});

test("polling goes again at once after news and backs off after failures", () => {
  const view = { seq: 6, at: "", x: 0, y: 0, active: true, gestures: [] };
  assert.equal(nextPollMs(5, view), 0);
  assert.equal(nextPollMs(6, view), unchangedGapMs);
  assert.deepEqual([0, 1, 2, 3, 4].map(backoffMs), [0, 1000, 2000, 4000, 8000]);
  assert.equal(backoffMs(50), backoffMostMs);
});

test("a twist turns the orbit by whole slots, at least one", () => {
  assert.equal(twistSpin(0, 0.25, 8), 0.25);
  assert.equal(twistSpin(0, 0.3, 8), 0.25);
  assert.equal(twistSpin(0, 0.02, 8), 0.125);
  assert.equal(twistSpin(0, -0.02, 8), -0.125);
  assert.equal(twistSpin(0.25, -1, 4), -0.75);
  assert.equal(twistSpin(0.5, 0, 8), 0.5);
  assert.equal(twistSpin(0.5, 0.4, 0), 0.5);
  assert.equal(twistSpin(0, 9, 4), 1);
});

test("a spun orbit with no spin is the remote's orbit", () => {
  for (const count of [1, 3, 6, 8]) assert.deepEqual(spunSlots(count, orbit, 0).map(({ x, y, side }) => ({ x, y, side })), orbitSlots(count, orbit));
});

test("a whole slot of spin moves each item into the next one's place", () => {
  const before = spunSlots(4, orbit, 0);
  const after = spunSlots(4, orbit, 0.25);
  assert.deepEqual(after.map(({ x, y }) => ({ x, y })), [1, 2, 3, 0].map((i) => ({ x: before[i].x, y: before[i].y })));
  assert.deepEqual(after.map((one) => one.side), ["right", "bottom", "left", "top"]);
  const angles = orbitAngles(4, 0.25);
  assert.ok(Math.abs(angles[0]) < 1e-9);
});

test("the spin eases from where it was to where it's going", () => {
  const spinning = { from: 0, to: 0.25, at: 1000 };
  assert.deepEqual(spinNow(null, 0.5, 0), { spin: 0.5, done: true });
  assert.deepEqual(spinNow(spinning, 0, 1000), { spin: 0, done: false });
  assert.equal(spinNow(spinning, 0, 1000 + spinMs / 2).spin, 0.125);
  assert.deepEqual(spinNow(spinning, 0, 1000 + spinMs), { spin: 0.25, done: true });
  assert.equal(ease(-1), 0);
  assert.equal(ease(2), 1);
  assert.ok(ease(0.25) < 0.25 && ease(0.75) > 0.75);
});

test("a fling lands when the hub has opened that page, and is forgotten after a while", () => {
  const fling = { page: "server", at: 1000 };
  assert.equal(flingState(fling, null, 1500), "waiting");
  assert.equal(flingState(fling, "train", 1500), "waiting");
  assert.equal(flingState(fling, "server", 1500), "landed");
  assert.equal(flingState(fling, "server", 1000 + flingMs + 1), "gone");
  assert.equal(flingState(null, "server", 0), "gone");
});

test("the listening ring stays lit until the hold ends, at most a while", () => {
  assert.equal(holdLit(null, 0), false);
  assert.equal(holdLit({ at: 100 }, 100), true);
  assert.equal(holdLit({ at: 100 }, 100 + holdMostMs - 1), true);
  assert.equal(holdLit({ at: 100 }, 100 + holdMostMs), false);
  assert.equal(holdLit({ at: 100 }, 50), false);
});

test("flick down drops what's pointed at, else the open card, else the open page", () => {
  const item = { left: 10, top: 20, width: 30, height: 40 };
  const card = { left: 700, top: 96, width: 520, height: 420 };
  assert.equal(dropBox(item, card, true), item);
  assert.equal(dropBox(null, card, true), card);
  assert.equal(dropBox(null, null, true), pageBox);
  assert.equal(dropBox(null, null, false), null);
});

test("the drop falls to a phone just below and stays on the stage", () => {
  assert.deepEqual(dropPath({ left: 100, top: 100, width: 200, height: 100 }), { phone: { x: 200, y: 310 }, dx: 0, dy: 160 });
  const low = dropPath({ left: 1200, top: 600, width: 200, height: 100 });
  assert.deepEqual(low.phone, { x: 1240, y: 670 });
});

test("the hub's answers before and after the first move are both read, with at null until someone aims", () => {
  const before = readWand({ seq: 0, at: null, x: 0, y: 0, active: false, gestures: [] });
  assert.deepEqual(before, { view: { seq: 0, at: null, x: 0, y: 0, active: false, gestures: [] }, dropped: 0 });
  const tapped = readWand({ seq: 1, at: null, x: 0, y: 0, active: false, gestures: [{ seq: 1, kind: "tap" }] });
  assert.deepEqual(tapped?.view.gestures, [{ seq: 1, kind: "tap", page: null, turns: 0 }]);
  const after = readWand({ seq: 2, at: new Date(1_000).toISOString(), x: 0.5, y: -0.5, active: true, gestures: [{ seq: 1, kind: "tap" }] });
  assert.deepEqual(after?.view, { seq: 2, at: "1970-01-01T00:00:01.000Z", x: 0.5, y: -0.5, active: true, gestures: [{ seq: 1, kind: "tap", page: null, turns: 0 }] });
  for (const bad of [{ seq: 0, x: 0, y: 0, active: false, gestures: [] }, answer({ at: undefined }), answer({ at: 0 })]) assert.equal(readWand(bad), null);
});

test("after the hub restarts and its seq goes back, the gestures already seen are forgotten so new ones are acted on", () => {
  const seen = ["7:tap", "8:twist"];
  assert.deepEqual(seenSince(seen, 8, 9), seen);
  assert.deepEqual(seenSince(seen, 8, 8), seen);
  assert.deepEqual(seenSince(seen, 8, 1), []);
  const gestures = [{ seq: 7, kind: /** @type {const} */ ("tap"), page: null, turns: 0 }];
  assert.deepEqual(freshGestures(gestures, seenSince(seen, 8, 7), false).fresh, gestures);
  assert.deepEqual(freshGestures(gestures, seenSince(seen, 6, 7), false).fresh, []);
});

test("pages private right now in guest mode are left out of what the pointer can reach", () => {
  const boxes = [{ key: "server", box: pageBox }, { key: "deals", box: pageBox }, { key: "train", box: pageBox }];
  assert.deepEqual(pointable(boxes, []).map((one) => one.key), ["server", "deals", "train"]);
  assert.deepEqual(pointable(boxes, ["deals", "server"]).map((one) => one.key), ["train"]);
  assert.deepEqual(pointable(boxes, ["media"]).map((one) => one.key), ["server", "deals", "train"]);
});

test("the redraws the wall schedules land just after the pointer fades and the listening ring's cap, so neither is left stale", () => {
  const at = 1_000_000;
  assert.ok(settleMs > 0 && settleMs < 250);
  assert.equal(pointerShown(at, at + pointerIdleMs - 1), true);
  assert.equal(pointerShown(at, at + pointerIdleMs + settleMs), false);
  assert.equal(holdLit({ at }, at + holdMostMs - 1), true);
  assert.equal(holdLit({ at }, at + holdMostMs + settleMs), false);
});
