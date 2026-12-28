// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createMap, reachMm } from "./drive-map.js";
import { ghostAt, lapWords, lineHalfMm, newsWords, raceKeys, raceMenu, raceWords, readRace, ringMm, trackOf } from "./drive-race.js";
import { fakeCanvas, lookOf } from "./drive-rig.js";

/** @typedef {import("./drive-race.js").Race} Race */
const colours = { back: "back", line: "line", soft: "soft", ink: "ink", accent: "accent", ghost: "ghost" };
/** @param {Partial<Race>} [more] @returns {Race} */
const raceOf = (more = {}) => ({
  v: 1, n: 1, racing: true, lined: true, start: { x: 0, y: 120, turn: 0 }, finish: null, rings: [{ x: 0, y: 600 }, { x: 400, y: 600 }], next: 0, lapMs: 1000,
  best: { ms: 4000, top: 60, path: [[0, 0, 120, 0], [2000, 0, 620, 350], [4000, 400, 620, 10]] }, last: null, laps: 1,
  ...more,
});
const keys = (/** @type {import("./drive-menu.js").Menu} */ menu) => menu.groups.flatMap((group) => group.rows.map((row) => row.key));
const labels = (/** @type {import("./drive-menu.js").Menu} */ menu) => menu.groups.map((group) => group.label).join("\n");

test("the ghost is where the best lap was at this moment, turning the short way round, and waits at the end", () => {
  const { path } = /** @type {NonNullable<Race["best"]>} */ (raceOf().best);
  assert.deepEqual(ghostAt(path, 0), { x: 0, y: 120, turn: 0 });
  assert.deepEqual(ghostAt(path, 1000), { x: 0, y: 370, turn: 355 });
  assert.deepEqual(ghostAt(path, 3000), { x: 200, y: 620, turn: 0 });
  assert.deepEqual(ghostAt(path, 9000), { x: 400, y: 620, turn: 10 });
  assert.equal(ghostAt([], 100), null);
});

test("lap times read to a tenth, past a minute as well", () => {
  assert.deepEqual([lapWords(0), lapWords(14_249), lapWords(59_940), lapWords(59_960), lapWords(65_000), lapWords(125_430)], ["0.0 s", "14.2 s", "59.9 s", "1:00.0", "1:05.0", "2:05.4"]);
});

test("each thing that can happen in a race is said in a few words", () => {
  assert.equal(raceWords(null, null, false), "");
  assert.equal(raceWords(raceOf({ racing: false }), null, true), "");
  assert.equal(raceWords(raceOf({ lapMs: null, best: null }), null, false), "Cross the line to start");
  assert.equal(raceWords(raceOf(), 1230, false), "Lap 1.2 s, best 4.0 s");
  assert.match(raceWords(raceOf({ lined: false }), null, false), /start line/);
  const last = (/** @type {any} */ more) => raceWords(raceOf({ last: { i: 1, kind: "slower", ms: 5000, offMs: 1000, ...more } }), 100, true);
  assert.deepEqual([last({}), last({ offMs: 20 }), last({ offMs: 0 }), last({ kind: "best" }), last({ kind: "first" })], ["5.0 s, 1.0 s off your best", "5.0 s, 0.1 s off your best", "5.0 s, level with your best", "New best, 5.0 s", "5.0 s. Now race your ghost"]);
  assert.match(last({ kind: "missed" }), /doesn't count/);
  assert.equal(newsWords(null), "");
});

test("the race menu only offers what can be done now", () => {
  assert.deepEqual([keys(raceMenu(null)), keys(raceMenu(raceOf({ racing: false, best: null })))], [["main", "race:start"], ["main", "race:start"]]);
  const first = raceMenu(raceOf({ best: null, lapMs: null }));
  assert.deepEqual([keys(first), first.groups[1].rows[0].off], [["main", "race:finish", "race:start", "race:stop"], true]);
  assert.equal(raceMenu(raceOf({ best: null })).groups[1].rows[0].off, false);
  assert.deepEqual(keys(raceMenu(raceOf({ best: null, lined: false }))), ["main", "race:start", "race:stop"]);
  assert.deepEqual(keys(raceMenu(raceOf({ racing: false }))), ["main", "race:again", "race:here", "race:start"]);
  assert.deepEqual(keys(raceMenu(raceOf({ racing: false, lined: false }))), ["main", "race:here", "race:start"], "a real robot that's been restarted can't just carry on");
  assert.deepEqual(keys(raceMenu(raceOf())), ["main", "race:here", "race:start", "race:stop"]);
  assert.match(labels(raceMenu(raceOf({ racing: false }))), /best is 4\.0 s, at 60% top speed/);
  assert.match(labels(raceMenu(raceOf({ laps: 6 }))), /6 laps since it was lined up/);
  assert.doesNotMatch(labels(raceMenu(raceOf({ laps: 1 }))), /laps since/);
  assert.deepEqual([/start again/.test(labels(raceMenu(raceOf(), true))), /start again/.test(labels(raceMenu(raceOf())))], [true, false], "only the pretend one's put back exactly by starting again");
  const said = [null, raceOf(), raceOf({ best: null }), raceOf({ racing: false })].flatMap((race) => keys(raceMenu(race))).filter((key) => key !== "main").map((key) => key.replace("race:", ""));
  assert.deepEqual([...new Set(said)].sort(), [...raceKeys].sort());
});

test("the hub and the page mean the same things: every press is one the hub knows, and the lines and rings are the size it checks", () => {
  const hub = readFileSync(new URL("../api/src/modules/drive/race.ts", import.meta.url), "utf8");
  assert.deepEqual(JSON.parse(/raceDoes: readonly RaceDo\[\] = (\[[^\]]*\])/.exec(hub)?.[1] ?? "[]"), [...raceKeys]);
  assert.deepEqual([Number(/lineHalfMm = (\d+)/.exec(hub)?.[1]), Number(/ringMm = (\d+)/.exec(hub)?.[1])], [lineHalfMm, ringMm]);
  for (const odd of [null, "race", {}, { ...raceOf(), v: 2 }, { ...raceOf(), rings: null }, { ...raceOf(), best: {} }]) assert.equal(readRace(odd), null);
  assert.equal(readRace(raceOf())?.n, 1);
});

test("the map shows the ghost see-through, its way round, the line and only the next ring, and nothing of a race that isn't on", () => {
  assert.deepEqual([trackOf(null, null), trackOf(raceOf({ racing: false }), 5), trackOf(raceOf({ lined: false }), 5)], [null, null, null]);
  assert.deepEqual([trackOf(raceOf({ next: 1 }), 5)?.ring, trackOf(raceOf({ next: 2 }), 5)?.ring, trackOf(raceOf(), null)?.ring], [{ x: 400, y: 600 }, null, null]);
  const size = 200;
  const scale = (size / 2 - size * 0.01) / reachMm;
  const painted = (/** @type {any} */ at, /** @type {any} */ track) => {
    const map = createMap();
    map.hear(lookOf({ at }), 0);
    const { calls, context } = fakeCanvas();
    map.paint(context, size, 0, colours, track);
    return calls;
  };
  const bodies = (/** @type {any[]} */ calls) => calls.filter(([what]) => what === "translate");
  assert.equal(bodies(painted({ x: 0, y: 0, turn: 0 }, null)).length, 1);
  const calls = painted({ x: 0, y: 120, turn: 90 }, trackOf(raceOf(), 2000));
  const [ghost, own] = bodies(calls);
  assert.ok(Math.abs(ghost[1] - (100 - 500 * scale)) < 0.01 && Math.abs(ghost[2] - 100) < 0.01, "what was ahead is to the left of a robot facing right");
  assert.deepEqual(own.slice(1), [100, 100]);
  assert.ok(Math.abs(calls.filter(([what]) => what === "rotate")[0][1] - (260 * Math.PI) / 180) < 0.001);
  assert.equal(calls.filter(([what, , , radius]) => what === "arc" && Math.abs(Number(radius) - ringMm * scale) < 0.01).length, 1);
  const far = bodies(painted({ x: 5000, y: 120, turn: 0 }, trackOf(raceOf(), 0)))[0];
  assert.ok(far[1] > 0 && far[1] < 20 && Math.abs(far[2] - 100) < 0.01, "one that's off the map waits at its edge, on the right side");
});
