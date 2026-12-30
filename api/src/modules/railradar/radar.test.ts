import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createRttClient, type RttClient } from "../rtt/client.js";
import { londonLocalMs } from "../rtt/clock.js";
import { createBudget } from "../rtt/limits.js";
import type { RttCall, RttLineUpService, RttTimes } from "../rtt/shapes-from-spec.js";
import { createRttStandIn } from "../rtt/stand-in.js";
import { standInRadarCodes } from "../railstations/stand-in.js";
import type { StationPlaces } from "../railstations/stations.js";
import { connectionList } from "../connections/list.js";
import { dwellMs, legOk, pairsOf, trainsFrom, whereAt, type RadarTrain } from "./estimate.js";
import { createRailRadar, heldWords, lookAheadMs, lookBackMs, noPlacesWords, radarCodes, reserve } from "./radar.js";
import { radarOff, railRadarRoutes, stationsOff } from "./routes.js";
import { readRail, readsAnHour } from "./settings.js";
import { radarNote, radarPage, radarSummary } from "./view.js";

const day = "2026-03-10";
const at = (minutes: number) => londonLocalMs(day, minutes);
const standInRtt = { standIn: true, token: "", tokenKind: "access" as const };
const realRtt = { standIn: false, token: "made-up-rtt-token-0123456789", tokenKind: "access" as const };
const settings = { box: { west: -3, south: 52, east: -2.5, north: 52.3 }, stations: ["TQA", "TQB", "TQC", "TQD"], everyMinutes: 10 };

function times(ms: number | null, extra: Partial<RttTimes> = {}): RttTimes {
  return { booked: ms, actual: null, forecast: null, estimate: null, noReport: false, late: null, cancelled: false, ...extra };
}

function service(identity: string, arrive: number | null, depart: number | null, extra: Partial<RttCall> = {}, late: number | null = null): RttLineUpService {
  const here: RttCall = { place: { name: "here", code: null }, arrival: arrive === null ? null : times(arrive, { late }), departure: depart === null ? null : times(depart, { late }), pass: null, display: "CALL", booked: null, now: null, status: null, platform: { planned: null, forecast: null, actual: null }, requestStop: false, vehicles: null, ...extra };
  return { train: { identity, date: day, headcode: "1Z99", operatorCode: null, operator: null, mode: null, passenger: true }, here, origin: [], destination: [{ name: "Made-up End", code: null }] };
}

function standInClient(now: () => number): RttClient {
  return createRttClient(standInRtt, { fetcher: createRttStandIn(now), now });
}

test("RAIL_RADAR is off unless set, needs the train explorer, the box, 1 to 6 station codes, and keeps to 36 reads an hour", () => {
  assert.deepEqual(readRail({}, null), { stations: null, radar: null, missing: [], notAllowed: [], unread: [] });
  const env = { RAIL_RADAR: "on", RAIL_RADAR_BOX: "-3.00,52.00,-2.50,52.30", RAIL_RADAR_STATIONS: "TQA,TQB,TQC,TQD" };
  assert.deepEqual(readRail(env, realRtt).radar, settings);
  assert.deepEqual([readRail(env, standInRtt).radar, readRail(env, standInRtt).stations], [settings, null], "the stand-in needs no station places");
  assert.deepEqual(readRail(env, realRtt).stations, { box: settings.box }, "the box brings the station places with it");
  assert.match(readRail({ ...env, RAIL_RADAR_BOX: "planted" }, realRtt).notAllowed.join(), /^RAIL_RADAR_BOX \(the area as west/, "the radar is still a switch, so a bad box is refused while it's on");
  assert.deepEqual(readRail({ RAIL_RADAR_BOX: "planted" }, realRtt), { stations: null, radar: null, missing: [], notAllowed: [], unread: ["RAIL_RADAR_BOX"] }, "and only named while it's off");
  assert.deepEqual(readRail(env, null).notAllowed, ["RAIL_RADAR (on needs TRAIN_EXPLORER=on too, since it reads Realtime Trains through the train explorer)"]);
  assert.deepEqual(readRail({ RAIL_RADAR: "on" }, standInRtt).missing, ["RAIL_RADAR_BOX (the area the rail radar shows)", "RAIL_RADAR_STATIONS (up to 6 stations' three-letter codes whose trains the radar follows)"]);
  for (const codes of ["tqa", "TQA,TQA", "TQA,TQB,TQC,TQD,TQE,TQF,TQG", "TQAB", ""]) if (codes !== "") assert.equal(readRail({ ...env, RAIL_RADAR_STATIONS: codes }, realRtt).radar, null, codes);
  assert.equal(readRail({ ...env, RAIL_RADAR_EVERY_MINUTES: "15" }, realRtt).radar?.everyMinutes, 15);
  for (const every of ["4", "31", "x", "10.5"]) assert.match(readRail({ ...env, RAIL_RADAR_EVERY_MINUTES: every }, realRtt).notAllowed.join(), /RAIL_RADAR_EVERY_MINUTES/, every);
  assert.equal(readsAnHour(6, 10), 36);
  assert.deepEqual(readRail({ ...env, RAIL_RADAR_STATIONS: "TQA,TQB,TQC,TQD,TQE,TQF", RAIL_RADAR_EVERY_MINUTES: "9" }, realRtt).notAllowed, ["RAIL_RADAR_STATIONS (6 stations every 9 minutes is 40 reads an hour; keep it to 36, under half the hub's 80, with fewer stations or a longer RAIL_RADAR_EVERY_MINUTES)"]);
  assert.equal(readRail({ ...env, RAIL_RADAR: "yes" }, realRtt).notAllowed[0], "RAIL_RADAR (off or on)");
});

test("a train is followed from the stations it calls at: its best time at each (actual, then forecast, then estimate, then booked), passes and cancelled calls left out", () => {
  const trains = trainsFrom([
    { code: "TQA", services: [service("A1", at(600), at(601)), service("P1", null, null, { display: "PASS", pass: times(at(605)) }), service("C1", at(600), at(601), { display: "CANCELLED" }), service("X1", null, at(640), { departure: times(at(640), { cancelled: true }) })] },
    { code: "TQB", services: [service("A1", at(612), at(613), { arrival: times(at(612), { forecast: at(614), late: 2 }) }), service("B1", null, at(615))] },
  ]);
  assert.deepEqual(trains.map((one) => one.key), [`A1|${day}`, `B1|${day}`]);
  assert.deepEqual(trains[0].visits, [{ code: "TQA", arrive: at(600), depart: at(601) }, { code: "TQB", arrive: at(614), depart: at(614) }]);
  assert.equal(trains[0].late, 2);
});

test("the dot is at a station while it's there, moves in a straight line between two by its times, and isn't shown before, after, or across a leg over 45 minutes", () => {
  const train: RadarTrain = { key: "k", headcode: null, destination: "", late: null, visits: [{ code: "TQA", arrive: at(600), depart: at(601) }, { code: "TQB", arrive: at(611), depart: at(612) }, { code: "TQC", arrive: at(700), depart: null }] };
  assert.equal(whereAt(train, at(599)), null);
  assert.deepEqual(whereAt(train, at(600) + 30_000), { kind: "at", code: "TQA" });
  assert.deepEqual(whereAt(train, at(606)), { kind: "between", from: "TQA", to: "TQB", fraction: 0.5 });
  assert.equal(whereAt(train, at(650)), null, "TQB to TQC is 48 minutes: not drawn");
  assert.deepEqual(whereAt(train, at(700) + dwellMs), { kind: "at", code: "TQC" });
  assert.equal(whereAt(train, at(700) + dwellMs + 1), null);
  const starts: RadarTrain = { key: "s", headcode: null, destination: "", late: null, visits: [{ code: "TQA", arrive: null, depart: at(600) }] };
  assert.deepEqual(whereAt(starts, at(600) - dwellMs), { kind: "at", code: "TQA" });
  assert.equal(whereAt(starts, at(600) - dwellMs - 1), null);
  assert.equal(legOk(train.visits[0], train.visits[1]), true);
  assert.deepEqual(pairsOf([train]), [["TQA", "TQB"]]);
});

test("the stand-in's radar asks one line-up per station, only when read, at most once per RAIL_RADAR_EVERY_MINUTES, sharing one read, and draws made-up trains between made-up places", async () => {
  let now = at(8 * 60 + 5);
  const asked: string[] = [];
  const stand = createRttStandIn(() => now);
  const client = createRttClient(standInRtt, { fetcher: async (input, init) => {
    asked.push(new URL(String(input)).searchParams.get("code") ?? "");
    return stand(input, init);
  }, now: () => now });
  const logs: Record<string, unknown>[] = [];
  const radar = createRailRadar(client, settings, { now: () => now, log: (facts) => logs.push(facts) });
  assert.deepEqual(radarCodes(settings, true), standInRadarCodes.slice(0, 4));
  assert.deepEqual(asked, [], "nothing is asked until something reads it");
  const [first, second] = await Promise.all([radar.read(), radar.read()]);
  assert.deepEqual(asked, ["XBJ", "XEB", "XCP", "XDR"]);
  assert.equal(first.state, "ok");
  assert.equal(second.trains.length, first.trains.length);
  assert.ok(first.trains.length > 4, `${first.trains.length} trains`);
  now += 9 * 60_000;
  await radar.read();
  assert.equal(asked.length, 4, "not again within 10 minutes");
  now += 60_000;
  await radar.read();
  assert.equal(asked.length, 8);
  assert.deepEqual(Object.keys(logs[0]).sort(), ["asked", "failed", "held", "ms", "standIn", "waitedMinute"]);
  const summary = radarSummary(await radar.read(), radar.credit, 10);
  assert.ok(summary.trains.moving + summary.trains.atStations > 0);
  assert.ok(summary.list.every((one) => /^(at|between) /.test(one.where)));
  assert.ok(!/"(lon|lat|box)"|55\.|54\./.test(JSON.stringify(summary)), "the summary gives no positions");
  assert.match(summary.credit, /Made-up station places/);
  const page = radarPage(await radar.read(), radar.credit);
  assert.equal(page.kind, "railradar");
  assert.equal(page.stations.filter((one) => one.radar).length, 4);
  assert.equal(page.stations.length, 8);
  assert.ok(page.trains.every((train) => train.v.every(([i]) => i >= 0 && i < page.stations.length)));
  assert.ok(page.pairs.length > 0);
  assert.equal(page.note, radarNote);
  assert.match(page.note, /estimated/);
  assert.match(page.note, /not GPS/);
});

test("a station that can't be read keeps saying so between its tries, not only on the read that failed", async () => {
  let now = at(8 * 60);
  const client = { ...standInClient(() => now), lineUp: async () => Promise.reject(new Error("down")) } as unknown as RttClient;
  const radar = createRailRadar(client, settings, { now: () => now });
  const first = await radar.read();
  now += 30_000;
  const next = await radar.read();
  assert.deepEqual([next.state, next.why], [first.state, first.why]);
  assert.notEqual(first.why, null);
});

test("each line-up asked covers from 40 minutes back to the next ask and 40 minutes on", async () => {
  const now = at(9 * 60);
  const windows: [string, string][] = [];
  const stand = createRttStandIn(() => now);
  const client = createRttClient(standInRtt, { fetcher: async (input, init) => {
    const query = new URL(String(input)).searchParams;
    windows.push([query.get("timeFrom") ?? "", query.get("timeTo") ?? ""]);
    return stand(input, init);
  }, now: () => now });
  await createRailRadar(client, { ...settings, stations: ["TQA"] }, { now: () => now }).read();
  assert.equal(lookBackMs + lookAheadMs, 80 * 60_000);
  assert.deepEqual(windows, [["2026-03-10T08:20:00", "2026-03-10T09:50:00"]]);
});

test("when the hub's share of reads runs low it stops asking, keeps the last known trains and says so; a minute short only waits", async () => {
  let now = at(8 * 60);
  const budget = createBudget(() => now, { minute: 100, hour: 30, day: 800 });
  const client = createRttClient(standInRtt, { fetcher: createRttStandIn(() => now), now: () => now, budget });
  const radar = createRailRadar(client, settings, { now: () => now });
  const first = await radar.read();
  assert.equal(first.state, "ok");
  const known = first.trains.length;
  for (let i = 0; i < 30 - 4 - reserve.hour + 1; i += 1) budget.take();
  now += 11 * 60_000;
  const held = await radar.read();
  assert.equal(held.state, "held");
  assert.equal(held.why, heldWords);
  assert.ok(held.trains.length > 0 && held.trains.length <= known, "the last known trains are kept");
  assert.equal(held.askedAt, first.askedAt, "and how old they are");
  const tight = createBudget(() => now, { minute: 4, hour: 80, day: 800 });
  const slow = createRailRadar(createRttClient(standInRtt, { fetcher: createRttStandIn(() => now), now: () => now, budget: tight }), settings, { now: () => now });
  const part = await slow.read();
  assert.equal(part.state, "ok", "a short minute isn't held");
  assert.equal(4 - tight.view().left.minute, 4 - reserve.minute);
});

test("without station places yet it waits and asks nothing; a station outside the box is left out and never asked", async () => {
  const asked: string[] = [];
  const client = createRttClient(realRtt, { fetcher: async (input) => {
    asked.push(String(input));
    return new Response(null, { status: 204 });
  } });
  const none = await createRailRadar(client, settings, { places: async () => null }).read();
  assert.deepEqual([none.state, none.why, asked.length], ["waiting", noPlacesWords, 0]);
  const places: StationPlaces = { source: "naptan", box: settings.box, built: "2026-03-10T00:00:00.000Z", credit: "c", positionOf: (code) => (code === "TQA" ? { code, name: "Testford", lon: -2.8, lat: 52.1 } : null), all: () => [{ code: "TQA", name: "Testford", lon: -2.8, lat: 52.1 }, { code: "TQZ", name: "Other", lon: -2.7, lat: 52.2 }] };
  const one = await createRailRadar(client, settings, { places: async () => places }).read();
  assert.deepEqual(one.unplaced, ["TQB", "TQC", "TQD"]);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /code=TQA/);
  const page = radarPage(one, "credit");
  assert.deepEqual(page.stations.map((s) => [s.code, s.radar]), [["TQA", true], ["TQZ", false]]);
  assert.match(page.credit, /Open Government Licence v3\.0/);
});

test("the routes are 404s that say so while off, and give the summary and the station list (no positions) while on", async () => {
  const app = Fastify();
  await app.register(railRadarRoutes, {});
  assert.deepEqual([(await app.inject("/rail-radar")).statusCode, (await app.inject("/rail-radar")).json()], [404, radarOff]);
  assert.deepEqual((await app.inject("/rail-stations")).json(), stationsOff);
  const now = at(8 * 60);
  const on = Fastify();
  await on.register(railRadarRoutes, { radar: createRailRadar(standInClient(() => now), settings, { now: () => now }), stations: { refresh: async () => false, places: async () => null, view: async () => { throw new Error("The station places haven't been downloaded yet"); } } });
  const got = await on.inject("/rail-radar");
  assert.equal(got.statusCode, 200);
  assert.equal(got.headers["cache-control"], "no-store");
  assert.equal(got.json().standIn, true);
  assert.equal((await on.inject("/rail-stations")).statusCode, 503);
});

test("NaPTAN is on the connections list under what brings it, only while the station places are there", () => {
  const one = connectionList.find((connection) => connection.id === "naptan");
  assert.deepEqual(one?.hosts, ["naptan.api.dft.gov.uk"]);
  assert.deepEqual(one?.switches, ["TRAIN_EXPLORER", "RAIL_RADAR_BOX"]);
});

test("the radar also stops at the shared reserve when other readers have raised it, such as watched trains", async () => {
  const now = at(8 * 60);
  const budget = createBudget(() => now, { minute: 100, hour: 80, day: 800 });
  const client = createRttClient(standInRtt, { fetcher: createRttStandIn(() => now), now: () => now, budget });
  budget.addReserve(() => 70);
  const held = await createRailRadar(client, settings, { now: () => now }).read();
  assert.equal(held.state, "held");
  assert.equal(80 - budget.view().left.hour, 0, "nothing was read");
});
