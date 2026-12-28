import assert from "node:assert/strict";
import { test } from "node:test";
import { findListed, listing } from "../wall/test-list.js";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import type { Steam } from "../steam/types.js";
import { steamOf } from "../games/stand-in.js";
import { createPlayTime } from "./watch.js";
import { playTimeOff } from "./routes.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const steamOn = { STEAM: "on", STEAM_API_KEY: "AAAABBBBCCCCDDDDEEEEFFFF00001111", STEAM_ID: "76561190000000077" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { cookies: { wall_token: fewest.WALL_TOKEN } };
const shown = steamOf({ appid: 440, name: "Test Fortress", since: "2026-12-02T18:55:00.000Z" });
const steam: Steam = { read: () => shown, refresh: async () => shown, start: () => undefined, stop: () => undefined };

async function appWith(env: Record<string, string>, guest = false) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (guest) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const playTime = createPlayTime({ readers: { steam: () => shown }, folder: null, now: () => Date.parse("2026-12-02T19:05:00.000Z") });
  await playTime.tick();
  return buildApp({ logger: false, config, modes, steam, playTime });
}

test("play time is there with Steam or Xbox, whatever a line left for PLAY_TIME says", () => {
  for (const left of [undefined, "on", "off", "yes"]) {
    assert.equal(readConfig({ ...fewest, PLAY_TIME: left }).playTime, undefined, `${left}`);
    assert.deepEqual(readConfig({ ...fewest, ...steamOn, PLAY_TIME: left }).playTime, { on: true }, `${left}`);
  }
});

test("with neither Steam nor Xbox, GET /playtime is a 404 that says how, and the play time page isn't listed", async () => {
  for (const env of [{}, { PLAY_TIME: "on" }] as Record<string, string>[]) {
    const app = await appWith(env);
    const reply = await app.inject({ method: "GET", url: "/playtime", headers: hub });
    assert.deepEqual([reply.statusCode, reply.json()], [404, playTimeOff]);
    assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "playtime"));
  }
});

test("with PLAY_TIME and Steam on, the hub's token reads GET /playtime, the wall's can't, and the play time page opens with its details while open", async () => {
  const app = await appWith({ ...steamOn, PLAY_TIME: "on" });
  const reply = await app.inject({ method: "GET", url: "/playtime", headers: hub });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  assert.equal(reply.json().week.games[0].name, "Test Fortress");
  for (const auth of [{ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }, wall, {}]) assert.equal((await app.inject({ method: "GET", url: "/playtime", ...auth })).statusCode, 401);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages;
  assert.deepEqual(findListed(listed, "games"), listing("games", true));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "playtime", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/playtime", ...wall })).json().details;
  assert.equal(page.kind, "playtime");
  assert.deepEqual(Object.keys(page), ["kind", "at", "week", "lastWeek", "weeks", "playing", "check", "kept"]);
});

test("with guests here the phone's login is told only that, as the wall's page is; the hub's token still reads it", async () => {
  const phone = { hub_token: fewest.API_TOKEN };
  const read = async (guest: boolean, how: object) => (await (await appWith({ ...steamOn }, guest)).inject({ method: "GET", url: "/playtime", ...how })).json();
  assert.equal((await read(false, { cookies: phone })).week.games[0].name, "Test Fortress");
  assert.deepEqual(await read(true, { cookies: phone }), { guest: true });
  assert.equal((await read(true, { headers: hub })).week.games[0].name, "Test Fortress");
});

test("on WALL_PRIVATE_PAGES, the play time page is hidden in guest mode", async () => {
  const app = await appWith({ ...steamOn, PLAY_TIME: "on", WALL_PRIVATE_PAGES: "playtime" }, true);
  assert.notEqual((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "playtime", by: "words" } })).statusCode, 200);
});
