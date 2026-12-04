import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { Location } from "../location/location.js";
import type { Modes } from "../modes/modes.js";
import { dayMapOff, notADay } from "./routes.js";
import { createDayTally } from "./tally.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const located = { LOCATION: "on", LOCATION_TOKEN: "location-token-0123456789abcdef0123" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wallHeader = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const now = Date.now();

function fakeLocation(): Location {
  return {
    trail: async () => [{ at: now - 60 * 60_000, lat: 0.001, lon: 0.001, acc: 8, vel: null }, { at: now - 30 * 60_000, lat: 0.01, lon: 0.002, acc: 8, vel: null }],
    visits: async () => [{ id: "home", name: "Example Home", from: new Date(now - 20 * 60_000).toISOString(), to: null }],
  } as unknown as Location;
}

function modesAt(mode: string): Modes {
  return { view: () => ({ mode, since: new Date(now).toISOString(), until: null, by: "phone", held: 0 }) } as unknown as Modes;
}

async function appWith(env: Record<string, string>, mode = "normal") {
  const config = readConfig({ ...fewest, ...env });
  const tally = createDayTally({ folder: null });
  const app = await buildApp({ logger: false, config, location: config.location === undefined ? undefined : fakeLocation(), dayTally: tally, modes: modesAt(mode) });
  return { app, config, tally };
}

test("with DAY_MAP off (the default), the day map's routes are 404s that say how, the wall has no such page and nothing is counted", async () => {
  for (const env of [{}, located]) {
    const { app, config } = await appWith(env);
    assert.equal(config.dayMap, undefined);
    for (const url of ["/daymap", "/daymap/summary", "/daymap?day=yesterday"]) assert.deepEqual([(await app.inject({ method: "GET", url, headers: hub })).statusCode, (await app.inject({ method: "GET", url, headers: hub })).json()], [404, dayMapOff], url);
    assert.ok(!config.wall.privatePages.includes("daymap"));
    assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "daymap", by: "words" } })).statusCode, 404);
    assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).body.includes("show me my day"));
    assert.ok(!config.spotify.recent);
  }
  assert.throws(() => readConfig({ ...fewest, DAY_MAP: "on" }), /DAY_MAP \(on needs LOCATION=on/);
});

test("the hub's token reads GET /daymap and its summary for today or yesterday; the wall's token and the location token read neither", async () => {
  const { app } = await appWith({ ...located, DAY_MAP: "on" });
  const today = await app.inject({ method: "GET", url: "/daymap", headers: hub });
  assert.equal(today.statusCode, 200);
  assert.equal(today.headers["cache-control"], "no-store");
  assert.deepEqual([today.json().kind, today.json().guest, today.json().today, today.json().stops[0].name], ["daymap", false, true, "Example Home"]);
  assert.ok(!/"lat"|"lon"|0\.001/.test(today.body));
  assert.equal((await app.inject({ method: "GET", url: "/daymap?day=yesterday", headers: hub })).json().today, false);
  const summary = await app.inject({ method: "GET", url: "/daymap/summary", headers: hub });
  assert.deepEqual(summary.json().visits.map((one: { name: string }) => one.name), ["Example Home"]);
  assert.ok(!/drawing|"x"|"y"/.test(summary.body));
  assert.deepEqual([(await app.inject({ method: "GET", url: "/daymap?day=tomorrow", headers: hub })).statusCode, (await app.inject({ method: "GET", url: "/daymap/summary?day=2026-11-30", headers: hub })).json()], [400, notADay]);
  for (const headers of [wallHeader, { authorization: `Bearer ${located.LOCATION_TOKEN}` }, {}]) {
    for (const url of ["/daymap", "/daymap/summary"]) assert.equal((await app.inject({ method: "GET", url, headers })).statusCode, 401, url);
  }
  assert.equal((await app.inject({ method: "GET", url: "/daymap", cookies: { wall_token: fewest.WALL_TOKEN } })).statusCode, 401);
});

test("in guest mode the day map shows nothing at all: the routes say guest and give no stops, no drawing and no names", async () => {
  const { app } = await appWith({ ...located, DAY_MAP: "on", WALL_DAY_MAP: "on" }, "guest");
  for (const url of ["/daymap", "/daymap/summary"]) {
    const reply = await app.inject({ method: "GET", url, headers: hub });
    assert.equal(reply.json().guest, true, url);
    assert.ok(!/Example|drawing|stops/.test(reply.body), url);
  }
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "daymap", by: "words" } })).statusCode, 403, "the wall's page is private, so it isn't opened in guest mode");
});

test("WALL_DAY_MAP adds the private page daymap, opened by its words, whose details the wall reads only while it's open; DAY_MAP alone keeps it off the wall", async () => {
  const off = await appWith({ ...located, DAY_MAP: "on" });
  assert.equal((await off.app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "daymap", by: "words" } })).statusCode, 404);
  const { app, config, tally } = await appWith({ ...located, DAY_MAP: "on", WALL_DAY_MAP: "on" });
  assert.ok(config.wall.privatePages.includes("daymap"));
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.find((page: { id: string }) => page.id === "daymap");
  assert.deepEqual([listed.title, listed.private], ["The map of your day", true]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/daymap", headers: wallHeader })).statusCode, 404, "not before it's open");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "daymap", by: "words" } })).statusCode, 200);
  const details = await app.inject({ method: "GET", url: "/wall/pages/daymap", headers: wallHeader });
  assert.equal(details.statusCode, 200);
  assert.deepEqual([details.json().details.kind, details.json().details.today], ["daymap", true]);
  assert.ok(!/"lat"|"lon"/.test(details.body));
  await tally.load();
  assert.equal(tally.day(details.json().details.day).pages.reduce((a: number, b: number) => a + b), 1, "the page opening was counted");
});

test("DAY_MAP_MUSIC asks Spotify's sign-in for recently played; WALL_DAY_MAP and DAY_MAP_MUSIC need their switches", () => {
  const music = readConfig({ ...fewest, ...located, DAY_MAP: "on", DAY_MAP_MUSIC: "on", SPOTIFY: "on", SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html" });
  assert.equal(music.spotify.recent, true);
  assert.deepEqual(music.dayMap, { on: true, wall: false, music: true });
  assert.throws(() => readConfig({ ...fewest, ...located, DAY_MAP: "on", DAY_MAP_MUSIC: "on" }), /DAY_MAP_MUSIC \(on needs SPOTIFY=on/);
  assert.throws(() => readConfig({ ...fewest, ...located, WALL_DAY_MAP: "on" }), /WALL_DAY_MAP \(on needs DAY_MAP=on/);
});
