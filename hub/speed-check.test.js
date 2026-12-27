// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { aimOf, aimWords, endWords, legsWords, middleOf, mmInPixel, msWords, padsWords, pageRows, runRows, shortWords, speedFrom, swipesOf, turnOf, whenWords } from "./speed-check.js";

/** @typedef {import("./speed-check.js").SpeedRun} SpeedRun */
/** @typedef {import("./speed-check.js").PressLegs} PressLegs */

const fromTheApi = {
  running: null,
  runs: [{
    at: "2026-12-25T08:05:00.000Z",
    end: "done",
    phone: { wide: 390, tall: 844, fps: 118, longestMs: 24, tapMs: 14, pingMs: 9, secure: true, pads: 0, taps: { count: 8, off: 1.8, right: -0.9, down: 1.2 }, swipes: { count: 2, degrees: 4, turn: -3 } },
    presses: [{ from: "phone", count: 5, startMs: 6, toHubMs: 9, hubMs: 1, toWallMs: 11, waitMs: 30, wallMs: 20, drawMs: 74, totalMs: 151, worstMs: 1210 }],
    walls: [{ wide: 1920, tall: 1080, fps: 52, longestMs: 140, step: 1, secure: true, pads: null, pages: [{ page: "weather", openMs: 320, fps: 41, longestMs: 140, drawMs: 12 }, { page: "sky", openMs: 1940, fps: 55, longestMs: 60, drawMs: 9 }, { page: "music", openMs: null, fps: 30, longestMs: 90, drawMs: 9 }, { page: "games", openMs: 210, fps: 58, longestMs: 40, drawMs: 3 }], since: { minutes: 90, stalls: 3, worstMs: 810, page: "sky" } }],
  }],
  titles: { home: "Home", weather: "Weather", sky: "Night sky", music: "Music", games: "Games" },
};
const run = /** @type {SpeedRun} */ (fromTheApi.runs[0]);
const press = /** @type {PressLegs} */ (run.presses[0]);

test("the hub's reply is read strictly, and one bad number drops the lot", () => {
  assert.deepEqual(speedFrom(fromTheApi), fromTheApi);
  const running = { id: "0a1b2c3d", stage: "pages", screens: 1, presses: { phone: 5, pad: 0 }, answered: 5, page: 3, of: 17 };
  assert.deepEqual(speedFrom({ ...fromTheApi, running })?.running, running);
  const wall = run.walls[0];
  for (const bad of [null, {}, { ...fromTheApi, running: {} }, { ...fromTheApi, running: { ...running, id: "<b>" } }, { ...fromTheApi, runs: [{ ...run, end: "odd" }] }, { ...fromTheApi, runs: [{ ...run, at: "yesterday" }] }, { ...fromTheApi, runs: [{ ...run, phone: { ...run.phone, fps: "118" } }] }, { ...fromTheApi, runs: [{ ...run, walls: [{ ...wall, pages: [{ page: 4 }] }] }] }, { ...fromTheApi, runs: [{ ...run, walls: [{ ...wall, since: null }] }] }, { ...fromTheApi, runs: [{ ...run, presses: [{ ...press, from: "wand" }] }] }, { ...fromTheApi, runs: Array(21).fill(run) }]) assert.equal(speedFrom(bad), null, JSON.stringify(bad)?.slice(0, 90));
  assert.deepEqual(speedFrom({ ...fromTheApi, titles: { sky: 4 } })?.titles, {});
});

test("how far off a tap is comes out in millimetres, with the way it leans", () => {
  assert.equal(aimOf([]), null);
  assert.deepEqual(aimOf([{ x: 3 / mmInPixel, y: 4 / mmInPixel }]), { count: 1, off: 5, right: 3, down: 4 });
  assert.deepEqual(aimOf([{ x: 2 / mmInPixel, y: 0 }, { x: -2 / mmInPixel, y: 0 }]), { count: 2, off: 2, right: 0, down: 0 }, "misses either side cancel in the way it leans, not in how far off they are");
  assert.equal(aimWords({ count: 8, off: 1.8, right: -0.9, down: 1.2 }), "About 1.8 mm from the middle, mostly low and to the left.");
  assert.equal(aimWords({ count: 8, off: 0.6, right: 0.6, down: -0.7 }), "About 0.6 mm from the middle, mostly high and to the right.");
  assert.equal(aimWords({ count: 8, off: 1, right: 0.4, down: -0.4 }), "About 1.0 mm from the middle, no one way more than another.");
});

test("a swipe's angle is taken from the line it should have followed, whichever way that goes", () => {
  const right = { x: 1, y: 0 }, up = { x: 0, y: -1 };
  assert.equal(Math.round(turnOf({ went: { x: 100, y: 0 }, want: right })), 0);
  assert.equal(Math.round(turnOf({ went: { x: 100, y: 100 }, want: right })), 45);
  assert.equal(Math.round(turnOf({ went: { x: 10, y: -100 }, want: up })), 6);
  assert.equal(Math.round(turnOf({ went: { x: -100, y: 1 }, want: { x: -1, y: -0.01 } })), -1, "never the long way round");
  assert.deepEqual(swipesOf([{ went: { x: 100, y: 18 }, want: right }, { went: { x: 100, y: -18 }, want: right }]), { count: 2, degrees: 10, turn: 0 });
  assert.equal(swipesOf([]), null);
  assert.deepEqual([middleOf([]), middleOf([9]), middleOf([30, 10, 20]), middleOf([4, 1, 2, 3])], [null, 9, 20, 2]);
});

test("each number says what it is, what was worked out, and what isn't in it", () => {
  assert.equal(legsWords(press), "151 ms in the middle of 5, 1.2 seconds at worst. Of that middle one, in ms: the phone 6, to the hub 9, the hub 1, to the wall 11, waiting while the wall draws 30, the wall's page 20, drawing it 74. The two trips are worked out: half the time there and back.");
  assert.equal(legsWords({ ...press, from: "pad", startMs: 4, toHubMs: 0 }), "151 ms in the middle of 5, 1.2 seconds at worst. Of that middle one, in ms: the server's pad service 4, the hub 1, to the wall 11, waiting while the wall draws 30, the wall's page 20, drawing it 74. “To the wall” is worked out: half the time there and back. The controller's own wireless isn't in it.");
  assert.deepEqual([msWords(999.4), msWords(1_000), msWords(0)], ["999 ms", "1.0 seconds", "0 ms"]);
  assert.equal(padsWords(1, true), "sees a controller");
  assert.equal(padsWords(2, false), "sees 2 controllers");
  assert.equal(padsWords(0, true), "shows no controller: one connected to it has to have a button pressed while the check runs");
  assert.equal(padsWords(null, false), "has no way to see a controller (it isn't on the hub's https address, which some browsers need for that)");
});

test("a run reads as short rows: the phone, his taps, the press, the wall, its slowest pages, its stops and its pads", () => {
  const rows = runRows(run, fromTheApi.titles);
  assert.deepEqual(rows.map((row) => row.name), ["This phone", "Where your taps land", "Controllers, on this phone", "From your phone to the wall", "The wall", "Slowest pages to open", "Stops since it was opened", "Controllers, on the wall's screen"]);
  const said = Object.fromEntries(rows.map((row) => [row.name, row.words]));
  assert.equal(said["This phone"], "118 frames a second, the longest wait 24 ms. A tap shows here in 14 ms. The hub answers it in 9 ms.");
  assert.equal(said["Where your taps land"], "About 1.8 mm from the middle, mostly low and to the left. Your swipes were about 4° off the line.");
  assert.equal(said["The wall"], "52 frames a second, the longest wait 140 ms, at 1920 by 1080. It's gone down to fewer grains by itself, to keep up.");
  assert.equal(said["Slowest pages to open"], "Music never came, Night sky 1.9 seconds, Weather 320 ms.");
  assert.equal(said["Stops since it was opened"], "3 over a quarter of a second in 90 minutes, the longest 810 ms on Night sky.");
  assert.equal(said["Controllers, on the wall's screen"], "Its browser has no way to see a controller.");
  const calm = { ...run.walls[0], since: { minutes: 0, stalls: 0, worstMs: 0, page: null }, step: 0, pages: [] };
  const two = runRows({ ...run, phone: null, presses: [], walls: [calm, calm] }, {});
  assert.deepEqual(two.map((row) => row.name), ["The wall, screen 1", "Stops since it was opened", "Controllers, on screen 1", "The wall, screen 2", "Stops since it was opened", "Controllers, on screen 2"]);
  assert.equal(two[1].words, "None over a quarter of a second in the last minute.");
  assert.deepEqual(pageRows(run, fromTheApi.titles)[1], { name: "Night sky", words: "Opened in 1.9 seconds, 55 frames a second, the longest wait 60 ms" });
  assert.deepEqual(pageRows({ ...run, walls: [] }, {}), []);
});

test("how each run ended is said, and an earlier one is a line", () => {
  assert.equal(endWords(run), "");
  for (const end of ["no wall", "no answer", "taken over", "stopped"]) assert.match(endWords({ ...run, end }), /^[A-Z].*\.$/, end);
  assert.equal(whenWords(run), "25 Dec 08:05");
  assert.equal(shortWords(run), "151 ms phone to wall, wall 52 frames a second, phone 118, taps 1.8 mm off");
  assert.equal(shortWords({ ...run, presses: [], walls: [], phone: null }), "Nothing was measured");
});
