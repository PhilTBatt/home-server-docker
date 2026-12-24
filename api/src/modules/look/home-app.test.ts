import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { BeszelRead } from "../beszel/types.js";
import { createSessions } from "../sessions/sessions.js";
import type { LookHome } from "./types.js";

const wallToken = "test-wall-token-0123456789abcdef0123";
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS", "HEALTH_KUMA", "SECURITY_UPDATES", "LOGIN_GUARD"];
const base: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", SESSIONS: "on", SERVER_BESZEL: "on", BESZEL_USER: "a@example.com", BESZEL_PASSWORD: "x", ...Object.fromEntries(offs.map((name) => [name, "off"])) };
const nothingUp: BeszelRead = { source: { state: "ok", why: null }, host: null, containers: [], dropped: 0, stale: 0 };

test("the app hands Home its real readers, and a backup that failed and a waiting session are notes", async () => {
  const sessions = createSessions();
  sessions.set("lab", "waiting", new Date());
  const app = await buildApp({ logger: false, startedAt: new Date(Date.now() - 60 * 60_000), config: readConfig(base), sessions, beszel: { read: async () => nothingUp }, wallSources: { problems: async () => [], backup: async () => ({ lastRun: { time: new Date().toISOString(), problem: "a private reason" }, lastSuccess: null }) } });
  const answer = await app.inject({ method: "GET", url: "/wall/look/home", cookies: { wall_token: wallToken } });
  await app.close();
  assert.equal(answer.statusCode, 200);
  const home = answer.json() as LookHome;
  assert.deepEqual(home.home.tabs.map((tab) => tab.id), ["server"]);
  assert.match(home.home.tabs[0].body?.big ?? "", /^\d+ down$/);
  assert.equal(home.home.tabs[0].body?.sub.includes("Say"), false);
  assert.deepEqual(home.notes.map((note) => note.tab), ["server", "backup", "claude", "jarvis"]);
  assert.equal(answer.body.includes("a private reason"), false);
});

test("a hub that's only just started doesn't say Jarvis isn't running before he's had time to tell it", async () => {
  const app = await buildApp({ logger: false, config: readConfig(base) });
  const answer = await app.inject({ method: "GET", url: "/wall/look/home", cookies: { wall_token: wallToken } });
  await app.close();
  assert.ok(!(answer.json() as LookHome).notes.some((note) => note.tab === "jarvis"));
});
