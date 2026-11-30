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
const refusal = (part: string) => ({ message: `Settings in api/.env with a value that isn't allowed: ${part}` });

test("WALL_SHAPED_ORBIT is left out unless set to on, and anything else is refused", () => {
  assert.equal("shapedOrbit" in readConfig(base).wall, false);
  assert.equal("shapedOrbit" in readConfig({ ...base, WALL_SHAPED_ORBIT: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_PREACT: "on", WALL_SHAPED_ORBIT: "on" }).wall.shapedOrbit, true);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...base, WALL_PREACT: "on", WALL_SHAPED_ORBIT: value }), refusal("WALL_SHAPED_ORBIT (off or on)"), value);
});

test("WALL_SHAPED_ORBIT=on needs WALL=on and WALL_PREACT=on, or the API won't start", () => {
  const needs = refusal("WALL_SHAPED_ORBIT (on needs WALL=on and WALL_PREACT=on too)");
  assert.throws(() => readConfig({ ...base, WALL_SHAPED_ORBIT: "on" }), needs);
  assert.throws(() => readConfig({ ...base, WALL_PREACT: "off", WALL_SHAPED_ORBIT: "on" }), needs);
  assert.throws(() => readConfig({ ...base, WALL: "off", WALL_PREACT: "on", WALL_SHAPED_ORBIT: "on" }), needs);
});

test("with the shaped orbit on the picture says shapedOrbit true, and without it the key isn't there, so the picture is as before", async () => {
  const off = await buildPicture(sources, { speaking: "wobble", preact: true, trainAlerts: null }, at);
  assert.equal("shapedOrbit" in off, false);
  assert.equal("shapedOrbit" in (await buildPicture(sources, { speaking: "wobble", preact: true, shapedOrbit: false, trainAlerts: null }, at)), false);
  const on = await buildPicture(sources, { speaking: "wobble", preact: true, shapedOrbit: true, trainAlerts: null }, at);
  assert.equal(on.shapedOrbit, true);
  assert.deepEqual({ ...on, shapedOrbit: undefined }, { ...off, shapedOrbit: undefined }, "nothing else changes");
  assert.deepEqual(Object.keys(on), ["at", "clock", "day", "phase", "mode", "modeUntil", "speaking", "remote", "wand", "weatherTop", "standby", "notes", "music", "items", "train", "timers", "playing", "morning", "preact", "shapedOrbit"]);
});

test("GET /wall carries shapedOrbit: true only with WALL_SHAPED_ORBIT=on, as a boolean, the way hub/wall-orbit.js reads it", async () => {
  const read = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
    await app.close();
    assert.equal(answer.statusCode, 200);
    return answer.json() as Record<string, unknown>;
  };
  const on = await read({ WALL_PREACT: "on", WALL_SHAPED_ORBIT: "on" });
  assert.equal(on.shapedOrbit, true);
  assert.equal(on.preact, true);
  assert.equal("shapedOrbit" in (await read({ WALL_PREACT: "on" })), false);
  assert.equal("shapedOrbit" in (await read({ WALL_PREACT: "on", WALL_SHAPED_ORBIT: "off" })), false);
});
