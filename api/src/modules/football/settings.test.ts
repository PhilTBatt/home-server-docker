import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { readFootballTeam, readMotd, readUnlockMinutes, validFootballKey } from "./settings.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const fakeKey = "0123456789abcdef0123456789abcdef";
const on = { ...fewest, FOOTBALL: "on", FOOTBALL_KEY: fakeKey, FOOTBALL_TEAM: "1001" };

test("a football-data.org key is 20 to 64 letters and digits, and nothing else", () => {
  for (const good of [fakeKey, "A".repeat(20), "a1".repeat(32)]) assert.ok(validFootballKey(good), good);
  for (const bad of ["", "A".repeat(19), "A".repeat(65), `${fakeKey.slice(1)} `, `${fakeKey}\n`, "0123456789abcdef-0123456789abcdef"]) assert.ok(!validFootballKey(bad), JSON.stringify(bad));
});

test("the team is its number on football-data.org, digits only", () => {
  assert.deepEqual(["1", "1001", "9999999"].map(readFootballTeam), [1, 1001, 9999999]);
  for (const bad of ["", "0", "01", "10000000", "12a", "-3", " 12", "Example United"]) assert.equal(readFootballTeam(bad), null, bad);
});

test("Match of the Day's times are days and London times with commas between, at most seven, none twice", () => {
  assert.deepEqual(readMotd("sat 22:30,sun 22:30"), [{ day: "sat", minutes: 1350 }, { day: "sun", minutes: 1350 }]);
  assert.deepEqual(readMotd("wed 22:40, sat 22:20"), [{ day: "wed", minutes: 1360 }, { day: "sat", minutes: 1340 }]);
  for (const bad of ["", "saturday 22:30", "sat 24:00", "sat 22:30,sat 22:30", "sat 22.30", "mon 01:00,tue 01:00,wed 01:00,thu 01:00,fri 01:00,sat 01:00,sun 01:00,mon 02:00"]) assert.equal(readMotd(bad), null, bad);
  assert.deepEqual(["0", "90", "720"].map(readUnlockMinutes), [0, 90, 720]);
  for (const bad of ["", "721", "-1", "9.5", "1000", "ninety"]) assert.equal(readUnlockMinutes(bad), null, bad);
});

test("FOOTBALL is off by default: the config has no football, and none of its settings are read, even when they're wrong", () => {
  assert.ok(!("football" in readConfig(fewest)));
  assert.ok(!("football" in readConfig({ ...fewest, FOOTBALL: "off", FOOTBALL_KEY: "nonsense", FOOTBALL_TEAM: "nonsense", FOOTBALL_COMPETITION: "nonsense", FOOTBALL_MOTD: "nonsense", FOOTBALL_UNLOCK_MINUTES: "nonsense" })));
});

test("FOOTBALL=on needs the key and the team, and takes the Premier League, Saturday's and Sunday's programmes and 90 minutes unless told otherwise", () => {
  assert.throws(() => readConfig({ ...fewest, FOOTBALL: "on" }), { message: "Missing settings in api/.env: FOOTBALL_KEY, FOOTBALL_TEAM" });
  assert.deepEqual(readConfig(on).football, { on: true, key: fakeKey, team: 1001, competition: "PL", motd: [{ day: "sat", minutes: 1350 }, { day: "sun", minutes: 1350 }], unlockMinutes: 90 });
  assert.deepEqual(readConfig({ ...on, FOOTBALL_COMPETITION: "ELC", FOOTBALL_MOTD: "sat 22:20", FOOTBALL_UNLOCK_MINUTES: "0" }).football, { on: true, key: fakeKey, team: 1001, competition: "ELC", motd: [{ day: "sat", minutes: 1340 }], unlockMinutes: 0 });
});

test("football's settings are refused in fixed words that never show the value", () => {
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...on, FOOTBALL: value }), { message: "Settings in api/.env with a value that isn't allowed: FOOTBALL (off or on)" });
  const badKey = "0123456789abcdef0123456789abcde!";
  assert.throws(() => readConfig({ ...on, FOOTBALL_KEY: badKey }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: FOOTBALL_KEY (the API token football-data.org emailed you: 20 to 64 letters and digits)" && !error.message.includes(badKey));
  assert.throws(() => readConfig({ ...on, FOOTBALL_TEAM: "Example United" }), (error: Error) => error.message === "Settings in api/.env with a value that isn't allowed: FOOTBALL_TEAM (your team's number on football-data.org, digits only, like 1234)" && !error.message.includes("Example"));
  assert.throws(() => readConfig({ ...on, FOOTBALL_COMPETITION: "CL" }), { message: "Settings in api/.env with a value that isn't allowed: FOOTBALL_COMPETITION (PL or ELC)" });
  assert.throws(() => readConfig({ ...on, FOOTBALL_MOTD: "saturday" }), { message: "Settings in api/.env with a value that isn't allowed: FOOTBALL_MOTD (when Match of the Day starts, London time: up to 7 days and times with commas between, like sat 22:30,sun 22:30)" });
  assert.throws(() => readConfig({ ...on, FOOTBALL_UNLOCK_MINUTES: "999" }), { message: "Settings in api/.env with a value that isn't allowed: FOOTBALL_UNLOCK_MINUTES (how many minutes after Match of the Day starts the scores and table unlock, a whole number from 0 to 720, like 90)" });
});

test("FOOTBALL doesn't join the hub's own switch list", () => {
  assert.deepEqual(Object.keys(readConfig(on).features), Object.keys(readConfig(fewest).features));
});
