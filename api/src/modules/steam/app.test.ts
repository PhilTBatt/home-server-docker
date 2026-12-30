import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createSteam, steamHost } from "./read.js";
import type { Steam, SteamRead } from "./types.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const key = "AAAABBBBCCCCDDDDEEEEFFFF00001111";
const id = "76561190000000077";
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const shown: SteamRead = { source: { state: "ok", why: null }, now: null, recent: null, achievements: [], noStats: 0, privateGames: 0, failedGames: 0, achievementsWhy: null };

test("without its key and id, GET /steam is a 404 saying what it needs", async () => {
  const app = await buildApp({ logger: false, config: readConfig(fewest) });
  const reply = await app.inject({ method: "GET", url: "/steam", headers: hub });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Steam is switched off: it needs STEAM_API_KEY and STEAM_ID in api/.env" }]);
});

test("with STEAM on, the hub's token reads GET /steam and the wall's token can't", async () => {
  const steam: Steam = { read: () => shown, refresh: async () => shown, start: () => undefined, stop: () => undefined };
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, STEAM: "on", STEAM_API_KEY: key, STEAM_ID: id }), steam });
  const reply = await app.inject({ method: "GET", url: "/steam", headers: hub });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }, { cookies: { wall_token: fewest.WALL_TOKEN } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/steam", ...auth })).statusCode, 401);
  for (const method of ["POST", "PUT", "DELETE"] as const) assert.equal((await app.inject({ method, url: "/steam", headers: hub })).statusCode, 404);
});

test("a real Steam read through the API's own logger logs counts only, never the key, the id, a Steam address or a game's name, through the same log line the server uses, when it works and when it fails", async () => {
  for (const failing of [false, true]) {
    const lines: string[] = [];
    const stream = { write: (line: string) => lines.push(line) };
    const asked: string[] = [];
    const fetcher = (async (input: string | URL) => {
      const url = new URL(String(input));
      asked.push(url.host);
      if (failing) throw new TypeError(`fetch failed ${url.href}`, { cause: new Error(`getaddrinfo ENOTFOUND ${url.href}`) });
      if (url.pathname.includes("GetPlayerSummaries")) return Response.json({ response: { players: [{ steamid: id, communityvisibilitystate: 3, personastate: 1, gameid: "10", gameextrainfo: "Secret Game Name" }] } });
      if (url.pathname.includes("GetRecentlyPlayedGames")) return Response.json({ response: { total_count: 1, games: [{ appid: 10, name: "Secret Game Name", playtime_2weeks: 5, playtime_forever: 5 }] } });
      return Response.json({ playerstats: { gameName: "Secret Game Name", success: true, achievements: [{ apiname: "SECRET_ACH", achieved: 1, unlocktime: 1_700_000_000, name: "Secret Achievement" }] } });
    }) as typeof fetch;
    const config = readConfig({ ...fewest, STEAM: "on", STEAM_API_KEY: key, STEAM_ID: id });
    const app = await buildApp({ logger: { stream } as never, config });
    const steam = config.steam === undefined ? assert.fail("steam settings") : createSteam(config.steam, { fetcher, log: (facts) => app.log.info({ steam: facts }, "read steam") });
    assert.equal((await steam.refresh()).source.state, failing ? "failed" : "ok");
    assert.ok(asked.length >= 1 && asked.every((host) => host === steamHost));
    const logged = lines.map((line) => JSON.parse(line)).filter((line) => line.steam !== undefined);
    assert.equal(logged.length, 1);
    assert.deepEqual([logged[0].level, logged[0].msg, Object.keys(logged[0].steam)], [30, "read steam", ["calls", "games", "achievementGames", "noStats", "privateGames", "failedGames", "playing", "ms", "state"]]);
    const all = lines.join("\n");
    for (const hidden of [key, id, steamHost, "key=", "Secret"]) assert.ok(!all.includes(hidden), hidden);
  }
});
