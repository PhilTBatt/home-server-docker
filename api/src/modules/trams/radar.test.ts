import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { openOnlyPages, wallPages } from "../wall/pages.js";
import { createTramsBody, tramsOfBody } from "./board.js";
import { buildTimetable, type Timetable } from "./gtfs.js";
import { metresBetween, type TramNetwork } from "./network.js";
import { createTramRadar, destinationKey, linesOf, liveDots, liveNote, noNetwork, positionAt, radarCredit, scheduledDots, timetableNote, trackOf, tramsOf, type RadarDot } from "./radar.js";
import { linesFrom, liveRow, radarFeed } from "./radar-fixtures.js";
import { readTramRadar } from "./radar-settings.js";
import type { TramSettings } from "./settings.js";
import type { TramTimetable } from "./timetable.js";

const built = new Date("2026-11-30T03:00:00.000Z");
const now = new Date("2026-12-01T08:03:00Z");

async function sample(): Promise<Timetable> {
  return buildTimetable(linesFrom(radarFeed), { out: null, home: null }, built, true);
}

function networkOf(timetable: Timetable): TramNetwork {
  assert.ok(timetable.network !== undefined);
  return timetable.network;
}

function stationNamed(network: TramNetwork, name: string): number {
  return network.stations.findIndex((one) => one.name === name);
}

const liveBody = {
  value: [
    liveRow({ Dest0: "Dell End", Wait0: "1", Dest1: "See Tram Front", Wait1: "4" }),
    liveRow({ Id: 2, StationLocation: "A name TfGM spells differently", AtcoCode: "ST-D", Dest0: "Dell End", Status0: "Due", Wait0: "3", Dest1: "Dell End", Wait1: "6" }),
    liveRow({ Id: 3, StationLocation: "Birch Lane", Dest0: "Alder Cross via Somewhere", Wait0: "2" }),
    liveRow({ Id: 4, StationLocation: "Nowhere Made-up", Dest0: "Dell End", Wait0: "4" }),
    liveRow({ Id: 5, StationLocation: "Alder Cross", Dest0: "Dell End", Wait0: "5", LastUpdated: "2026-12-01T07:40:00Z" }),
    liveRow({ Id: 6, StationLocation: "Alder Cross", Dest0: "Dell End", Wait0: "5" }),
  ],
};

test("scheduled dots are every tram TfGM's timetable says is between its first and last stop now, from today's services and last night's after midnight, only on days they run", async () => {
  const timetable = await sample();
  const network = networkOf(timetable);
  const dots = scheduledDots(timetable, network, now);
  assert.deepEqual(dots.map((dot) => [network.patterns[dot.pattern].to, dot.t, dot.end]).sort(), [["Alder Cross", 2, 4], ["Dell End", 3, 5], ["Elm Quay", 3, 5]]);
  const late = scheduledDots(timetable, network, new Date("2026-12-02T00:01:00Z"));
  assert.deepEqual(late.map((dot) => [network.patterns[dot.pattern].to, dot.t]), [["Dell End", 3]], "the 23:58 from the service day before");
  assert.deepEqual(scheduledDots(timetable, network, new Date("2026-12-06T00:01:00Z")), [], "its service doesn't run on Saturdays");
  assert.deepEqual(scheduledDots(timetable, network, new Date("2027-02-01T08:03:00Z")), [], "past the services' end date");
});

test("live dots are worked out from waits: a tram due at a stop in W minutes is W minutes of the timetable's running before it, on the line heading to its destination", async () => {
  const network = networkOf(await sample());
  const { dots, facts, updated } = liveDots(liveBody, network, now);
  const placed = dots.map((dot) => [network.patterns[dot.pattern].to, Math.round(dot.t * 10) / 10, dot.wait]);
  assert.deepEqual(placed, [["Dell End", 3.3, 1], ["Alder Cross", 2, 2], ["Dell End", 0.3, 6]]);
  assert.equal(updated, "2026-12-01T08:03:00.000Z");
  assert.deepEqual(facts, { rows: 6, predictions: 4, unplaced: 2, stale: 1 });
});

test("the same tram seen at successive stops is one dot, placed from the nearest stop ahead; two trams to the same end a few minutes apart stay two", async () => {
  const network = networkOf(await sample());
  const cedar = liveRow({ Dest0: "Dell End", Wait0: "1" });
  const dell = liveRow({ Id: 2, StationLocation: "Dell End", Dest0: "Dell End", Wait0: "3" });
  const once = liveDots({ value: [dell, cedar] }, network, now).dots;
  assert.equal(once.length, 1);
  assert.equal(once[0].wait, 1, "the stop with the shortest wait wins");
  const apart = liveDots({ value: [cedar, liveRow({ Id: 2, StationLocation: "Dell End", Dest0: "Dell End", Wait0: "6" })] }, network, now).dots;
  assert.equal(apart.length, 2);
  const otherWay = liveDots({ value: [cedar, liveRow({ Id: 3, StationLocation: "Cedar Hill", Dest0: "Alder Cross", Wait0: "1" })] }, network, now).dots;
  assert.equal(otherWay.length, 2, "a different destination is a different tram");
});

test("waits count from TfGM's last update, a stop's arrived or departing tram is at the stop, a stop TfGM hasn't updated for 10 minutes is left out, and a tram yet to leave its first stop isn't placed", async () => {
  const network = networkOf(await sample());
  const older = liveDots({ value: [liveRow({ Dest0: "Dell End", Wait0: "3", LastUpdated: "2026-12-01T08:01:00Z" })] }, network, now).dots;
  assert.equal(Math.round((older[0].wait ?? 0) * 10) / 10, 1);
  const here = liveDots({ value: [liveRow({ Dest0: "Dell End", Status0: "Arrived", Wait0: "2" })] }, network, now).dots;
  assert.equal(here[0].wait, 0);
  assert.equal(here[0].t, 4.3);
  assert.equal(liveDots({ value: [liveRow({ Dest0: "Dell End", Wait0: "1", LastUpdated: "2026-12-01T07:52:59Z" })] }, network, now).dots.length, 0);
  const first = liveDots({ value: [liveRow({ StationLocation: "Alder Cross", Dest0: "Dell End", Wait0: "2" }), liveRow({ StationLocation: "Alder Cross", Dest0: "Dell End", Status0: "Departing", Wait0: "0" })] }, network, now);
  assert.deepEqual(first.dots.map((dot) => dot.t), [0]);
  assert.throws(() => liveDots({ nope: [] }, network, now), { message: "TfGM's reply wasn't a list of stops" });
});

test("destinations match without \" via …\", TfGM's own suffix or case", () => {
  assert.equal(destinationKey("Alder Cross via Somewhere"), "alder cross");
  assert.equal(destinationKey("ALDER CROSS (Made-up Metrolink)"), "alder cross");
});

test("a dot sits on the drawn line between its stops, and its track runs ahead along it with seconds from now, ending at the next stop for a live dot", async () => {
  const network = networkOf(await sample());
  const east = network.patterns[0];
  const birch = network.stations[stationNamed(network, "Birch Lane")].at;
  const cedar = network.stations[stationNamed(network, "Cedar Hill")].at;
  assert.ok(metresBetween(positionAt(east, 2), birch) < 30);
  assert.ok(metresBetween(positionAt(east, 4.3), cedar) < 30);
  const middle = positionAt(east, 3.15);
  assert.ok(middle[0] > birch[0] && middle[0] < cedar[0]);
  const track = trackOf(east, 3.3, 4.3);
  assert.equal(track[0][2], 0);
  assert.equal(track[track.length - 1][2], 60);
  assert.ok(metresBetween([track[track.length - 1][0], track[track.length - 1][1]], cedar) < 30);
  assert.ok(track.every((point, index) => index === 0 || point[2] >= track[index - 1][2]));
  assert.ok(track.length <= 40);
  assert.deepEqual(trackOf(east, 6.3, 7).length, 1, "at the end of the line it stays put");
});

test("the trams list says each tram's destination, the stop it last passed, the next stop and the minutes to it, rounded to about 10 m", async () => {
  const network = networkOf(await sample());
  const dots: RadarDot[] = [{ pattern: 0, t: 3.3, end: 4.3, wait: 1 }, { pattern: 1, t: 2, end: 4, wait: null }];
  assert.deepEqual(tramsOf(network, dots).map(({ at: _at, ...rest }) => rest), [
    { to: "Alder Cross", from: "Cedar Hill", next: "Birch Lane", inMinutes: 2 },
    { to: "Dell End", from: "Birch Lane", next: "Cedar Hill", inMinutes: 1 },
  ]);
  const at = tramsOf(network, dots)[0].at;
  assert.deepEqual(at, at.map((one) => Math.round(one * 1e4) / 1e4));
});

test("the wall's lines are each stretch between two stations once, whichever way trams run along it", async () => {
  const network = networkOf(await sample());
  const { lines, key } = linesOf(network);
  assert.equal(lines.length, 4);
  assert.ok(lines.every((line) => line.length >= 2));
  assert.equal(linesOf(network).key, key);
});

test("the radar reads the timetable's network, works out dots from TfGM's shared read with TRAM_RADAR=live, says it's estimated, and falls back to the timetable when TfGM fails", async () => {
  const timetable = await sample();
  const logs: Record<string, number | string>[] = [];
  let failing = false;
  const radar = createTramRadar({ from: "live", timetable: async () => timetable, body: async () => (failing ? Promise.reject(new Error("TfGM replied 500")) : liveBody), log: (facts) => logs.push(facts), clock: () => 0 });
  const view = await radar.view(now);
  assert.equal(view.estimated, true);
  assert.equal(view.from, "live");
  assert.equal(view.fellBack, false);
  assert.equal(view.count, 3);
  assert.equal(view.note, liveNote);
  assert.equal(view.credit, radarCredit);
  assert.equal(view.stations, 5);
  assert.equal(view.lines, 4);
  assert.equal(view.shaped, true);
  assert.equal(view.updated, "2026-12-01T08:03:00.000Z");
  assert.equal(view.built, built.toISOString());
  failing = true;
  const fell = await radar.view(now);
  assert.equal(fell.from, "timetable");
  assert.equal(fell.fellBack, true);
  assert.equal(fell.note, timetableNote);
  assert.equal(fell.count, 3);
  assert.deepEqual(logs[0], { step: "radar", from: "live", fellBack: 0, rows: 6, predictions: 4, trams: 3, unplaced: 2, stale: 1, ms: 0 });
  assert.ok(logs.every((one) => Object.entries(one).every(([key, value]) => typeof value === "number" || (key === "step" && value === "radar") || (key === "from" && (value === "live" || value === "timetable")))), "logs hold numbers and fixed words only");
});

test("the wall's page has the dots' tracks, the lines once with a key that changes only when the network does, and the same words; compare gives both ways side by side", async () => {
  const timetable = await sample();
  const radar = createTramRadar({ from: "live", timetable: async () => timetable, body: async () => liveBody });
  const page = await radar.page(now);
  assert.equal(page.kind, "trams");
  assert.equal(page.estimated, true);
  assert.equal(page.trams.length, 3);
  assert.ok(page.trams.every((tram) => tram.track.length >= 1 && tram.track[0][2] === 0));
  assert.equal(page.lines.length, 4);
  assert.equal(page.linesKey, linesOf(networkOf(timetable)).key);
  assert.deepEqual(Object.keys(page).sort(), ["at", "count", "credit", "estimated", "fellBack", "from", "kind", "lines", "linesKey", "note", "trams", "updated"]);
  const both = await radar.compare(now);
  assert.equal(both.live.from, "live");
  assert.equal(both.timetable.from, "timetable");
  assert.equal(both.timetable.count, 3);
});

test("with TRAM_RADAR=timetable TfGM's live feed is never asked, and before the network is kept the radar says when it will be", async () => {
  const timetable = await sample();
  let asked = 0;
  const radar = createTramRadar({ from: "timetable", timetable: async () => timetable, body: async () => (asked++, liveBody) });
  assert.equal((await radar.view(now)).from, "timetable");
  await radar.page(now);
  assert.equal(asked, 0);
  const { network: _network, ...bare } = timetable;
  await assert.rejects(createTramRadar({ from: "timetable", timetable: async () => bare }).view(now), { message: noNetwork });
});

test("one read of TfGM is shared: the trams on the journey and the radar asked together within a minute ask TfGM once", async () => {
  const timetable = await sample();
  let asked = 0;
  const fetcher = (async () => {
    asked++;
    return Response.json(liveBody);
  }) as unknown as typeof fetch;
  const settings: TramSettings = { key: "test-tram-key", url: "https://api.tfgm.com/odata/Metrolinks", header: "Ocp-Apim-Subscription-Key", out: { from: "Cedar Hill", to: "Dell End", towards: ["Dell End"] }, home: { from: "Dell End", to: "Cedar Hill", towards: ["Alder Cross"] }, change: 8 };
  let clock = 0;
  const body = createTramsBody(settings, fetcher, 60_000, () => clock);
  const trams = tramsOfBody(body, settings, () => now);
  const radar = createTramRadar({ from: "live", timetable: async () => timetable, body });
  await Promise.all([trams(), radar.view(now), radar.page(now)]);
  clock = 30_000;
  await radar.view(now);
  assert.equal(asked, 1);
  clock = 61_000;
  await radar.view(now);
  assert.equal(asked, 2);
});

const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const wallToken = "test-wall-token-0123456789abcdef0123";
const hub = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const base: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off", ...Object.fromEntries(offs.map((name) => [name, "off"])) };
const live = { TRAMS: "on", TFGM_KEY: "test-tram-key-0123456789", TRAMS_FROM: "Cedar Hill", TRAMS_TO: "Dell End" };

test("TRAM_RADAR is off unless set, takes off, timetable or live, needs TRAM_TIMETABLE on, and live needs TRAMS on too", () => {
  assert.deepEqual(readTramRadar({}, null, null), { settings: null, notAllowed: [] });
  assert.deepEqual(readTramRadar({ TRAM_RADAR: "off" }, null, null), { settings: null, notAllowed: [] });
  assert.deepEqual(readTramRadar({ TRAM_RADAR: "yes" }, null, null).notAllowed, ["TRAM_RADAR (off, timetable or live)"]);
  assert.match(readTramRadar({ TRAM_RADAR: "timetable" }, null, null).notAllowed.join(), /needs TRAM_TIMETABLE=on/);
  assert.match(readTramRadar({ TRAM_RADAR: "live", TRAM_TIMETABLE: "on" }, null, { url: "https://odata.tfgm.com/x.zip", change: 8, out: null, home: null }).notAllowed.join(), /live needs TRAMS=on/);
  assert.equal(readConfig(base).tramRadar, undefined);
  assert.throws(() => readConfig({ ...base, TRAM_RADAR: "timetable" }), /TRAM_RADAR \(timetable needs TRAM_TIMETABLE=on/);
  assert.throws(() => readConfig({ ...base, TRAM_TIMETABLE: "on", TRAM_RADAR: "live" }), /TRAM_RADAR \(live needs TRAMS=on/);
  const on = readConfig({ ...base, TRAM_TIMETABLE: "on", TRAM_RADAR: "timetable" });
  assert.deepEqual(on.tramRadar, { from: "timetable" });
  assert.equal(on.tramTimetable?.network, true);
  assert.equal("network" in (readConfig({ ...base, TRAM_TIMETABLE: "on" }).tramTimetable ?? {}), false, "with the radar off the timetable's settings are as before");
  assert.deepEqual(readConfig({ ...base, ...live, TRAM_TIMETABLE: "on", TRAM_RADAR: "live" }).tramRadar, { from: "live" });
});

function fakeTimetable(timetable: Timetable): TramTimetable {
  return { refresh: async () => false, view: async () => Promise.reject(new Error("unused")), stops: async () => timetable.stops, timetable: async () => timetable };
}

test("with TRAM_RADAR off GET /trams/radar is a 404 and the trams page isn't listed; on, the route answers with the estimate and compare only with live", async () => {
  const timetable = await sample();
  const off = await buildApp({ logger: false, config: readConfig({ ...base, TRAM_TIMETABLE: "on" }), tramTimetable: fakeTimetable(timetable) });
  const closed = await off.inject({ method: "GET", url: "/trams/radar", headers: hub });
  assert.equal(closed.statusCode, 404);
  assert.match(closed.json().error, /TRAM_RADAR/);
  assert.equal((await off.inject({ method: "GET", url: "/trams/radar", headers: hub })).json().error, "The tram radar is switched off: set TRAM_RADAR to timetable or live in api/.env");
  const on = await buildApp({ logger: false, config: readConfig({ ...base, TRAM_TIMETABLE: "on", TRAM_RADAR: "timetable" }), tramTimetable: fakeTimetable(timetable) });
  const read = await on.inject({ method: "GET", url: "/trams/radar", headers: hub });
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers["cache-control"], "no-store");
  assert.equal(read.json().estimated, true);
  assert.equal(read.json().from, "timetable");
  assert.equal((await on.inject({ method: "GET", url: "/trams/radar", cookies: { wall_token: wallToken } })).statusCode, 401, "the wall's token can't read it outside its page");
  assert.equal((await on.inject({ method: "GET", url: "/trams/radar/compare", headers: hub })).statusCode, 404);
  const empty = await buildApp({ logger: false, config: readConfig({ ...base, TRAM_TIMETABLE: "on", TRAM_RADAR: "timetable" }), tramTimetable: fakeTimetable({ ...timetable, network: undefined }) });
  const waiting = await empty.inject({ method: "GET", url: "/trams/radar", headers: hub });
  assert.equal(waiting.statusCode, 502);
  assert.equal(waiting.json().error, `Couldn't work out where the trams are: ${noNetwork}`);
  const withLive = await buildApp({ logger: false, config: readConfig({ ...base, ...live, TRAM_TIMETABLE: "on", TRAM_RADAR: "live" }), tramTimetable: fakeTimetable(timetable), tramsBody: async () => liveBody });
  const compared = await withLive.inject({ method: "GET", url: "/trams/radar/compare", headers: hub });
  assert.equal(compared.statusCode, 200);
  assert.deepEqual(Object.keys(compared.json()).sort(), ["live", "timetable"]);
});

test("the trams page is listed and opens only with TRAM_RADAR and WALL_MAP on, and its details come only while it's open", async () => {
  assert.deepEqual(wallPages.find((page) => page.id === "trams"), { id: "trams", title: "Trams on the map", say: ["show me the trams", "show me the trams on the map", "show me the tram radar", "show me where the trams are"] });
  assert.ok(openOnlyPages.includes("trams"));
  const timetable = await sample();
  const noMap = await buildApp({ logger: false, config: readConfig({ ...base, WALL_PREACT: "on", TRAM_TIMETABLE: "on", TRAM_RADAR: "timetable" }), tramTimetable: fakeTimetable(timetable) });
  assert.ok(!(await noMap.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "trams"));
  assert.equal((await noMap.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "trams", by: "words" } })).statusCode, 404);
  const noRadar = await buildApp({ logger: false, config: readConfig({ ...base, WALL_PREACT: "on", WALL_MAP: "on", TRAM_TIMETABLE: "on" }), tramTimetable: fakeTimetable(timetable) });
  assert.ok(!(await noRadar.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "trams"));
  const on = await buildApp({ logger: false, config: readConfig({ ...base, WALL_PREACT: "on", WALL_MAP: "on", TRAM_TIMETABLE: "on", TRAM_RADAR: "timetable" }), tramTimetable: fakeTimetable(timetable) });
  assert.ok((await on.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string; title: string }) => page.id === "trams" && page.title === "Trams on the map"));
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/trams", cookies: { wall_token: wallToken } })).statusCode, 404, "nothing while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "trams", by: "jarvis" } })).statusCode, 200);
  const details = (await on.inject({ method: "GET", url: "/wall/pages/trams", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.kind, "trams");
  assert.equal(details.estimated, true);
  assert.equal(details.lines.length, 4);
});

test("two trams heading for the same end on different branches stay two, even when they're the same minutes from the end", () => {
  const network: TramNetwork = {
    shapes: false,
    codes: {},
    stations: [{ name: "North Fork", at: [3, 55.05] }, { name: "South Fork", at: [3, 54.95] }, { name: "Join", at: [3.05, 55] }, { name: "Hub End", at: [3.1, 55] }],
    patterns: [
      { to: "Hub End", stops: [0, 2, 3], minutes: [0, 5, 8], path: [[3, 55.05], [3.05, 55], [3.1, 55]], at: [0, 1, 2], shaped: false, trips: [["ALL", 480]] },
      { to: "Hub End", stops: [1, 2, 3], minutes: [0, 5, 8], path: [[3, 54.95], [3.05, 55], [3.1, 55]], at: [0, 1, 2], shaped: false, trips: [["ALL", 480]] },
    ],
  };
  const rows = { value: [liveRow({ Id: 2, StationLocation: "North Fork", Dest0: "Hub End", Status0: "Departing", Wait0: "0" }), liveRow({ Id: 3, StationLocation: "South Fork", Dest0: "Hub End", Status0: "Departing", Wait0: "0" })] };
  const { dots } = liveDots(rows, network, now);
  assert.deepEqual(dots.map((dot) => [dot.pattern, dot.t]).sort(), [[0, 0], [1, 0]], "both are 8 minutes from the end, but the forks are 11 km apart");
});

test("in the app the trams on the journey and the radar share one TfGM read", async () => {
  const timetable = await sample();
  const { mock } = await import("node:test");
  let asked = 0;
  const fetchMock = mock.method(globalThis, "fetch", async (url: string | URL | Request) => {
    if (String(url).includes("tfgm")) asked++;
    return Response.json(liveBody);
  });
  try {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...live, TRAM_TIMETABLE: "on", TRAM_RADAR: "live" }), tramTimetable: fakeTimetable(timetable) });
    assert.equal((await app.inject({ method: "GET", url: "/trams", headers: hub })).statusCode, 200);
    assert.equal((await app.inject({ method: "GET", url: "/trams/radar", headers: hub })).statusCode, 200);
    assert.equal((await app.inject({ method: "GET", url: "/trams/radar", headers: hub })).json().from, "live");
    assert.equal(asked, 1);
  } finally {
    fetchMock.mock.restore();
  }
});

test("a wait longer than the run from a pattern's start picks another pattern through the stop where the tram fits, however busy the first", () => {
  const network: TramNetwork = {
    shapes: false,
    codes: {},
    stations: [{ name: "Start Here", at: [3, 55] }, { name: "Far Back", at: [2.95, 55] }, { name: "Next One", at: [3.05, 55] }, { name: "Hub End", at: [3.1, 55] }],
    patterns: [
      { to: "Hub End", stops: [0, 2, 3], minutes: [0, 3, 6], path: [[3, 55], [3.05, 55], [3.1, 55]], at: [0, 1, 2], shaped: false, trips: [["ALL", 480], ["ALL", 490]] },
      { to: "Hub End", stops: [1, 0, 2, 3], minutes: [0, 4, 7, 10], path: [[2.95, 55], [3, 55], [3.05, 55], [3.1, 55]], at: [0, 1, 2, 3], shaped: false, trips: [["ALL", 500]] },
    ],
  };
  const { dots, facts } = liveDots({ value: [liveRow({ StationLocation: "Start Here", Dest0: "Hub End", Wait0: "2" })] }, network, now);
  assert.deepEqual(dots.map((dot) => [dot.pattern, dot.t]), [[1, 2]]);
  assert.equal(facts.unplaced, 0);
  const waiting = liveDots({ value: [liveRow({ StationLocation: "Far Back", Dest0: "Hub End", Wait0: "2" })] }, network, now);
  assert.deepEqual([waiting.dots.length, waiting.facts.unplaced], [0, 1], "a tram yet to leave its first stop isn't placed");
});
