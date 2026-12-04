import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createFootball } from "./read.js";
import type { Football, FootballMatch, FootballRead } from "./types.js";
import { createWatchedStore } from "./watched.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const key = "0123456789abcdef0123456789abcdef";
const on = { ...fewest, FOOTBALL: "on", FOOTBALL_KEY: key, FOOTBALL_TEAM: "1001" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { wall_token: fewest.WALL_TOKEN };
const ours = { id: 1001, name: "Example United FC", short: "Example Utd", tla: "EXU" };
const them = { id: 1002, name: "Testford Town FC", short: "Testford", tla: "TST" };
const played: FootballMatch = { id: 77, competition: "PL", matchday: 13, kickoff: new Date(Date.now() - 3 * 3_600_000).toISOString(), provisional: false, status: "finished", home: ours, away: them, score: { home: 4, away: 3 } };
const kept: FootballRead = { source: { state: "ok", why: null }, at: new Date().toISOString(), season: 2026, matchday: 13, round: [played], roundRead: true, recent: [played], team: [played], table: [{ position: 1, team: ours, played: 13, won: 13, drawn: 0, lost: 0, goalsFor: 40, goalsAgainst: 3, goalDifference: 37, points: 39, form: "W,W,W,W,W" }], dropped: 0 };
const reader: Football = { read: () => kept, refresh: async () => kept, start: () => undefined, stop: () => undefined };

async function watchedHere() {
  return createWatchedStore({ file: join(await mkdtemp(join(tmpdir(), "football-app-")), "watched.json") });
}

test("with FOOTBALL off, GET /football and its post are 404s saying how to switch it on, the page isn't listed and the phone isn't told", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, WALL_PREACT: "on" }) });
  for (const [method, url] of [["GET", "/football"], ["POST", "/football/watched"]] as const) {
    const reply = await app.inject({ method, url, headers: hub, payload: method === "POST" ? { by: "phone" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Football is switched off: set FOOTBALL to on in api/.env" }]);
  }
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "football"));
  assert.equal("football" in (await app.inject({ method: "GET", url: "/system/features", headers: hub })).json(), false);
});

test("with FOOTBALL on, the hub's token reads the spoiler-safe view, the wall's token can't, and I've watched it unlocks what's finished", async () => {
  const app = await buildApp({ logger: false, config: readConfig(on), football: reader, footballWatched: await watchedHere() });
  const view = (await app.inject({ method: "GET", url: "/football", headers: hub })).json();
  assert.deepEqual([view.recent[0].score, view.recent[0].locked, view.table.locked, view.standing], [null, true, true, null]);
  const text = JSON.stringify(view);
  assert.ok(!text.includes('"home":4') && !text.includes('"points":39') && !text.includes("W,W,W"), "no locked score, points or form anywhere");
  for (const auth of [{ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }, { cookies: wall }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/football", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/football/watched", payload: { by: "phone" }, ...auth })).statusCode, 401);
  }
  for (const payload of [{}, { by: "voice" }, { by: "phone", ids: [1] }, []]) assert.equal((await app.inject({ method: "POST", url: "/football/watched", headers: hub, payload })).statusCode, 400, JSON.stringify(payload));
  const watched = await app.inject({ method: "POST", url: "/football/watched", headers: hub, payload: { by: "phone" } });
  assert.deepEqual([watched.statusCode, watched.json().unlocked, watched.json().view.recent[0].score, watched.json().view.table.locked, watched.json().view.standing.points], [200, 1, { home: 4, away: 3 }, false, 39]);
  assert.equal((await app.inject({ method: "POST", url: "/football/watched", headers: hub, payload: { by: "phone" } })).json().unlocked, 0, "a second tap unlocks nothing new");
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().football, true);
});

test("the wall's football page is there only with WALL_PREACT too, gives the same spoiler-safe view only while open, and is the wall token's to read", async () => {
  const plain = await buildApp({ logger: false, config: readConfig(on), football: reader, footballWatched: await watchedHere() });
  assert.ok(!(await plain.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "football"), "it's a Preact page, so not without WALL_PREACT");
  const app = await buildApp({ logger: false, config: readConfig({ ...on, WALL_PREACT: "on" }), football: reader, footballWatched: await watchedHere() });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "football"), { id: "football", title: "Football", say: ["show me the football", "show me the fixtures", "show me the league table"], private: false });
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/football", cookies: wall })).statusCode, 404, "not while it's closed");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "football", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/football", cookies: wall })).json().details;
  assert.deepEqual([page.kind, page.recent[0].score, page.table.locked, page.credit], ["football", null, true, "Football data provided by the Football-Data.org API"]);
});

test("a real read through the API's own logger logs counts only, never the key, an address or a team's name, when it works and when it fails", async () => {
  for (const failing of [false, true]) {
    const lines: string[] = [];
    const stream = { write: (line: string) => lines.push(line) };
    const hosts: string[] = [];
    const fetcher = (async (input: string | URL) => {
      const url = new URL(String(input));
      hosts.push(url.host);
      if (failing) throw new TypeError(`fetch failed ${url.href}`, { cause: new Error(`getaddrinfo ENOTFOUND ${url.href}`) });
      if (url.pathname.endsWith("/standings")) return Response.json({ season: { startDate: "2026-08-15", currentMatchday: 13 }, standings: [{ type: "TOTAL", table: [{ position: 1, team: { id: 1001, name: "Secret Name FC", tla: "SEC" }, playedGames: 1, won: 1, draw: 0, lost: 0, points: 3, goalsFor: 1, goalsAgainst: 0, goalDifference: 1, form: "W" }] }] });
      return Response.json({ matches: [{ id: 5, utcDate: "2026-11-28T15:00:00Z", status: "FINISHED", matchday: 13, homeTeam: { id: 1001, name: "Secret Name FC" }, awayTeam: { id: 1002, name: "Hidden Town" }, score: { fullTime: { home: 1, away: 0 } } }] });
    }) as typeof fetch;
    const config = readConfig(on);
    const app = await buildApp({ logger: { stream } as never, config, football: reader, footballWatched: await watchedHere() });
    const football = config.football === undefined ? assert.fail("football settings") : createFootball(config.football, { fetcher, log: (facts) => app.log.info({ football: facts }, "read football") });
    assert.equal((await football.refresh()).source.state, failing ? "failed" : "ok");
    assert.ok(hosts.length >= 1 && hosts.every((host) => host === "api.football-data.org"));
    const logged = lines.map((line) => JSON.parse(line)).filter((line) => line.football !== undefined);
    assert.deepEqual([logged.length, logged[0].msg, Object.keys(logged[0].football)], [1, "read football", ["calls", "round", "recent", "team", "table", "dropped", "matchday", "ms", "state"]]);
    const all = lines.join("\n");
    for (const hidden of [key, "teams/", "Secret", "Hidden", "football-data.org/v4"]) assert.ok(!all.includes(hidden), hidden);
  }
});
