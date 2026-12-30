import assert from "node:assert/strict";
import { test } from "node:test";
import type { GameNow } from "../games/now.js";
import { dayAfter, joinGapMs, keptDays, londonMidnight, minutesIn, noteTick, playedMinutes, playTickMs, playTimeView, pruned, readSessions, weekStartOf, type PlaySession } from "./log.js";

const min = 60_000;
const at = (text: string) => Date.parse(text);
const fortress = (since: string | null): GameNow => ({ platform: "steam", id: "440", name: "Test Fortress", since });
const racer = (since: string | null): GameNow => ({ platform: "xbox", id: "1111111111", name: "Test Racer", since });

test("weeks run Monday to Sunday on London's clock, through the clock changes", () => {
  assert.equal(weekStartOf(at("2026-12-02T20:00:00.000Z")), "2026-11-30");
  assert.equal(weekStartOf(at("2026-11-30T00:00:00.000Z")), "2026-11-30", "Monday's first minute is Monday's");
  assert.equal(weekStartOf(at("2026-11-29T23:59:00.000Z")), "2026-11-23", "Sunday night is the week before");
  assert.equal(weekStartOf(at("2026-06-28T23:30:00.000Z")), "2026-06-29", "in summer, 23:30 UTC on Sunday is already Monday in London");
  assert.equal(londonMidnight("2026-11-30"), at("2026-11-30T00:00:00.000Z"));
  assert.equal(londonMidnight("2026-06-29"), at("2026-06-28T23:00:00.000Z"));
  assert.equal(dayAfter("2026-03-29", 1), "2026-03-30");
  assert.equal(minutesIn({ start: "2026-11-29T23:00:00.000Z", end: "2026-11-30T01:00:00.000Z" }, at("2026-11-30T00:00:00.000Z"), at("2026-12-07T00:00:00.000Z")), 60, "a session over midnight on Sunday is split between the weeks");
});

test("every five minutes what's playing joins its session, from when the reader first saw it, and a new session starts after a gap", () => {
  const t0 = at("2026-12-02T19:00:00.000Z");
  let sessions: PlaySession[] = noteTick([], [fortress("2026-12-02T18:58:00.000Z")], t0);
  assert.deepEqual(sessions, [{ platform: "steam", id: "440", name: "Test Fortress", start: "2026-12-02T18:58:00.000Z", end: "2026-12-02T19:00:00.000Z" }]);
  sessions = noteTick(sessions, [fortress("2026-12-02T18:58:00.000Z"), racer(null)], t0 + playTickMs);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].end, "2026-12-02T19:05:00.000Z");
  assert.deepEqual(sessions[1], { platform: "xbox", id: "1111111111", name: "Test Racer", start: "2026-12-02T19:05:00.000Z", end: "2026-12-02T19:05:00.000Z" }, "with no start known, it starts now");
  sessions = noteTick(sessions, [racer(null)], t0 + 2 * playTickMs);
  assert.equal(sessions[1].end, "2026-12-02T19:10:00.000Z", "Xbox's unknown start still joins the session");
  sessions = noteTick(sessions, [fortress("2026-12-02T19:40:00.000Z")], t0 + 9 * playTickMs);
  assert.equal(sessions.length, 3, "back after a gap is a new session");
  assert.equal(sessions[2].start, "2026-12-02T19:40:00.000Z");
  const longOne = { platform: "steam" as const, id: "440", name: "Test Fortress", start: "2026-12-02T18:00:00.000Z", end: "2026-12-02T19:45:00.000Z" };
  const restarted = noteTick([longOne], [fortress("2026-12-02T19:48:00.000Z")], t0 + 10 * playTickMs);
  assert.equal(restarted.length, 2, "a reader that started its clock again (the API restarted) makes a new session");
  assert.equal(restarted[1].start, "2026-12-02T19:48:00.000Z");
  assert.equal(noteTick([longOne], [fortress("2026-12-02T18:02:00.000Z")], t0 + 10 * playTickMs).length, 1, "the same start, give or take, is the same session");
  const early = noteTick([{ platform: "steam", id: "440", name: "Test Fortress", start: "2026-12-02T18:00:00.000Z", end: "2026-12-02T19:00:00.000Z" }], [fortress("2026-12-02T18:30:00.000Z")], t0 + 20 * min);
  assert.equal(early[1].start, "2026-12-02T19:00:00.000Z", "a new session never starts before the last one ended, so nothing is counted twice");
  assert.ok(joinGapMs > 2 * playTickMs);
  const long = noteTick([], [fortress("2026-11-01T00:00:00.000Z")], t0);
  assert.equal(long[0].start, "2026-12-02T07:00:00.000Z", "a start more than 12 hours back is held to 12 hours");
});

test("a game started again between two ticks grows its new session, so none of its minutes are counted twice", () => {
  const ended = { platform: "steam" as const, id: "440", name: "Test Fortress", start: "2026-12-02T18:00:00.000Z", end: "2026-12-02T19:00:00.000Z" };
  const again = "2026-12-02T19:03:00.000Z";
  let sessions: PlaySession[] = [ended];
  for (const minutes of [5, 10, 15, 20]) sessions = noteTick(sessions, [fortress(again)], at("2026-12-02T19:00:00.000Z") + minutes * min);
  assert.deepEqual(sessions, [ended, { ...ended, start: again, end: "2026-12-02T19:20:00.000Z" }]);
  const view = playTimeView(sessions, at("2026-12-02T19:20:00.000Z"));
  assert.deepEqual([view.week.minutes, view.week.games[0].minutes], [77, 77]);
});

test("the view adds up this week per game with last week beside it, eight weeks of totals, Steam's two weeks as a check and what's playing", () => {
  const now = at("2026-12-02T20:00:00.000Z");
  const sessions: PlaySession[] = [
    { platform: "steam", id: "440", name: "Test Fortress", start: "2026-11-24T19:00:00.000Z", end: "2026-11-24T20:30:00.000Z" },
    { platform: "steam", id: "440", name: "Test Fortress", start: "2026-12-01T19:00:00.000Z", end: "2026-12-01T20:00:00.000Z" },
    { platform: "xbox", id: "1111111111", name: "Test Racer", start: "2026-12-02T18:00:00.000Z", end: "2026-12-02T19:45:00.000Z" },
    { platform: "xbox", id: "2222222222", name: "Test Quest", start: "2026-11-25T18:00:00.000Z", end: "2026-11-25T18:40:00.000Z" },
    { platform: "steam", id: "620", name: "Old Game", start: "2026-10-01T18:00:00.000Z", end: "2026-10-01T19:00:00.000Z" },
  ];
  const view = playTimeView(sessions, now, { playing: racer("2026-12-02T18:00:00.000Z"), steam: [{ id: "440", name: "Test Fortress", minutes: 155 }, { id: "9", name: "Not played", minutes: 0 }] });
  assert.deepEqual(view.week, { start: "2026-11-30", minutes: 165, games: [
    { platform: "xbox", id: "1111111111", name: "Test Racer", minutes: 105, lastWeek: 0 },
    { platform: "steam", id: "440", name: "Test Fortress", minutes: 60, lastWeek: 90 },
    { platform: "xbox", id: "2222222222", name: "Test Quest", minutes: 0, lastWeek: 40 },
  ] });
  assert.deepEqual(view.lastWeek, { start: "2026-11-23", minutes: 130 });
  assert.equal(view.weeks.length, 8);
  assert.deepEqual(view.weeks.at(-1), { start: "2026-11-30", minutes: 165 });
  assert.equal(view.weeks[0].start, "2026-10-12");
  assert.deepEqual(view.check, [{ id: "440", name: "Test Fortress", ours: 150, steam: 155 }]);
  assert.deepEqual(view.playing, { platform: "xbox", name: "Test Racer", since: "2026-12-02T18:00:00.000Z" });
  assert.deepEqual(view.kept, { sessions: 5, from: "2026-10-01T18:00:00.000Z" });
  assert.deepEqual(Object.keys(view), ["at", "week", "lastWeek", "weeks", "playing", "check", "kept"]);
  assert.deepEqual(playTimeView([], now).week, { start: "2026-11-30", minutes: 0, games: [] });
});

test("the same play seen on Steam and Xbox at once (or any two at once) is counted once in the totals; each game's row keeps its own time", () => {
  const now = at("2026-12-02T22:00:00.000Z");
  const sessions: PlaySession[] = [
    { platform: "steam", id: "1234", name: "Test Both", start: "2026-12-02T19:00:00.000Z", end: "2026-12-02T20:00:00.000Z" },
    { platform: "xbox", id: "9999999999", name: "Test Both", start: "2026-12-02T19:30:00.000Z", end: "2026-12-02T20:30:00.000Z" },
    { platform: "xbox", id: "9999999999", name: "Test Both", start: "2026-12-02T21:00:00.000Z", end: "2026-12-02T21:10:00.000Z" },
    { platform: "steam", id: "1234", name: "Test Both", start: "2026-11-29T23:30:00.000Z", end: "2026-11-30T00:30:00.000Z" },
    { platform: "xbox", id: "9999999999", name: "Test Both", start: "2026-11-29T23:00:00.000Z", end: "2026-11-30T00:15:00.000Z" },
  ];
  const view = playTimeView(sessions, now);
  assert.deepEqual(view.week.games.map((game) => [game.platform, game.minutes, game.lastWeek]), [["xbox", 85, 60], ["steam", 90, 30]].sort((a, b) => (b[1] as number) - (a[1] as number)));
  assert.equal(view.week.minutes, 30 + 90 + 10, "19:00 to 20:30 once, 21:00 to 21:10, and Monday's first half hour once");
  assert.deepEqual(view.lastWeek, { start: "2026-11-23", minutes: 60 }, "Sunday 23:00 to midnight once");
  assert.equal(view.weeks.at(-1)?.minutes, view.week.minutes, "the weeks' totals agree with this week's");
});

test("the log keeps a year, and a kept file is read strictly", () => {
  const now = at("2026-12-02T20:00:00.000Z");
  const old = { platform: "steam" as const, id: "440", name: "x", start: "2025-11-01T18:00:00.000Z", end: "2025-11-01T19:00:00.000Z" };
  const recent = { ...old, start: "2025-12-03T18:00:00.000Z", end: "2025-12-03T19:00:00.000Z" };
  assert.deepEqual(pruned([old, recent], now), [recent]);
  assert.equal(keptDays, 366);
  assert.deepEqual(readSessions({ sessions: [recent, { ...recent, platform: "psn" }, { ...recent, end: "2025-12-03T17:00:00.000Z" }, { ...recent, start: "yesterday" }, { ...recent, id: "" }, null, "x"] }), [recent]);
  for (const bad of [null, [], "x", { sessions: "x" }]) assert.deepEqual(readSessions(bad), []);
});

test("a session's times are read from its text once however often it's added up, and again when they change", () => {
  const sessions = Array.from({ length: 50 }, (_, day) => ({ start: new Date(at("2026-01-01T20:00:00.000Z") + day * 86_400_000).toISOString(), end: new Date(at("2026-01-01T21:30:00.000Z") + day * 86_400_000).toISOString() }));
  const from = at("2026-01-01T00:00:00.000Z");
  const to = at("2027-01-01T00:00:00.000Z");
  const early = at("2026-01-01T20:10:00.000Z");
  const real = Date.parse;
  let read = 0;
  Date.parse = (text) => {
    read += 1;
    return real(text);
  };
  try {
    for (let turn = 0; turn < 60; turn += 1) assert.equal(playedMinutes(sessions, from, to), 50 * 90);
    assert.equal(minutesIn(sessions[0], from, to), 90);
    assert.equal(read, 100);
    sessions[0].end = "2026-01-01T22:00:00.000Z";
    assert.equal(playedMinutes(sessions, from, to), 50 * 90 + 30);
    assert.equal(minutesIn(sessions[0], from, early), 10);
    assert.equal(read, 102);
  } finally {
    Date.parse = real;
  }
  assert.equal(playedMinutes([{ start: "never", end: "never" }], from, to), 0);
});
