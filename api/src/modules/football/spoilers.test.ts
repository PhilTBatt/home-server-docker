import assert from "node:assert/strict";
import { test } from "node:test";
import { footballView, isUnlocked, londonInstant, ruleWords, shownMatch, started, tableShown, unlockAt, unlocksWords, watchedNow, type Watched } from "./spoilers.js";
import type { FootballMatch, FootballRead, FootballSettings, FootballStatus } from "./types.js";

const settings: FootballSettings = { on: true, key: "0123456789abcdef0123456789abcdef", team: 1001, competition: "PL", motd: [{ day: "sat", minutes: 22 * 60 + 30 }, { day: "sun", minutes: 22 * 60 + 30 }], unlockMinutes: 90 };
const ours = { id: 1001, name: "Example United FC", short: "Example Utd", tla: "EXU" };
const them = { id: 1002, name: "Testford Town FC", short: "Testford", tla: "TST" };
const other = { id: 1003, name: "Sampleton Rovers FC", short: "Sampleton", tla: "SAM" };
const nobody: Watched = { ids: new Set(), at: null };

function match(id: number, kickoff: string, status: FootballStatus, score: { home: number; away: number } | null = null, home = ours, away = them, competition = "PL"): FootballMatch {
  return { id, competition, matchday: 13, kickoff, provisional: false, status, home, away, score };
}

function read(parts: Partial<FootballRead>): FootballRead {
  return { source: { state: "ok", why: null }, at: "2026-11-28T18:00:00.000Z", season: 2026, matchday: 13, round: [match(90, "2026-12-26T15:00:00.000Z", "upcoming", null, other, them)], roundRead: true, recentRead: true, recent: [], team: [], table: null, dropped: 0, ...parts };
}

const table = [
  { position: 1, team: them, played: 13, won: 10, drawn: 2, lost: 1, goalsFor: 30, goalsAgainst: 10, goalDifference: 20, points: 32, form: "W,W,D,W,L" },
  { position: 2, team: ours, played: 13, won: 9, drawn: 3, lost: 1, goalsFor: 25, goalsAgainst: 9, goalDifference: 16, points: 30, form: "W,D,W,W,W" },
];

test("a London wall-clock time is found as an instant in winter and in summer time", () => {
  assert.equal(new Date(londonInstant("2026-11-28", 22 * 60 + 30)).toISOString(), "2026-11-28T22:30:00.000Z");
  assert.equal(new Date(londonInstant("2026-08-22", 22 * 60 + 30)).toISOString(), "2026-08-22T21:30:00.000Z");
});

test("a match unlocks the set minutes after the first Match of the Day that starts once it's over, London time", () => {
  const at = (kickoff: string) => new Date(unlockAt(kickoff, settings) ?? 0).toISOString();
  assert.equal(at("2026-11-28T15:00:00.000Z"), "2026-11-29T00:00:00.000Z", "Saturday 3pm: Saturday's programme, then 90 minutes");
  assert.equal(at("2026-11-28T20:00:00.000Z"), "2026-11-29T00:00:00.000Z", "Saturday 8pm is over by 22:30");
  assert.equal(at("2026-11-28T21:00:00.000Z"), "2026-11-30T00:00:00.000Z", "Saturday 9pm isn't, so Sunday's");
  assert.equal(at("2026-11-29T14:00:00.000Z"), "2026-11-30T00:00:00.000Z", "Sunday 2pm: Sunday's");
  assert.equal(at("2026-11-23T20:00:00.000Z"), "2026-11-29T00:00:00.000Z", "a Monday game waits for Saturday's");
  assert.equal(at("2026-08-22T14:00:00.000Z"), "2026-08-22T23:00:00.000Z", "in summer time, 22:30 BST plus 90 minutes");
  assert.equal(new Date(unlockAt("2026-11-28T15:00:00.000Z", { ...settings, unlockMinutes: 0 }) ?? 0).toISOString(), "2026-11-28T22:30:00.000Z");
  assert.equal(new Date(unlockAt("2026-11-25T19:30:00.000Z", { ...settings, motd: [...settings.motd, { day: "wed", minutes: 22 * 60 + 40 }] }) ?? 0).toISOString(), "2026-11-26T00:10:00.000Z", "a midweek programme Phil adds is used");
  assert.equal(unlockAt("2026-11-28T15:00:00.000Z", { ...settings, motd: [] }), null, "with no programme it never unlocks by time");
});

test("the rule is said in words, with the days and times as set", () => {
  assert.equal(ruleWords(settings), "Scores and the table stay hidden until 90 minutes after Match of the Day starts (Sat 22:30 and Sun 22:30)");
  assert.equal(ruleWords({ motd: [{ day: "sat", minutes: 1350 }], unlockMinutes: 0 }), "Scores and the table stay hidden until Match of the Day starts (Sat 22:30)");
  assert.equal(unlocksWords(Date.parse("2026-11-29T00:00:00.000Z"), Date.parse("2026-11-28T18:00:00.000Z")), "Sun 00:00");
  assert.equal(unlocksWords(Date.parse("2026-11-28T23:00:00.000Z"), Date.parse("2026-11-28T18:00:00.000Z")), "today 23:00");
});

test("a finished match's score is hidden until it's watched or its time comes, and a live one's always is", () => {
  const done = match(1, "2026-11-28T15:00:00.000Z", "finished", { home: 2, away: 1 });
  const before = Date.parse("2026-11-28T23:59:00.000Z");
  const shown = shownMatch(done, settings, nobody, before);
  assert.deepEqual([shown.score, shown.locked, shown.unlocksAt, shown.unlocks, shown.day, shown.time], [null, true, "2026-11-29T00:00:00.000Z", "Sun 00:00", "Sat 28 Nov", "15:00"]);
  assert.ok(!JSON.stringify(shown).includes('"home":2') && !JSON.stringify(shown).includes("winner"), "nothing in it says the score");
  assert.deepEqual(shownMatch(done, settings, nobody, Date.parse("2026-11-29T00:00:00.000Z")).score, { home: 2, away: 1 }, "it unlocks on the minute");
  const watched: Watched = { ids: new Set([1]), at: "2026-11-28T17:00:00.000Z" };
  assert.deepEqual([shownMatch(done, settings, watched, before).score, shownMatch(done, settings, watched, before).locked, shownMatch(done, settings, watched, before).unlocks], [{ home: 2, away: 1 }, false, ""]);
  const live = match(2, "2026-11-28T15:00:00.000Z", "live", { home: 1, away: 0 });
  for (const now of [before, Date.parse("2026-12-20T00:00:00.000Z")]) assert.deepEqual([shownMatch(live, settings, { ids: new Set([2]), at: null }, now).score, shownMatch(live, settings, nobody, now).locked], [null, true]);
  assert.equal(isUnlocked(live, settings, { ids: new Set([2]), at: null }, before), false);
  const next = shownMatch(match(3, "2026-12-05T15:00:00.000Z", "upcoming", { home: 0, away: 0 }), settings, nobody, before);
  assert.deepEqual([next.score, next.locked, next.unlocksAt, next.unlocks, next.home.ours, next.away.ours], [null, false, null, "", true, false], "an upcoming match has nothing to hide and never a score");
});

test("the table is hidden while any started league match is still locked, and says when it unlocks", () => {
  const sat = match(1, "2026-11-28T15:00:00.000Z", "finished", { home: 2, away: 1 });
  const sun = match(2, "2026-11-29T14:00:00.000Z", "finished", { home: 0, away: 0 }, them, other);
  const cup = match(3, "2026-11-30T19:45:00.000Z", "finished", { home: 3, away: 3 }, ours, other, "CL");
  const known = read({ recent: [sat, sun], team: [sat, cup], table });
  assert.deepEqual(tableShown(known, settings, nobody, Date.parse("2026-11-28T23:00:00.000Z")), { locked: true, why: "unwatched", waiting: 2, unlocksAt: "2026-11-30T00:00:00.000Z", unlocks: "Mon 00:00" });
  assert.deepEqual(tableShown(known, settings, { ids: new Set([1]), at: null }, Date.parse("2026-11-28T23:00:00.000Z")), { locked: true, why: "unwatched", waiting: 1, unlocksAt: "2026-11-30T00:00:00.000Z", unlocks: "Mon 00:00" }, "watching Saturday's doesn't unlock Sunday's");
  const open = tableShown(known, settings, { ids: new Set([1, 2]), at: null }, Date.parse("2026-11-28T23:00:00.000Z"));
  assert.equal(open.locked, false, "another competition's match doesn't hold the league's table");
  if (!open.locked) assert.deepEqual(open.rows.map((row) => [row.position, row.tla, row.ours, row.points]), [[1, "TST", false, 32], [2, "EXU", true, 30]]);
  const live = tableShown(read({ recent: [match(4, "2026-11-29T16:30:00.000Z", "live", null, them, other)], table }), settings, nobody, Date.parse("2026-11-29T17:00:00.000Z"));
  assert.deepEqual([live.locked, live.locked && live.why], [true, "live"]);
  assert.deepEqual(tableShown(read({ table: null }), settings, nobody, 0), { locked: false, rows: [] });
});

test("the view gives the team's next three and last five, the round and the table only once unlocked, and never a locked score anywhere", () => {
  const results = [1, 2, 3, 4, 5, 6].map((n) => match(n, `2026-10-${String(n * 4).padStart(2, "0")}T15:00:00.000Z`, "finished", { home: n, away: 7 }));
  const last = match(7, "2026-11-28T15:00:00.000Z", "finished", { home: 9, away: 8 });
  const coming = [8, 9, 10, 11].map((n) => match(n, `2026-12-${String(n).padStart(2, "0")}T15:00:00.000Z`, "upcoming"));
  const round = [last, match(12, "2026-11-29T14:00:00.000Z", "upcoming", null, them, other)];
  const now = Date.parse("2026-11-28T20:00:00.000Z");
  const view = footballView(read({ team: [...results, last, ...coming], round, recent: [last], table }), settings, nobody, now);
  assert.deepEqual(view.next.map((one) => one.id), [8, 9, 10]);
  assert.deepEqual(view.recent.map((one) => one.id), [7, 6, 5, 4, 3]);
  assert.deepEqual(view.recent.map((one) => one.locked), [true, false, false, false, false]);
  assert.deepEqual([view.round.matchday, view.round.matches.map((one) => one.id)], [13, [7, 12]]);
  assert.deepEqual([view.table.locked, view.standing], [true, null], "no position, points or form while locked");
  assert.deepEqual(view.team, { id: 1001, name: "Example United FC", short: "Example Utd", tla: "EXU" }, "the team is known from the table even while it's hidden");
  assert.deepEqual([view.credit, view.competition, view.competitionName, view.watchedAt], ["Football data provided by the Football-Data.org API", "PL", "Premier League", null]);
  const text = JSON.stringify(view);
  assert.ok(!text.includes('"home":9') && !text.includes('"away":8') && !text.includes("W,D,W"), "the locked score and the form are nowhere in it");
  const after = footballView(read({ team: [...results, last, ...coming], round, recent: [last], table }), settings, { ids: new Set([7]), at: "2026-11-28T19:00:00.000Z" }, now);
  assert.deepEqual([after.recent[0].score, after.table.locked, after.standing, after.watchedAt], [{ home: 9, away: 8 }, false, { position: 2, played: 13, points: 30, goalDifference: 16, form: "W,D,W,W,W" }, "2026-11-28T19:00:00.000Z"]);
});

test("I've watched it takes every finished or suspended match known now, never a live or upcoming one", () => {
  const known = read({ recent: [match(1, "2026-11-28T15:00:00.000Z", "finished"), match(2, "2026-11-28T17:30:00.000Z", "live")], round: [match(3, "2026-11-29T14:00:00.000Z", "upcoming"), match(1, "2026-11-28T15:00:00.000Z", "finished")], team: [match(4, "2026-11-20T15:00:00.000Z", "suspended"), match(5, "2026-11-21T15:00:00.000Z", "postponed")] });
  assert.deepEqual(watchedNow(known).sort(), [1, 4]);
});

test("a match counts as started once its kick-off has passed, even if the read still says it's coming, unless it's postponed or cancelled", () => {
  const kickoff = "2026-11-28T15:00:00.000Z";
  const before = Date.parse("2026-11-28T14:59:00.000Z");
  const after = Date.parse("2026-11-28T15:00:00.000Z");
  assert.deepEqual([started(match(1, kickoff, "upcoming"), before), started(match(1, kickoff, "upcoming"), after)], [false, true]);
  assert.deepEqual([started(match(1, kickoff, "postponed"), after), started(match(1, kickoff, "cancelled"), after)], [false, false]);
  assert.deepEqual(["live", "finished", "suspended"].map((status) => started(match(1, "2026-12-28T15:00:00.000Z", status as FootballStatus), before)), [true, true, true]);
  const stale = match(1, kickoff, "upcoming");
  const shown = shownMatch(stale, settings, nobody, after);
  assert.deepEqual([shown.locked, shown.score, shown.unlocksAt], [true, null, "2026-11-29T00:00:00.000Z"]);
  const known = read({ round: [stale], team: [stale], table });
  const early = footballView(known, settings, nobody, before);
  assert.deepEqual([early.table.locked, early.standing?.points, early.next.map((one) => one.id), early.recent.length], [false, 30, [1], 0], "before kick-off the table, position, points and form show");
  const view = footballView(known, settings, nobody, after);
  assert.deepEqual([view.table.locked, view.table.locked && view.table.why, view.standing, view.next.length, view.recent.map((one) => one.id)], [true, "live", null, 0, [1]], "from kick-off they're hidden, though the read hasn't caught up");
  const text = JSON.stringify(view);
  assert.ok(!text.includes('"points":30') && !text.includes("W,D,W"), "no points or form anywhere");
  const off = footballView(read({ round: [match(1, kickoff, "postponed")], team: [match(1, kickoff, "postponed")], table }), settings, nobody, after);
  assert.deepEqual([off.table.locked, off.standing?.position], [false, 2], "a postponed match holds nothing back");
});

test("the table stays hidden whenever this round's matches couldn't be read or there are none", () => {
  const now = Date.parse("2026-11-28T12:00:00.000Z");
  const hidden = { locked: true, why: "unread", waiting: 0, unlocksAt: null, unlocks: "" };
  assert.deepEqual(tableShown(read({ table, roundRead: false }), settings, nobody, now), hidden);
  assert.deepEqual(tableShown(read({ table, round: [] }), settings, nobody, now), hidden);
  assert.deepEqual(tableShown(read({ table, recentRead: false }), settings, nobody, now), hidden, "nor when his team's own last matches couldn't be read");
  assert.deepEqual(tableShown(read({ table: null, round: [], roundRead: false }), settings, { ids: new Set([1, 2, 3]), at: null }, now), hidden, "watching doesn't open a table it can't check");
  const view = footballView(read({ table, roundRead: false }), settings, nobody, now);
  assert.deepEqual([view.table, view.standing], [hidden, null]);
  assert.ok(!JSON.stringify(view).includes('"points":30') && !JSON.stringify(view).includes("W,D,W"));
});
