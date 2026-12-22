import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { CatchUp } from "../catchup/catchup.js";
import { createEventFeed } from "../events/feed.js";
import { steamOf } from "../games/stand-in.js";
import type { Location, LocationView } from "../location/location.js";
import { createModes } from "../modes/modes.js";
import { createPlayTime } from "../playtime/watch.js";
import type { Steam } from "../steam/types.js";
import { keyWrong, notDue, placesWrong, recapOff, saidByJarvis, spanWrong, sundayOff } from "./routes.js";
import type { SaidStore } from "./sunday.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wall = { cookies: { wall_token: fewest.WALL_TOKEN } };
const now = new Date("2026-11-29T19:05:00.000Z");
const day = (name: string, visits: LocationView["today"]["visits"]) => ({ day: name, points: 3, metres: 1234, visits });
const view: LocationView = {
  at: now.toISOString(),
  keepDays: 90,
  places: { state: "ok", entry: null, list: [] },
  here: { id: "home", name: "Example Home", since: "2026-11-29T18:10:00.000Z" },
  lastFix: now.toISOString(),
  today: day("2026-11-29", [{ id: "office", name: "Example Office", from: "2026-11-29T08:40:00.000Z", to: "2026-11-29T17:30:00.000Z" }, { id: "home", name: "Example Home", from: "2026-11-29T18:10:00.000Z", to: null }]),
  days: [day("2026-11-28", [{ id: "gym", name: "Example Gym", from: "2026-11-28T10:00:00.000Z", to: "2026-11-28T11:00:00.000Z" }])],
  trail: { days: 2, oldest: "2026-11-28" },
};
const location = { view: async () => view } as unknown as Location;
const shown = steamOf({ appid: 440, name: "Test Fortress", since: "2026-11-29T17:00:00.000Z" });
const steam: Steam = { read: () => shown, refresh: async () => shown, start: () => undefined, stop: () => undefined };
const catchUp = { commits: async () => [{ repo: "alpha/one", count: 3, more: false, latestAt: null, days: [{ day: "2026-11-29", commits: [{}, {}] }, { day: "2026-11-24", commits: [{}] }] }, { repo: "beta/two", failed: "GitHub said no" }] } as unknown as CatchUp;

async function appWith(env: Record<string, string>, more: { mode?: string; store?: SaidStore } = {}) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => (more.mode === undefined ? "missing" : ({ mode: more.mode, since: now.toISOString(), until: null, by: "phone" }) as never), save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(now);
  const events = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 }, now: () => now });
  await events.load();
  events.post("morning.up", { by: "voice" }, new Date("2026-11-29T07:05:00.000Z"));
  events.post("dogs.walked", {}, new Date("2026-11-29T12:00:00.000Z"));
  events.post("place.arrived", {}, new Date("2026-11-29T08:40:00.000Z"));
  const playTime = createPlayTime({ readers: { steam: () => shown }, folder: null, now: () => now.getTime() });
  await playTime.tick();
  const saved: string[] = [];
  const store = more.store ?? { load: async () => null, save: async (key: string) => void saved.push(key) };
  const app = await buildApp({ logger: false, config, modes, events, location, steam, playTime, catchUp, recapStore: store, recapNow: () => now });
  return { app, saved };
}

const allOn = { RECAP: "on", RECAP_SUNDAY: "on", LOCATION: "on", LOCATION_TOKEN: "location-token-0123456789abcdef0123", EVENTS: "on", STEAM: "on", STEAM_API_KEY: "AAAABBBBCCCCDDDDEEEEFFFF00001111", STEAM_ID: "76561190000000077", PLAY_TIME: "on", CATCH_UP: "on", CATCH_UP_REPOS: "alpha/one,beta/two" };

test("RECAP and RECAP_SUNDAY are off unless on; RECAP_SUNDAY needs RECAP; with RECAP off every recap route is a 404 that says how", async () => {
  assert.equal(readConfig(fewest).recap, undefined);
  assert.deepEqual(readConfig({ ...fewest, RECAP: "on" }).recap, { on: true, sunday: false });
  assert.deepEqual(readConfig({ ...fewest, RECAP: "on", RECAP_SUNDAY: "on" }).recap, { on: true, sunday: true });
  assert.throws(() => readConfig({ ...fewest, RECAP_SUNDAY: "on" }), /RECAP_SUNDAY \(on needs RECAP=on too\)/);
  assert.throws(() => readConfig({ ...fewest, RECAP: "yes" }), /RECAP \(off or on\)/);
  const { app } = await appWith({});
  for (const [method, url] of [["GET", "/recap"], ["GET", "/recap/sunday"], ["POST", "/recap/sunday/said"]] as const) {
    const reply = await app.inject({ method, url, headers: hub, payload: method === "POST" ? { key: "2026-11-29" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, recapOff], url);
  }
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().recap, undefined);
});

test("GET /recap reads today from places, the events feed, play time and commits: three sentences, names only with places=on, never a coordinate or a distance", async () => {
  const { app } = await appWith(allOn);
  const named = await app.inject({ method: "GET", url: "/recap?span=today&places=on", headers: hub });
  assert.equal(named.statusCode, 200);
  assert.equal(named.headers["cache-control"], "no-store");
  assert.deepEqual(named.json().sentences, ["You were up at 07:05, then you were at Example Office from 08:40 to 17:30, and home by 18:10.", "You played games for 2 hours 5 minutes and made 2 commits.", "On the hub, the dogs were walked once."]);
  const plain = await app.inject({ method: "GET", url: "/recap", headers: hub });
  assert.equal(plain.json().sentences[0], "You were up at 07:05, then you went out to your places once, from 08:40 to 17:30, and home by 18:10.");
  for (const reply of [named, plain]) assert.doesNotMatch(reply.body, /1234|metres|lat|lon/);
  assert.doesNotMatch(plain.body, /Example/);
  const yesterday = await app.inject({ method: "GET", url: "/recap?span=yesterday&places=on", headers: hub });
  assert.equal(yesterday.json().sentences[0], "You were at Example Gym from 10:00 to 11:00.");
  const week = await app.inject({ method: "GET", url: "/recap?span=week&places=on", headers: hub });
  assert.deepEqual(week.json().sentences, ["This week you were out on 2 of 7 days, most often at Example Gym (1 day) and Example Office (1).", "You played games for 2 hours 5 minutes and made 3 commits.", "Your busiest coding day was Sunday, with 2 commits."]);
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: hub })).json().recap, true);
});

test("the recap refuses a span or places it doesn't know, and the wall's token reads none of it", async () => {
  const { app } = await appWith(allOn);
  assert.deepEqual([(await app.inject({ method: "GET", url: "/recap?span=month", headers: hub })).json()], [spanWrong]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/recap?places=yes", headers: hub })).json(), placesWrong);
  assert.deepEqual((await app.inject({ method: "GET", url: "/recap/sunday?places=1", headers: hub })).json(), placesWrong);
  for (const url of ["/recap", "/recap/sunday"]) assert.equal((await app.inject({ method: "GET", url, ...wall })).statusCode, 401, url);
  assert.equal((await app.inject({ method: "POST", url: "/recap/sunday/said", ...wall, payload: { key: "2026-11-29" } })).statusCode, 401);
});

test("the Sunday recap is due at 19:05 on Sunday, said once through POST /recap/sunday/said, then not due; a wrong key is refused", async () => {
  const { app, saved } = await appWith(allOn);
  const due = (await app.inject({ method: "GET", url: "/recap/sunday?places=on", headers: hub })).json();
  assert.equal(due.due.key, "2026-11-29");
  assert.equal(due.due.kind, "week");
  assert.match(due.due.sentences[0], /Example Office/);
  assert.doesNotMatch((await app.inject({ method: "GET", url: "/recap/sunday", headers: hub })).body, /Example/);
  for (const payload of [{}, { key: "Sunday" }, [], { key: 5 }]) assert.deepEqual((await app.inject({ method: "POST", url: "/recap/sunday/said", headers: hub, payload })).json(), keyWrong, JSON.stringify(payload));
  assert.deepEqual([(await app.inject({ method: "POST", url: "/recap/sunday/said", headers: hub, payload: { key: "2026-11-22" } })).statusCode], [409]);
  const said = await app.inject({ method: "POST", url: "/recap/sunday/said", headers: hub, payload: { key: "2026-11-29" } });
  assert.deepEqual([said.statusCode, said.json()], [200, { said: "2026-11-29" }]);
  const again = await app.inject({ method: "POST", url: "/recap/sunday/said", headers: hub, payload: { key: "2026-11-29" } });
  assert.deepEqual([again.statusCode, again.json()], [409, notDue]);
  assert.deepEqual(saved, ["2026-11-29"]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/recap/sunday", headers: hub })).json(), { due: null, said: "2026-11-29", waiting: "said" });
});

test("in guest mode the Sunday recap waits; with RECAP_SUNDAY off its routes are 404s while GET /recap works", async () => {
  const { app } = await appWith(allOn, { mode: "guest" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/recap/sunday", headers: hub })).json(), { due: null, said: null, waiting: "quiet" });
  const off = (await appWith({ ...allOn, RECAP_SUNDAY: "off" })).app;
  assert.equal((await off.inject({ method: "GET", url: "/recap", headers: hub })).statusCode, 200);
  for (const [method, url] of [["GET", "/recap/sunday"], ["POST", "/recap/sunday/said"]] as const) assert.deepEqual((await off.inject({ method, url, headers: hub, payload: method === "POST" ? { key: "2026-11-29" } : undefined })).json(), sundayOff, url);
});

test("in guest mode GET /recap leaves place names out even with places=on, for every span", async () => {
  const { app } = await appWith(allOn, { mode: "guest" });
  for (const span of ["today", "yesterday", "week"]) {
    const reply = await app.inject({ method: "GET", url: `/recap?span=${span}&places=on`, headers: hub });
    assert.equal(reply.statusCode, 200, span);
    assert.equal(reply.json().names, false, span);
    assert.doesNotMatch(reply.body, /Example/, span);
  }
  assert.doesNotMatch((await app.inject({ method: "GET", url: "/recap/sunday?places=on", headers: hub })).body, /Example/);
});

test("only Jarvis's token, or the hub's he uses without his own, says the Sunday recap was said: the phone's login is refused and it stays due, and the wall's token never gets in", async () => {
  const jarvisToken = "test-jarvis-token-0123456789abcdef01";
  const { app, saved } = await appWith({ ...allOn, JARVIS_API_TOKEN: jarvisToken });
  const say = (auth: Record<string, unknown>) => app.inject({ method: "POST", url: "/recap/sunday/said", payload: { key: "2026-11-29" }, ...auth });
  const login = await say({ cookies: { hub_token: fewest.API_TOKEN } });
  assert.deepEqual([login.statusCode, login.json()], [403, saidByJarvis]);
  assert.equal((await say(wall)).statusCode, 401);
  assert.equal((await say({ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}` } })).statusCode, 401);
  assert.deepEqual(saved, []);
  assert.equal((await app.inject({ method: "GET", url: "/recap/sunday", cookies: { hub_token: fewest.API_TOKEN } })).json().due.key, "2026-11-29");
  assert.deepEqual((await say({ headers: { authorization: `Bearer ${jarvisToken}` } })).json(), { said: "2026-11-29" });
  assert.deepEqual((await say({ headers: hub })).json(), notDue, "already said, so the hub's token is past the caller check");
});
