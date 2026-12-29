import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../../config.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const fakeKey = "0123456789ABCDEF0123456789ABCDEF";
const fakeId = "76561190000000001";
const on = { ...fewest, STEAM_API_KEY: fakeKey, STEAM_ID: fakeId };

test("Steam is off without its key and id: the config has no steam at all, and half of the pair never stops a start", () => {
  assert.ok(!("steam" in readConfig(fewest)));
  for (const half of [{ STEAM_API_KEY: fakeKey }, { STEAM_ID: fakeId }, { STEAM_API_KEY: fakeKey, STEAM_ID: "" }]) assert.ok(!("steam" in readConfig({ ...fewest, ...half })));
});

test("Steam is on with the key and the id, whatever a left over STEAM line says, and keeps them", () => {
  for (const left of ["on", "off", "yes"]) assert.ok(!("steam" in readConfig({ ...fewest, STEAM: left })), left);
  for (const left of ["on", "off", "yes"]) assert.deepEqual(readConfig({ ...on, STEAM: left }).steam, readConfig(on).steam, left);
  assert.deepEqual(readConfig(on).steam, { on: true, key: fakeKey, id: fakeId });
});

test("Steam's settings are refused in fixed words that never show the value", () => {
  const badKey = "0123456789ABCDEF0123456789ABCDEZ";
  assert.throws(() => readConfig({ ...on, STEAM_API_KEY: badKey }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: STEAM_API_KEY (the Steam Web API key from steamcommunity.com/dev/apikey: 32 letters and digits, 0 to 9 and A to F)" && !error.message.includes(badKey));
  const badId = "7656119000000000";
  assert.throws(() => readConfig({ ...on, STEAM_ID: badId }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: STEAM_ID (your 17-digit Steam ID, starting 7656119)" && !error.message.includes(badId));
});

test("Steam doesn't join the hub's own switch list", () => {
  assert.deepEqual(Object.keys(readConfig(on).features), Object.keys(readConfig(fewest).features));
});
