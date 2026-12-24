import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Modes } from "../modes/modes.js";
import type { MorningPhase, MorningView } from "../morning/morning.js";
import { londonNow } from "../trains/alerts.js";
import type { LookHome } from "./types.js";

const wallToken = "test-wall-token-0123456789abcdef0123";
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "REMINDERS", "SESSIONS", "HEALTH_KUMA", "SECURITY_UPDATES", "LOGIN_GUARD"];
const base: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", MODES: "on", ...Object.fromEntries(offs.map((name) => [name, "off"])) };

async function hubWith(morning: { phase: MorningPhase; upAt: string | null }, mode = "normal") {
  const view = (now: Date): MorningView => ({ ...morning, day: londonNow(now).day, at: "07:00", speakSlot: null, by: null, snoozedUntil: null });
  const modes = { view: () => ({ mode, since: new Date().toISOString(), until: null, by: "phone", held: 0 }) } as unknown as Modes;
  const app = await buildApp({ logger: false, config: readConfig(base), modes, wallSources: { morning: view, problems: async () => [] } });
  return { app, home: async () => (await app.inject({ method: "GET", url: "/wall/look/home", cookies: { wall_token: wallToken } })).json() as LookHome };
}

test("Good morning comes with Home while he's being woken, never for a guest, and there's nothing to leave for without a train or a calendar", async () => {
  const waking = await hubWith({ phase: "speaking", upAt: null });
  const home = await waking.home();
  assert.deepEqual([home.morning?.id, home.morning?.tabs.map((tab) => tab.id), home.leave], ["morning", ["today"], null]);
  await waking.app.close();
  const guests = await hubWith({ phase: "speaking", upAt: null }, "guest");
  assert.equal((await guests.home()).morning, null);
  await guests.app.close();
  const later = await hubWith({ phase: "none", upAt: null });
  assert.equal((await later.home()).morning, null);
  await later.app.close();
});

test("once he's up it stays, until any page is opened, and then it doesn't come back", async () => {
  const { app, home } = await hubWith({ phase: "up", upAt: new Date().toISOString() });
  assert.equal((await home()).morning?.id, "morning");
  assert.equal((await home()).morning?.id, "morning");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "how", by: "words" } })).statusCode, 200);
  assert.equal((await home()).morning, null);
  await app.close();
});
