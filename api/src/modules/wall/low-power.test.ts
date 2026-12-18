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

test("WALL_LOW_POWER is left out unless set to on, and anything else is refused", () => {
  assert.equal("lowPower" in readConfig(base).wall, false);
  assert.equal("lowPower" in readConfig({ ...base, WALL_LOW_POWER: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_LOW_POWER: "on" }).wall.lowPower, true);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...base, WALL_LOW_POWER: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_LOW_POWER (off or on)" }, value);
});

test("with low power on the picture says lowPower true, and without it the key isn't there, so the picture is as before", async () => {
  const off = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("lowPower" in off, false);
  assert.equal("lowPower" in (await buildPicture(sources, { speaking: "wobble", lowPower: false, trainAlerts: null }, at)), false);
  const on = await buildPicture(sources, { speaking: "wobble", lowPower: true, trainAlerts: null }, at);
  assert.equal(on.lowPower, true);
  assert.deepEqual({ ...on, lowPower: undefined }, { ...off, lowPower: undefined }, "nothing else changes");
  assert.deepEqual(Object.keys(on), ["at", "clock", "day", "phase", "mode", "modeUntil", "speaking", "remote", "wand", "weatherTop", "standby", "notes", "music", "items", "train", "timers", "playing", "morning", "retry", "preact", "devicesR9", "gamesR9", "lowPower"], "the keys the hub's fixture in hub/wall-low-power.test.js has");
});

test("GET /wall carries lowPower: true only with WALL_LOW_POWER=on, as a boolean", async () => {
  const read = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
    await app.close();
    assert.equal(answer.statusCode, 200);
    return answer.json() as Record<string, unknown>;
  };
  const on = await read({ WALL_LOW_POWER: "on" });
  assert.equal(typeof on.lowPower, "boolean");
  assert.equal(on.lowPower, true);
  assert.equal("lowPower" in (await read({})), false);
  assert.equal("lowPower" in (await read({ WALL_LOW_POWER: "off" })), false);
});
