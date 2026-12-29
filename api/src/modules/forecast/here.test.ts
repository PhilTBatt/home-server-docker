import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { metresBetween } from "../location/fix.js";
import { createLocation, type Location, type Position } from "../location/location.js";
import type { LocationStore } from "../location/store.js";
import { dayStart, fakeKey, metOfficeDailyBody, metOfficeHourlyBody, openMeteoBody } from "./fixtures.test.js";
import { cellOf, createForecastHere, decideHere, freshPositionMs, hereWhys, homeNearMetres, leastAskGapMs, mostAsksPerDay, type HereFacts } from "./here.js";
import { metOfficeHourlyPath } from "./metoffice.js";
import { forecastOff, hereOff } from "./routes.js";
import type { ForecastSettings } from "./settings.js";
import type { Forecast, ForecastRead } from "./types.js";

const minute = 60_000;
const start = dayStart + 12 * 3_600_000 + 5 * minute;
const homePoint = { lat: 10, lon: 20.01 };
const homeLine = "Home: 7\u00b0C and cloudy now";
const homeRead: ForecastRead = { on: true, chosen: "openmeteo", sources: [{ source: "openmeteo", state: "ok", why: null, fetchedAt: new Date(start).toISOString(), stale: false, now: null, hours: [], days: [] }], summary: homeLine, credit: "Weather data by Open-Meteo.com" };
const homeForecast: Forecast = { read: () => homeRead, compare: async () => ({ note: "", since: null, hoursCompared: 0, leads: [] }), refresh: async () => undefined, start: () => () => undefined };
const away = { lat: 10.3337, lon: 20.4149 };

function settings(source: ForecastSettings["source"] = "openmeteo"): ForecastSettings {
  return { on: true, source, latitude: homePoint.lat, longitude: homePoint.lon, metofficeKey: source === "openmeteo" ? "" : fakeKey };
}

function fakeFetch(answer: (url: URL) => { status: number; body: unknown } = (url) => ({ status: 200, body: url.pathname === metOfficeHourlyPath ? metOfficeHourlyBody() : url.hostname.includes("metoffice") ? metOfficeDailyBody() : openMeteoBody() })) {
  const asked: URL[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    asked.push(url);
    const reply = answer(url);
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { asked, fetcher };
}

function reader(position: () => Position, more: { source?: ForecastSettings["source"]; guest?: () => boolean; answer?: Parameters<typeof fakeFetch>[0] } = {}) {
  const clock = { at: start };
  const net = fakeFetch(more.answer);
  const logged: HereFacts[] = [];
  const here = createForecastHere(settings(more.source), { forecast: homeForecast, position: async () => position(), guest: more.guest, fetcher: net.fetcher, now: () => clock.at, hereLog: (facts) => logged.push(facts) });
  return { here, clock, asked: net.asked, logged };
}

const at = (where: { lat: number; lon: number }, when = start, place: string | null = null): Position => ({ fix: { ...where, at: when }, place, home: null });

test("FORECAST_HERE is off unless on, needs the forecast and LOCATION on, and anything else stops start-up", () => {
  const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
  const both = { FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.01", LOCATION: "on", LOCATION_TOKEN: "location-token-0123456789abcdef0123" };
  assert.equal(readConfig({ ...fewest, ...both }).forecastHere, undefined);
  assert.equal(readConfig({ ...fewest, ...both, FORECAST_HERE: "off" }).forecastHere, undefined);
  assert.deepEqual(readConfig({ ...fewest, ...both, FORECAST_HERE: "on" }).forecastHere, { on: true });
  assert.throws(() => readConfig({ ...fewest, ...both, FORECAST_LATITUDE: "", FORECAST_LONGITUDE: "", FORECAST_HERE: "on" }), /FORECAST_HERE \(on needs FORECAST_LATITUDE and FORECAST_LONGITUDE set too\)/);
  assert.throws(() => readConfig({ ...fewest, ...both, LOCATION: "off", FORECAST_HERE: "on" }), /FORECAST_HERE \(on needs LOCATION=on too\)/);
  assert.throws(() => readConfig({ ...fewest, ...both, FORECAST_HERE: "yes" }), /FORECAST_HERE \(off or on\)/);
});

test("a position is rounded to a cell at least about 1 km across each way, and every spot in a cell gives the same one", () => {
  assert.deepEqual(cellOf(10.3337, 20.4149), { lat: 10.33, lon: 20.41 });
  assert.deepEqual(cellOf(53.4567, -20.5467), { lat: 53.46, lon: -20.54 });
  assert.deepEqual(cellOf(53.4567, -20.5533), { lat: 53.46, lon: -20.56 });
  assert.deepEqual(cellOf(0.004, 0.004), { lat: 0, lon: 0 });
  assert.deepEqual(cellOf(-0.004, -0.004), { lat: 0, lon: 0 });
  for (const lat of [0, 30, 50, 53.5, 58, 70]) {
    const lons = new Set<number>();
    for (let step = 0; step < 100; step++) lons.add(cellOf(lat, 1 + step * 0.001).lon);
    const sorted = [...lons].sort((a, b) => a - b);
    assert.ok(sorted.length >= 2, `${lat}`);
    for (let index = 1; index < sorted.length; index++) assert.ok(metresBetween({ lat, lon: sorted[index - 1] }, { lat, lon: sorted[index] }) >= 1_000, `${lat}: ${sorted[index - 1]} to ${sorted[index]}`);
    assert.ok(metresBetween({ lat, lon: 0 }, { lat: lat + 0.01, lon: 0 }) >= 1_100);
  }
  for (let index = 0; index < 200; index++) {
    const lat = 49 + ((index * 37) % 1000) / 100 + 0.0047;
    const lon = -6 + ((index * 53) % 800) / 100 + 0.0031;
    const cell = cellOf(lat, lon);
    assert.ok(metresBetween({ lat, lon }, cell) <= 1_000, `${lat} ${lon}`);
    assert.deepEqual(cellOf(cell.lat, cell.lon), cell);
  }
  assert.deepEqual(cellOf(0, 179.996), { lat: 0, lon: 180 });
  assert.equal(cellOf(89.999, 10).lat, 90);
});

test("at home, near home, unknown or stale, the decision is home's forecast; only a fresh position over 2 km from home is away", () => {
  assert.deepEqual(decideHere({ fix: { ...away, at: start }, place: "home", home: null }, homePoint, start), { where: "home", why: hereWhys.home });
  assert.deepEqual(decideHere({ fix: null, place: null, home: null }, homePoint, start), { where: "unknown", why: hereWhys.noPosition });
  assert.deepEqual(decideHere(at(away, start - freshPositionMs - 1), homePoint, start), { where: "unknown", why: hereWhys.stale });
  const near = { lat: homePoint.lat + (homeNearMetres - 50) / 111_195, lon: homePoint.lon };
  assert.deepEqual(decideHere(at(near), homePoint, start), { where: "home", why: hereWhys.nearHome });
  const placeHome = { lat: 11, lon: 21, radius: 500 };
  const byPlace = { lat: placeHome.lat + (placeHome.radius + homeNearMetres - 50) / 111_195, lon: placeHome.lon };
  assert.deepEqual(decideHere({ fix: { ...byPlace, at: start }, place: null, home: placeHome }, homePoint, start), { where: "home", why: hereWhys.nearHome });
  assert.deepEqual(decideHere(at(away), homePoint, start), { where: "away", cell: { lat: 10.33, lon: 20.41 } });
  assert.deepEqual(decideHere(at(away, start - freshPositionMs), homePoint, start).where, "away");
});

test("at home, near home, with no position or a stale one, and in guest mode, nothing is asked: the answer is home's forecast", async () => {
  for (const position of [at(away, start, "home"), at({ lat: 10.005, lon: 20.012 }), { fix: null, place: null, home: null }, at(away, start - freshPositionMs - minute)]) {
    const { here, asked, logged } = reader(() => position);
    const read = await here.read();
    assert.deepEqual([read.forecastFor, read.summary, read.home, read.credit, read.forecast?.source], ["home", homeLine, homeLine, homeRead.credit, "openmeteo"]);
    assert.ok(read.where === "home" || read.where === "unknown");
    assert.deepEqual([asked.length, logged.length], [0, 0], JSON.stringify(position));
  }
  const guest = reader(() => at(away), { guest: () => true });
  const read = await guest.here.read();
  assert.deepEqual([read.where, read.forecastFor, read.why, read.lastSeen, guest.asked.length], ["guest", "home", hereWhys.guest, null, 0]);
});

test("away, the hub asks once for the rounded cell only, keeps it 15 minutes, and logs no coordinate", async () => {
  const { here, clock, asked, logged } = reader(() => at(away, clock.at - minute));
  const read = await here.read();
  assert.deepEqual([read.where, read.forecastFor, read.why, read.home, read.credit, read.forecast?.state], ["away", "here", null, homeLine, "Weather data by Open-Meteo.com", "ok"]);
  assert.ok(read.summary !== null && read.summary !== homeLine);
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].searchParams.get("latitude"), asked[0].searchParams.get("longitude")], ["10.33", "20.41"]);
  assert.ok(!asked[0].href.includes("3337") && !asked[0].href.includes("4149"));
  clock.at += 14 * minute;
  await here.read();
  assert.equal(asked.length, 1);
  clock.at += 2 * minute;
  await here.read();
  assert.equal(asked.length, 2);
  const text = JSON.stringify([read, logged]);
  for (const digits of ["10.33", "20.41", "3337", "4149"]) assert.ok(!text.includes(digits), digits);
  assert.deepEqual(logged[0], { here: "asked", source: "openmeteo", state: "ok", ms: 0 });
});

test("a position the hub can't read is home's forecast, never an error", async () => {
  const net = fakeFetch();
  const here = createForecastHere(settings(), { forecast: homeForecast, position: () => Promise.reject(new Error("EIO")), fetcher: net.fetcher });
  const read = await here.read();
  assert.deepEqual([read.where, read.why, read.forecastFor], ["unknown", hereWhys.unread, "home"]);
});

test("two reads at once ask once", async () => {
  const { here, asked } = reader(() => at(away));
  const [first, second] = await Promise.all([here.read(), here.read()]);
  assert.equal(asked.length, 1);
  assert.deepEqual(first, second);
});

test("moving to a new cell within 2 minutes isn't asked: home's forecast until the gap is up", async () => {
  const where = { now: away };
  const { here, clock, asked, logged } = reader(() => at(where.now, clock.at));
  await here.read();
  where.now = { lat: 10.4, lon: 20.5 };
  clock.at += leastAskGapMs - 1;
  const held = await here.read();
  assert.deepEqual([held.where, held.forecastFor, held.why, asked.length], ["away", "home", hereWhys.gap, 1]);
  assert.deepEqual(logged.at(-1), { here: "not asked", why: "gap" });
  clock.at += 1;
  const moved = await here.read();
  assert.deepEqual([moved.forecastFor, asked.length], ["here", 2]);
  assert.equal(asked[1].searchParams.get("latitude"), "10.40");
});

test("at most 60 asks a London day, then home's forecast until the next day", async () => {
  const where = { step: 0 };
  const { here, clock, asked } = reader(() => at({ lat: 10.5 + where.step * 0.02, lon: 20.5 }, clock.at));
  for (let index = 0; index < mostAsksPerDay; index++) {
    where.step = index;
    clock.at += leastAskGapMs;
    await here.read();
  }
  assert.equal(asked.length, mostAsksPerDay);
  where.step = 500;
  clock.at += leastAskGapMs;
  const capped = await here.read();
  assert.deepEqual([capped.forecastFor, capped.why, asked.length], ["home", hereWhys.day, mostAsksPerDay]);
  clock.at = dayStart + 36 * 3_600_000;
  assert.equal((await here.read()).forecastFor, "here");
  assert.equal(asked.length, mostAsksPerDay + 1);
});

test("a failed ask says why and gives home's forecast; a 429 pauses asking for an hour", async () => {
  const answer = { status: 500 };
  const { here, clock, asked } = reader(() => at(away, clock.at), { answer: () => ({ status: answer.status, body: {} }) });
  const failed = await here.read();
  assert.deepEqual([failed.where, failed.forecastFor, failed.why], ["away", "home", "Open-Meteo replied 500, so this is home's forecast"]);
  answer.status = 429;
  clock.at += leastAskGapMs;
  await here.read();
  clock.at += 30 * minute;
  const paused = await here.read();
  assert.deepEqual([paused.forecastFor, paused.why, asked.length], ["home", hereWhys.paused, 2]);
  clock.at += 31 * minute;
  await here.read();
  assert.equal(asked.length, 3);
});

test("a failed ask for the same cell keeps the last good forecast, marked failed", async () => {
  const answer = { status: 200 };
  const { here, clock } = reader(() => at(away, clock.at), { answer: () => (answer.status === 200 ? { status: 200, body: openMeteoBody() } : { status: 503, body: {} }) });
  await here.read();
  answer.status = 503;
  clock.at += 16 * minute;
  const read = await here.read();
  assert.deepEqual([read.forecastFor, read.forecast?.state, read.why], ["here", "failed", "Open-Meteo replied 503"]);
  assert.ok(read.summary !== null);
});

test("with both sources, only Open-Meteo is asked for where you are; with the Met Office alone, only the Met Office, with its credit", async () => {
  const both = reader(() => at(away), { source: "both" });
  await both.here.read();
  assert.deepEqual(both.asked.map((url) => url.hostname), ["api.open-meteo.com"]);
  const met = reader(() => at(away), { source: "metoffice" });
  const read = await met.here.read();
  assert.ok(met.asked.every((url) => url.hostname === "data.hub.api.metoffice.gov.uk"));
  assert.deepEqual(met.asked.map((url) => [url.searchParams.get("latitude"), url.searchParams.get("longitude")]), [["10.33", "20.41"], ["10.33", "20.41"]]);
  assert.deepEqual([read.credit, read.forecastFor], ["Contains Met Office data", "here"]);
});

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const switchedOn = { FORECAST: "on", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.01", LOCATION: "on", LOCATION_TOKEN: "location-token-0123456789abcdef0123" };

function memoryStore(fixLine?: string): LocationStore {
  const saved = new Map<string, string>(fixLine === undefined ? [] : [["state", fixLine]]);
  return { places: async () => "missing", append: async () => undefined, read: async () => "missing", load: async (name) => saved.get(name) ?? "missing", save: async (name, text) => void saved.set(name, text), trailDays: async () => [], remove: async () => undefined };
}

async function appWith(env: Record<string, string>, location?: Location) {
  const config = readConfig({ ...fewest, ...env });
  const made = location ?? (config.location === undefined ? undefined : createLocation(config.location, { store: memoryStore(), now: () => start }));
  return buildApp({ logger: false, config, location: made, forecast: config.forecast.on ? homeForecast : undefined });
}

test("GET /forecast/here is a 404 that says how unless FORECAST_HERE is on, and only then do the features list it", async () => {
  const off = await appWith(switchedOn);
  const reply = await off.inject({ method: "GET", url: "/forecast/here", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } });
  assert.deepEqual([reply.statusCode, reply.json()], [404, hereOff]);
  assert.equal((await off.inject({ method: "GET", url: "/system/features", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } })).json().forecastHere, undefined);
  const none = await appWith({});
  assert.deepEqual((await none.inject({ method: "GET", url: "/forecast/here", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } })).json(), forecastOff);
  const on = await appWith({ ...switchedOn, FORECAST_HERE: "on" });
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } })).json().forecastHere, true);
});

test("GET /forecast/here takes the hub's token only, never the wall's or the location token, and carries no coordinate", async () => {
  const state = JSON.stringify({ place: { at: null, since: null, candidate: null, last: start - minute }, anchor: { lat: away.lat, lon: away.lon, at: start - minute } });
  const config = readConfig({ ...fewest, ...switchedOn, FORECAST_HERE: "on" });
  const location = createLocation(config.location as NonNullable<typeof config.location>, { store: memoryStore(state), now: () => start });
  const net = fakeFetch();
  const here = createForecastHere(config.forecast, { forecast: homeForecast, position: () => location.position(), fetcher: net.fetcher, now: () => start });
  const app = await buildApp({ logger: false, config, location, forecast: homeForecast, forecastHere: here });
  for (const authorization of [`Bearer ${fewest.WALL_TOKEN}`, `Bearer ${switchedOn.LOCATION_TOKEN}`, undefined]) {
    const refused = await app.inject({ method: "GET", url: "/forecast/here", headers: authorization === undefined ? {} : { authorization } });
    assert.equal(refused.statusCode, 401, authorization ?? "no token");
  }
  const reply = await app.inject({ method: "GET", url: "/forecast/here", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"], reply.json().where, reply.json().forecastFor, reply.json().lastSeen], [200, "no-store", "away", "here", new Date(start - minute).toISOString()]);
  for (const digits of ["10.33", "20.41", "3337", "4149"]) assert.ok(!reply.body.includes(digits), digits);
  assert.equal(net.asked.length, 1);
});

test("the location module gives the newest fix of 2 km accuracy or better, the place it's at and home's circle, kept in memory only", async () => {
  const config = readConfig({ ...fewest, ...switchedOn });
  const saved: string[] = [];
  const store: LocationStore = { ...memoryStore(), places: async () => JSON.stringify({ places: [{ id: "home", name: "Example Home", lat: 10, lon: 20.01, radius: 200 }] }), save: async (_name, text) => void saved.push(text) };
  const location = createLocation(config.location as NonNullable<typeof config.location>, { store, now: () => start });
  assert.deepEqual(await location.position(), { fix: null, place: null, home: { lat: 10, lon: 20.01, radius: 200 } });
  await location.take([{ lat: away.lat, lon: away.lon, acc: 1500, tst: Math.floor((start - 2 * minute) / 1000) }, { lat: 10.5, lon: 20.5, acc: 2500, tst: Math.floor((start - minute) / 1000) }]);
  assert.deepEqual((await location.position()).fix, { lat: away.lat, lon: away.lon, at: start - 2 * minute });
  assert.ok(saved.every((text) => !text.includes("3337")), "a fix too rough for places isn't saved as the anchor");
});
