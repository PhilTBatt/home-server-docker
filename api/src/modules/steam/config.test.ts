import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../../config.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const fakeKey = "0123456789ABCDEF0123456789ABCDEF";
const fakeId = "76561190000000001";
const on = { ...fewest, STEAM: "on", STEAM_API_KEY: fakeKey, STEAM_ID: fakeId };

test("Steam is off by default: the config has no steam at all, and its key and id aren't read, even when they're wrong", () => {
  assert.ok(!("steam" in readConfig(fewest)));
  assert.ok(!("steam" in readConfig({ ...fewest, STEAM: "off", STEAM_API_KEY: "nonsense", STEAM_ID: "nonsense" })));
});

test("STEAM=on needs the key and the id, and keeps them", () => {
  assert.throws(() => readConfig({ ...fewest, STEAM: "on" }), { message: "Missing settings in api/.env: STEAM_API_KEY, STEAM_ID" });
  assert.deepEqual(readConfig(on).steam, { on: true, key: fakeKey, id: fakeId });
});

test("Steam's settings are refused in fixed words that never show the value", () => {
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...on, STEAM: value }), { message: "Settings in api/.env with a value that isn't allowed: STEAM (off or on)" });
  const badKey = "0123456789ABCDEF0123456789ABCDEZ";
  assert.throws(() => readConfig({ ...on, STEAM_API_KEY: badKey }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: STEAM_API_KEY (the Steam Web API key from steamcommunity.com/dev/apikey: 32 letters and digits, 0 to 9 and A to F)" && !error.message.includes(badKey));
  const badId = "7656119000000000";
  assert.throws(() => readConfig({ ...on, STEAM_ID: badId }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: STEAM_ID (your 17-digit Steam ID, starting 7656119)" && !error.message.includes(badId));
});

test("STEAM doesn't join the hub's own switch list", () => {
  assert.deepEqual(Object.keys(readConfig(on).features), Object.keys(readConfig(fewest).features));
});
