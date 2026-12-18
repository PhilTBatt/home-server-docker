import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSettings, hubSettingsFine } from "./check-settings.js";

const off = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "LOGIN_GUARD"];
const base: Record<string, string> = { API_TOKEN: "a-test-token-that-is-long-enough-for-the-hub", QBIT_API_KEY: "not-a-real-key", JELLYFIN_API_KEY: "not-a-real-key", ...Object.fromEntries(off.map((name) => [name, "off"])) };

test("settings the hub would start with are fine, and it's the hub's own reading that says so", () => {
  assert.deepEqual(checkSettings(base), { ok: true, line: hubSettingsFine });
  assert.deepEqual(checkSettings({ ...base, CANVAS: "on", MCP_CANVAS: "on" }), { ok: true, line: hubSettingsFine });
  assert.deepEqual(checkSettings({ ...base, CANVAS: "off" }), { ok: true, line: hubSettingsFine });
});

test("a setting that needs another is refused by name, with what it needs, as on 17 December", () => {
  const found = checkSettings({ ...base, MCP_CANVAS: "on" });
  assert.equal(found.ok, false);
  assert.ok(found.line.startsWith("The hub wouldn't start with these settings. "), found.line);
  assert.ok(found.line.includes("MCP_CANVAS (on needs CANVAS=on too)"), found.line);
});

test("a value that isn't on or off is named and never printed, even when it's two settings stuck together or holds a key", () => {
  const found = checkSettings({ ...base, CANVAS: "onMCP_CANVAS=on", MORNING: "sk-not-a-real-key-1234" });
  assert.equal(found.ok, false);
  assert.ok(found.line.includes("CANVAS") && found.line.includes("MORNING"), found.line);
  assert.ok(!found.line.includes("onMCP_CANVAS") && !found.line.includes("sk-not-a-real-key-1234"), found.line);
});

test("a missing token is said by name", () => {
  const { API_TOKEN: _token, ...without } = base;
  const found = checkSettings(without);
  assert.equal(found.ok, false);
  assert.ok(found.line.includes("API_TOKEN"), found.line);
});
