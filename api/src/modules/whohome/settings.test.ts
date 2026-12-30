import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { mostPhoneLength, readHomePhone, readWhoHome } from "./settings.js";

const base = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };
const tailscale = { TAILSCALE_CLIENT_ID: "test-client-id", TAILSCALE_CLIENT_SECRET: "test-client-secret" };

test("WHO_HOME is off unless set, and off leaves the config exactly as before", () => {
  assert.equal("whoHome" in readConfig(base), false);
  assert.equal("whoHome" in readConfig({ ...base, WHO_HOME: "off", HOME_PHONE: "Phone" }), false);
  assert.deepEqual(readWhoHome({}, false), { settings: null, missing: [], notAllowed: [] });
});

test("WHO_HOME=on needs HOME_PHONE and one of the network page's sources, and keeps the names in lower case", () => {
  assert.throws(() => readConfig({ ...base, ...tailscale, WHO_HOME: "on" }), { message: "Missing settings in api/.env: HOME_PHONE" });
  assert.throws(() => readConfig({ ...base, WHO_HOME: "on", HOME_PHONE: "Phone" }), /WHO_HOME \(on needs ADGUARD_USER and ADGUARD_PASSWORD, or TAILSCALE_CLIENT_ID and TAILSCALE_CLIENT_SECRET, set too\)/);
  assert.throws(() => readConfig({ ...base, WHO_HOME: "yes" }), /WHO_HOME \(off or on\)/);
  assert.deepEqual(readConfig({ ...base, ...tailscale, WHO_HOME: "on", HOME_PHONE: " Phone , 192.168.1.57,phone" }).whoHome, { on: true, phones: ["phone", "192.168.1.57"] });
});

test("HOME_PHONE takes up to four names or addresses, and the refusal never repeats what was given", () => {
  assert.deepEqual(readHomePhone("Phone"), ["phone"]);
  assert.equal(readHomePhone("a,b,c,d,e"), null);
  assert.equal(readHomePhone("a,,b"), null);
  assert.equal(readHomePhone("x".repeat(mostPhoneLength + 1)), null);
  assert.equal(readHomePhone("ph\u200bone"), null);
  assert.deepEqual(readHomePhone("x".repeat(mostPhoneLength)), ["x".repeat(mostPhoneLength)]);
  assert.throws(() => readConfig({ ...base, ...tailscale, WHO_HOME: "on", HOME_PHONE: "secret-name-\u0007" }), (error: Error) => !error.message.includes("secret-name") && error.message.includes("HOME_PHONE ("));
});

test("a network login that can't be right leaves who's home off with it, and never stops a start", () => {
  const config = readConfig({ ...base, ...tailscale, TAILSCALE_CLIENT_ID: "has space", WHO_HOME: "on", HOME_PHONE: "Phone" });
  assert.deepEqual([config.whoHome, config.leftOff], [undefined, ["TAILSCALE_CLIENT_ID"]]);
  assert.deepEqual(readConfig({ ...base, ...tailscale, WHO_HOME: "on", HOME_PHONE: "Phone" }).whoHome, { on: true, phones: ["phone"] });
});
