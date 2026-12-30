import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createRttClient, type RttClient } from "../rtt/client.js";
import { londonLocalMs } from "../rtt/clock.js";
import { createBudget } from "../rtt/limits.js";
import type { RttService } from "../rtt/shapes-from-spec.js";
import { createRttStandIn } from "../rtt/stand-in.js";
import { reachFrom } from "../journeys/search.js";
import type { Connection } from "../journeys/csa.js";
import { standInPlaces } from "../railstations/stand-in.js";
import { changeStation, gatherRail, mostReachReads, reachReserve, waitStepMs } from "./rail.js";
import { createReach, endOfLondonDay, originCode, originOf, reachWhys } from "./reach.js";
import { reachOff, reachRoutes } from "./routes.js";
import { readReach } from "./settings.js";
import { standInHome, standInNetwork, standInTrams } from "./stand-in.js";
import { tramCode, tramConnections, tramLegsOf } from "./trams.js";
import { bandOf, metresBetween, nearby, nextWeekdayAt, straightMetresIn, swapPaths, walkMinutes } from "./walk.js";
import { costWords, reachPage, reachSummary, walkingWords } from "./view.js";

const day = "2026-03-10";
const at = (minutes: number, on = day) => londonLocalMs(on, minutes);
const standInRtt = { standIn: true, token: "", tokenKind: "access" as const, journeys: true as const };
const realRtt = { standIn: false, token: "made-up-rtt-token-0123456789", tokenKind: "access" as const, journeys: true as const };
const settings = { time: "08:00", from: "home" as const, work: null, standIn: true };
const instant = async () => undefined;

function clock(start: number) {
  let now = start;
  return { now: () => now, wait: async (ms: number) => void (now += ms), move: (ms: number) => void (now += ms) };
}

function standInClient(now: () => number, budget = createBudget(now)): RttClient {
  return createRttClient(standInRtt, { fetcher: createRttStandIn(now), now, budget });
}

test("REACH_MAP is off unless set, needs the train explorer and the journey search, needs where home is and the stations' places unless the stand-in is on, and checks its time, start and work place", () => {
  assert.deepEqual(readReach({}, null, null), { settings: null, missing: [], notAllowed: [] });
  const stations = { box: { west: -3, south: 52, east: -2.5, north: 52.3 } };
  const env = { REACH_MAP: "on", TRAIN_EXPLORER: "on", LOCATION: "on" };
  assert.deepEqual(readReach(env, realRtt, stations).settings, { time: "08:00", from: "home", work: null, standIn: false });
  assert.deepEqual(readReach({ REACH_MAP: "on", TRAIN_EXPLORER: "on" }, standInRtt, null).settings, { time: "08:00", from: "home", work: null, standIn: true }, "the stand-in needs neither");
  assert.deepEqual(readReach({ ...env, TRAIN_EXPLORER: "off" }, null, null).notAllowed, ["REACH_MAP (on needs TRAIN_EXPLORER=on too, since it uses the journey search)"]);
  assert.deepEqual(readReach({ ...env, LOCATION: "off" }, realRtt, stations).notAllowed, ["REACH_MAP (on needs LOCATION=on too, for where home and work are, unless TRAIN_EXPLORER_STANDIN=on)"]);
  assert.deepEqual(readReach(env, realRtt, null).notAllowed, ["REACH_MAP (on needs RAIL_RADAR_BOX set too, for where the stations are, unless TRAIN_EXPLORER_STANDIN=on)"]);
  assert.equal(readReach({ ...env, REACH_TIME: "07:45" }, realRtt, stations).settings?.time, "07:45");
  for (const time of ["7:45", "24:00", "08:60", "eight"]) assert.match(readReach({ ...env, REACH_TIME: time }, realRtt, stations).notAllowed.join(), /REACH_TIME/, time);
  assert.match(readReach({ ...env, REACH_FROM: "office" }, realRtt, stations).notAllowed.join(), /REACH_FROM/);
  assert.deepEqual(readReach({ ...env, REACH_FROM: "work" }, realRtt, stations).missing, ["REACH_WORK_PLACE (REACH_FROM=work needs the id of your work place in api/data/location/places.json)"]);
  assert.deepEqual(readReach({ ...env, REACH_FROM: "work", REACH_WORK_PLACE: "made-up-work" }, realRtt, stations).settings, { time: "08:00", from: "work", work: "made-up-work", standIn: false });
  for (const id of ["Made Up", "home", "-x", "a".repeat(41)]) assert.match(readReach({ ...env, REACH_WORK_PLACE: id }, realRtt, stations).notAllowed.join(), /REACH_WORK_PLACE/, id);
  assert.equal(readReach({ ...env, REACH_MAP: "yes" }, realRtt, stations).notAllowed[0], "REACH_MAP (off or on)");
  assert.equal(readReach({ ...env, REACH_MAP: "off" }, realRtt, stations).settings, null);
});

test("the map is for the next weekday at the set time: today if that's still ahead on a weekday, otherwise the next Monday to Friday", () => {
  assert.deepEqual(nextWeekdayAt(at(7 * 60), "08:00"), { day, leaves: at(8 * 60) });
  assert.equal(nextWeekdayAt(at(8 * 60), "08:00").day, "2026-03-11", "08:00 itself has gone");
  assert.equal(nextWeekdayAt(at(9 * 60, "2026-03-13"), "08:00").day, "2026-03-16", "Friday after 8 is Monday");
  assert.equal(nextWeekdayAt(at(6 * 60, "2026-03-14"), "08:00").day, "2026-03-16", "Saturday is Monday");
  assert.equal(nextWeekdayAt(at(6 * 60, "2026-03-29"), "08:00").leaves, Date.parse("2026-03-30T07:00:00Z"), "after the clocks go forward, 08:00 London is 07:00 UTC");
});

test("walking is 80 metres a minute along 1.3 times the straight line; stops within 20 minutes are starts, nearest first, and rail and tram stops within 8 minutes are joined both ways", () => {
  const a: [number, number] = [2, 55];
  const b: [number, number] = [2, 55 + 800 / 110_540];
  assert.ok(Math.abs(metresBetween(a, b) - 800) < 1);
  assert.ok(Math.abs(walkMinutes(a, b) - 13) < 0.01);
  assert.ok(Math.abs(straightMetresIn(13) - 800) < 0.01);
  assert.deepEqual([bandOf(0), bandOf(15), bandOf(16), bandOf(45), bandOf(60), bandOf(61)], [15, 15, 30, 45, 60, null]);
  const far: [number, number] = [2, 55 + 1300 / 110_540];
  const near = nearby(a, [{ code: "XFF", at: far }, { code: "XNN", at: b }, { code: "XZZ", at: a }], 20, 2);
  assert.deepEqual(near.map((one) => one.code), ["XZZ", "XNN"], "nearest first, at most the count, and over 20 minutes left out");
  const paths = swapPaths([{ code: "XAA", at: a }], [{ code: "T0", at: [2, 55 + 300 / 110_540] }, { code: "T1", at: b }]);
  assert.deepEqual(paths.map((one) => `${one.from}>${one.to}:${one.ms / 60_000}`), ["XAA>T0:5", "T0>XAA:5"]);
});

test("tram legs come from the timetable's network: only services running that day, only inside the hour, stops named by their place in the network", () => {
  const legs = standInTrams();
  const made = tramConnections(legs, day, at(8 * 60), at(9 * 60));
  assert.ok(made.length > 0);
  assert.ok(made.every((one) => one.departs >= at(8 * 60) && one.departs <= at(9 * 60) && /^T\d+$/.test(one.from) && /^T\d+$/.test(one.to)));
  assert.equal(tramConnections({ ...legs, runs: () => false }, day, at(8 * 60), at(9 * 60)).length, 0);
  assert.equal(tramLegsOf(null), null);
  assert.equal(tramLegsOf({ version: 1, built: "2026-03-01T00:00:00Z", services: {}, out: null, home: null, stops: [], trips: 0 }), null, "no network kept, no trams");
  const network = standInNetwork();
  const kept = tramLegsOf({ version: 1, built: "2026-03-01T00:00:00Z", services: { standin: { days: "1111100", start: "20260101", end: "20261231", plus: [], minus: [] } }, out: null, home: null, stops: [], trips: 0, network });
  assert.equal(kept?.runs("standin", day), true);
  assert.equal(kept?.runs("standin", "2026-03-14"), false, "a Saturday the service doesn't run");
});

test("the journey search's reachFrom now takes footpaths and a cap on rides: walking to a stop starts the scan and a third ride is refused when the cap is two", () => {
  const conns: Connection[] = [
    { trip: "a", from: "XAA", to: "XBB", departs: at(490), arrives: at(500) },
    { trip: "b", from: "XBB", to: "XCC", departs: at(510), arrives: at(520) },
    { trip: "c", from: "XCC", to: "XDD", departs: at(530), arrives: at(540) },
  ];
  const names = new Map([["XAA", "Made-up A"]]);
  const footpaths = [{ from: originCode, to: "XAA", ms: 5 * 60_000 }];
  const three = reachFrom({ connections: conns, names }, originCode, at(480), 5, { footpaths, mostTrips: 3 });
  assert.deepEqual([...three.keys()].sort(), ["XAA", "XBB", "XCC", "XDD"]);
  assert.deepEqual(three.get("XAA"), { name: "Made-up A", arrives: at(485), trips: 0 });
  assert.equal(reachFrom({ connections: conns, names }, originCode, at(480), 5, { footpaths, mostTrips: 2 }).has("XDD"), false);
  assert.equal(reachFrom({ connections: conns, names }, originCode, at(480), 5).size, 0, "without footpaths nothing leaves the made-up start");
});

test("the rail side reads the start's line-up, the first train of each way out, then one change station's line-up and its first trains: at most 10 reads, here 4 on the stand-in", async () => {
  const time = clock(at(7 * 60 + 30));
  const client = standInClient(time.now);
  const got = await gatherRail(client, [{ code: "XAC", walkMs: 16 * 60_000 }], { from: at(8 * 60), to: at(9 * 60) }, { now: time.now, wait: time.wait, changeMs: 5 * 60_000 });
  assert.deepEqual(got.searched, ["XAC", "XBJ"], "the junction is the change station");
  assert.ok(got.reads <= mostReachReads);
  assert.equal(got.reads, 4);
  assert.equal(got.sampled, 2);
  assert.equal(got.stopped, null);
  assert.ok(got.connections.some((one) => one.from === "XBJ" && one.to === "XFX"), "a train out of the change station");
  assert.equal(got.waitedMs, 0);
  const cut = await gatherRail(standInClient(time.now), [{ code: "XAC", walkMs: 0 }], { from: at(8 * 60), to: at(9 * 60) }, { now: time.now, wait: time.wait, changeMs: 5 * 60_000, mostReads: 2 });
  assert.deepEqual([cut.reads, cut.stopped], [2, "budget"]);
});

test("the rail side is paced: it waits while 2 or fewer reads are left this minute, and stops without asking when the hour or day's reserve is reached or Realtime Trains says to wait", async () => {
  const time = clock(at(7 * 60 + 30));
  const budget = createBudget(time.now);
  for (let i = 0; i < 6; i += 1) budget.take();
  let waits = 0;
  let asked = 0;
  const readsAtWaits: number[] = [];
  const counted = standInClient(time.now, budget);
  const counting: RttClient = { ...counted, lineUp: (...args) => { asked += 1; return counted.lineUp(...args); }, service: (...args) => { asked += 1; return counted.service(...args); } };
  const got = await gatherRail(counting, [{ code: "XAC", walkMs: 0 }], { from: at(8 * 60), to: at(9 * 60) }, { now: time.now, wait: async (ms) => { waits += 1; readsAtWaits.push(asked); await time.wait(ms); }, changeMs: 5 * 60_000 });
  assert.ok(waits > 0, "it waited for the minute");
  assert.equal(readsAtWaits[0], 0, "with only 2 left this minute it waits before its first read");
  assert.equal(got.waitedMs, waits * waitStepMs);
  assert.equal(got.stopped, null);
  const tight = clock(at(7 * 60 + 30));
  const hourly = createBudget(tight.now);
  for (let i = 0; i < 80 - reachReserve.hour; i += 1) {
    hourly.take();
    if (i % 7 === 6) tight.move(61_000);
  }
  const before = hourly.view().left.day;
  const held = await gatherRail(standInClient(tight.now, hourly), [{ code: "XAC", walkMs: 0 }], { from: at(8 * 60), to: at(9 * 60) }, { now: tight.now, wait: tight.wait, changeMs: 5 * 60_000 });
  assert.deepEqual([held.reads, held.stopped, hourly.view().left.day], [0, "held", before]);
  const raised = createBudget(tight.now);
  raised.addReserve(() => 70);
  const shared = await gatherRail(standInClient(tight.now, raised), [{ code: "XAC", walkMs: 0 }], { from: at(8 * 60), to: at(9 * 60) }, { now: tight.now, wait: tight.wait, changeMs: 5 * 60_000 });
  assert.deepEqual([shared.reads, shared.stopped], [0, "held"], "the shared reserve, raised by watched trains, holds it too");
  const waiting = createBudget(tight.now);
  waiting.hold(tight.now() + 60_000);
  assert.equal((await gatherRail(standInClient(tight.now, waiting), [{ code: "XAC", walkMs: 0 }], { from: at(8 * 60), to: at(9 * 60) }, { now: tight.now, wait: tight.wait, changeMs: 5 * 60_000 })).stopped, "held");
});

test("the change station is the one most trains call at or start and end at, among those reached with 15 minutes to spare", () => {
  const empty: Map<string, number> = new Map();
  assert.equal(changeStation([], ["XAC"], empty, at(600)), null);
  const times = (ms: number) => ({ booked: ms, actual: null, forecast: null, estimate: null, noReport: false, late: null, cancelled: false });
  const call = (code: string, minutes: number) => ({ place: { name: code, code }, arrival: times(at(minutes)), departure: times(at(minutes + 1)), pass: null, display: "CALL", booked: "ADVERTISED_OPEN", now: "ADVERTISED_OPEN", status: null, platform: { planned: null, forecast: null, actual: null }, requestStop: false, vehicles: null });
  const run = (identity: string, ...calls: ReturnType<typeof call>[]) => ({ train: { identity, date: "2026-03-10", headcode: null, operatorCode: null, operator: null, mode: null, passenger: true }, origin: [], destination: [], calls, reasons: [], system: { network: null, core: null } }) as unknown as RttService;
  const runs = [run("early", call("XCH", 470), call("XAC", 480), call("XZZ", 500)), run("yours", call("XAC", 485), call("XCH", 505))];
  assert.deepEqual(changeStation(runs, ["XAC"], new Map([["XCH", 9]]), at(600), at(480)), { code: "XCH", arrives: at(505) }, "a train that was there before he set off isn't when he gets there");
});

test("on the stand-in, home's map is worked out once and kept for the day: stations by minutes with train and tram, the second read asks Realtime Trains nothing, and work has its own map", async () => {
  const time = clock(at(7 * 60));
  const budget = createBudget(time.now);
  const facts: Record<string, unknown>[] = [];
  const reach = createReach(standInClient(time.now, budget), settings, { now: time.now, wait: time.wait, answerMs: 5_000, log: (one) => facts.push(one) });
  const first = await reach.read();
  assert.equal(first.state, "ready");
  const map = first.map;
  assert.ok(map !== null);
  assert.deepEqual(map.origin, [1.612, 55.206]);
  assert.deepEqual(map.starts.map((one) => [one.name, one.kind, one.walk]), [["Alpha Central", "train", 16], ["Alpha Central Square", "tram", 13]]);
  assert.ok(map.points.every((one) => one.minutes >= 0 && one.minutes <= 60));
  assert.ok(map.points.some((one) => one.kind === "tram" && one.name === "Hill Top"));
  assert.ok(map.points.some((one) => one.kind === "train" && one.name === "Foxtrot" && one.rides >= 2), "reached with a change");
  assert.ok(map.points.every((one, i) => i === 0 || map.points[i - 1].minutes <= one.minutes));
  assert.equal(map.rail.reads, 4);
  assert.equal(map.keptUntil, endOfLondonDay(time.now()));
  const left = budget.view().left.day;
  time.move(30 * 60_000);
  const again = await reach.read();
  assert.equal(again.map?.computedAt, map.computedAt);
  assert.equal(budget.view().left.day, left, "kept: no more reads");
  const work = await reach.read("work");
  assert.equal(work.state, "ready");
  assert.notDeepEqual(work.map?.origin, map.origin);
  assert.equal(reach.shownFrom(), "work", "the page shows the last asked for a while");
  const held = reach.hold();
  time.move(16 * 60_000);
  assert.equal(reach.shownFrom(), "home");
  assert.equal(reach.hold(), null, "nothing asked for lately, nothing to hold");
  held?.();
  assert.equal(reach.shownFrom(), "work", "held with its page, it's still the one");
  time.move(16 * 60_000);
  assert.equal(reach.shownFrom(), "home");
  time.move(3 * 3_600_000);
  const later = await reach.read();
  assert.deepEqual([later.day, later.map?.day], ["2026-03-11", "2026-03-11"], "once 08:00 has gone, the next weekday's map");
  assert.ok(budget.view().left.day < left - 3, "worked out again for the new moment");
  const words = JSON.stringify(facts);
  assert.ok(!/Alpha|Foxtrot|Hill|Quay|Bravo|55\.|1\.6/.test(words), "logs hold numbers and fixed words only");
});

test("a map made while the trams' timetable couldn't be read is worked out again once it can, not kept all day without them", async () => {
  const time = clock(at(7 * 60));
  const budget = createBudget(time.now);
  const spots = async () => [{ id: "home", name: "Made-up", lat: standInHome[1], lon: standInHome[0], radius: 50 }];
  let trams = false;
  const reach = createReach({ ...standInClient(time.now, budget), standIn: false }, settings, { now: time.now, wait: time.wait, spots, places: async () => standInPlaces(), trams: async () => (trams ? standInTrams() : null) });
  const without = await reach.read();
  assert.deepEqual([without.state, without.map?.trams.on, without.map?.points.some((one) => one.kind === "tram")], ["ready", false, false]);
  const left = budget.view().left.day;
  time.move(30 * 60_000);
  assert.equal((await reach.read()).map?.computedAt, without.map?.computedAt);
  assert.equal(budget.view().left.day, left, "with no trams to add, Realtime Trains isn't asked again");
  trams = true;
  const whole = await reach.read();
  assert.deepEqual([whole.map?.trams.on, whole.map?.points.some((one) => one.kind === "tram")], [true, true]);
  time.move(10 * 60_000);
  assert.equal((await reach.read()).map?.computedAt, whole.map?.computedAt, "and that one's kept for the day");
});

test("while it's being worked out the read says so with the reads so far, and readers share the one working-out", async () => {
  const time = clock(at(7 * 60));
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const base = standInClient(time.now);
  let lineUps = 0;
  const slow: RttClient = { ...base, lineUp: async (...args) => { lineUps += 1; await gate; return base.lineUp(...args); } };
  const reach = createReach(slow, settings, { now: time.now, wait: time.wait, answerMs: 10 });
  const one = await reach.read();
  const two = await reach.read();
  assert.deepEqual([one.state, one.why, one.map, two.state], ["working", reachWhys.working, null, "working"]);
  assert.equal(lineUps, 1, "shared");
  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal((await reach.read()).state, "ready");
});

test("home and work come from Phil's own places by id, rounded to about 100 metres; a missing place, no station places or a work map without REACH_WORK_PLACE says why and asks nothing", async () => {
  assert.deepEqual(originOf([{ id: "home", name: "Made-up", lat: 55.123456, lon: 1.654321, radius: 50 }], "home"), [1.654, 55.123]);
  assert.equal(originOf([], "home"), null);
  const real = { ...settings, standIn: false };
  const time = clock(at(7 * 60));
  const budget = createBudget(time.now);
  const client: RttClient = { ...createRttClient(realRtt, { fetcher: async () => { throw new Error("no outside requests in tests"); }, now: time.now, budget }) };
  const none = createReach(client, real, { now: time.now, spots: async () => [], places: async () => standInPlaces() });
  assert.deepEqual([(await none.read()).state, (await none.read()).why], ["waiting", reachWhys.noPlace]);
  const noPlaces = createReach(client, real, { now: time.now, spots: async () => [{ id: "home", name: "Made-up", lat: standInHome[1], lon: standInHome[0], radius: 50 }], places: async () => null });
  assert.equal((await noPlaces.read()).why, reachWhys.noStations);
  assert.equal((await noPlaces.read("work")).why, reachWhys.noWork);
  const far = createReach(client, real, { now: time.now, spots: async () => [{ id: "home", name: "Made-up", lat: 50, lon: -1, radius: 50 }], places: async () => standInPlaces() });
  assert.equal((await far.read()).why, reachWhys.nothingNear);
  assert.equal(budget.view().left.day, 800, "nothing asked");
});

test("Claude and Jarvis get times and station names only, never a position; the wall gets positions only while not a guest, with the trains' labels capped", async () => {
  const time = clock(at(7 * 60));
  const reach = createReach(standInClient(time.now), settings, { now: time.now, wait: time.wait });
  const read = await reach.read();
  const summary = reachSummary(read);
  const text = JSON.stringify(summary);
  assert.ok(!/1\.6\d|55\.\d|origin|"lon"|"lat"/.test(text), "no position anywhere");
  assert.equal(summary.stations[0].minutes <= summary.stations[summary.stations.length - 1].minutes, true);
  assert.deepEqual(summary.bands.map((one) => one.upTo), [15, 30, 45, 60]);
  assert.equal(summary.walking, walkingWords);
  assert.equal(summary.cost, costWords);
  assert.match(summary.note, /leaving at 08:00 on Tuesday 10 March/);
  const page = reachPage(read, reach.credit);
  assert.ok(page.kind === "reach" && !page.guest);
  if (page.guest) return;
  assert.deepEqual(page.origin, [1.612, 55.206]);
  assert.ok(page.points.length > 0 && page.points.every((one) => one.length === 5));
  assert.ok(page.points.filter((one) => one[4] !== null).every((one) => one[3] === 0), "only trains are labelled");
  assert.deepEqual(reachPage(null, reach.credit), { kind: "reach", guest: true });
});

test("GET /reach is a 404 while off, takes only from=home or work, answers only guest: true in guest mode, and otherwise gives the summary", async () => {
  const off = Fastify();
  await off.register(reachRoutes, { guest: () => false });
  assert.deepEqual((await off.inject({ method: "GET", url: "/reach" })).json(), reachOff);
  const time = clock(at(7 * 60));
  let guest = false;
  const app = Fastify();
  await app.register(reachRoutes, { reach: createReach(standInClient(time.now), settings, { now: time.now, wait: time.wait }), guest: () => guest });
  for (const url of ["/reach?from=office", "/reach?from=home&lon=1", "/reach?at=08:00"]) assert.equal((await app.inject({ method: "GET", url })).statusCode, 400, url);
  const read = await app.inject({ method: "GET", url: "/reach?from=work" });
  assert.deepEqual([read.statusCode, read.json().from, read.json().state, read.headers["cache-control"]], [200, "work", "ready", "no-store"]);
  guest = true;
  assert.deepEqual((await app.inject({ method: "GET", url: "/reach" })).json(), { guest: true });
});

test("tram stops are named by their place in the network", () => {
  assert.equal(tramCode(7), "T7");
});
