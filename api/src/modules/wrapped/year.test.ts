import assert from "node:assert/strict";
import { test } from "node:test";
import type { PlaySession } from "../playtime/log.js";
import type { GithubYear } from "../github/types.js";
import type { DaySummary } from "../location/location.js";
import { commitsYear, placesYear, playYear, readYear, shownYear } from "./year.js";

const s = (platform: PlaySession["platform"], id: string, name: string, start: string, end: string): PlaySession => ({ platform, id, name, start, end });
const at = (text: string) => Date.parse(text);

test("a year of play counts each session's minutes inside the London year only, time on two at once once, and gives the top games, the longest session and the best week", () => {
  const sessions = [
    s("steam", "440", "Test Fortress", "2025-12-31T23:00:00.000Z", "2026-01-01T01:00:00.000Z"),
    s("steam", "440", "Test Fortress", "2026-03-02T19:00:00.000Z", "2026-03-02T21:30:00.000Z"),
    s("xbox", "1111111111", "Test Racer", "2026-03-02T20:00:00.000Z", "2026-03-02T22:00:00.000Z"),
    s("xbox", "1111111111", "Test Racer Deluxe", "2026-07-10T18:00:00.000Z", "2026-07-10T18:45:00.000Z"),
    s("steam", "620", "Puzzle Portals", "2026-12-31T23:30:00.000Z", "2027-01-01T00:30:00.000Z"),
    s("steam", "999", "Old Game", "2025-06-01T10:00:00.000Z", "2025-06-01T11:00:00.000Z"),
  ];
  const year = playYear(sessions, 2026);
  assert.equal(year.minutes, 60 + 180 + 45 + 30);
  assert.equal(year.sessions, 5);
  assert.equal(year.days, 4);
  assert.deepEqual(year.games, [
    { platform: "steam", name: "Test Fortress", minutes: 210 },
    { platform: "xbox", name: "Test Racer Deluxe", minutes: 165 },
    { platform: "steam", name: "Puzzle Portals", minutes: 30 },
  ]);
  assert.deepEqual(year.longest, { platform: "steam", name: "Test Fortress", minutes: 150, day: "2026-03-02" });
  assert.deepEqual(year.bestWeek, { start: "2026-03-02", minutes: 180 });
  assert.equal(year.months.length, 12);
  assert.deepEqual([year.months[0], year.months[2], year.months[6], year.months[11]], [60, 180, 45, 30]);
  assert.equal(year.months.reduce((sum, one) => sum + one, 0), year.minutes);
});

test("a year with nothing played is all zeros, with no longest session or best week", () => {
  assert.deepEqual(playYear([], 2026), { minutes: 0, sessions: 0, days: 0, games: [], longest: null, bestWeek: null, months: new Array(12).fill(0) });
});

test("a year of places adds up the days with positions and the metres, leaves home out of the places, and counts visits, minutes and days per place by name", () => {
  const days = new Map<string, DaySummary>([
    ["2025-12-31", { points: 40, metres: 9000, visits: [{ place: "office", from: at("2025-12-31T09:00:00.000Z"), to: at("2025-12-31T17:00:00.000Z") }] }],
    ["2026-01-05", { points: 120, metres: 30_500, visits: [{ place: "home", from: at("2026-01-05T18:00:00.000Z"), to: null }, { place: "office", from: at("2026-01-05T09:00:00.000Z"), to: at("2026-01-05T17:00:00.000Z") }] }],
    ["2026-01-06", { points: 100, metres: 30_000, visits: [{ place: "office", from: at("2026-01-06T09:00:00.000Z"), to: at("2026-01-06T12:00:00.000Z") }, { place: "office", from: at("2026-01-06T13:00:00.000Z"), to: at("2026-01-06T17:00:00.000Z") }] }],
    ["2026-05-02", { points: 30, metres: 4_200, visits: [{ place: "pitch", from: at("2026-05-02T10:00:00.000Z"), to: at("2026-05-02T11:30:00.000Z") }] }],
    ["2026-05-03", { points: 0, metres: 0, visits: [] }],
    ["2026-11-30", { points: 10, metres: 500, visits: [{ place: "shop", from: at("2026-11-30T10:00:00.000Z"), to: null }] }],
  ]);
  const names: Record<string, string> = { office: "Example Office", pitch: "Example Pitch", home: "Example Home" };
  const year = placesYear(days, (id) => names[id] ?? id, 2026, at("2026-11-30T10:20:00.000Z"), "home");
  assert.equal(year.days, 4);
  assert.equal(year.metres, 65_200);
  assert.equal(year.distinct, 3);
  assert.deepEqual(year.top, [
    { name: "Example Office", visits: 3, minutes: 900, days: 2 },
    { name: "Example Pitch", visits: 1, minutes: 90, days: 1 },
    { name: "shop", visits: 1, minutes: 20, days: 1 },
  ]);
  assert.deepEqual([year.months[0], year.months[4], year.months[10]], [60_500, 4_200, 500]);
  assert.ok(!JSON.stringify(year).includes("Example Home"), "home is never among the places");
  assert.ok(!/lat|lon/.test(JSON.stringify(year)), "never a coordinate");
});

test("a year of commits takes only the year's days from GitHub's weeks, with the longest run of days in a row, the best day and the first day GitHub covers", () => {
  const github: GithubYear = {
    weeks: [
      { start: "2025-12-28", total: 7, days: [1, 1, 1, 1, 1, 1, 1] },
      { start: "2026-01-04", total: 9, days: [0, 2, 3, 0, 0, 4, 0] },
      { start: "2026-02-01", total: 5, days: [5, 0, 0, 0, 0, 0, 0] },
    ],
    total: 21,
    longestRunDays: 9,
    repos: 2,
    notReady: 0,
  };
  const year = commitsYear(github, 2026);
  assert.equal(year.total, 3 + 9 + 5);
  assert.equal(year.days, 3 + 3 + 1);
  assert.equal(year.longestRun, 3);
  assert.deepEqual(year.bestDay, { day: "2026-02-01", commits: 5 });
  assert.equal(year.from, "2026-01-01");
  assert.deepEqual([year.months[0], year.months[1], year.months[2]], [12, 5, 0]);
  assert.deepEqual(commitsYear({ ...github, weeks: [] }, 2026), { total: 0, days: 0, longestRun: 0, bestDay: null, from: null, months: new Array(12).fill(0) });
});

test("a gap between GitHub's weeks breaks a run of days", () => {
  const year = commitsYear({ weeks: [{ start: "2026-01-04", total: 7, days: [1, 1, 1, 1, 1, 1, 1] }, { start: "2026-01-18", total: 1, days: [1, 0, 0, 0, 0, 0, 0] }], total: 8, longestRunDays: 7, repos: 1, notReady: 0 }, 2026);
  assert.equal(year.longestRun, 7);
});

test("the year shown is London's, last year's until 15 January, and only this year or last can be asked for", () => {
  assert.equal(shownYear(at("2026-11-30T12:00:00.000Z")), 2026);
  assert.equal(shownYear(at("2026-12-31T23:30:00.000Z")), 2026);
  assert.equal(shownYear(at("2027-01-14T23:59:00.000Z")), 2026);
  assert.equal(shownYear(at("2027-01-15T00:00:00.000Z")), 2027);
  const now = at("2026-11-30T12:00:00.000Z");
  assert.equal(readYear(undefined, now), 2026);
  assert.equal(readYear("", now), 2026);
  assert.equal(readYear("2026", now), 2026);
  assert.equal(readYear("2025", now), 2025);
  for (const bad of ["2024", "2027", "26", "2026 ", "２０２６", "2026.0", "-2026", "bad"]) assert.equal(readYear(bad, now), null, bad);
});
