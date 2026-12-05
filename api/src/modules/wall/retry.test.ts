import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { buildPicture, type WallSources } from "./picture.js";

const at = new Date("2026-11-30T19:23:18.000Z");
const sources: WallSources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
const wallToken = "test-wall-token-0123456789abcdef0123";
const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };

test("WALL_RETRY is left out unless set to on, and anything else is refused", () => {
  assert.equal("retry" in readConfig(base).wall, false);
  assert.equal("retry" in readConfig({ ...base, WALL_RETRY: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_RETRY: "on" }).wall.retry, true);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...base, WALL_RETRY: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_RETRY (off or on)" }, value);
});

test("with retry on the picture says retry true, and without it the key isn't there, so the picture is as before", async () => {
  const off = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("retry" in off, false);
  assert.equal("retry" in (await buildPicture(sources, { speaking: "wobble", retry: false, trainAlerts: null }, at)), false);
  const on = await buildPicture(sources, { speaking: "wobble", retry: true, trainAlerts: null }, at);
  assert.equal(on.retry, true);
  assert.deepEqual({ ...on, retry: undefined }, { ...off, retry: undefined }, "nothing else changes");
});

test("GET /wall carries retry: true only with WALL_RETRY=on, as a boolean", async () => {
  const read = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
    await app.close();
    assert.equal(answer.statusCode, 200);
    return answer.json() as Record<string, unknown>;
  };
  const on = await read({ WALL_RETRY: "on" });
  assert.equal(typeof on.retry, "boolean");
  assert.equal(on.retry, true);
  assert.equal("retry" in (await read({})), false);
  assert.equal("retry" in (await read({ WALL_RETRY: "off" })), false);
});
