import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { steam, steamOff } from "./routes.js";
import type { Steam, SteamRead } from "./types.js";

const shown: SteamRead = { source: { state: "ok", why: null }, now: { presence: "online", public: true, playing: { appid: 10, name: "Made-up Game", since: "2026-11-29T19:00:00.000Z" }, at: "2026-11-29T19:30:00.000Z" }, recent: { totalCount: 1, minutes2Weeks: 90, games: [{ appid: 10, name: "Made-up Game", minutes2Weeks: 90, minutesForever: 600 }], at: "2026-11-29T19:30:00.000Z" }, achievements: [], noStats: 0, privateGames: 0, failedGames: 0, achievementsWhy: null };

test("GET /steam gives the kept read as it is, kept from the browser's cache, without asking Steam", async () => {
  let refreshed = 0;
  const reader: Steam = { read: () => shown, refresh: async () => (refreshed++, shown), start: () => undefined, stop: () => undefined };
  const app = Fastify();
  app.register(steam, { prefix: "/steam", steam: reader });
  const reply = await app.inject({ method: "GET", url: "/steam" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"], refreshed], [200, shown, "no-store", 0]);
  assert.deepEqual(Object.keys(reply.json()), ["source", "now", "recent", "achievements", "noStats", "privateGames", "failedGames", "achievementsWhy"]);
});

test("GET /steam is a 404 saying what it needs without its key and id", async () => {
  const app = Fastify();
  app.register(steam, { prefix: "/steam" });
  const reply = await app.inject({ method: "GET", url: "/steam" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Steam is switched off: it needs STEAM_API_KEY and STEAM_ID in api/.env" }]);
  assert.deepEqual(steamOff, reply.json());
});
