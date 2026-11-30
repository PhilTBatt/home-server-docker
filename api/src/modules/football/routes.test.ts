import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { football, footballOff, watchedBad, watchedNotSaved } from "./routes.js";
import { nothingYet } from "./read.js";
import type { FootballSettings } from "./types.js";
import { WatchedFileBad, type WatchedStore } from "./watched.js";

const settings: FootballSettings = { on: true, key: "0123456789abcdef0123456789abcdef", team: 1001, competition: "PL", motd: [{ day: "sat", minutes: 1350 }], unlockMinutes: 90 };
const reader = { read: () => nothingYet, refresh: async () => nothingYet, start: () => undefined, stop: () => undefined };

function app(watched: WatchedStore) {
  const one = Fastify();
  one.register(football, { prefix: "/football", football: { reader, settings, watched }, now: () => Date.parse("2026-11-30T10:00:00.000Z") });
  return one;
}

test("GET /football gives the view without asking football-data.org, kept from the browser's cache, and says when nothing's been read", async () => {
  const reply = await app({ load: async () => ({ ids: new Set(), at: null }), add: async () => assert.fail("not added") }).inject({ method: "GET", url: "/football" });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"], reply.json().source, reply.json().next, reply.json().table], [200, "no-store", { state: "failed", why: "football-data.org hasn't been read yet" }, [], { locked: true, why: "unread", waiting: 0, unlocksAt: null, unlocks: "" }]);
  assert.deepEqual(Object.keys(reply.json()), ["source", "at", "credit", "competition", "competitionName", "team", "watchedAt", "rule", "next", "recent", "round", "table", "standing"]);
});

test("I've watched it says plainly when its file is bad or can't be saved", async () => {
  const bad = await app({ load: async () => ({ ids: new Set(), at: null }), add: async () => Promise.reject(new WatchedFileBad()) }).inject({ method: "POST", url: "/football/watched", payload: { by: "phone" } });
  assert.deepEqual([bad.statusCode, bad.json()], [409, watchedBad]);
  const failed = await app({ load: async () => ({ ids: new Set(), at: null }), add: async () => Promise.reject(new Error("disk full")) }).inject({ method: "POST", url: "/football/watched", payload: { by: "phone" } });
  assert.deepEqual([failed.statusCode, failed.json()], [500, watchedNotSaved]);
});

test("both routes are 404s while it's off", async () => {
  const off = Fastify();
  off.register(football, { prefix: "/football" });
  for (const [method, url] of [["GET", "/football"], ["POST", "/football/watched"]] as const) assert.deepEqual((await off.inject({ method, url, payload: method === "POST" ? { by: "phone" } : undefined })).json(), footballOff);
});
