import assert from "node:assert/strict";
import { test } from "node:test";
import { createFootball, dayFrom, footballBase, footballLeastGapMs, footballPauseMs, footballPath, footballRefused, footballWhys, matchesOf, matchOf, roundOf, rowOf, standingsOf, teamOf } from "./read.js";
import type { FootballMatch, FootballSettings } from "./types.js";

const key = "0123456789abcdef0123456789abcdef";
const settings: FootballSettings = { on: true, key, team: 1001, competition: "PL", motd: [{ day: "sat", minutes: 1350 }], unlockMinutes: 90 };
const ours = { id: 1001, name: "Example United FC", shortName: "Example Utd", tla: "EXU", crest: "https://example.invalid/crest.png" };
const them = { id: 1002, name: "Testford Town FC", shortName: "Testford", tla: "TST", crest: "https://example.invalid/crest.png" };

function apiMatch(id: number, utcDate: string, status: string, score: [number | null, number | null] = [null, null], matchday = 13) {
  return { id, utcDate, status, matchday, competition: { id: 2021, code: "PL", name: "Premier League" }, homeTeam: ours, awayTeam: them, score: { winner: null, duration: "REGULAR", fullTime: { home: score[0], away: score[1] }, halfTime: { home: null, away: null } }, odds: { msg: "x" }, referees: [] };
}

const standings = { season: { id: 1, startDate: "2026-08-15", endDate: "2027-05-23", currentMatchday: 13 }, standings: [{ stage: "REGULAR_SEASON", type: "HOME", table: [] }, { stage: "REGULAR_SEASON", type: "TOTAL", table: [{ position: 2, team: ours, playedGames: 13, form: "W,D,W,W,W", won: 9, draw: 3, lost: 1, points: 30, goalsFor: 25, goalsAgainst: 9, goalDifference: 16 }, { position: 1, team: them, playedGames: 13, form: null, won: 10, draw: 2, lost: 1, points: 32, goalsFor: 30, goalsAgainst: 10, goalDifference: 20 }] }] };

function fakeApi(answers: Record<string, () => Response>) {
  const asked: { url: string; method: string; headers: Record<string, string>; redirect: string }[] = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    const text = String(url);
    asked.push({ url: text, method: init?.method ?? "GET", headers: { ...(init?.headers as Record<string, string>) }, redirect: String(init?.redirect) });
    const part = text.includes("/standings") ? "standings" : text.includes("matchday=13") ? "md13" : text.includes("matchday=14") ? "md14" : text.includes("dateFrom") ? "recent" : text.includes("/teams/") ? "team" : "other";
    const answer = answers[part];
    if (answer === undefined) return new Response("{}", { status: 500 });
    return answer();
  }) as typeof fetch;
  return { asked, fetcher };
}

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const allGood = {
  standings: json(standings),
  md13: json({ matches: [apiMatch(13, "2026-11-28T15:00:00Z", "FINISHED", [2, 1])] }),
  md14: json({ matches: [apiMatch(14, "2026-12-05T15:00:00Z", "TIMED", [null, null], 14)] }),
  recent: json({ matches: [apiMatch(13, "2026-11-28T15:00:00Z", "FINISHED", [2, 1])] }),
  team: json({ matches: [apiMatch(14, "2026-12-05T15:00:00Z", "TIMED", [null, null], 14), apiMatch(13, "2026-11-28T15:00:00Z", "FINISHED", [2, 1])] }),
};

test("a team is kept by its id, name, short name and three letters, tidied and capped, and never its crest", () => {
  assert.deepEqual(teamOf(ours), { id: 1001, name: "Example United FC", short: "Example Utd", tla: "EXU" });
  assert.deepEqual(teamOf({ id: 5, name: "  Made\u200bUp\nCity  ", tla: "bad!" }), { id: 5, name: "Made Up City", short: "Made Up City", tla: "MAD" });
  assert.equal(teamOf({ id: 5, name: "x".repeat(200) })?.name.length, 40);
  for (const bad of [null, {}, { id: 0, name: "A" }, { id: 1, name: "" }, { id: "1", name: "A" }, { id: 1, name: 7 }]) assert.equal(teamOf(bad), null, JSON.stringify(bad));
});

test("a match's status becomes plain words, its score is kept only when both sides have one, and an odd match is dropped", () => {
  const words = ["SCHEDULED", "TIMED", "IN_PLAY", "PAUSED", "FINISHED", "AWARDED", "POSTPONED", "SUSPENDED", "CANCELLED"].map((status) => matchOf(apiMatch(1, "2026-11-28T15:00:00Z", status), "PL")?.status);
  assert.deepEqual(words, ["upcoming", "upcoming", "live", "live", "finished", "finished", "postponed", "suspended", "cancelled"]);
  assert.equal(matchOf(apiMatch(1, "2026-11-28T15:00:00Z", "SCHEDULED"), "PL")?.provisional, true);
  assert.equal(matchOf(apiMatch(1, "2026-11-28T15:00:00Z", "TIMED"), "PL")?.provisional, false);
  assert.deepEqual(matchOf(apiMatch(1, "2026-11-28T15:00:00Z", "FINISHED", [3, 0]), "PL"), { id: 1, competition: "PL", matchday: 13, kickoff: "2026-11-28T15:00:00.000Z", provisional: false, status: "finished", home: { id: 1001, name: "Example United FC", short: "Example Utd", tla: "EXU" }, away: { id: 1002, name: "Testford Town FC", short: "Testford", tla: "TST" }, score: { home: 3, away: 0 } });
  assert.equal(matchOf(apiMatch(1, "2026-11-28T15:00:00Z", "IN_PLAY", [1, null]), "PL")?.score, null);
  for (const bad of [{ ...apiMatch(1, "x", "FINISHED") }, { ...apiMatch(1, "2026-11-28T15:00:00Z", "WHATEVER") }, { ...apiMatch(1, "2026-11-28T15:00:00Z", "TIMED"), homeTeam: { id: null, name: null } }, { ...apiMatch(0, "2026-11-28T15:00:00Z", "TIMED") }]) assert.equal(matchOf(bad, "PL"), null);
  const list = matchesOf({ matches: [apiMatch(2, "2026-12-01T15:00:00Z", "TIMED"), "nonsense", apiMatch(1, "2026-11-28T15:00:00Z", "TIMED")] }, "PL", 10);
  assert.deepEqual([list.matches.map((one) => one.id), list.dropped], [[1, 2], 1]);
  assert.throws(() => matchesOf({ nope: [] }, "PL", 10), { message: footballWhys.odd });
});

test("the table is the TOTAL one, in position order, with the season's year and current matchday", () => {
  const read = standingsOf(standings);
  assert.deepEqual([read.season, read.matchday, read.table.map((row) => [row.position, row.team.tla, row.points, row.form])], [2026, 13, [[1, "TST", 32, null], [2, "EXU", 30, "W,D,W,W,W"]]]);
  assert.equal(rowOf({ ...standings.standings[1].table[0], form: "W,X" })?.form, null);
  assert.equal(rowOf({ ...standings.standings[1].table[0], points: "30" }), null);
  assert.throws(() => standingsOf({ standings: [{ type: "HOME", table: [] }] }), { message: footballWhys.odd });
});

test("the round shown is the current matchday until most of it is past, then the next", () => {
  const at = (kickoff: string): FootballMatch => ({ id: Date.parse(kickoff), competition: "PL", matchday: 1, kickoff, provisional: false, status: "upcoming", home: { id: 1, name: "A", short: "A", tla: "AAA" }, away: { id: 2, name: "B", short: "B", tla: "BBB" }, score: null });
  const current = [at("2026-11-28T15:00:00.000Z"), at("2026-11-29T14:00:00.000Z"), at("2026-11-30T20:00:00.000Z")];
  const next = [at("2026-12-05T15:00:00.000Z")];
  assert.deepEqual(roundOf(current, next, Date.parse("2026-11-29T20:00:00.000Z")), current);
  assert.deepEqual(roundOf(current, next, Date.parse("2026-12-01T10:00:00.000Z")), next);
  assert.deepEqual(roundOf(current, [], Date.parse("2026-12-01T10:00:00.000Z")), current);
  assert.deepEqual(dayFrom("2026-11-30", -9), "2026-11-21");
});

test("every address is under football-data.org's v4 API, with the team and competition from settings and nothing else", () => {
  assert.equal(footballBase, "https://api.football-data.org/v4");
  assert.equal(footballPath(settings, "standings"), "https://api.football-data.org/v4/competitions/PL/standings");
  assert.equal(footballPath(settings, "matchday", { matchday: "13" }), "https://api.football-data.org/v4/competitions/PL/matches?matchday=13");
  assert.equal(footballPath({ ...settings, competition: "ELC" }, "recent", { dateFrom: "2026-11-21", dateTo: "2026-11-30" }), "https://api.football-data.org/v4/competitions/ELC/matches?dateFrom=2026-11-21&dateTo=2026-11-30");
  assert.equal(footballPath(settings, "team", { season: "2026" }), "https://api.football-data.org/v4/teams/1001/matches?season=2026");
});

test("a read asks five GETs with the key in the X-Auth-Token header only, never following a redirect, and logs counts", async () => {
  const { asked, fetcher } = fakeApi(allGood);
  const logs: unknown[] = [];
  const reader = createFootball(settings, { fetcher, now: () => Date.parse("2026-11-30T10:00:00.000Z"), log: (facts) => logs.push(facts) });
  const read = await reader.refresh();
  assert.deepEqual(asked.map((one) => one.url), [
    "https://api.football-data.org/v4/competitions/PL/standings",
    "https://api.football-data.org/v4/competitions/PL/matches?matchday=13",
    "https://api.football-data.org/v4/competitions/PL/matches?matchday=14",
    "https://api.football-data.org/v4/competitions/PL/matches?dateFrom=2026-11-21&dateTo=2026-11-30",
    "https://api.football-data.org/v4/teams/1001/matches?season=2026",
  ]);
  for (const one of asked) {
    assert.deepEqual([one.method, one.redirect, one.headers["X-Auth-Token"], one.headers.accept], ["GET", "error", key, "application/json"]);
    assert.ok(!one.url.includes(key));
  }
  assert.deepEqual([read.source, read.at, read.season, read.matchday, read.round.map((one) => one.id), read.recent.length, read.team.map((one) => one.id), read.table?.length], [{ state: "ok", why: null }, "2026-11-30T10:00:00.000Z", 2026, 13, [14], 1, [13, 14], 2]);
  assert.equal(read.roundRead, true);
  assert.deepEqual(logs, [{ calls: 5, round: 1, recent: 1, team: 2, table: 2, dropped: 0, matchday: 13, ms: 0, state: "ok" }]);
  assert.ok(!JSON.stringify(logs).includes(key) && !JSON.stringify(logs).includes("Example"));
});

test("a refused read says so in fixed words without the key or an address, and keeps the parts it had", async () => {
  let clock = Date.parse("2026-11-30T10:00:00.000Z");
  let answers: Record<string, () => Response> = allGood;
  const reader = createFootball(settings, { fetcher: ((url: string, init: RequestInit) => fakeApi(answers).fetcher(url, init)) as typeof fetch, now: () => clock });
  await reader.refresh();
  answers = { ...allGood, standings: json({ message: `bad token ${key}` }, 403), team: json({ message: "nope" }, 404) };
  clock += footballLeastGapMs;
  const read = await reader.refresh();
  assert.deepEqual(read.source, { state: "failed", why: footballRefused(403) });
  assert.equal(read.source.why, "football-data.org refused the key or the competition (403): check FOOTBALL_KEY and FOOTBALL_COMPETITION");
  assert.equal(footballRefused(404), footballWhys.notFound);
  assert.deepEqual([read.table?.length, read.team.length, read.at], [2, 2, "2026-11-30T10:00:00.000Z"], "the last good table and team matches are kept, with the last good time");
  assert.ok(!JSON.stringify(read).includes(key) && !JSON.stringify(read).includes("https://"));
});

test("a 429 pauses every call for ten minutes, and reads closer than a minute apart ask nothing", async () => {
  let clock = Date.parse("2026-11-30T10:00:00.000Z");
  let answers: Record<string, () => Response> = { ...allGood, standings: json({}, 429) };
  let calls = 0;
  const reader = createFootball(settings, { fetcher: ((url: string, init: RequestInit) => (calls++, fakeApi(answers).fetcher(url, init))) as typeof fetch, now: () => clock });
  const first = await reader.refresh();
  assert.deepEqual([first.source.why, calls], [footballWhys.tooOften, 1], "nothing more is asked once it says too often");
  answers = allGood;
  clock += footballLeastGapMs;
  const paused = await reader.refresh();
  assert.deepEqual([paused.source.why, calls], [footballWhys.waiting, 1]);
  clock += footballPauseMs;
  const back = await reader.refresh();
  assert.deepEqual([back.source.state, calls], ["ok", 6]);
  clock += footballLeastGapMs - 1;
  await reader.refresh();
  assert.equal(calls, 6, "a minute hasn't passed, so nothing is asked");
});

test("start reads at once and then on the timer, and stop ends it", async () => {
  const { asked, fetcher } = fakeApi(allGood);
  const reader = createFootball(settings, { fetcher, everyMs: 10_000_000 });
  reader.start();
  reader.start();
  await new Promise((resolve) => setTimeout(resolve, 20));
  reader.stop();
  assert.equal(asked.length, 5);
});

test("a read whose round of matches fails says so, so the table stays hidden, and the next good read clears it", async () => {
  let clock = Date.parse("2026-11-30T10:00:00.000Z");
  let answers: Record<string, () => Response> = { ...allGood, md13: json({ message: "nope" }, 500) };
  const reader = createFootball(settings, { fetcher: ((url: string, init: RequestInit) => fakeApi(answers).fetcher(url, init)) as typeof fetch, now: () => clock });
  const failed = await reader.refresh();
  assert.deepEqual([failed.roundRead, failed.table?.length], [false, 2]);
  answers = allGood;
  clock += footballLeastGapMs;
  assert.equal((await reader.refresh()).roundRead, true);
  answers = { ...allGood, md14: json({ message: "nope" }, 500) };
  clock += footballLeastGapMs;
  const again = await reader.refresh();
  assert.deepEqual([again.roundRead, again.round.map((one) => one.id)], [false, [14]], "the old round is kept, but not trusted");
});
