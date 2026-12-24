import assert from "node:assert/strict";
import { test } from "node:test";
import { alwaysPrivate } from "../wall/tabs.js";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import type { Steam } from "../steam/types.js";
import { steamOf } from "../games/stand-in.js";
import { createPlayTime } from "../playtime/watch.js";
import type { Github, GithubRead } from "../github/types.js";
import { createLocation } from "../location/location.js";
import type { LocationStore } from "../location/store.js";
import { notPlaces, notYear, wrappedOff } from "./routes.js";
import { createWrapped } from "./wrapped.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const steamOn = { STEAM: "on", STEAM_API_KEY: "AAAABBBBCCCCDDDDEEEEFFFF00001111", STEAM_ID: "76561190000000077", PLAY_TIME: "on" };
const locationOn = { LOCATION: "on", LOCATION_TOKEN: "location-token-0123456789abcdef0123" };
const githubOn = { GITHUB: "on", GITHUB_TOKEN: "github_pat_test_0123456789abcdefghij" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { cookies: { wall_token: fewest.WALL_TOKEN } };
const now = Date.parse("2026-11-30T19:05:00.000Z");
const shown = steamOf({ appid: 440, name: "Test Fortress", since: "2026-11-30T18:00:00.000Z" });
const steam: Steam = { read: () => shown, refresh: async () => shown, start: () => undefined, stop: () => undefined };
const githubRead: GithubRead = { source: { state: "ok", why: null }, at: "2026-11-30T19:00:00.000Z", login: null, repos: [], more: false, languages: [], year: { weeks: [{ start: "2026-11-29", total: 3, days: [1, 2, 0, 0, 0, 0, 0] }], total: 3, longestRunDays: 2, repos: 1, notReady: 0 } };
const github: Github = { read: () => githubRead, refresh: async () => githubRead, start: () => undefined, stop: () => undefined };
const daysFile = JSON.stringify({ "2026-11-29": { points: 50, metres: 12_345, visits: [{ place: "pitch", from: Date.parse("2026-11-29T10:00:00.000Z"), to: Date.parse("2026-11-29T11:00:00.000Z") }, { place: "home", from: Date.parse("2026-11-29T12:00:00.000Z"), to: null }] } });
const placesFile = JSON.stringify({ places: [{ id: "home", name: "Example Home", lat: 0.001, lon: 0.001 }, { id: "pitch", name: "Example Pitch", lat: 0.01, lon: 0.01 }] });

function store(): LocationStore {
  return { places: async () => placesFile, append: async () => undefined, read: async () => "missing", load: async (name) => (name === "days" ? daysFile : "missing"), save: async () => undefined, trailDays: async () => [], remove: async () => undefined };
}

async function appWith(env: Record<string, string>, guest = false) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  if (guest) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const playTime = createPlayTime({ readers: { steam: () => shown }, folder: null, now: () => now });
  await playTime.tick();
  const location = config.location === undefined ? undefined : createLocation(config.location, { store: store(), now: () => now });
  const wrapped = config.wrapped === undefined ? undefined : createWrapped({ playTime: config.playTime === undefined ? undefined : playTime, location, github: config.github.on ? github : undefined }, () => now);
  return buildApp({ logger: false, config, modes, steam, playTime, location, github, wrapped });
}

test("WRAPPED is left out unless set to on, anything else is refused, and on it makes the page private in guest mode", () => {
  assert.equal(readConfig(fewest).wrapped, undefined);
  assert.equal(readConfig({ ...fewest, WRAPPED: "off" }).wrapped, undefined);
  assert.deepEqual(readConfig({ ...fewest, WRAPPED: "on" }).wrapped, { on: true });
  assert.deepEqual(readConfig({ ...fewest, WRAPPED: "on" }).wall.privatePages, ["wrapped", "roadmap", "model", ...alwaysPrivate]);
  assert.deepEqual(readConfig({ ...fewest, WRAPPED: "on", WALL_PRIVATE_PAGES: "deals,wrapped" }).wall.privatePages, ["deals", "wrapped", "roadmap", "model", ...alwaysPrivate]);
  assert.deepEqual(readConfig(fewest).wall.privatePages, ["roadmap", "model", ...alwaysPrivate]);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...fewest, WRAPPED: value }), { message: "Settings in api/.env with a value that isn't allowed: WRAPPED (off or on)" }, value);
});

test("with WRAPPED off, GET /wrapped is a 404 that says how, the page isn't listed, and the features list leaves it out, whatever else is on", async () => {
  const app = await appWith({ ...steamOn, ...locationOn, ...githubOn });
  const reply = await app.inject({ method: "GET", url: "/wrapped", headers: hub });
  assert.deepEqual([reply.statusCode, reply.json()], [404, wrappedOff]);
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "wrapped"));
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().wrapped, undefined);
});

test("with WRAPPED on and nothing else, the year is there with every source off and the slots still waiting", async () => {
  const app = await appWith({ WRAPPED: "on" });
  const reply = await app.inject({ method: "GET", url: "/wrapped", headers: hub });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  const body = reply.json();
  assert.deepEqual([body.year, body.over, body.play, body.places, body.commits, body.waiting], [2026, false, { state: "off" }, { state: "off" }, { state: "off" }, ["trains", "songs", "chats"]]);
  assert.equal(body.months.length, 12);
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().wrapped, true);
});

test("with every source on, the hub's token reads the year; places are left out unless asked for with places=on; the wall's token can't read it", async () => {
  const app = await appWith({ WRAPPED: "on", ...steamOn, ...locationOn, ...githubOn });
  const plain = (await app.inject({ method: "GET", url: "/wrapped", headers: hub })).json();
  assert.deepEqual(plain.places, { state: "not shared" });
  assert.ok(!JSON.stringify(plain).includes("Example Pitch"));
  assert.equal(plain.play.state, "ok");
  assert.equal(plain.play.games[0].name, "Test Fortress");
  assert.deepEqual([plain.commits.state, plain.commits.total, plain.commits.from], ["ok", 3, "2026-11-29"]);
  const offAsked = (await app.inject({ method: "GET", url: "/wrapped?places=off", headers: hub })).json();
  assert.deepEqual(offAsked.places, { state: "not shared" });
  const withPlaces = (await app.inject({ method: "GET", url: "/wrapped?places=on", headers: hub })).json();
  assert.deepEqual(withPlaces.places, { state: "ok", days: 1, metres: 12_345, distinct: 1, top: [{ name: "Example Pitch", visits: 1, minutes: 60, days: 1 }], months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12_345, 0] });
  assert.ok(!JSON.stringify(withPlaces).includes("Example Home"));
  assert.ok(!/"lat"|"lon"/.test(JSON.stringify(withPlaces)));
  for (const auth of [{ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } }, wall, {}]) assert.equal((await app.inject({ method: "GET", url: "/wrapped", ...auth })).statusCode, 401);
});

test("only this year or last can be asked for, and places is on or off", async () => {
  const app = await appWith({ WRAPPED: "on" });
  assert.equal((await app.inject({ method: "GET", url: "/wrapped?year=2025", headers: hub })).json().year, 2025);
  for (const year of ["2024", "2027", "x", "2026&year=2025"]) assert.deepEqual((await app.inject({ method: "GET", url: `/wrapped?year=${year}`, headers: hub })).json(), notYear, year);
  for (const places of ["yes", "ON", "", "on&places=on"]) assert.deepEqual((await app.inject({ method: "GET", url: `/wrapped?places=${places}`, headers: hub })).json(), notPlaces, places);
});

test("the page is listed as private, opens with the year and its places while open, and in guest mode can't open and gives nothing", async () => {
  const app = await appWith({ WRAPPED: "on", ...steamOn, ...locationOn });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "wrapped"), { id: "wrapped", title: "Your year", say: ["show me my year", "show me my year wrapped", "show me my wrapped"], private: true });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "wrapped", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/wrapped", ...wall })).json().details;
  assert.deepEqual(Object.keys(page), ["kind", "guest", "at", "year", "over", "months", "play", "places", "commits", "waiting"]);
  assert.deepEqual([page.kind, page.guest, page.places.top[0].name], ["wrapped", false, "Example Pitch"]);
  const guest = await appWith({ WRAPPED: "on", ...steamOn, ...locationOn }, true);
  assert.notEqual((await guest.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "wrapped", by: "words" } })).statusCode, 200);
});

test("even if the page weren't private, in guest mode its details would be only the year", async () => {
  const config = readConfig({ ...fewest, WRAPPED: "on", ...steamOn, ...locationOn });
  config.wall.privatePages = [];
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const location = createLocation(config.location!, { store: store(), now: () => now });
  const app = await buildApp({ logger: false, config, modes, steam, location, wrapped: createWrapped({ location }, () => now) });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "wrapped", by: "words" } })).statusCode, 200);
  const details = (await app.inject({ method: "GET", url: "/wall/pages/wrapped", ...wall })).json().details;
  assert.equal(details.kind, "wrapped");
  assert.equal(details.guest, true);
  assert.deepEqual(Object.keys(details), ["kind", "guest", "year"]);
});

test("in guest mode GET /wrapped?places=on leaves places out, as if not asked, and the rest of the year is still there", async () => {
  const app = await appWith({ WRAPPED: "on", ...steamOn, ...locationOn, ...githubOn }, true);
  const reply = await app.inject({ method: "GET", url: "/wrapped?places=on", headers: hub });
  assert.equal(reply.statusCode, 200);
  assert.deepEqual(reply.json().places, { state: "not shared" });
  assert.doesNotMatch(reply.body, /Example/);
  assert.equal(reply.json().play.state, "ok");
});
