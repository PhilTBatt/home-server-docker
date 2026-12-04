import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { mapPage } from "./map-page.js";
import { openOnlyPages, wallPages } from "./pages.js";

const wallToken = "test-wall-token-0123456789abcdef0123";
const hubHeader = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
const mapOn = { ...base, WALL_PREACT: "on", WALL_MAP: "on" };

test("WALL_MAP is left out unless set to on, takes only off or on, and on needs WALL and WALL_PREACT", () => {
  assert.equal("map" in readConfig(base).wall, false);
  assert.equal("map" in readConfig({ ...base, WALL_PREACT: "on", WALL_MAP: "off" }).wall, false);
  assert.equal(readConfig(mapOn).wall.map, true);
  for (const value of ["yes", "On", "1", "uk"]) assert.throws(() => readConfig({ ...mapOn, WALL_MAP: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_MAP (off or on)" }, value);
  for (const missing of ["WALL", "WALL_PREACT"]) assert.throws(() => readConfig({ ...mapOn, [missing]: "off" }), { message: /WALL_MAP \(on needs WALL=on and WALL_PREACT=on too\)/ }, missing);
});

test("the map is one wall page whose details are given only while it's open, and they say only that it's the map", () => {
  assert.deepEqual(wallPages.find((page) => page.id === "map"), { id: "map", title: "The map", say: ["show me the map", "put the map on the wall", "show me the big map"] });
  assert.ok(openOnlyPages.includes("map"));
  assert.deepEqual(mapPage(), { kind: "map" });
});

test("with WALL_MAP off the map isn't a wall page and opening it is refused; on, it's listed, opens, and the wall reads its details", async () => {
  const off = await buildApp({ logger: false, config: readConfig({ ...base, WALL_PREACT: "on" }) });
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: hubHeader })).json().pages.some((page: { id: string }) => page.id === "map"));
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: hubHeader, payload: { page: "map", by: "words" } })).statusCode, 404);
  await off.close();
  const on = await buildApp({ logger: false, config: readConfig(mapOn) });
  assert.ok((await on.inject({ method: "GET", url: "/wall/pages", headers: hubHeader })).json().pages.some((page: { id: string; title: string }) => page.id === "map" && page.title === "The map"));
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/map", cookies: { wall_token: wallToken } })).statusCode, 404, "nothing while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", payload: { page: "map", by: "words" }, cookies: { wall_token: wallToken } })).statusCode, 401, "the wall's own token can't open it");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: hubHeader, payload: { page: "map", by: "jarvis" } })).statusCode, 200);
  const read = await on.inject({ method: "GET", url: "/wall/pages/map", cookies: { wall_token: wallToken } });
  assert.equal(read.statusCode, 200);
  assert.deepEqual(read.json().details, { kind: "map" });
  await on.close();
});
