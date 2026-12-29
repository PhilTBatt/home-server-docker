import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createRttClient, reserved, type RttClient } from "../rtt/client.js";
import { dayAfter, londonClockOf, londonLocalMs } from "../rtt/clock.js";
import { createBudget, pageReserve } from "../rtt/limits.js";
import type { RttCall, RttLineUp, RttLineUpService, RttTimes } from "../rtt/shapes-from-spec.js";
import { createRttStandIn } from "../rtt/stand-in.js";
import { createTrainExplorer } from "../trainexplorer/explorer.js";
import type { OpenWall } from "../trainexplorer/routes.js";
import { connectionsOf, createGatherer, type SeenStop, type TrainConnection } from "./gather.js";
import { createTrainPage, journeysRereadMs, journeysWall, refreshJourneys, trainPageDetails, wallPicks } from "./page.js";
import { journeyRoutes, journeysOff, journeysPrivate, journeysWallOff, readJourneyBody } from "./routes.js";
import { changeCheck, createJourneySearch, marked, defaultChangeMinutes, journeyMisses, planJourneys, planJourneysVia, reachFrom, readJourneyAsk, readSoonAsk, windowOf, type JourneyAsk } from "./search.js";

const day = "2026-03-10";
const at = (minutes: number) => londonLocalMs(day, minutes);

function clock(start: number) {
  let time = start;
  return { now: () => time, pass: (minutes: number) => (time += minutes * 60_000) };
}

function standInClient(now: () => number, limits?: { minute: number; hour: number; day: number }): RttClient {
  return createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: createRttStandIn(now), now, budget: limits === undefined ? undefined : createBudget(now, limits) });
}

function ask(extra: Partial<JourneyAsk> = {}): JourneyAsk {
  return { from: "XAC", to: "XGL", day, after: "08:00", by: null, change: null, via: null, ...extra };
}

function stop(code: string, arrive: number | null, depart: number | null, extra: Partial<SeenStop> = {}): SeenStop {
  return { trip: "T", code, name: code, arriveMs: arrive, departMs: depart, arriveBooked: arrive, departBooked: depart, arriveLate: 0, departLate: 0, platform: null, confirmed: false, board: depart !== null, alight: arrive !== null, ...extra };
}

test("an ask needs two different stations and leave or arrive, not both; today with neither leaves now; the change minutes are 1 to 30", () => {
  const now = at(7 * 60 + 12);
  assert.deepEqual(readJourneyAsk({ from: "Alpha Central", to: "XGL" }, now), { from: "Alpha Central", to: "XGL", day, after: "07:12", by: null, change: null, via: null });
  assert.deepEqual(readJourneyAsk({ from: "XAC", to: "XGL", day: "tomorrow", arrive: "07:00", change: "4", via: "XBJ" }, now), { from: "XAC", to: "XGL", day: dayAfter(day, 1), after: null, by: "07:00", change: 4, via: "XBJ" });
  assert.equal((readJourneyAsk({ from: "XAC", to: "XGL", leave: "08:00", change: 7 }, now) as JourneyAsk).change, 7);
  for (const bad of [{ to: "XGL" }, { from: "XAC" }, { from: "XAC", to: "xac" }, { from: "XAC", to: "XGL", leave: "08:00", arrive: "09:00" }, { from: "XAC", to: "XGL", leave: "8:00" }, { from: "XAC", to: "XGL", arrive: "25:00" }, { from: "XAC", to: "XGL", day: "tomorrow" }, { from: "XAC", to: "XGL", change: "0" }, { from: "XAC", to: "XGL", change: "31" }, { from: "XAC", to: "XGL", change: "2.5" }, { from: "XAC", to: "XGL", via: "<b>" }, { from: "XAC", to: "XGL", day: "yesterday" }]) assert.equal(typeof readJourneyAsk(bad, now), "string", JSON.stringify(bad));
  assert.deepEqual(readSoonAsk({ station: "XBJ", after: "08:12" }, now), { station: "XBJ", after: "08:12", day, change: null });
  for (const bad of [{ station: "XBJ", after: "8:12" }, { station: "x" }, { station: "XBJ", day: "tomorrow" }, { station: "XBJ", change: "99" }]) assert.equal(typeof readSoonAsk(bad, now), "string", JSON.stringify(bad));
  assert.deepEqual(windowOf({ day, after: "08:00", by: null }), { from: at(480), to: at(480 + 180), at: at(480), mode: "after" });
  assert.deepEqual(windowOf({ day, after: null, by: "07:00" }), { from: at(420 - 180), to: at(420), at: at(420), mode: "by" });
});

test("connections join the stops each train was seen at, in time order; a stop it only arrives at or only leaves still carries it on, but can't be got on or off at", () => {
  const made = connectionsOf(new Map([["T", [stop("XEB", at(30), at(31)), stop("XAC", null, at(0)), stop("XBJ", at(9), null), stop("XHH", at(41), null)]]]));
  assert.deepEqual(made.map((one) => [one.from, one.to, one.departs, one.arrives, one.board, one.alight]), [["XAC", "XBJ", at(0), at(9), true, true], ["XBJ", "XEB", at(9), at(30), false, true], ["XEB", "XHH", at(31), at(41), true, true]]);
  const setDown = connectionsOf(new Map([["T", [stop("XAC", null, at(0)), stop("XBJ", at(9), at(10), { board: false })]]]));
  assert.equal(setDown.length, 1);
  assert.equal(connectionsOf(new Map([["T", [stop("XAC", null, at(0)), stop("XAC", null, at(0))]]])).length, 0, "a repeat of the same stop is one stop");
});

test("from A to B with a change: the stand-in's lines A and C meet at Bravo Junction, every option changes once and each change keeps the change minutes", async () => {
  const time = clock(at(7 * 60));
  const facts: Record<string, unknown>[] = [];
  const search = createJourneySearch(standInClient(time.now), { now: time.now, log: (one) => facts.push(one) });
  const view = await search.search(ask());
  assert.equal(view.mode, "after");
  assert.equal(view.changeMinutes, defaultChangeMinutes);
  assert.deepEqual(view.from, { code: "XAC", name: "Alpha Central" });
  assert.deepEqual(view.to, { code: "XGL", name: "Golf Lane" });
  assert.ok(view.options.length >= 3, `${view.options.length} options`);
  for (const option of view.options) {
    assert.equal(option.changes, 1);
    assert.equal(option.legs.length, 2);
    assert.ok(option.departsMs >= at(480));
    assert.ok(["XBJ", "XEB"].includes(option.checks[0].at.code));
    assert.ok(option.checks[0].ok && option.checks[0].minutes >= 5);
    assert.equal(option.legs[0].from.code, "XAC");
    assert.equal(option.legs[1].to.code, "XGL");
    assert.equal(option.legs[0].to.code, option.legs[1].from.code);
  }
  for (let i = 1; i < view.options.length; i += 1) assert.ok(view.options[i].departsMs >= view.options[i - 1].departsMs);
  const spread = new Set(view.options.map((one) => one.minutes)).size > 1;
  assert.equal(view.options.some((one) => one.fastest), spread, "fastest is marked only when the options differ");
  assert.equal(view.searched.stations[0].code, "XAC");
  assert.equal(view.searched.stations[1].code, "XGL");
  assert.ok(view.searched.stations.some((one) => one.code === "XBJ"));
  assert.ok(view.searched.reads <= 6 && view.searched.reads >= 3, `${view.searched.reads} reads`);
  assert.equal(view.searched.sampled, 1, "one train's whole run was read to learn where its trains stop");
  assert.match(view.searched.note, /^Searched 4 stations \(Alpha Central, Golf Lane, Bravo Junction, Echo Bridge\) with 5 reads of Realtime Trains, at most 6 a search$/);
  assert.deepEqual(view.misses, journeyMisses);
  assert.equal(view.standIn, true);
  const before = view.left.day;
  assert.deepEqual(await search.search(ask()), view, "the same search is kept for two minutes today");
  time.pass(3);
  const again = await search.search(ask({ after: "08:30" }));
  assert.equal(again.searched.sampled, 0, "where the trains stop is kept for the day, so no run is read again");
  assert.equal(again.searched.reads, 4);
  assert.ok(again.left.day === before - 4);
  const logged = JSON.stringify(facts);
  for (const words of ["XAC", "XGL", "Alpha", "Golf", "Bravo"]) assert.ok(!logged.includes(words), `the log never names a station (${words})`);
  assert.ok(facts.some((one) => one.asked === "journeys" && typeof one.reads === "number"));
});

test("arriving by: every option gets in by then, the last leaves as late as it can, and the change minutes asked for are used", async () => {
  const time = clock(at(5 * 60));
  const search = createJourneySearch(standInClient(time.now), { now: time.now, changeMinutes: 8 });
  const view = await search.search(ask({ after: null, by: "09:00" }));
  assert.equal(view.mode, "by");
  assert.equal(view.changeMinutes, 8, "from TRAINS_CHANGE_MINUTES when set");
  assert.ok(view.options.length >= 2);
  for (const option of view.options) {
    assert.ok(option.arrivesMs <= at(540));
    for (const check of option.checks) assert.ok(check.minutes >= 8);
  }
  const latest = view.options[view.options.length - 1];
  assert.equal(latest.departsMs, Math.max(...view.options.map((one) => one.departsMs)));
  assert.ok(latest.arrivesMs > at(8 * 60 + 30), "the last one gets in within half an hour of the time asked");
  time.pass(3);
  const strict = await search.search(ask({ after: null, by: "09:00", change: 9 }));
  assert.equal(strict.changeMinutes, 9);
  assert.ok(view.options.some((one) => one.checks.some((check) => check.minutes === 8)), "the timetable's 8-minute change at Bravo Junction is fine with 8 minutes");
  assert.ok(strict.options.every((one) => one.checks.every((check) => check.minutes >= 9)), "but not with 9");
  time.pass(3);
  const tight = await search.search(ask({ after: null, by: "09:00", change: 6 }));
  assert.ok(tight.options.some((one) => one.tight), "an 8-minute change needing 6 has two spare: tight");
});

test("a direct train needs no change and no change stations are read for it; via makes the search change where asked", async () => {
  const time = clock(at(7 * 60));
  const search = createJourneySearch(standInClient(time.now), { now: time.now });
  const direct = await search.search(ask({ to: "XEB" }));
  assert.ok(direct.options.length >= 3);
  assert.ok(direct.options.every((one) => one.changes === 0 && one.checks.length === 0));
  time.pass(3);
  const via = await search.search(ask({ via: "Echo Bridge" }));
  assert.deepEqual(via.via, { code: "XEB", name: "Echo Bridge" });
  assert.deepEqual(via.searched.stations.map((one) => one.code), ["XAC", "XGL", "XEB"]);
  assert.equal(via.searched.sampled, 0);
  assert.ok(via.options.length > 0 && via.options.every((one) => one.checks[0].at.code === "XEB"));
});

test("going by a station gives only journeys that go there, though a faster direct train doesn't", () => {
  const leg = (trip: string, from: string, to: string, departs: number, arrives: number) => ({ trip, from, to, departs, arrives, board: true, alight: true });
  const gathered = { connections: [leg("fast", "TQA", "TQZ", at(480), at(500)), leg("slow", "TQA", "TQV", at(485), at(505)), leg("slow", "TQV", "TQZ", at(506), at(530)), leg("later", "TQA", "TQZ", at(540), at(560))] as unknown as TrainConnection[] };
  assert.equal(planJourneys(gathered, "TQA", "TQZ", "after", at(470), 5)[0].departs, at(480));
  const via = planJourneysVia(gathered, "TQA", "TQZ", "TQV", "after", at(470), 5);
  assert.deepEqual(via.map((one) => [one.departs, one.arrives]), [[at(485), at(530)]]);
  assert.deepEqual(planJourneysVia({ connections: gathered.connections.filter((one) => one.trip !== "slow") }, "TQA", "TQZ", "TQV", "after", at(470), 5), [], "none is said to go there when none does");
});

test("journeys left up take a delay into their times, and one that's cancelled is searched for again", async () => {
  const time = clock(at(7 * 60));
  const client = standInClient(time.now);
  const view = await createJourneySearch(client, { now: time.now }).search(ask());
  const changed = (times: (times: RttTimes) => RttTimes): RttClient => ({
    ...client,
    service: async (...asked: Parameters<RttClient["service"]>) => {
      const run = await client.service(...asked);
      return { ...run, calls: run.calls.map((call) => ({ ...call, arrival: call.arrival === null ? null : times(call.arrival), departure: call.departure === null ? null : times(call.departure) })) };
    },
  });
  const late = await refreshJourneys(view, changed((times) => ({ ...times, forecast: (times.booked ?? 0) + 7 * 60_000, actual: null, estimate: null })), time.now());
  assert.ok(late !== null);
  const [one] = late.options;
  assert.deepEqual([one.departsMs, one.arrivesMs], [one.legs[0].departsMs, one.legs.at(-1)?.arrivesMs]);
  assert.deepEqual([one.departs, one.arrives, one.minutes], [londonClockOf(one.departsMs), londonClockOf(one.arrivesMs), Math.round((one.arrivesMs - one.departsMs) / 60_000)]);
  assert.notEqual(one.departsMs, view.options[0].departsMs);
  assert.equal(await refreshJourneys(view, changed((times) => ({ ...times, cancelled: true })), time.now()), null);
});

test("a search keeps to its reads: a smaller budget says it ran out, and the hub's own limit stops it early without failing", async () => {
  const time = clock(at(7 * 60));
  const small = createJourneySearch(standInClient(time.now), { now: time.now });
  const tight = await small.search(ask(), { mostReads: 3 });
  assert.equal(tight.searched.reads, 3);
  assert.equal(tight.searched.stopped, "budget");
  assert.match(tight.searched.note, /other change stations were possible but this search's reads ran out$/);
  const limited = createJourneySearch(standInClient(time.now, { minute: 4, hour: 80, day: 800 }), { now: time.now });
  const cut = await limited.search(ask());
  assert.equal(cut.searched.stopped, "limit");
  assert.match(cut.searched.note, /the hub's share of Realtime Trains' limit stopped it early$/);
  await assert.rejects(limited.search(ask({ after: "09:00" })), /limit/, "with nothing left even the first station can't be read, so it fails plainly");
});

test("the change check compares getting in with leaving, against the minutes needed, by expected and by booked times", () => {
  const names = new Map([["XBJ", "Bravo Junction"]]);
  const off = stop("XBJ", at(9), null, { arriveBooked: at(7), platform: "2" });
  const on = stop("XBJ", null, at(15), { departBooked: at(15), platform: "5" });
  assert.deepEqual(changeCheck(off, on, 5, names), { at: { code: "XBJ", name: "Bravo Junction" }, arrives: "00:09", departs: "00:15", minutes: 6, need: 5, ok: true, spare: 1, tight: true, bookedMinutes: 8, bookedOk: true, platforms: { off: "2", on: "5" } });
  assert.equal(changeCheck(off, on, 7, names).ok, false);
  assert.equal(changeCheck(off, on, 7, names).bookedOk, true, "on the timetable it worked; running late, it doesn't");
  assert.equal(changeCheck(off, on, 3, names).tight, false);
  assert.deepEqual([changeCheck(off, on, 6, names).ok, changeCheck(off, on, 6, names).spare], [true, 0], "exactly enough is enough");
});

test("what else calls there soon: trains leaving after you get in, nearest first, each change checked", async () => {
  const time = clock(at(7 * 60));
  const search = createJourneySearch(standInClient(time.now), { now: time.now });
  const soon = await search.soon({ station: "Bravo Junction", after: "08:12", day, change: null });
  assert.equal(soon.station.code, "XBJ");
  assert.ok(soon.trains.length > 3 && soon.trains.length <= 12);
  for (let i = 1; i < soon.trains.length; i += 1) assert.ok(soon.trains[i].gap >= soon.trains[i - 1].gap);
  for (const train of soon.trains) assert.equal(train.ok, train.gap >= 5);
  assert.ok(soon.trains.some((one) => !one.ok), "one leaving too soon to change is shown and marked");
  assert.ok(soon.trains.some((one) => one.destination === "Echo Bridge"));
});

test("everywhere reachable from one station, for the map of how far in an hour", async () => {
  const time = clock(at(7 * 60));
  const gatherer = createGatherer(standInClient(time.now), { now: time.now });
  const gathered = await gatherer.gather({ from: "XAC", to: "XGL", window: { from: at(480), to: at(660) }, via: null });
  const reach = reachFrom(gathered, "XAC", at(480), 5);
  assert.ok(reach.has("XGL") && reach.has("XBJ"));
  assert.equal(reach.get("XBJ")?.trips, 1);
  assert.equal(reach.get("XGL")?.trips, 2);
  assert.equal(reach.get("XBJ")?.name, "Bravo Junction");
  assert.ok(!reach.has("XAC"));
});

test("on the wall: up to three options still to come, names, times and change checks only; the most recent thing put up wins", async () => {
  const time = clock(at(7 * 60));
  const client = standInClient(time.now);
  const search = createJourneySearch(client, { now: time.now });
  const explorer = createTrainExplorer(client, { now: time.now });
  const view = await search.search(ask());
  const wall = journeysWall(view, time.now());
  assert.ok(wall.options.length <= 3);
  assert.equal(wall.day, "today");
  assert.equal(wall.from, "Alpha Central");
  assert.equal(wall.more, view.options.length - wall.options.length);
  assert.ok(wall.searched.startsWith("Searched"));
  assert.deepEqual(Object.keys(wall.options[0].legs[0]).sort(), ["arrives", "departs", "destination", "expectedArrives", "expectedDeparts", "from", "headcode", "platform", "to"]);
  assert.equal((await trainPageDetails(explorer, search, false, time.now)).state, "none", "nothing put up yet");
  search.show(ask());
  const shown = await trainPageDetails(explorer, search, false, time.now);
  assert.equal(shown.state, "ok");
  assert.equal(shown.train, null);
  assert.equal(shown.journeys?.from, "Alpha Central");
  time.pass(1);
  explorer.show({ from: "XAC", at: "08:33", day, to: null });
  const run = await trainPageDetails(explorer, search, false, time.now);
  assert.equal(run.journeys, null);
  assert.equal(run.train?.departs, "08:33");
  time.pass(1);
  search.show(ask());
  assert.notEqual((await trainPageDetails(explorer, search, false, time.now)).journeys, null);
  assert.equal(journeysWall({ ...view, day: dayAfter(day, 1) }, time.now()).day, "tomorrow");
  const many = { ...view, options: [...view.options, ...view.options].slice(0, 5) };
  assert.deepEqual(journeysWall({ ...many, mode: "by" }, time.now()).options.map((one) => one.departs), many.options.slice(-3).map((one) => one.departs), "arriving by: the three nearest the deadline");
  assert.deepEqual(journeysWall({ ...many, mode: "after" }, time.now()).options.map((one) => one.departs), many.options.slice(0, 3).map((one) => one.departs), "leaving after: the first three");
});

test("the routes: off is a 404 naming the switch, a bad ask a 400, a search and calls soon answer, and putting journeys up checks first, opens the page and is refused while private or with the wall off", async () => {
  const off = Fastify();
  await off.register(journeyRoutes, { prefix: "/train-explorer/journeys" });
  assert.deepEqual((await off.inject({ method: "GET", url: "/train-explorer/journeys?from=XAC&to=XGL" })).json(), journeysOff);
  assert.equal((await off.inject({ method: "GET", url: "/train-explorer/journeys/soon?station=XBJ" })).statusCode, 404);
  const search = createJourneySearch(standInClient(Date.now));
  let opened: string[] = [];
  let state: "opened" | "private" = "opened";
  const openWall: OpenWall = (by) => {
    opened.push(by);
    return state;
  };
  const on = Fastify();
  await on.register(journeyRoutes, { prefix: "/train-explorer/journeys", search, openWall });
  assert.equal((await on.inject({ method: "GET", url: "/train-explorer/journeys?from=XAC&to=XAC" })).statusCode, 400);
  const found = await on.inject({ method: "GET", url: "/train-explorer/journeys?from=Alpha%20Central&to=Golf%20Lane&leave=10:00&day=tomorrow" });
  assert.equal(found.statusCode, 200);
  assert.equal(found.headers["cache-control"], "no-store");
  assert.ok(found.json().options.length > 0);
  assert.equal((await on.inject({ method: "GET", url: "/train-explorer/journeys?from=Nowhere%20Atall&to=XGL&leave=10:00" })).statusCode, 404);
  assert.equal((await on.inject({ method: "GET", url: "/train-explorer/journeys/soon?station=XBJ&after=10:12&day=tomorrow" })).json().station.code, "XBJ");
  assert.equal((await on.inject({ method: "POST", url: "/train-explorer/journeys/show", payload: { from: "XAC", to: "XGL", leave: "10:00", day: "tomorrow", extra: 1 } })).statusCode, 400);
  const shown = await on.inject({ method: "POST", url: "/train-explorer/journeys/show", payload: { from: "XAC", to: "XGL", leave: "10:00", day: "tomorrow", by: "jarvis" } });
  assert.equal(shown.statusCode, 200);
  assert.equal(shown.json().shown, true);
  assert.deepEqual(opened, ["jarvis"]);
  assert.notEqual(search.shown(), null);
  state = "private";
  assert.deepEqual((await on.inject({ method: "POST", url: "/train-explorer/journeys/show", payload: { from: "XAC", to: "XGL", leave: "10:00", day: "tomorrow" } })).json(), journeysPrivate);
  opened = [];
  const noWall = Fastify();
  await noWall.register(journeyRoutes, { prefix: "/train-explorer/journeys", search });
  assert.deepEqual((await noWall.inject({ method: "POST", url: "/train-explorer/journeys/show", payload: { from: "XAC", to: "XGL" } })).json(), journeysWallOff);
  assert.deepEqual(opened, []);
  assert.equal(readJourneyBody({ from: "XAC", to: "XGL", change: 4 })?.query.change, 4);
  for (const bad of [null, [], "x", { from: 1 }, { by: "phil" }, { change: true }, { from: "XAC", to: "XGL", url: "x" }]) assert.equal(readJourneyBody(bad), null, JSON.stringify(bad));
});

test("with direct trains and no station both sides reach, nothing more is read than the start and the end", async () => {
  const times = (booked: number) => ({ booked, actual: null, forecast: null, estimate: null, noReport: false, late: null, cancelled: false });
  const here = (code: string, arrive: number | null, depart: number | null): RttCall => ({ place: { name: code, code }, arrival: arrive === null ? null : times(arrive), departure: depart === null ? null : times(depart), pass: null, display: "CALL", booked: "ADVERTISED_OPEN", now: "ADVERTISED_OPEN", status: null, platform: { planned: null, forecast: null, actual: null }, requestStop: false, vehicles: null });
  const service = (identity: string, call: RttCall, origin: string, destination: string): RttLineUpService => ({ train: { identity, date: day, headcode: null, operatorCode: null, operator: null, mode: null, passenger: true }, here: call, origin: [{ name: origin, code: origin }], destination: [{ name: destination, code: destination }] });
  const lineUps: Record<string, RttLineUp> = {
    TQA: { place: { name: "Testford", code: "TQA" }, from: null, to: null, services: [service("T1", here("TQA", null, at(480)), "TQA", "TQZ")] },
    TQB: { place: { name: "Sampleton", code: "TQB" }, from: null, to: null, services: [service("T1", here("TQB", at(510), at(511)), "TQA", "TQZ"), service("T2", here("TQB", at(520), null), "TQC", "TQB")] },
  };
  let left = 800;
  const asked: string[] = [];
  const client = {
    standIn: true,
    credit: "c",
    lineUp: async (code: string) => {
      asked.push(code);
      left -= 1;
      return lineUps[code] ?? { place: null, from: null, to: null, services: [] };
    },
    service: async () => {
      throw new Error("no run should be read");
    },
    stops: async () => [],
    budget: () => ({ left: { minute: 8, hour: 80, day: left }, told: { minute: null, hour: null, day: null, week: null }, holdUntil: null }),
  } as unknown as RttClient;
  const gathered = await createGatherer(client, { now: () => at(420) }).gather({ from: "TQA", to: "TQB", window: { from: at(480), to: at(660) }, via: null });
  assert.deepEqual(asked, ["TQA", "TQB"], "TQC is only a guess from one side, so with a direct train it isn't read");
  assert.equal(gathered.reads, 2);
  assert.equal(gathered.direct, 1);
  assert.deepEqual(gathered.connections.map((one) => [one.from, one.to]), [["TQA", "TQB"]]);
});

test("fastest and fewest changes are marked only when the options differ", () => {
  const option = (minutes: number, changes: number) => ({ departs: "08:00", arrives: "09:00", departsMs: 0, arrivesMs: 0, minutes, changes, legs: [], checks: [], fastest: false, fewest: false, tight: false, gone: false });
  assert.deepEqual(marked([option(30, 1), option(30, 1)]).map((one) => [one.fastest, one.fewest]), [[false, false], [false, false]]);
  assert.deepEqual(marked([option(30, 1), option(45, 0)]).map((one) => [one.fastest, one.fewest]), [[true, false], [false, true]]);
  assert.deepEqual(marked([option(30, 1)]).map((one) => [one.fastest, one.fewest]), [[false, false]]);
});

test("journeys left up on the wall are searched once, then only the shown options' trains are re-read, every ten minutes, so an hour of 3-second polls stays well under the hour's reads", async () => {
  assert.equal(journeysRereadMs, 600_000);
  const time = clock(at(7 * 60));
  const reads: string[] = [];
  const plain = createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: createRttStandIn(time.now), now: time.now, log: (facts) => (facts.outcome === "ok" ? reads.push(facts.call) : undefined) });
  const client = reserved(plain, pageReserve);
  const search = createJourneySearch(client, { now: time.now });
  const explorer = createTrainExplorer(client, { now: time.now });
  const page = createTrainPage(explorer, search, time.now);
  search.show(ask());
  const first = await page(false);
  assert.equal(first.state, "ok");
  const searchReads = reads.length;
  const legs = new Set(wallPicks(await search.search(ask())).flatMap((one) => one.legs.map((leg) => `${leg.identity}|${leg.date}`))).size;
  for (let poll = 0; poll < 1_200; poll += 1) {
    const shown = await page(false);
    assert.equal(shown.state, "ok");
    assert.notEqual(shown.journeys, null);
    time.pass(0.05);
  }
  const later = reads.slice(searchReads);
  assert.ok(later.every((call) => call === "service"), "no new search, only the shown trains");
  assert.ok(later.length <= legs * 6, `${later.length} re-reads for ${legs} trains`);
  assert.ok(reads.length <= 6 + 36, `an hour on the wall cost ${reads.length} reads`);
});

test("at the reserve the journeys page stops re-reading and keeps the options it had", async () => {
  const time = clock(at(7 * 60));
  const plain = createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: createRttStandIn(time.now), now: time.now, budget: createBudget(time.now, { minute: 100, hour: pageReserve + 7, day: 1_000 }) });
  const client = reserved(plain, pageReserve);
  const search = createJourneySearch(client, { now: time.now });
  const page = createTrainPage(createTrainExplorer(client, { now: time.now }), search, time.now);
  search.show(ask());
  const first = await page(false);
  assert.equal(first.state, "ok");
  time.pass(11);
  const kept = await page(false);
  assert.deepEqual(kept.journeys?.options.map((one) => one.departs), first.journeys?.options.map((one) => one.departs));
  assert.ok(plain.budget().left.hour >= pageReserve, "the hour's last reads are still there for a watcher");
});
