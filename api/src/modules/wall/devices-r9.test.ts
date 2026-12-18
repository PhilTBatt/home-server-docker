import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { featuresShown } from "../system/shown.js";
import { buildPicture, type WallSources } from "./picture.js";

const at = new Date("2026-11-30T19:40:00.000Z");
const sources: WallSources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
const wallToken = "test-wall-token-0123456789abcdef0123";
const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };

test("with it on the picture says devicesR9 true, and without it the key isn't there, so the picture is as before", async () => {
  const off = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("devicesR9" in off, false);
  assert.equal("devicesR9" in (await buildPicture(sources, { speaking: "wobble", devicesR9: false, trainAlerts: null }, at)), false);
  assert.equal("devicesR9" in (await buildPicture(sources, { speaking: "wobble", devicesR9: true, trainAlerts: null }, at)), false, "only with preact on too");
  const on = await buildPicture(sources, { speaking: "wobble", preact: true, devicesR9: true, trainAlerts: null }, at);
  assert.equal(on.devicesR9, true);
  assert.deepEqual({ ...on, preact: undefined, devicesR9: undefined }, { ...off, preact: undefined, devicesR9: undefined }, "nothing else changes");
});

test("GET /wall carries devicesR9 as true, whatever a line left in api/.env says", async () => {
  for (const extra of [{}, { WALL_DEVICES_R9: "off" }] as Record<string, string>[]) {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
    await app.close();
    assert.deepEqual([answer.statusCode, (answer.json() as Record<string, unknown>).devicesR9], [200, true]);
  }
});

test("the phone's features list says devicesR9 only with DEVICES on and the wall there", async () => {
  const read = readConfig(base);
  const config = { ...read, wall: { ...read.wall, devicesR9: undefined } };
  assert.equal("devicesR9" in featuresShown(config, false), false);
  assert.equal("devicesR9" in featuresShown({ ...config, wall: { ...config.wall, devicesR9: true } }, false), false, "no devices, no new card");
  assert.equal("devicesR9" in featuresShown({ ...config, devices: { on: true, ping: false } }, false), false);
  assert.equal(featuresShown({ ...config, devices: { on: true, ping: false }, wall: { ...config.wall, devicesR9: true } }, false).devicesR9, true);
  const app = await buildApp({ logger: false, config: { ...config, devices: { on: true, ping: false }, wall: { ...config.wall, devicesR9: true } } });
  const reply = await app.inject({ method: "GET", url: "/system/features", headers: { authorization: `Bearer ${base.API_TOKEN}` } });
  await app.close();
  assert.equal((reply.json() as Record<string, unknown>).devicesR9, true);
});
