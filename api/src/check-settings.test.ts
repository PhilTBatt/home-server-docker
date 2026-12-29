import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSettings, hubSettingsFine } from "./check-settings.js";

const off = ["DAILY_SUMMARY", "DEALS", "TRAIN_ALERTS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "MORNING", "SWITCHES", "LOGIN_GUARD"];
const base: Record<string, string> = { API_TOKEN: "a-test-token-that-is-long-enough-for-the-hub", QBIT_API_KEY: "not-a-real-key", JELLYFIN_API_KEY: "not-a-real-key", ...Object.fromEntries(off.map((name) => [name, "off"])) };

test("settings the hub would start with are fine, and it's the hub's own reading that says so", () => {
  assert.deepEqual(checkSettings(base), { ok: true, line: hubSettingsFine });
  assert.deepEqual(checkSettings({ ...base, PRIVACY: "on", PRIVACY_FORGET: "on" }), { ok: true, line: hubSettingsFine });
  assert.deepEqual(checkSettings({ ...base, PRIVACY: "off" }), { ok: true, line: hubSettingsFine });
});

test("a setting that needs another is refused by name, with what it needs, as on 17 December", () => {
  const found = checkSettings({ ...base, PRIVACY_FORGET: "on" });
  assert.equal(found.ok, false);
  assert.ok(found.line.startsWith("The hub wouldn't start with these settings. "), found.line);
  assert.ok(found.line.includes("PRIVACY_FORGET (on needs PRIVACY=on too)"), found.line);
});

test("a value that isn't on or off is named and never printed, even when it's two settings stuck together or holds a key", () => {
  const found = checkSettings({ ...base, PRIVACY: "onMCP_CANVAS=on", MORNING: "sk-not-a-real-key-1234" });
  assert.equal(found.ok, false);
  assert.ok(found.line.includes("PRIVACY") && found.line.includes("MORNING"), found.line);
  assert.ok(!found.line.includes("onMCP_CANVAS") && !found.line.includes("sk-not-a-real-key-1234"), found.line);
});

test("a missing token is said by name", () => {
  const { API_TOKEN: _token, ...without } = base;
  const found = checkSettings(without);
  assert.equal(found.ok, false);
  assert.ok(found.line.includes("API_TOKEN"), found.line);
});
