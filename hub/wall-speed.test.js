// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { handClock } from "./wall-look-canvas-rig.js";
import { arrivedAt, createWallSpeed, framesIn, mostWatched, padsSeen, speedAsked, speedLimitMs, stallMs, watchStalls } from "./wall-speed.js";

const id = "0a1b2c3d";

/** @param {any} [more] */
function screen(more = {}) {
  const clock = handClock();
  /** @type {any[]} */
  const sent = [];
  /** @type {string[]} */
  const notes = [];
  const up = { page: /** @type {string | null} */ ("home"), ready: true };
  const arrived = { at: /** @type {number | null} */ (null) };
  const fresh = { times: 0 };
  const pads = { seen: /** @type {number | null} */ (0) };
  const speed = createWallSpeed({
    now: clock.now, frame: clock.ask, after: (run) => { clock.move(9); run(); }, arrived: () => arrived.at, fresh: () => void fresh.times++, up: () => ({ ...up }), cost: () => 12.4, step: () => 1, pads: () => pads.seen, secure: () => true,
    size: () => ({ wide: 1920, tall: 1080 }), send: (body) => void sent.push(body), note: (words) => void notes.push(words), screen: 77, ...more,
  }, () => ({ minutes: 5, stalls: 0, worstMs: 0, page: null }));
  const hear = (/** @type {string} */ doing, n = 0, /** @type {string | null} */ page = null) => speed.heard({ speed: { id, doing, n }, page: page === null ? null : { id: page } });
  return { speed, clock, sent, notes, up, pads, hear, arrived, fresh };
}

test("told a check has begun it says it's there, once, and with none running it does nothing at all", () => {
  const { speed, clock, sent, notes, hear } = screen();
  speed.heard({ page: null });
  speed.rendered();
  assert.deepEqual([sent, notes, clock.waiting()], [[], [], 0], "not even a frame is asked for");
  hear("press");
  hear("press");
  speed.rendered();
  assert.deepEqual(sent, [{ id, screen: 77, here: true }]);
  assert.equal(notes.at(-1), "Speed check");
  speed.heard({ page: null });
  clock.pass(100);
  assert.deepEqual([notes.at(-1), clock.waiting(), speed.going()], ["", 0, false], "and it stops as soon as the check has");
});

test("a press is timed from hearing it to the page being changed, and on to the frame that shows it", () => {
  const { speed, clock, sent, notes, hear, arrived, fresh } = screen();
  hear("press");
  assert.equal(fresh.times, 1, "the browser's own list of what it fetched starts afresh, so it isn't full");
  arrived.at = clock.now() - 31;
  hear("press", 1);
  clock.move(14);
  speed.rendered();
  assert.equal(sent.length, 1, "it isn't on the screen until a frame's been made");
  clock.pass(16);
  assert.deepEqual(sent.at(-1), { id, screen: 77, n: 1, waitMs: 31, wallMs: 14, drawMs: 25 });
  assert.equal(notes.at(-1), "Speed check: press 1");
  speed.rendered();
  clock.pass(100);
  assert.equal(sent.length, 2, "a later redraw isn't that press");
});

test("going through the pages it keeps how long each took to open, its frames and its longest wait, and sends them once", () => {
  const { clock, sent, up, pads, hear } = screen();
  hear("press");
  hear("pages", 0, "weather");
  clock.pass(160);
  Object.assign(up, { page: "weather", ready: false });
  clock.pass(160);
  up.ready = true;
  pads.seen = 1;
  clock.pass(320);
  pads.seen = 0;
  hear("pages", 0, "weather");
  hear("pages", 0, "server");
  clock.pass(16);
  clock.pass(200, 200);
  clock.pass(160);
  hear("send");
  hear("send");
  const wall = sent.at(-1).wall;
  assert.equal(sent.filter((one) => one.wall !== undefined).length, 1);
  assert.deepEqual([wall.wide, wall.tall, wall.step, wall.secure, wall.pads, wall.longestMs], [1920, 1080, 1, true, 1, 200]);
  assert.deepEqual(wall.pages.map((/** @type {any} */ one) => [one.page, one.openMs, one.longestMs]), [["weather", 336, 16], ["server", null, 200]], "one that never came says so");
  assert.ok(wall.pages[0].fps >= 60 && wall.pages[0].fps <= 63 && wall.pages[1].fps < 40, JSON.stringify(wall.pages));
  assert.deepEqual([wall.pages[0].drawMs, wall.pages[1].drawMs], [12, 0]);
  assert.deepEqual(wall.since, { minutes: 5, stalls: 0, worstMs: 0, page: null });
});

test("it never runs on past the longest a check can be, nor keeps more pages than the hub takes", () => {
  const { speed, clock, sent, hear } = screen();
  hear("press");
  for (let i = 0; i < mostWatched + 4; i++) {
    hear("pages", 0, `page${"abcdefghijklmnopqrstuvwxyzab"[i]}${i > 25 ? "x" : ""}`);
    clock.pass(64);
  }
  hear("send");
  assert.equal(sent.at(-1).wall.pages.length, mostWatched);
  clock.pass(speedLimitMs + 5_000, 1_000);
  assert.deepEqual([speed.going(), clock.waiting()], [false, 0]);
});

test("what it's asked is read strictly, so an odd word from anywhere starts nothing", () => {
  assert.deepEqual(speedAsked({ speed: { id, doing: "press", n: 0 } }), { id, doing: "press", n: 0 });
  for (const bad of [null, {}, { speed: null }, { speed: [] }, { speed: { id: "x", doing: "press", n: 0 } }, { speed: { id, doing: "dance", n: 0 } }, { speed: { id, doing: "press", n: -1 } }, { speed: { id, doing: "press" } }]) assert.equal(speedAsked(bad), null, JSON.stringify(bad));
});

test("frames a second and the longest wait come from the times the frames were made", () => {
  assert.deepEqual(framesIn([0, 20, 40, 60]), { fps: 50, longestMs: 20 });
  assert.deepEqual(framesIn([0, 20, 520]), { fps: 4, longestMs: 500 });
  for (const few of [[], [5]]) assert.deepEqual(framesIn(few), { fps: 0, longestMs: 0 });
  assert.deepEqual(framesIn([5, 5]), { fps: 0, longestMs: 0 });
});

test("when an answer reached the browser is the last one for that address, so the wait till the page was free is known", () => {
  const at = (/** @type {string} */ name, /** @type {number} */ responseEnd) => ({ name, responseEnd });
  const entries = [at("https://hub.home/api/wall/jarvis?after=3", 100), at("https://hub.home/api/wall/look/home", 180), at("https://hub.home/api/wall/jarvis?after=4", 200), at("https://hub.home/api/wall/jarvis?after=5", 0)];
  assert.equal(arrivedAt(entries, "/api/wall/jarvis?", 230), 200);
  assert.equal(arrivedAt(entries, "/api/wall/jarvis?", 150), 100);
  assert.equal(arrivedAt([], "/api/wall/jarvis?", 230), null);
});

test("whether a pad can be seen is a count, or nothing for a browser with no way to say, never the pad's name", () => {
  assert.equal(padsSeen({}), null);
  assert.equal(padsSeen({ getGamepads: () => { throw new Error("not allowed here"); } }), null);
  assert.equal(padsSeen({ getGamepads: () => [null, null, null, null] }), 0);
  assert.equal(padsSeen({ getGamepads: () => [null, { id: "Example pad" }] }), 1);
  assert.equal(padsSeen({ getGamepads: () => null }), 0);
  assert.equal(padsSeen({ getGamepads: () => Array(9).fill({}) }), 4);
});

test("long stops are counted from when the page opened, with the longest and the page that was up", () => {
  let at = 0;
  let up = "home";
  /** @type {(ms: number) => void} */
  let seen = () => {};
  const since = watchStalls({ now: () => at, up: () => up, observe: (run) => void (seen = run) });
  assert.deepEqual(since(), { minutes: 0, stalls: 0, worstMs: 0, page: null });
  seen(stallMs - 1);
  up = "sky";
  seen(610.4);
  up = "server";
  seen(stallMs);
  at = 125_000;
  assert.deepEqual(since(), { minutes: 2, stalls: 2, worstMs: 610, page: "sky" });
});
