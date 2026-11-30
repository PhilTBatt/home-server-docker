import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../../config.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };

test("WALL_LEAVE_R9 is left out unless set to on, is its own switch, and anything else is refused", () => {
  assert.equal("leaveR9" in readConfig(base).wall, false);
  assert.equal("leaveR9" in readConfig({ ...base, WALL_LEAVE_R9: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_LEAVE_R9: "on" }).wall.leaveR9, true);
  assert.equal("preact" in readConfig({ ...base, WALL_LEAVE_R9: "on" }).wall, false);
  assert.equal("leaveR9" in readConfig({ ...base, WALL_PREACT: "on" }).wall, false);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...base, WALL_LEAVE_R9: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_LEAVE_R9 (off or on)" }, value);
});
