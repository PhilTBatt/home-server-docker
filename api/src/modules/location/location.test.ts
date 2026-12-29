import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { createEventFeed, type EventKind, type Facts } from "../events/feed.js";
import { joinedHome } from "./home.js";
import { createLocation, oldestDay, pruneTrail, readDays, readKept, readTrailLine, stepMetres, trailLine } from "./location.js";
import { metresBetween, readFix, takeFixes } from "./fix.js";
import { clearlyOutside, defaultRadius, insideOf, readPlaces, stepPlaces, emptyState, type Place, type PlaceState } from "./places.js";
import { defaultKeepDays, readKeepDays, readLan, readLocation } from "./settings.js";
import { createLocationStore } from "./store.js";
import { personalStores } from "../privacy/setup.js";
import { cameOverTailnet, forwardedFrom, lanAddress, tailnetAddress } from "./tailnet.js";

const token = "location-token-0123456789abcdef0123";
const home: Place = { id: "home", name: "Example Home", lat: 0.001, lon: 0.001, radius: 150 };
const work: Place = { id: "work", name: "Example Works", lat: 0.05, lon: 0.05, radius: 200 };
const start = Date.parse("2026-11-30T08:00:00.000Z");
const northOf = (place: Place, metres: number) => ({ lat: place.lat + metres / 111_195, lon: place.lon });
const fixAt = (at: number, where: { lat: number; lon: number }, acc = 10) => ({ at, lat: where.lat, lon: where.lon, acc });
const colota = (at: number, where: { lat: number; lon: number }, acc = 10) => ({ lat: where.lat, lon: where.lon, acc, tst: Math.floor(at / 1000), batt: 80, bs: 1 });
const placesFile = JSON.stringify({ places: [{ id: "home", name: "Example Home", lat: home.lat, lon: home.lon }, { id: "work", name: "Example Works", lat: work.lat, lon: work.lon, radius: 200 }] });

test("LOCATION is off unless on, needs LOCATION_TOKEN, a token of its own, and LOCATION_KEEP_DAYS from 1 to 365, 90 unless set", () => {
  const others = { apiToken: "api-token", wallToken: "wall-token" };
  assert.equal(readLocation({}, others).settings, null);
  assert.deepEqual(readLocation({ LOCATION: "on", LOCATION_TOKEN: token }, others).settings, { on: true, token, keepDays: 90, home: false });
  assert.deepEqual(readLocation({ LOCATION: "on", LOCATION_TOKEN: token, LOCATION_KEEP_DAYS: "30", LOCATION_HOME: "on" }, others).settings, { on: true, token, keepDays: 30, home: true });
  assert.deepEqual(readLocation({ LOCATION: "on" }, others).missing, ["LOCATION_TOKEN"]);
  for (const bad of ["short", "has a space in it 0123456789abcdef", "x".repeat(201)]) assert.equal(readLocation({ LOCATION: "on", LOCATION_TOKEN: bad }, others).settings, null, bad);
  const same = "s".repeat(40);
  assert.match(readLocation({ LOCATION: "on", LOCATION_TOKEN: same }, { apiToken: same, wallToken: "" }).notAllowed[0], /a different token from API_TOKEN and WALL_TOKEN/);
  assert.match(readLocation({ LOCATION: "on", LOCATION_TOKEN: same }, { apiToken: "a", wallToken: same }).notAllowed[0], /a different token/);
  assert.equal(defaultKeepDays, 90);
  assert.deepEqual(["", "1", "90", "365", "0", "366", "09", "1.5", "ninety"].map(readKeepDays), [90, 1, 90, 365, null, null, null, null, null]);
  for (const [name, env] of [["LOCATION_HOME", { LOCATION_HOME: "on" }], ["MCP_PLACES", { MCP_PLACES: "on" }]] as const) assert.match(readLocation(env, others).notAllowed[0], new RegExp(`${name} \\(on needs LOCATION=on too\\)`));
  for (const name of ["LOCATION", "LOCATION_HOME", "MCP_PLACES"]) assert.deepEqual(readLocation({ [name]: "yes" }, others).notAllowed, [`${name} (off or on)`]);
});

test("LOCATION_LAN is unset unless it's a private /24 in 10.x or 192.168.x, never Docker's 172.16 to 172.31 or anything wider, and needs LOCATION", () => {
  const others = { apiToken: "api-token", wallToken: "wall-token" };
  assert.deepEqual(["192.168.1.0/24", "192.168.0.0/24", "10.0.0.0/24", "10.20.255.0/24"].map(readLan), ["192.168.1.", "192.168.0.", "10.0.0.", "10.20.255."]);
  for (const bad of ["192.168.1.0", "192.168.1.5/24", "192.168.1.0/16", "192.168.0.0/16", "192.168.1.0/25", "10.0.0.0/8", "172.18.0.0/24", "172.16.1.0/24", "100.64.0.0/24", "0.0.0.0/0", "8.8.8.0/24", "192.169.1.0/24", "192.168.256.0/24", "192.168.01.0/24", "10.1.2.0/24 0.0.0.0/0", "10.1.2.0/24\n", " 192.168.1.0/24", "on", "off", "fd00::/64"]) assert.equal(readLan(bad), null, bad);
  assert.deepEqual(readLocation({ LOCATION: "on", LOCATION_TOKEN: token, LOCATION_LAN: "192.168.1.0/24" }, others).settings, { on: true, token, keepDays: 90, home: false, lan: "192.168.1." });
  assert.deepEqual(readLocation({ LOCATION: "on", LOCATION_TOKEN: token, LOCATION_LAN: "" }, others).settings, { on: true, token, keepDays: 90, home: false });
  assert.match(readLocation({ LOCATION: "on", LOCATION_TOKEN: token, LOCATION_LAN: "0.0.0.0/0" }, others).notAllowed[0], /^LOCATION_LAN \(in the top-level \.env: the server's own home network as a \/24/);
  assert.equal(readLocation({ LOCATION: "on", LOCATION_TOKEN: token, LOCATION_LAN: "172.18.0.0/24" }, others).settings, null);
  assert.deepEqual(readLocation({ LOCATION_LAN: "192.168.1.0/24" }, others).notAllowed, ["LOCATION_LAN (set needs LOCATION=on too)"]);
});

test("a home network address counts only when LOCATION_LAN is set, only inside its /24, and only as the address Caddy wrote", () => {
  assert.deepEqual(["192.168.1.20", "192.168.1.0", "192.168.1.255", "::ffff:192.168.1.20", "192.168.10.20", "192.168.11.1", "192.168.0.20", "172.18.0.1", "100.64.0.2", "192.168.1", "192.168.1.20.5", "fe80::1", ""].map((text) => lanAddress(text, "192.168.1.")), [true, true, true, true, false, false, false, false, false, false, false, false, false]);
  assert.equal(cameOverTailnet({ "x-forwarded-for": "192.168.1.20" }), false, "without LOCATION_LAN, exactly as before");
  assert.equal(cameOverTailnet({ "x-forwarded-for": "192.168.1.20" }, "192.168.1."), true);
  assert.equal(cameOverTailnet({ "x-forwarded-for": "100.64.0.2" }, "192.168.1."), true, "Tailscale still counts");
  assert.equal(cameOverTailnet({ "x-forwarded-for": "192.168.1.20, 172.18.0.1" }, "192.168.1."), false, "a home address written by the device itself isn't believed");
  assert.equal(cameOverTailnet({ "x-forwarded-for": "192.168.2.20" }, "192.168.1."), false);
  assert.equal(cameOverTailnet({}, "192.168.1."), false);
});

test("the API won't start with a bad location setting, and with LOCATION off the config has no location at all", () => {
  const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
  assert.equal(readConfig(fewest).location, undefined);
  assert.equal(readConfig({ ...fewest, LOCATION: "off", LOCATION_TOKEN: token }).location, undefined);
  assert.deepEqual(readConfig({ ...fewest, LOCATION: "on", LOCATION_TOKEN: token }).location, { on: true, token, keepDays: 90, home: false });
  assert.throws(() => readConfig({ ...fewest, LOCATION: "on" }), { message: "Missing settings in api/.env: LOCATION_TOKEN" });
  assert.throws(() => readConfig({ ...fewest, LOCATION: "on", LOCATION_TOKEN: token, LOCATION_KEEP_DAYS: "0" }), /LOCATION_KEEP_DAYS/);
  assert.throws(() => readConfig({ ...fewest, LOCATION: "on", LOCATION_TOKEN: token, LOCATION_LAN: "192.168.0.0/16" }), /LOCATION_LAN \(in the top-level \.env/);
  assert.throws(() => readConfig({ ...fewest, LOCATION_LAN: "192.168.1.0/24" }), /LOCATION_LAN \(set needs LOCATION=on too\)/);
  assert.deepEqual(readConfig({ ...fewest, LOCATION: "on", LOCATION_TOKEN: token, LOCATION_LAN: "10.1.2.0/24" }).location, { on: true, token, keepDays: 90, home: false, lan: "10.1.2." });
  assert.throws(() => readConfig({ ...fewest, LOCATION: "on", LOCATION_TOKEN: "test-token-0123456789abcdef0123456789".repeat(4) , API_TOKEN: "test-token-0123456789abcdef0123456789".repeat(4) }), /LOCATION_TOKEN \(a different token/);
});

test("only Tailscale's addresses count as the tailnet, and only the address the nearest proxy wrote is believed", () => {
  assert.deepEqual(["100.64.0.1", "100.127.255.254", "100.100.100.100", "::ffff:100.64.0.2", "fd7a:115c:a1e0::2", "FD7A:115C:A1E0:ab12::1", "100.63.255.255", "100.128.0.1", "192.168.1.20", "10.0.0.1", "172.18.0.5", "127.0.0.1", "fd7a:115c:a1e1::1", "fd7a::1", "::1", "", "100.64.0", "not an address"].map(tailnetAddress), [true, true, true, true, true, true, false, false, false, false, false, false, false, false, false, false, false, false]);
  assert.equal(forwardedFrom("100.64.0.2"), "100.64.0.2");
  assert.equal(forwardedFrom("100.64.0.2, 192.168.1.20"), "192.168.1.20");
  assert.equal(forwardedFrom(["100.64.0.2", "192.168.1.20"]), "192.168.1.20");
  assert.equal(forwardedFrom(undefined), null);
  assert.equal(forwardedFrom("100.64.0.2, "), null);
  assert.equal(cameOverTailnet({ "x-forwarded-for": "100.64.0.2" }), true);
  assert.equal(cameOverTailnet({ "x-forwarded-for": "100.64.0.2, 192.168.1.20" }), false, "a LAN device that wrote a tailnet address itself is still the LAN device Caddy saw");
  assert.equal(cameOverTailnet({}), false, "with no proxy's word at all, it's refused");
});

test("a position is read as Colota sends it, with anything odd ignored and coordinates rounded to six places", () => {
  assert.deepEqual(readFix({ lat: 0.0012345678, lon: -0.0023456789, acc: 12.4, alt: 51.6, vel: 1.25, bear: 180.55, batt: 80, bs: 1, tst: 1764489600, inregions: ["a"] }), { at: 1764489600000, lat: 0.001235, lon: -0.002346, acc: 12, alt: 52, vel: 1.3, bear: 180.6 });
  assert.deepEqual(readFix({ lat: 1, lon: 2, acc: 0, tst: 1764489600, _type: "location" }), { at: 1764489600000, lat: 1, lon: 2, acc: 0 });
  for (const bad of [null, [], "x", { lat: 91, lon: 0, acc: 1, tst: 1 }, { lat: 0, lon: 181, acc: 1, tst: 1 }, { lat: "1", lon: 0, acc: 1, tst: 1 }, { lat: 0, lon: 0, tst: 1 }, { lat: 0, lon: 0, acc: -1, tst: 1 }, { lat: 0, lon: 0, acc: 1, tst: 1.5 }, { lat: 0, lon: 0, acc: 1, tst: 1764489600000 }, { lat: 0, lon: 0, acc: 1, tst: 1, _type: "transition" }]) assert.equal(readFix(bad), null, JSON.stringify(bad));
  const now = start;
  const taken = takeFixes([colota(now, home), colota(now - 60_000, home), colota(now + 10 * 60_000, home), { _type: "transition", event: "enter", desc: "a geofence" }, colota(now - 400 * 86_400_000, home)], now, now - 90 * 86_400_000);
  assert.deepEqual(taken?.fixes.map((fix) => fix.at), [now - 60_000, now]);
  assert.equal(taken?.ignored, 3);
  assert.equal(takeFixes("x", now, 0), null);
  assert.equal(takeFixes(Array(501).fill(colota(now, home)), now, 0), null);
  assert.ok(Math.abs(metresBetween(home, northOf(home, 1000)) - 1000) < 1);
});

test("the places file is read strictly: ids are short lowercase words, names plain, circles 150 m unless given from 25 to 5000, up to 50, each id once", () => {
  const read = readPlaces(placesFile);
  assert.deepEqual(read, { state: "ok", places: [home, work] });
  assert.equal(defaultRadius, 150);
  assert.deepEqual(readPlaces("not json"), { state: "bad", entry: null });
  assert.deepEqual(readPlaces(JSON.stringify({ places: [], other: 1 })), { state: "bad", entry: null });
  const bads: unknown[] = [{ id: "Home", name: "x", lat: 0, lon: 0 }, { id: "home", name: "", lat: 0, lon: 0 }, { id: "home", name: " x", lat: 0, lon: 0 }, { id: "home", name: "x\u200b", lat: 0, lon: 0 }, { id: "home", name: "x".repeat(41), lat: 0, lon: 0 }, { id: "home", name: "x", lat: 100, lon: 0 }, { id: "home", name: "x", lat: 0, lon: 0, radius: 24 }, { id: "home", name: "x", lat: 0, lon: 0, radius: 5001 }, { id: "home", name: "x", lat: 0, lon: 0, radius: 100.5 }, { id: "home", name: "x", lat: 0, lon: 0, note: "y" }];
  for (const bad of bads) assert.deepEqual(readPlaces(JSON.stringify({ places: [home, bad] })), { state: "bad", entry: 2 }, JSON.stringify(bad));
  assert.deepEqual(readPlaces(JSON.stringify({ places: [home, home] })), { state: "bad", entry: 2 });
  assert.deepEqual(readPlaces(JSON.stringify({ places: Array.from({ length: 51 }, (_, i) => ({ ...home, id: `p${i}` })) })), { state: "bad", entry: null });
});

test("arriving takes two good fixes inside the circle a minute apart, dated from the first; poor fixes change nothing", () => {
  const places = [home, work];
  assert.equal(insideOf(places, fixAt(start, northOf(home, 140))), home);
  assert.equal(insideOf(places, fixAt(start, northOf(home, 160))), null);
  assert.equal(insideOf(places, fixAt(start, northOf(home, 10), 101)), null);
  let step = stepPlaces(emptyState, places, fixAt(start, northOf(home, 20)));
  assert.deepEqual(step.changes, []);
  step = stepPlaces(step.state, places, fixAt(start + 30_000, northOf(home, 20), 500));
  assert.deepEqual(step.changes, [], "a poor fix is no news");
  step = stepPlaces(step.state, places, fixAt(start + 30_000 + 1, northOf(home, 20)));
  assert.deepEqual(step.changes, [], "two fixes, but not a minute apart");
  step = stepPlaces(step.state, places, fixAt(start + 60_000, northOf(home, 30)));
  assert.deepEqual(step.changes, [{ kind: "arrived", place: "home", at: start }]);
  assert.equal(step.state.at, "home");
  assert.equal(step.state.since, start);
  const broken = stepPlaces(stepPlaces(emptyState, places, fixAt(start, northOf(home, 20))).state, places, fixAt(start + 30_000, northOf(home, 400)));
  assert.equal(stepPlaces(broken.state, places, fixAt(start + 90_000, northOf(home, 20))).changes.length, 0, "a fix outside in between starts again");
});

test("leaving takes two fixes clearly past the circle and its margin, so GPS noise at the edge never flaps", () => {
  const places = [home];
  const at: PlaceState = { ...emptyState, at: "home", since: start, last: start };
  assert.equal(clearlyOutside(home, fixAt(start, northOf(home, 200))), false, "150 m circle, 75 m margin: 200 m is in the band");
  assert.equal(clearlyOutside(home, fixAt(start, northOf(home, 250), 30)), false, "250 m less 30 m of doubt is still in the band");
  assert.equal(clearlyOutside(home, fixAt(start, northOf(home, 260))), true);
  let state = at;
  let changes = 0;
  for (let i = 1; i <= 60; i++) {
    const step = stepPlaces(state, places, fixAt(start + i * 30_000, northOf(home, i % 2 === 0 ? 140 : 210)));
    state = step.state;
    changes += step.changes.length;
  }
  assert.equal(changes, 0, "half an hour wobbling across the edge changes nothing");
  assert.equal(state.at, "home");
  let step = stepPlaces(state, places, fixAt(start + 31 * 60_000, northOf(home, 400)));
  assert.deepEqual(step.changes, []);
  step = stepPlaces(step.state, places, fixAt(start + 31 * 60_000 + 20_000, northOf(home, 180)));
  assert.equal(step.state.candidate, null, "back in the band, the leaving is forgotten");
  step = stepPlaces(step.state, places, fixAt(start + 32 * 60_000, northOf(home, 400)));
  step = stepPlaces(step.state, places, fixAt(start + 33 * 60_000, northOf(home, 900)));
  assert.deepEqual(step.changes, [{ kind: "left", place: "home", at: start + 32 * 60_000 }]);
  assert.equal(step.state.at, null);
  assert.deepEqual(stepPlaces(step.state, places, fixAt(start, northOf(home, 0))).changes, [], "an older fix never moves the state");
  assert.equal(stepPlaces({ ...at }, [work], fixAt(start + 1000, northOf(home, 0))).state.at, null, "a place taken out of the file is let go");
});

test("distance adds only real moves: steps under 25 m or the fix's own doubt are noise, poor fixes and jumps too fast to be real count nothing", () => {
  let moved = stepMetres(null, fixAt(start, northOf(home, 0)));
  assert.equal(moved.metres, 0);
  moved = stepMetres(moved.anchor, fixAt(start + 10_000, northOf(home, 20)));
  assert.equal(moved.metres, 0);
  moved = stepMetres(moved.anchor, fixAt(start + 20_000, northOf(home, 120)));
  assert.equal(Math.round(moved.metres), 120);
  assert.equal(stepMetres(moved.anchor, fixAt(start + 30_000, northOf(home, 1000), 500)).metres, 0);
  assert.equal(stepMetres(moved.anchor, fixAt(start + 21_000, northOf(home, 1120))).metres, 0, "a kilometre in a second");
});

function memoryStore(places: string | "missing" = placesFile) {
  const trail = new Map<string, string[]>();
  const saved = new Map<string, string>();
  return {
    trail,
    saved,
    places: async () => places,
    append: async (day: string, lines: string[]) => void trail.set(day, [...(trail.get(day) ?? []), ...lines]),
    read: async (day: string) => trail.get(day) ?? ("missing" as const),
    load: async (name: "state" | "days") => saved.get(name) ?? ("missing" as const),
    save: async (name: "state" | "days", text: string) => void saved.set(name, text),
    trailDays: async () => [...trail.keys()].sort(),
    remove: async (day: string) => void trail.delete(day),
  };
}

test("a stay that began the day before is among the day's places, on every day it lasted through", async () => {
  const evening = Date.parse("2026-11-28T18:00:00.000Z");
  let now = evening + 60_000;
  const location = createLocation({ on: true, token, keepDays: 90, home: true }, { store: memoryStore(), now: () => now });
  await location.load();
  await location.take([colota(evening, northOf(home, 10)), colota(evening + 60_000, northOf(home, 20))]);
  const stay = { name: "Example Home", from: "2026-11-28T18:00:00.000Z", to: null };
  now = Date.parse("2026-11-30T09:00:00.000Z");
  const { today, yesterday } = await location.places();
  assert.deepEqual([today, yesterday], [[stay], [stay]]);
  assert.deepEqual((await location.view()).today.visits, [], "the days on the phone list a visit once, on the day it began");
});

test("taking positions keeps the trail by London day, sums each day, names visits, and posts arriving and leaving with no place in them", async () => {
  const store = memoryStore();
  let now = start + 10 * 60_000;
  const posted: Array<{ kind: EventKind; facts: Facts }> = [];
  const logs: unknown[] = [];
  const location = createLocation({ on: true, token, keepDays: 90, home: true }, { store, now: () => now, feed: { post: (kind, facts = {}) => (posted.push({ kind, facts }), null) }, log: (facts) => logs.push(facts) });
  await location.load();
  assert.deepEqual(await location.take([colota(start, northOf(home, 10)), colota(start + 60_000, northOf(home, 20))]), { kept: 2, ignored: 0, changes: 1 });
  assert.deepEqual(posted, [{ kind: "place.arrived", facts: {} }]);
  assert.equal(location.home.arrivals(), 1);
  assert.deepEqual(await location.take(colota(start + 2 * 60_000, northOf(home, 400))), { kept: 1, ignored: 0, changes: 0 });
  assert.deepEqual(await location.take(colota(start + 3 * 60_000, northOf(home, 1400))), { kept: 1, ignored: 0, changes: 1 });
  assert.deepEqual(posted.map((one) => one.kind), ["place.arrived", "place.left"]);
  assert.equal(location.home.departures(), 1);
  assert.deepEqual(store.trail.get("2026-11-30")?.map((line) => JSON.parse(line).t), ["2026-11-30T08:00:00.000Z", "2026-11-30T08:01:00.000Z", "2026-11-30T08:02:00.000Z", "2026-11-30T08:03:00.000Z"]);
  const view = await location.view();
  assert.equal(view.today.points, 4);
  assert.equal(view.today.metres, 1390);
  assert.deepEqual(view.today.visits, [{ id: "home", name: "Example Home", from: "2026-11-30T08:00:00.000Z", to: "2026-11-30T08:02:00.000Z" }]);
  assert.deepEqual(view.places.list, [{ id: "home", name: "Example Home", radius: 150 }, { id: "work", name: "Example Works", radius: 200 }]);
  assert.equal(view.here, null);
  assert.equal(view.lastFix, "2026-11-30T08:03:00.000Z");
  assert.deepEqual(view.trail, { days: 1, oldest: "2026-11-30" });
  const said = JSON.stringify(await location.places());
  assert.deepEqual(JSON.parse(said), { at: "2026-11-30T08:10:00.000Z", here: null, lastSeen: "2026-11-30T08:03:00.000Z", today: [{ name: "Example Home", from: "2026-11-30T08:00:00.000Z", to: "2026-11-30T08:02:00.000Z" }], yesterday: [] });
  for (const shown of [JSON.stringify(view), said]) assert.ok(!/"lat"|"lon"|0\.0\d{3}/.test(shown), "no coordinates ever leave in a view");
  assert.ok(!JSON.stringify(logs).includes("home") && !JSON.stringify(logs).includes("Example") && !JSON.stringify(logs).includes("0.0"), "logs hold counts only");
  now = start + 4 * 60 * 60_000;
  await location.take([colota(start + 4 * 60 * 60_000 - 60_000, northOf(work, 0)), colota(start + 4 * 60 * 60_000, northOf(work, 5))]);
  assert.deepEqual((await location.places()).here, { name: "Example Works", since: "2026-11-30T11:59:00.000Z" });
  assert.equal(location.home.arrivals(), 1, "only home counts for who's home");
});

test("state and day summaries survive a restart; an out-of-order fix is kept and the day worked out again in order; a stale or guest-mode home arrival isn't counted", async () => {
  const store = memoryStore();
  let mode = "guest";
  const location = createLocation({ on: true, token, keepDays: 90, home: true }, { store, now: () => start + 2 * 60_000, mode: () => mode });
  await location.take([colota(start, northOf(home, 10)), colota(start + 60_000, northOf(home, 20))]);
  assert.equal(location.home.arrivals(), 0, "not in guest mode");
  mode = "normal";
  const again = createLocation({ on: true, token, keepDays: 90, home: true }, { store, now: () => start + 60 * 60_000 });
  assert.equal((await again.view()).here?.id, "home");
  assert.deepEqual(await again.take(colota(start + 30_000, northOf(home, 5000))), { kept: 1, ignored: 0, changes: 0 });
  assert.equal((await again.view()).today.points, 3);
  assert.equal((await again.view()).here, null, "in order, the far fix falls between the two at home, so they never made an arrival");
  await again.take(colota(start + 40 * 60_000, northOf(home, 900)));
  await again.take(colota(start + 41 * 60_000, northOf(home, 900)));
  assert.equal(again.home.departures(), 0, "a leaving 20 minutes ago, sent late, is too old to stop anything");
  assert.equal((await again.view()).here, null);
  assert.deepEqual(readKept("not json"), { place: emptyState, anchor: null, starts: {} });
  assert.equal(readDays("[]").size, 0);
  assert.equal(readDays(JSON.stringify({ "2026-11-30": { points: -1, metres: 0, visits: [] }, "bad": { points: 1, metres: 1, visits: [] } })).size, 0);
});

test("each place's arrivals and leavings are counted once for routines, never for a wobble at the edge, a poor fix or a stale one, whatever the mode or LOCATION_HOME", async () => {
  let now = start + 60_000;
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store: memoryStore(), now: () => now, mode: () => "guest" });
  const count = () => [location.moves("arrived", "work"), location.moves("left", "work"), location.moves("arrived", "home"), location.moves("left", "home")];
  await location.take([colota(start, northOf(work, 10)), colota(start + 60_000, northOf(work, 20))]);
  assert.deepEqual(count(), [1, 0, 0, 0]);
  for (let i = 2; i <= 40; i++) {
    now = start + i * 60_000;
    await location.take(colota(now, northOf(work, i % 2 === 0 ? 190 : 280)));
  }
  assert.deepEqual(count(), [1, 0, 0, 0], "forty minutes in and out of the edge's band is no move");
  now = start + 41 * 60_000;
  await location.take([colota(now - 30_000, northOf(work, 3000), 900), colota(now, northOf(work, 3000), 900)]);
  assert.deepEqual(count(), [1, 0, 0, 0], "poor fixes far away are no move");
  now = start + 43 * 60_000;
  await location.take([colota(start + 42 * 60_000, northOf(work, 3000)), colota(now, northOf(work, 3000))]);
  assert.deepEqual(count(), [1, 1, 0, 0]);
  now = start + 3 * 60 * 60_000;
  await location.take([colota(start + 60 * 60_000, northOf(home, 5)), colota(start + 61 * 60_000, northOf(home, 5))]);
  assert.deepEqual(count(), [1, 1, 0, 0], "an arrival two hours old, sent late, is too stale to start anything");
  assert.equal((await location.view()).here?.id, "home");
  assert.equal(location.moves("arrived", "nowhere"), 0);
});

test("without home switched on, nothing is counted for who's home; joined with who's home, both counts add up", async () => {
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store: memoryStore(), now: () => start + 60_000 });
  await location.take([colota(start, northOf(home, 10)), colota(start + 60_000, northOf(home, 20))]);
  assert.equal(location.home.arrivals(), 0);
  const whoHome = { arrivals: () => 2, departures: () => 3, settled: async () => undefined };
  const joined = joinedHome(whoHome, { arrivals: () => 1, departures: () => 1 });
  assert.deepEqual([joined?.arrivals(), joined?.departures?.()], [3, 4]);
  assert.deepEqual([joined?.home, joinedHome({ ...whoHome, home: () => true }, { arrivals: () => 0, departures: () => 0 })?.home?.()], [undefined, true]);
  assert.equal(joinedHome(undefined, { arrivals: () => 1, departures: () => 1 }), undefined, "with who's home off, the wall isn't woken by it");
  assert.equal(joinedHome(whoHome, undefined), whoHome);
});

test("a missing or broken places file keeps the trail but makes no places, says so once in the log as a word, and shows which entry is wrong", async () => {
  const logs: unknown[] = [];
  const store = memoryStore(JSON.stringify({ places: [home, { ...home, id: "x", radius: 1 }] }));
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => start + 60_000, log: (facts) => logs.push(facts) });
  assert.deepEqual(await location.take([colota(start, northOf(home, 10)), colota(start + 60_000, northOf(home, 20))]), { kept: 2, ignored: 0, changes: 0 });
  await location.take(colota(start + 30_000, home));
  assert.deepEqual((await location.view()).places, { state: "bad", entry: 2, list: [] });
  assert.deepEqual(logs, [{ event: "places", state: "bad" }]);
  assert.equal((await createLocation({ on: true, token, keepDays: 90, home: false }, { store: memoryStore("missing") }).view()).places.state, "missing");
});

test("raw trail older than LOCATION_KEEP_DAYS is removed and refused, while the day summaries are kept", async () => {
  const store = memoryStore();
  for (const day of ["2026-08-01", "2026-09-01", "2026-09-02", "2026-11-29"]) store.trail.set(day, ["{}"]);
  store.saved.set("days", JSON.stringify({ "2026-08-01": { points: 5, metres: 100, visits: [{ place: "home", from: 1, to: 2 }] } }));
  const logs: unknown[] = [];
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => start, log: (facts) => logs.push(facts) });
  assert.equal(oldestDay(start, 90), "2026-09-02");
  await location.load();
  assert.deepEqual([...store.trail.keys()].sort(), ["2026-09-02", "2026-11-29"]);
  assert.deepEqual(logs, [{ event: "pruned", days: 2 }]);
  assert.deepEqual((await location.view()).days.map((day) => [day.day, day.points]), [["2026-08-01", 5]]);
  assert.deepEqual(await location.take(colota(Date.parse("2026-09-01T12:00:00Z"), home)), { kept: 0, ignored: 1, changes: 0 });
  assert.deepEqual(await location.take(colota(Date.parse("2026-09-02T12:00:00Z"), home)), { kept: 1, ignored: 0, changes: 0 });
  assert.equal(await location.prune(), 0);
});

test("the files on disk are the trail as JSON lines and the state and days, mode 600 in folders of mode 700", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "location-")), "location");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "places.json"), placesFile);
  const store = createLocationStore(folder);
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => start + 60_000 });
  await location.take([colota(start, northOf(home, 10)), colota(start + 60_000, northOf(home, 20))]);
  assert.deepEqual(await readdir(join(folder, "trail")), ["2026-11-30.jsonl"]);
  const lines = (await readFile(join(folder, "trail", "2026-11-30.jsonl"), "utf8")).trim().split("\n");
  assert.deepEqual(JSON.parse(lines[0]), JSON.parse(trailLine({ at: start, lat: 0.00109, lon: 0.001, acc: 10 })));
  for (const name of ["trail/2026-11-30.jsonl", "state.json", "days.json"]) assert.equal((await stat(join(folder, name))).mode & 0o777, 0o600, name);
  for (const name of ["", "trail"]) assert.equal((await stat(join(folder, name))).mode & 0o777, 0o700, name || "location");
  assert.equal(JSON.parse(await readFile(join(folder, "state.json"), "utf8")).place.at, "home");
  assert.deepEqual(await store.trailDays(), ["2026-11-30"]);
  await store.remove("2026-11-30");
  assert.deepEqual(await store.trailDays(), []);
  assert.deepEqual(await createLocationStore(join(folder, "none")).trailDays(), []);
});

test("the events feed takes place.arrived and place.left only to Phil, with no details", async () => {
  const feed = createEventFeed({ store: { load: async () => "missing", append: async () => undefined, prune: async () => 0 }, now: () => new Date(start) });
  await feed.load();
  assert.equal(feed.post("place.arrived", {})?.title, "You arrived at one of your places");
  assert.equal(feed.post("place.left", {})?.audience, "owner");
  assert.equal(feed.post("place.left", { place: "home" }), null, "no place name fits");
  assert.equal(feed.answer(-1, "home").events.length, 0);
});

test("the example places file in the repo reads cleanly, with made-up places by the sea at 0, 0", async () => {
  const read = readPlaces(await readFile(new URL("../../../places.example.json", import.meta.url), "utf8"));
  assert.equal(read.state, "ok");
  if (read.state === "ok") {
    assert.deepEqual(read.places.map((place) => [place.id, place.radius]), [["home", 150], ["office", 250], ["station", 100], ["pitch", 150]]);
    assert.ok(read.places.every((place) => Math.abs(place.lat) < 0.1 && Math.abs(place.lon) < 0.1));
  }
});

const journey = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((minute) => colota(start + minute * 60_000, northOf(home, minute < 5 ? 10 + minute : 300 * (minute - 4))));

async function walked(batches: unknown[][]) {
  const store = memoryStore();
  const posted: EventKind[] = [];
  const location = createLocation({ on: true, token, keepDays: 90, home: true }, { store, now: () => start + 12 * 60_000, feed: { post: (kind) => (posted.push(kind), null) } });
  for (const batch of batches) await location.take(batch);
  const view = await location.view();
  return { view: { here: view.here, today: view.today, lastFix: view.lastFix }, posted, home: [location.home.arrivals(), location.home.departures()], moves: [location.moves("arrived", "home"), location.moves("left", "home")], lines: store.trail.get("2026-11-30")?.length };
}

test("positions that arrive out of order, as Colota's ten-at-once sync and its retries send them, give the same day as in order, and each arriving and leaving is posted once", async () => {
  const inOrder = await walked(journey.map((one) => [one]));
  assert.deepEqual(inOrder.view.today.visits.map((visit) => [visit.id, visit.from, visit.to]), [["home", "2026-11-30T08:00:00.000Z", "2026-11-30T08:05:00.000Z"]]);
  assert.deepEqual(inOrder.posted, ["place.arrived", "place.left"]);
  const orders = [[3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], [0, 1, 2, 3, 4, 6, 7, 8, 5, 9, 11, 10], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], [6, 0, 9, 2, 4, 11, 1, 7, 3, 10, 5, 8]];
  for (const order of orders) {
    const shuffled = await walked(order.map((index) => [journey[index]]));
    assert.deepEqual(shuffled.view, inOrder.view, order.join(","));
    assert.equal(shuffled.lines, 12);
    assert.deepEqual([...shuffled.posted].sort(), ["place.arrived", "place.left"], order.join(","));
    assert.deepEqual(shuffled.moves, [1, 1], `each move counted once for routines too: ${order.join(",")}`);
  }
  const batched = await walked([[journey[1], journey[0], journey[3]], [journey[2], ...journey.slice(4, 8)], journey.slice(8).reverse()]);
  assert.deepEqual(batched.view, inOrder.view);
  assert.deepEqual(batched.posted, ["place.arrived", "place.left"]);
});

test("an arrival or a leaving just before midnight, settled after it, stays one visit and one move when a late position has the new day worked out again", async () => {
  const midnight = Date.parse("2026-12-01T00:00:00.000Z");
  const visits = async (location: ReturnType<typeof createLocation>) => (await location.visits("2026-11-30")).map((visit) => [visit.id, visit.from, visit.to]);
  let now = midnight + 90_000;
  const location = createLocation({ on: true, token, keepDays: 90, home: true }, { store: memoryStore(), now: () => now });
  await location.take([colota(midnight - 60_000, northOf(home, 10)), colota(midnight + 60_000, northOf(home, 12))]);
  assert.deepEqual(await visits(location), [["home", "2026-11-30T23:59:00.000Z", null]]);
  for (const late of [20_000, 30_000, 40_000]) await location.take(colota(midnight + late, northOf(home, 11)));
  assert.deepEqual(await visits(location), [["home", "2026-11-30T23:59:00.000Z", null]], "arrived once");
  assert.deepEqual([location.home.arrivals(), location.moves("arrived", "home")], [1, 1]);
  now = midnight + 86_400_000 + 90_000;
  await location.take([colota(midnight + 86_340_000, northOf(home, 900)), colota(midnight + 86_460_000, northOf(home, 950))]);
  await location.take(colota(midnight + 86_430_000, northOf(home, 920)));
  assert.deepEqual(await visits(location), [["home", "2026-11-30T23:59:00.000Z", "2026-12-01T23:59:00.000Z"]]);
  assert.deepEqual([location.home.departures(), location.moves("left", "home")], [1, 1], "left once");
  await location.take(colota(midnight + 86_410_000, northOf(home, 10)));
  assert.deepEqual(await visits(location), [["home", "2026-11-30T23:59:00.000Z", null]], "back inside just after midnight, so he hasn't left yet");
});

test("an exact re-send, the same time already in that day's trail, is ignored, even after a restart", async () => {
  const store = memoryStore();
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => start + 2 * 60_000 });
  assert.deepEqual(await location.take([colota(start, home), colota(start + 60_000, home)]), { kept: 2, ignored: 0, changes: 1 });
  assert.deepEqual(await location.take([colota(start, home), colota(start + 60_000, home)]), { kept: 0, ignored: 2, changes: 0 });
  const again = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => start + 2 * 60_000 });
  assert.deepEqual(await again.take(colota(start + 60_000, home)), { kept: 0, ignored: 1, changes: 0 });
  assert.equal(store.trail.get("2026-11-30")?.length, 2);
  assert.equal((await again.view()).today.points, 2);
  assert.deepEqual(readTrailLine(store.trail.get("2026-11-30")?.[0] ?? ""), { at: start, lat: home.lat, lon: home.lon, acc: 10 });
  assert.equal(readTrailLine("not json"), null);
});

test("a position too old to work its day out again (before yesterday) is kept and counted but changes nothing", async () => {
  const store = memoryStore();
  let now = start;
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => now });
  await location.take([colota(start - 60_000, home), colota(start, home)]);
  now = start + 3 * 86_400_000;
  await location.take(colota(now, northOf(home, 5000)));
  await location.take(colota(now + 60_000, northOf(home, 5000)));
  assert.equal((await location.view()).here, null);
  assert.deepEqual(await location.take(colota(start + 2 * 60_000, home)), { kept: 1, ignored: 0, changes: 0 });
  assert.equal((await location.view()).days.find((day) => day.day === "2026-11-30")?.points, 3);
  assert.equal((await location.view()).here, null);
});

test("old trail days are removed by pruneTrail, which the server runs with LOCATION off too, and a missing folder is left alone", async () => {
  const store = memoryStore();
  for (const day of ["2026-08-01", "2026-11-29"]) store.trail.set(day, ["{}"]);
  assert.equal(await pruneTrail(store, 90, start), 1);
  assert.deepEqual([...store.trail.keys()], ["2026-11-29"]);
  const folder = join(await mkdtemp(join(tmpdir(), "location-")), "none");
  assert.equal(await pruneTrail(createLocationStore(folder), 90, start), 0);
  await assert.rejects(stat(folder), "nothing is made");
  const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
  assert.equal("locationKeepDays" in readConfig(fewest), false, "unset, the config is as before and the server prunes with the default, 90");
  assert.equal(readConfig({ ...fewest, LOCATION_KEEP_DAYS: "30" }).locationKeepDays, 30);
  assert.equal(readConfig({ ...fewest, LOCATION: "on", LOCATION_TOKEN: token }).locationKeepDays, undefined);
});

test("the trail is a personal store: it counts its days and forgets the trail and the day summaries, keeping the named places and where you are now", async () => {
  const folder = await mkdtemp(join(tmpdir(), "b4-location-"));
  await writeFile(join(folder, "places.json"), placesFile);
  const store = createLocationStore(folder);
  const clock = start + 2 * 60_000;
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => clock });
  await location.take([colota(start - 86_400_000, northOf(work, 0)), colota(start, northOf(home, 10)), colota(start + 60_000, northOf(home, 20))]);
  assert.deepEqual(await location.kept(), { days: 2, oldest: "2026-11-29T00:00:00.000Z" });
  const [row] = personalStores({ location: { reader: location, keepDays: 90 }, files: { location: folder } });
  assert.deepEqual([row.id, row.place, row.kept], ["location", "disk", "The trail 90 days (LOCATION_KEEP_DAYS), the day summaries up to 3660 days"]);
  const counted = await row.count(new Date(clock));
  assert.deepEqual([counted.items, counted.unit, counted.oldest], [2, "days", "2026-11-29T00:00:00.000Z"]);
  assert.ok((counted.bytes ?? 0) > 0);
  assert.equal(await row.forget?.(new Date(clock)), "forgot");
  assert.deepEqual(await readdir(join(folder, "trail")), []);
  assert.deepEqual(await location.kept(), { days: 0, oldest: null });
  const view = await location.view();
  assert.deepEqual([view.here?.id, view.days.length, view.today.points], ["home", 0, 0]);
  assert.equal(await readFile(join(folder, "places.json"), "utf8"), placesFile);
  assert.deepEqual(JSON.parse(await readFile(join(folder, "days.json"), "utf8")), {});
  assert.equal((await location.position()).fix, null);
  assert.deepEqual(personalStores({}).map((one) => one.id), []);
});

test("a days or state file that can't be read refuses positions until it can, and nothing is written over it", async () => {
  const store = memoryStore();
  store.saved.set("days", JSON.stringify({ "2025-01-02": { points: 9, metres: 90, visits: [] } }));
  let broken = true;
  const logs: unknown[] = [];
  const load = store.load;
  store.load = async (name) => {
    if (broken) throw Object.assign(new Error("no"), { code: "EIO" });
    return load(name);
  };
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => start + 60_000, log: (facts) => logs.push(facts) });
  await location.load();
  await assert.rejects(location.take([colota(start, home)]));
  await assert.rejects(location.view());
  assert.deepEqual([store.trail.size, JSON.parse(store.saved.get("days") ?? "{}")["2025-01-02"].points], [0, 9]);
  assert.deepEqual(logs, [{ event: "unreadable", why: "EIO" }], "said once");
  broken = false;
  assert.equal((await location.take([colota(start, home)]))?.kept, 1);
  assert.deepEqual(Object.keys(JSON.parse(store.saved.get("days") ?? "{}")), ["2025-01-02", "2026-11-30"]);
});

test("a damaged days file is kept as .bad before a new one starts, and forgetting removes it", async () => {
  const folder = await mkdtemp(join(tmpdir(), "location-bad-"));
  await writeFile(join(folder, "days.json"), "{ half a fi");
  const logs: unknown[] = [];
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store: createLocationStore(folder), now: () => start + 60_000, log: (facts) => logs.push(facts) });
  await location.load();
  await location.take([colota(start, home)]);
  assert.equal(await readFile(join(folder, "days.json.bad"), "utf8"), "{ half a fi");
  assert.ok(logs.some((one) => JSON.stringify(one) === JSON.stringify({ event: "damaged", file: "days" })));
  await location.forget();
  assert.equal((await readdir(folder)).includes("days.json.bad"), false);
});

test("positions whose save failed are taken when the phone sends them again, and a day already saved still counts once", async () => {
  const store = memoryStore();
  let full = "2026-11-30";
  const append = store.append;
  store.append = async (day, lines) => {
    if (day === full) throw Object.assign(new Error("full"), { code: "ENOSPC" });
    await append(day, lines);
  };
  const now = start + 26 * 60 * 60_000;
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => now });
  const posted = [colota(start, home), colota(start + 24 * 60 * 60_000, home), colota(start, home)];
  await assert.rejects(location.take(posted));
  full = "2026-12-01";
  await assert.rejects(location.take(posted));
  full = "";
  assert.deepEqual(await location.take(posted), { kept: 1, ignored: 2, changes: 1 });
  const view = await location.view();
  assert.deepEqual([view.today.points, view.days.map((day) => [day.day, day.points])], [1, [["2026-11-30", 1]]]);
  assert.deepEqual([...store.trail.values()].map((lines) => lines.length), [1, 1]);
});

test("a late position whose day can't be read back leaves the saved visits as they were, and the day is worked out again when the phone sends it again", async () => {
  const good = memoryStore();
  let broken = false;
  const store = { ...good, read: async (day: string) => {
    if (broken) throw Object.assign(new Error("read failed"), { code: "EIO" });
    return good.read(day);
  } };
  const logs: string[] = [];
  const location = createLocation({ on: true, token, keepDays: 90, home: true }, { store, now: () => start + 10 * 60_000, log: (facts) => logs.push(facts.event) });
  await location.take([colota(start, home), colota(start + 60_000, home), colota(start + 120_000, home)]);
  const before = [good.saved.get("days"), good.saved.get("state")];
  const shown = await location.view();
  broken = true;
  const batch = [colota(start + 30_000, home), colota(start + 5 * 60_000, northOf(home, 900)), colota(start + 7 * 60_000, northOf(home, 900))];
  await assert.rejects(location.take(batch), /read failed/);
  assert.equal(logs.at(-1), "not saved");
  assert.deepEqual([good.saved.get("days"), good.saved.get("state")], before);
  assert.deepEqual((await location.view()).today, shown.today);
  broken = false;
  assert.deepEqual(await location.take(batch), { kept: 0, ignored: 3, changes: 2 });
  const { today } = await location.view();
  assert.deepEqual([today.points, today.visits.map((visit) => [visit.id, visit.from, visit.to])], [6, [["home", "2026-11-30T08:00:00.000Z", "2026-11-30T08:05:00.000Z"]]]);
  assert.deepEqual([location.home.arrivals(), location.home.departures()], [1, 1]);
  assert.equal(good.trail.get("2026-11-30")?.length, 6, "nothing is written to the trail twice");
});

test("a day that still can't be read back never stops an on-time position being taken", async () => {
  const good = memoryStore();
  let broken = false;
  const store = { ...good, read: async (day: string) => {
    if (broken) throw Object.assign(new Error("read failed"), { code: "EIO" });
    return good.read(day);
  } };
  let clock = start + 10 * 60_000;
  const location = createLocation({ on: true, token, keepDays: 90, home: true }, { store, now: () => clock });
  await location.take([colota(start, home), colota(start + 60_000, home), colota(start + 120_000, home)]);
  broken = true;
  await assert.rejects(location.take([colota(start + 30_000, home)]), /read failed/);
  clock = start + 20 * 60_000;
  assert.equal((await location.take([colota(clock, home)]))?.kept, 1);
  assert.equal((await location.view()).today.points, 4);
  broken = false;
  clock += 60_000;
  await location.take([colota(clock, home)]);
  assert.equal((await location.view()).today.points, 6, "the late one is counted once the day can be read");
});

test("a late position while the places file can't be read leaves the day's visits alone", async () => {
  let places: string | "missing" = placesFile;
  const store = { ...memoryStore(), places: async () => places };
  const location = createLocation({ on: true, token, keepDays: 90, home: false }, { store, now: () => start + 10 * 60_000 });
  await location.take([colota(start, home), colota(start + 60_000, home), colota(start + 5 * 60_000, home)]);
  places = "missing";
  await location.take(colota(start + 2 * 60_000, home));
  assert.deepEqual((await location.view()).today.visits.map((visit) => visit.id), ["home"]);
  places = placesFile;
  await location.take(colota(start + 3 * 60_000, home));
  const today = (await location.view()).today;
  assert.deepEqual([today.points, today.visits.length], [5, 1]);
});

test("taking the place you're in out of the places file ends its visit there and then, without counting a departure", async () => {
  let places = placesFile;
  const store = { ...memoryStore(), places: async () => places };
  const location = createLocation({ on: true, token, keepDays: 90, home: true }, { store, now: () => start + 10 * 60_000 });
  await location.take([colota(start, home), colota(start + 60_000, home)]);
  places = JSON.stringify({ places: [{ id: "work", name: "Example Works", lat: work.lat, lon: work.lon }] });
  await location.take(colota(start + 2 * 60_000, home));
  assert.deepEqual((await location.view()).today.visits.map((visit) => visit.to), ["2026-11-30T08:01:00.000Z"]);
  assert.equal(location.home.departures(), 0);
});
