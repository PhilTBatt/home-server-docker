import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig, type Features } from "../../config.js";
import { createLocation } from "../location/location.js";
import type { LocationStore } from "../location/store.js";
import type { Modes } from "../modes/modes.js";
import { createJarvisDesk } from "./jarvis.js";
import { circlePoints, circleRing, cleanMarkText, createMapMarks, mapArea, markLabelMost, marksMost, marksWhys, readMarksAsk, resolveMarks, routeStopsMost, type MarksAsk, type OwnPlace, type PlaceBook } from "./map-marks.js";
import { clearWhy, mapMarksRoutes, marksOff, marksPrivate } from "./map-marks-routes.js";
import { mapPage } from "./map-page.js";

const wallToken = "test-wall-token-0123456789abcdef0123";
const hubToken = "test-token-0123456789abcdef0123456789";
const hubHeader = { authorization: `Bearer ${hubToken}` };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { API_TOKEN: hubToken, QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off", ...Object.fromEntries(offs.map((name) => [name, "off"])) };
const marksOn = base;
const noWall = { ...base, WALL_TOKEN: "" };
const locationToken = "location-token-0123456789abcdef0123";
const ownPlaces: OwnPlace[] = [
  { id: "home", name: "Example Home", lat: 54.123456, lon: -1.234567 },
  { id: "work", name: "Testing Office", lat: 54.2, lon: -1.5 },
];
const placesFile = JSON.stringify({ places: ownPlaces });
const ownDigits = ["54.123456", "-1.234567", "54.123", "-1.235", "54.2", "-1.5"];

function memoryStore(): LocationStore {
  return {
    places: async () => placesFile,
    append: async () => undefined,
    read: async () => "missing",
    load: async () => "missing",
    save: async () => undefined,
    trailDays: async () => [],
    remove: async () => undefined,
  };
}

function ask(marks: unknown[], more: Record<string, unknown> = {}): Record<string, unknown> {
  return { by: "claude", marks, ...more };
}

function read(body: unknown): MarksAsk {
  const got = readMarksAsk(body);
  if ("refused" in got) assert.fail(got.refused);
  return got;
}

function refusedWhy(body: unknown): string {
  const got = readMarksAsk(body);
  assert.ok("refused" in got, `should be refused: ${JSON.stringify(body)}`);
  return got.refused;
}

const madeUpTown = { lon: -2.1, lat: 52.6 };

test("marks on the map are there with the wall and left out without it, and a line left for them does nothing", () => {
  assert.equal(readConfig(marksOn).wall.mapMarks, true);
  assert.equal("mapMarks" in readConfig(noWall).wall, false);
  for (const value of ["on", "off", "yes", "1"]) {
    assert.equal(readConfig({ ...marksOn, WALL_MAP_MARKS: value }).wall.mapMarks, true, value);
    assert.equal("mapMarks" in readConfig({ ...noWall, WALL_MAP_MARKS: value }).wall, false, value);
  }
});

test("a good ask is read exactly as sent: every kind, every field, coordinates and names untouched", () => {
  const body = ask(
    [
      { kind: "pin", at: { place: "Example Home" }, label: "Home", tone: "mint" },
      { kind: "label", at: madeUpTown, text: "Made-up Town" },
      { kind: "route", via: [{ place: "home" }, madeUpTown, { station: "Made-up Halt" }], label: "The 08:33", tone: "warm" },
      { kind: "area", around: madeUpTown, km: 2.5 },
    ],
    { title: "Tomorrow's trip", seconds: 300, places: true },
  );
  assert.deepEqual(read(body), {
    by: "claude",
    title: "Tomorrow's trip",
    seconds: 300,
    places: true,
    marks: [
      { kind: "pin", at: { place: "Example Home" }, label: "Home", tone: "mint" },
      { kind: "label", at: madeUpTown, text: "Made-up Town", tone: null },
      { kind: "route", via: [{ place: "home" }, madeUpTown, { station: "Made-up Halt" }], label: "The 08:33", tone: "warm" },
      { kind: "area", around: madeUpTown, km: 2.5, label: null, tone: null },
    ],
  });
  assert.deepEqual(read(ask([{ kind: "pin", at: madeUpTown }])), { by: "claude", title: null, seconds: 120, places: false, marks: [{ kind: "pin", at: madeUpTown, label: null, tone: null }] });
});

test("nothing is turned into another type: numbers as strings, strings as numbers, true as a string and decimals of seconds are all refused", () => {
  assert.equal(refusedWhy(ask([{ kind: "pin", at: { lon: "-2.1", lat: 52.6 } }])), "marks[0].at: lon and lat must be numbers");
  assert.equal(refusedWhy(ask([{ kind: "pin", at: madeUpTown }], { seconds: "120" })), marksWhys.seconds);
  assert.equal(refusedWhy(ask([{ kind: "pin", at: madeUpTown }], { seconds: 120.5 })), marksWhys.seconds);
  assert.equal(refusedWhy(ask([{ kind: "pin", at: madeUpTown }], { places: "true" })), marksWhys.places);
  assert.match(refusedWhy(ask([{ kind: "area", around: madeUpTown, km: "2" }])), /km must be a number/);
  assert.match(refusedWhy(ask([{ kind: "pin", at: { place: 12 } }])), /place must be a name/);
  assert.match(refusedWhy(ask([{ kind: "pin", at: madeUpTown, label: 7 }])), /label must be/);
  assert.equal(refusedWhy(ask([{ kind: "pin", at: madeUpTown }], { title: 5 })), marksWhys.title);
  assert.equal(refusedWhy(ask([{ kind: "pin", at: madeUpTown }], { by: "Claude" })), marksWhys.by);
  assert.equal(refusedWhy({ marks: [{ kind: "pin", at: madeUpTown }] }), marksWhys.by);
  for (const body of [null, [], "marks", 3]) assert.equal(refusedWhy(body), marksWhys.body);
});

test("no field is dropped: an unknown field anywhere refuses the whole ask, and a place can't be two kinds at once", () => {
  assert.equal(refusedWhy(ask([{ kind: "pin", at: madeUpTown }], { keep: true })), marksWhys.fields);
  assert.match(refusedWhy(ask([{ kind: "pin", at: madeUpTown, colour: "red" }])), /a pin takes only kind, at, label, tone/);
  assert.match(refusedWhy(ask([{ kind: "label", at: madeUpTown, text: "x", label: "y" }])), /a label takes only kind, at, text, tone/);
  assert.match(refusedWhy(ask([{ kind: "route", via: [madeUpTown, madeUpTown], at: madeUpTown }])), /a route takes only/);
  assert.match(refusedWhy(ask([{ kind: "area", around: madeUpTown, km: 1, ring: [] }])), /an area takes only kind, around, km, label, tone/);
  assert.match(refusedWhy(ask([{ kind: "pin", at: { ...madeUpTown, alt: 10 } }])), /must be one of/);
  assert.match(refusedWhy(ask([{ kind: "pin", at: { place: "Example Home", lon: -2.1, lat: 52.6 } }])), /must be one of/);
  assert.match(refusedWhy(ask([{ kind: "pin", at: { place: "Example Home", station: "Made-up Halt" } }])), /must be one of/);
  assert.match(refusedWhy(ask([{ kind: "pin", at: { lon: -1.5 } }])), /must be one of/);
  assert.match(refusedWhy(ask([{ kind: "circle", at: madeUpTown }])), /kind must be one of pin, label, route, area/);
  assert.match(refusedWhy(ask([{ kind: "pin", at: madeUpTown, tone: "red" }])), /tone must be one of accent, mint, warm, blue, yellow, soft/);
});

test("counts and lengths have caps: marks, a route's stops, labels, titles, an area's size and how long it stays", () => {
  const pin = { kind: "pin", at: madeUpTown };
  assert.equal(read(ask(Array.from({ length: marksMost }, () => pin))).marks.length, marksMost);
  assert.equal(refusedWhy(ask(Array.from({ length: marksMost + 1 }, () => pin))), marksWhys.marks);
  assert.equal(refusedWhy(ask([])), marksWhys.marks);
  assert.equal(read(ask([{ kind: "route", via: Array.from({ length: routeStopsMost }, () => madeUpTown) }])).marks.length, 1);
  assert.match(refusedWhy(ask([{ kind: "route", via: Array.from({ length: routeStopsMost + 1 }, () => madeUpTown) }])), /via must be a list of 2 to 12/);
  assert.match(refusedWhy(ask([{ kind: "route", via: [madeUpTown] }])), /via must be a list of 2 to 12/);
  assert.equal(read(ask([{ ...pin, label: "x".repeat(markLabelMost) }])).marks[0].kind, "pin");
  assert.match(refusedWhy(ask([{ ...pin, label: "x".repeat(markLabelMost + 1) }])), /label must be 1 to 32/);
  assert.equal(read(ask([{ kind: "label", at: madeUpTown, text: "\u{1F682}".repeat(markLabelMost) }])).marks.length, 1, "counted by code points, not UTF-16 units");
  assert.equal(refusedWhy(ask([pin], { title: "t".repeat(41) })), marksWhys.title);
  for (const km of [0.05, 50.5, Number.NaN]) assert.match(refusedWhy(ask([{ kind: "area", around: madeUpTown, km }])), /km must be a number from 0.1 to 50/, String(km));
  for (const seconds of [9, 601]) assert.equal(refusedWhy(ask([pin], { seconds })), marksWhys.seconds);
});

test("labels and titles lose hidden characters, are cut of spare spaces, and are refused with markup, links, or nothing left", () => {
  const sneaky = "Ma\u200bde-up\u202e Sta\u2066tion\u00ad\u{E0041}";
  assert.equal(cleanMarkText(sneaky, 32), "Made-up Station");
  assert.equal(read(ask([{ kind: "pin", at: madeUpTown, label: `  ${sneaky}\n` }])).marks[0].kind === "pin" && (read(ask([{ kind: "pin", at: madeUpTown, label: `  ${sneaky}\n` }])).marks[0] as { label: string }).label, "Made-up Station");
  assert.equal(read(ask([{ kind: "pin", at: madeUpTown }], { title: "A\u2028trip\u0007 out" })).title, "A trip out");
  for (const label of ["<b>x</b>", "see https://example.org", "www.example.org", "\u200b\u200b", " ", "{x}", "[x](y)", "`x`"]) assert.match(refusedWhy(ask([{ kind: "pin", at: madeUpTown, label }])), /label must be/, label);
  for (const name of ["Example Home ", " Example Home", "Exam\u200bple Home", "<home>", "x".repeat(41)]) assert.match(refusedWhy(ask([{ kind: "pin", at: { place: name } }])), /place must be a name/, name);
});

test("coordinates must be inside the map's area, which also catches lon and lat given the wrong way round", () => {
  assert.equal(read(ask([{ kind: "pin", at: { lon: mapArea.west, lat: mapArea.south } }, { kind: "pin", at: { lon: mapArea.east, lat: mapArea.north } }])).marks.length, 2);
  for (const at of [{ lon: 52.6, lat: -2.1 }, { lon: 2.35, lat: 48.85 }, { lon: -1.5, lat: 61 }, { lon: Number.POSITIVE_INFINITY, lat: 53 }, { lon: -9, lat: 53 }]) assert.match(refusedWhy(ask([{ kind: "pin", at }])), /lon must be|must be numbers/, JSON.stringify(at));
});

test("Phil's own places are found by name in any case or by id, rounded to about 100 m, and never without the places switch, in guest mode or with location off", async () => {
  const own = async () => ownPlaces;
  const body = read(ask([{ kind: "pin", at: { place: "example home" }, label: "Home" }, { kind: "route", via: [{ place: "work" }, madeUpTown] }, { kind: "area", around: { place: "Testing Office" }, km: 1 }], { places: true }));
  const done = await resolveMarks(body, { own, books: [] }, false);
  assert.ok("shapes" in done);
  assert.deepEqual(done.shapes[0], { shape: { kind: "pin", at: [-1.235, 54.123], label: "Home" }, own: true });
  assert.deepEqual(done.shapes[1], { shape: { kind: "line", path: [[-1.5, 54.2], [madeUpTown.lon, madeUpTown.lat]] }, own: true });
  assert.equal(done.shapes[2].own, true);
  assert.equal(done.shapes[2].shape.kind === "area" && done.shapes[2].shape.ring.length, circlePoints);
  assert.deepEqual({ own: done.own, given: done.given, looked: done.looked }, { own: 3, given: 1, looked: 3 });
  assert.deepEqual(await resolveMarks({ ...body, places: false }, { own, books: [] }, false), { refused: "Phil's own places can only be named with the places switch on (MCP_PLACES for Claude Code, JARVIS_PLACES for Jarvis)", code: 403 });
  assert.deepEqual(await resolveMarks(body, { own, books: [] }, true), { refused: "Phil's own places aren't put on the map while the hub is in guest mode", code: 403 });
  assert.equal((await resolveMarks(body, { books: [] }, false) as { code: number }).code, 404);
  const unknown = await resolveMarks(read(ask([{ kind: "pin", at: { place: "Somewhere Else" } }], { places: true })), { own, books: [] }, false);
  assert.ok("refused" in unknown && unknown.code === 400);
  assert.ok(!unknown.refused.includes("Example Home") && !unknown.refused.includes("Testing Office"), "a refusal never lists Phil's places");
  const publicOnly = await resolveMarks(read(ask([{ kind: "pin", at: madeUpTown }])), { own: async () => assert.fail("not read without a named place"), books: [] }, true);
  assert.ok("shapes" in publicOnly && publicOnly.own === 0, "coordinates work in guest mode and never read Phil's places");
});

test("stations go through a place book, the seam for public places; with none yet, a station is refused with what to give instead", async () => {
  const body = read(ask([{ kind: "pin", at: { station: "Made-up Halt" } }]));
  assert.deepEqual(await resolveMarks(body, { books: [] }, false), { refused: "The hub doesn't know stations' positions yet: give the station's lon and lat instead", code: 400 });
  const book: PlaceBook = { kind: "station", find: async (name) => (name === "Made-up Halt" ? [-1.4, 53.9] : null) };
  const done = await resolveMarks(body, { books: [book] }, true);
  assert.ok("shapes" in done);
  assert.deepEqual(done.shapes[0], { shape: { kind: "pin", at: [-1.4, 53.9] }, own: false });
  assert.ok("refused" in (await resolveMarks(read(ask([{ kind: "pin", at: { station: "Nowhere" } }])), { books: [book] }, false)));
});

test("an area is a closed ring of points the right distance round its middle", () => {
  const ring = circleRing([-1.5, 54], 10);
  assert.equal(ring.length, circlePoints);
  for (const [lon, lat] of ring) {
    const north = (lat - 54) * 111.32;
    const east = (lon + 1.5) * 111.32 * Math.cos((54 * Math.PI) / 180);
    assert.ok(Math.abs(Math.hypot(north, east) - 10) < 0.05);
  }
});

test("the store keeps one set of marks until its time is up, hides Phil's own places in guest mode and counts what it held back, and its state has no positions", () => {
  const marks = createMapMarks();
  assert.equal(marks.details(0, false), null);
  const seq = marks.put("jarvis", "Trip", [{ shape: { kind: "pin", at: [-1.235, 54.123] }, own: true }, { shape: { kind: "pin", at: [madeUpTown.lon, madeUpTown.lat] }, own: false }], 1_000, 60);
  assert.deepEqual(marks.details(2_000, false), { by: "jarvis", title: "Trip", seq, shapes: [{ kind: "pin", at: [-1.235, 54.123] }, { kind: "pin", at: [madeUpTown.lon, madeUpTown.lat] }], held: 0 });
  assert.deepEqual(marks.details(2_000, true), { by: "jarvis", title: null, seq, shapes: [{ kind: "pin", at: [madeUpTown.lon, madeUpTown.lat] }], held: 1 });
  assert.deepEqual(marks.state(31_000), { showing: true, by: "jarvis", title: "Trip", marks: 2, leftSeconds: 30 });
  assert.equal(marks.details(61_000, false), null);
  assert.deepEqual(marks.state(61_000), { showing: false, by: null, title: null, marks: 0, leftSeconds: 0 });
  marks.put("claude", null, [{ shape: { kind: "pin", at: [madeUpTown.lon, madeUpTown.lat] }, own: false }], 70_000, 600);
  assert.equal(marks.clear(), true);
  assert.equal(marks.clear(), false);
  assert.equal(marks.details(71_000, false), null);
  assert.deepEqual(mapPage(), { kind: "map" }, "with marks off the map's details are as before");
  assert.deepEqual(mapPage(null), { kind: "map", marks: null });
});

async function appWith(env: Record<string, string>, mode: { now: string } = { now: "normal" }, marks = true) {
  const read = readConfig(env);
  const config = marks ? read : { ...read, wall: { ...read.wall, mapMarks: undefined } };
  const location = config.location === undefined ? undefined : createLocation(config.location, { store: memoryStore() });
  const modes = { view: () => ({ mode: mode.now, since: "2026-12-03T08:00:00.000Z", until: null, by: "phone", held: 0 }) } as unknown as Modes;
  const desk = createJarvisDesk();
  const app = await buildApp({ logger: false, config, location, modes, jarvisDesk: desk });
  return Object.assign(app, { desk });
}

test("a hub with no wall has no marks: the route is a 404 that says the wall is off", async () => {
  const app = await appWith({ ...noWall, LOCATION: "on", LOCATION_TOKEN: locationToken });
  const reply = await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: ask([{ kind: "pin", at: madeUpTown }]) });
  assert.equal(reply.statusCode, 404);
  assert.match(reply.json().error, /^The wall is switched off/);
  await app.close();
});

test("with the wall there and location off, public pins go up and a place of his is refused, not shown", async () => {
  const app = await appWith(marksOn);
  assert.equal((await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: ask([{ kind: "pin", at: madeUpTown }]) })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: ask([{ kind: "pin", at: { place: "Example Home" } }], { places: true }) })).statusCode, 404);
  await app.close();
});

test("built without the marks, every marks route is a 404 that says so, and the map's details are only the map", async () => {
  const app = await appWith(marksOn, undefined, false);
  for (const [method, url] of [["GET", "/wall/map/marks"], ["POST", "/wall/map/marks"], ["POST", "/wall/map/marks/clear"]] as const) {
    const reply = await app.inject({ method, url, headers: hubHeader, payload: method === "POST" ? { by: "claude" } : undefined });
    assert.equal(reply.statusCode, 404);
    assert.deepEqual(reply.json(), marksOff);
  }
  await app.inject({ method: "POST", url: "/wall/page", headers: hubHeader, payload: { page: "map", by: "words" } });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/map", cookies: { wall_token: wallToken } })).json().details, { kind: "map" });
  await app.close();
});

test("on, marks open the map page for their seconds, the reply carries counts and never a position, and only the wall's details carry the shapes", async () => {
  const app = await appWith({ ...marksOn, LOCATION: "on", LOCATION_TOKEN: locationToken });
  const body = ask([{ kind: "pin", at: { place: "Example Home" }, label: "Home" }, { kind: "route", via: [{ place: "Testing Office" }, madeUpTown], label: "Commute" }, { kind: "label", at: madeUpTown, text: "Made-up Town" }], { title: "Today", seconds: 90, places: true });
  const reply = await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: body });
  assert.equal(reply.statusCode, 200);
  assert.deepEqual(reply.json(), { open: "map", marks: 3, seconds: 90, by: "claude" });
  for (const digits of ownDigits) assert.ok(!reply.body.includes(digits), digits);
  const state = await app.inject({ method: "GET", url: "/wall/map/marks", headers: hubHeader });
  assert.deepEqual(Object.keys(state.json()).sort(), ["by", "leftSeconds", "marks", "showing", "title"]);
  for (const digits of ownDigits) assert.ok(!state.body.includes(digits), digits);
  const open = app.desk.view(Date.now()).page;
  assert.equal(open?.id, "map");
  assert.equal(open?.shownMs, 90_000);
  const details = (await app.inject({ method: "GET", url: "/wall/pages/map", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.kind, "map");
  assert.equal(details.marks.by, "claude");
  assert.equal(details.marks.title, "Today");
  assert.deepEqual(details.marks.shapes, [
    { kind: "pin", at: [-1.235, 54.123], label: "Home" },
    { kind: "line", path: [[-1.5, 54.2], [madeUpTown.lon, madeUpTown.lat]], label: "Commute" },
    { kind: "label", at: [madeUpTown.lon, madeUpTown.lat], label: "Made-up Town" },
  ]);
  assert.ok(!JSON.stringify(details).includes("54.123456"), "Phil's places reach the wall rounded");
  for (const [method, url] of [["GET", "/wall/map/marks"], ["POST", "/wall/map/marks"], ["POST", "/wall/map/marks/clear"]] as const) {
    assert.equal((await app.inject({ method, url, cookies: { wall_token: wallToken }, payload: method === "POST" ? body : undefined })).statusCode, 401, `the wall's token can't ${method} ${url}`);
  }
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/map/marks/clear", headers: hubHeader, payload: { by: "jarvis" } })).json(), { cleared: true });
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/map", cookies: { wall_token: wallToken } })).json().details.marks, null);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/map/marks/clear", headers: hubHeader, payload: { by: "jarvis", all: true } })).json(), clearWhy);
  await app.close();
});

test("a refused ask changes nothing on the wall, and Phil's places without location on are a 404 that says why", async () => {
  const app = await appWith(marksOn);
  const bad = await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: ask([{ kind: "pin", at: madeUpTown, extra: 1 }]) });
  assert.equal(bad.statusCode, 400);
  const noLocation = await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: ask([{ kind: "pin", at: { place: "Example Home" } }], { places: true }) });
  assert.equal(noLocation.statusCode, 404);
  assert.match(noLocation.json().error, /LOCATION/);
  assert.equal((await app.inject({ method: "GET", url: "/wall/map/marks", headers: hubHeader })).json().showing, false);
  assert.equal(app.desk.view(Date.now()).page, null);
  await app.close();
});

test("guest mode: Phil's places are refused, coordinates still go up, marks from before guest mode lose his places, and a private map refuses everything", async () => {
  const mode = { now: "normal" };
  const env = { ...marksOn, MODES: "on", LOCATION: "on", LOCATION_TOKEN: locationToken };
  const app = await appWith(env, mode);
  const mixed = ask([{ kind: "pin", at: { place: "Example Home" } }, { kind: "pin", at: madeUpTown }], { places: true, title: "Out and back" });
  assert.equal((await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: mixed })).statusCode, 200);
  mode.now = "guest";
  const details = (await app.inject({ method: "GET", url: "/wall/pages/map", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual(details.marks.shapes, [{ kind: "pin", at: [madeUpTown.lon, madeUpTown.lat] }]);
  assert.deepEqual([details.marks.held, details.marks.title], [1, null]);
  const refused = await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: mixed });
  assert.equal(refused.statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: ask([{ kind: "pin", at: madeUpTown }], { title: "A day out" }) })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/map", cookies: { wall_token: wallToken } })).json().details.marks.title, "A day out");
  await app.close();
  const shut = await appWith({ ...env, WALL_PRIVATE_PAGES: "map" }, { now: "guest" });
  const privateReply = await shut.inject({ method: "POST", url: "/wall/map/marks", headers: hubHeader, payload: ask([{ kind: "pin", at: madeUpTown }]) });
  assert.equal(privateReply.statusCode, 403);
  assert.deepEqual(privateReply.json(), marksPrivate);
  await shut.close();
});

test("its logs hold counts, ids and timings only: never a place's name, a label, the title or a position", async () => {
  const logs: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
  const features = { wall: true } as Features;
  await app.register(mapMarksRoutes, { prefix: "/wall/map/marks", features, marks: createMapMarks(), desk: createJarvisDesk(), own: async () => ownPlaces, hidden: () => false, guest: () => false });
  const body = ask([{ kind: "pin", at: { place: "Example Home" }, label: "Secret label" }, { kind: "area", around: madeUpTown, km: 3, label: "Another label" }], { title: "Private title", places: true });
  assert.equal((await app.inject({ method: "POST", url: "/wall/map/marks", payload: body })).statusCode, 200);
  await app.inject({ method: "POST", url: "/wall/map/marks", payload: ask([{ kind: "pin", at: { place: "Nowhere Known" } }], { places: true }) });
  await app.inject({ method: "POST", url: "/wall/map/marks", payload: ask([{ kind: "pin", at: madeUpTown, label: "<b>Bad label</b>" }]) });
  await app.inject({ method: "POST", url: "/wall/map/marks/clear", payload: { by: "claude" } });
  const text = logs.join("\n");
  for (const word of ["Example Home", "Secret label", "Another label", "Private title", "Nowhere Known", "Bad label", "52.6", "-2.1", "54.12", "-1.23"]) assert.ok(!text.includes(word), word);
  const shown = logs.map((line) => JSON.parse(line)).find((line) => line.mapMarks?.marks === 2);
  assert.deepEqual(Object.keys(shown.mapMarks).sort(), ["areas", "by", "given", "labels", "looked", "marks", "ms", "own", "pins", "routes", "seconds", "seq"]);
  assert.equal(shown.mapMarks.own, 1);
  await app.close();
});
