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

test("WALL_PREACT is left out unless set to on, and anything else is refused", () => {
  assert.equal("preact" in readConfig(base).wall, false);
  assert.equal("preact" in readConfig({ ...base, WALL_PREACT: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_PREACT: "on" }).wall.preact, true);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...base, WALL_PREACT: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_PREACT (off or on)" }, value);
});

test("with Preact on the picture says preact true, and without it the key isn't there, so the picture is as before", async () => {
  const off = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("preact" in off, false);
  assert.equal("preact" in (await buildPicture(sources, { speaking: "wobble", preact: false, trainAlerts: null }, at)), false);
  const on = await buildPicture(sources, { speaking: "wobble", preact: true, trainAlerts: null }, at);
  assert.equal(on.preact, true);
  assert.deepEqual({ ...on, preact: undefined }, { ...off, preact: undefined }, "nothing else changes");
  assert.deepEqual(Object.keys(on), ["at", "clock", "day", "phase", "mode", "modeUntil", "speaking", "remote", "wand", "weatherTop", "standby", "notes", "music", "items", "train", "timers", "playing", "morning", "preact"]);
});

test("GET /wall carries preact: true only with WALL_PREACT=on, as a boolean, the way hub/wall-preact.js reads it", async () => {
  const read = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
    await app.close();
    assert.equal(answer.statusCode, 200);
    return answer.json() as Record<string, unknown>;
  };
  const on = await read({ WALL_PREACT: "on" });
  assert.equal(on.preact, true);
  assert.equal("preact" in (await read({})), false);
  assert.equal("preact" in (await read({ WALL_PREACT: "off" })), false);
  assert.equal("lowPower" in on, false, "it's its own switch");
});
