import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig } from "../../../config.js";
import type { BeszelRead } from "../../beszel/types.js";
import type { Modes } from "../../modes/modes.js";
import type { LookPage } from "../types.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off", SERVER_BESZEL: "on", BESZEL_URL: "http://beszel:8090", BESZEL_USER: "hub@example.com", BESZEL_PASSWORD: "made-up-password" };
const wallToken = "made-up-wall-token-0123456789abcdef";
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const nothingRuns: BeszelRead = { source: { state: "ok", why: null }, host: null, containers: [], dropped: 0, stale: 0 };

test("on the real hub The server and Security open for him, and a guest gets only a plain city", async (t) => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const app = await buildApp({ logger: false, config: readConfig({ ...env, WALL_TOKEN: wallToken, MODES: "on", NTFY_TOPIC: "made-up-topic-0123456789" }), modes, decisions: async () => [], codeCounts: async () => null, beszel: { read: async () => nothingRuns }, downs: { look: async () => undefined, since: () => null } });
  t.after(() => app.close());
  const open = (page: string) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words" } });
  const look = (page: string) => app.inject({ method: "GET", url: `/wall/look/${page}`, cookies: { wall_token: wallToken } });

  assert.equal((await look("security")).statusCode, 404, "never while it isn't open");
  assert.equal((await open("server")).statusCode, 200);
  const server = (await look("server")).json() as LookPage;
  assert.deepEqual(server.tabs.map((tab) => tab.id), ["server", "health", "memory", "growth"]);
  assert.match(server.tabs[0].body?.big ?? "", /^1\d down$/);
  await open("security");
  const security = (await look("security")).json() as LookPage;
  assert.deepEqual(security.tabs.map((tab) => tab.id), ["security", "frontdoor", "keys", "guests", "backup"]);

  mode = "guest";
  const refused = await look("security");
  assert.equal(refused.statusCode, 403);
  assert.doesNotMatch(refused.body, /tabs|walls/);
  await open("server");
  const plain = await look("server");
  assert.deepEqual((plain.json() as LookPage).tabs.map((tab) => [tab.id, tab.body?.big]), [["server", "21 buildings"]]);
  assert.doesNotMatch(plain.body, /down|Jellyfin/);
  const old = (await app.inject({ method: "GET", url: "/wall/pages/server", cookies: { wall_token: wallToken } })).json().details as { nodes: { state: string; id: string }[]; chips: unknown[]; city: unknown };
  const says = [...new Set(old.nodes.map((node) => node.state))];
  assert.deepEqual([says.includes("problem"), old.chips, old.city], [false, [], { use: [], disk: null }], "the old city says no more to a guest");
});
