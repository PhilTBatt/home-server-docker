import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { featuresShown } from "./shown.js";

const env = { API_TOKEN: "test-token", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };
const config = readConfig(env);

async function featuresOf(more: Partial<typeof config>): Promise<Record<string, unknown>> {
  const app = await buildApp({ logger: false, config: { ...config, ...more } });
  const reply = await app.inject({ method: "GET", url: "/system/features", headers: { authorization: "Bearer test-token" } });
  await app.close();
  assert.equal(reply.statusCode, 200);
  return reply.json() as Record<string, unknown>;
}

test("with every switch off the features list is the config's features, exactly", async () => {
  assert.deepEqual(featuresShown(config, false), config.features);
  assert.deepEqual(await featuresOf({}), config.features);
  assert.deepEqual(featuresShown(config, true), { ...config.features, loginSessions: true });
});

test("with UPDATE_WATCH on the features list says imageUpdates, so the phone page asks for the card only then", async () => {
  assert.equal("imageUpdates" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ updateWatch: { on: true } })).imageUpdates, true);
  assert.equal(featuresShown({ ...config, updateWatch: { on: true } }, false).imageUpdates, true);
});

test("with DECK on the features list says deck, so the phone page asks for GET /deck only then", async () => {
  assert.equal("deck" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ deck: { on: true, keys: 6 } })).deck, true);
});

test("with EXPLAIN on the features list says explain, so the phone page asks for GET /explain/latest only then", async () => {
  assert.equal("explain" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ features: { ...config.features, chores: true }, explain: { on: true } })).explain, true);
});

test("with NFC on the features list says nfc, so the phone page asks for GET /nfc only then", async () => {
  assert.equal("nfc" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ nfc: { on: true } })).nfc, true);
});

test("with DEVICES on the features list says devices, so the phone asks for GET /devices only then", async () => {
  assert.equal("devices" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ devices: { on: true, ping: false } })).devices, true);
});

test("with EXPLORER on the features list says explorer, so the phone asks for GET /explorer only then", async () => {
  assert.equal("explorer" in (await featuresOf({ devices: { on: true, ping: false } })), false);
  assert.equal((await featuresOf({ devices: { on: true, ping: false }, explorer: { on: true } })).explorer, true);
});

test("with PLAY_TIME on and Steam or Xbox on the features list says playTime, so the phone asks for GET /playtime only then", () => {
  const steam = { on: true as const, key: "0123456789ABCDEF0123456789ABCDEF", id: "76561190000000000" };
  assert.equal("playTime" in featuresShown(config, false), false);
  assert.equal("playTime" in featuresShown({ ...config, playTime: { on: true } }, false), false);
  assert.equal("playTime" in featuresShown({ ...config, steam }, false), false);
  assert.equal(featuresShown({ ...config, steam, playTime: { on: true } }, false).playTime, true);
});

test("with PROJECTS set the features list says projects, so the phone asks for GET /projects only then", async () => {
  assert.equal("projects" in (await featuresOf({})), false);
  assert.equal((await featuresOf({ projects: { repos: ["alpha/one"], token: "github_pat_not_real" } })).projects, true);
});
