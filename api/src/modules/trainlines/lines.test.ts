import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { createRttClient, RttError, type RttClient } from "../rtt/client.js";
import { londonDayOf, londonLocalMs } from "../rtt/clock.js";
import { createBudget } from "../rtt/limits.js";
import { createRttStandIn } from "../rtt/stand-in.js";
import type { Caller } from "../../caller.js";
import { trainsLocked } from "../trains/routes.js";
import { createTrainExplorer, type TrainExplorer } from "../trainexplorer/explorer.js";
import { createJourneySearch, type JourneyAsk } from "../journeys/search.js";
import { standInPlaces } from "../railstations/stand-in.js";
import type { StationPlace, StationPlaces } from "../railstations/stations.js";
import { readStations } from "../railstations/naptan.js";
import { resolveMarks, readMarksAsk } from "../wall/map-marks.js";
import type { WatcherView } from "../watchers/watchers.js";
import { canRead, createTrainDiagram, journeyParts, keptRows, layDiagram, mostDiagramReads, mostRows, orderRows, ticksFor, trainParts, type DiagramPage } from "./diagram.js";
import { createTrainMap, heldBack, dotOf, guessedRoute, mapNote, routeLines, summaryOf } from "./map-line.js";
import { joinPlaces, placesReader, stationBook } from "./places.js";
import { diagramOff, diagramWallOff, linesOff, linesPrivate, mapOff, mapWallOff, phoneMapGuest, phoneMapNone, phoneMapOnly, readLinesBody, trainLinesRoutes, type LinesRouteOptions, type OpenLines } from "./routes.js";
import { mostRouteStations, readRouteBox, readTrainLines } from "./settings.js";
import { createRouteStations, linePages, routeStationsFolder, trainLinesFor } from "./wire.js";

const day = "2026-03-10";
const at = (minutes: number) => londonLocalMs(day, minutes);
const standInRtt = { standIn: true, token: "", tokenKind: "access" as const };
const realRtt = { standIn: false, token: "made-up-rtt-token-0123456789", tokenKind: "access" as const };

function clock(start: number) {
  let time = start;
  return { now: () => time, pass: (minutes: number) => (time += minutes * 60_000) };
}

function standInClient(now: () => number, limits?: { minute: number; hour: number; day: number }): RttClient {
  return createRttClient(standInRtt, { fetcher: createRttStandIn(now), now, budget: limits === undefined ? undefined : createBudget(now, limits) });
}

function counting(client: RttClient): { client: RttClient; services: () => number } {
  let services = 0;
  const counted = (one: RttClient): RttClient => ({ ...one, service: async (identity, date) => {
    services += 1;
    return one.service(identity, date);
  }, reserving: (spare) => counted(one.reserving?.(spare) ?? one) });
  return { client: counted(client), services: () => services };
}

function journeyAsk(extra: Partial<JourneyAsk> = {}): JourneyAsk {
  return { from: "XAC", to: "XGL", day, after: "08:00", by: null, change: null, via: null, ...extra };
}

function placesOf(list: StationPlace[], credit = "Made-up places"): StationPlaces {
  const byCode = new Map(list.map((one) => [one.code, one]));
  return { source: "naptan", box: { west: -3, south: 52, east: -2.5, north: 52.3 }, built: null, credit, positionOf: (code) => byCode.get(code) ?? null, all: () => [...list] };
}

test("the diagram comes with the train explorer, the map with station places too unless the stand-in is on, and RAIL_ROUTE_BOX is a wider box used only with the places; none of it stops a start", () => {
  const stations = { box: { west: -3, south: 52, east: -2.5, north: 52.3 } };
  const wide = { RAIL_ROUTE_BOX: "-3.50,52.50,0.50,55.00" };
  assert.deepEqual(readTrainLines({}, null, null), { settings: null, unread: [] });
  assert.deepEqual(readTrainLines(wide, null, null), { settings: null, unread: [] }, "a box waiting for the explorer does nothing");
  assert.deepEqual(readTrainLines(wide, realRtt, null), { settings: { diagram: true, map: false, routeBox: null }, unread: [] });
  assert.deepEqual(readTrainLines({}, realRtt, stations).settings, { diagram: true, map: true, routeBox: null });
  assert.deepEqual(readTrainLines(wide, standInRtt, null).settings, { diagram: true, map: true, routeBox: null }, "the stand-in has places of its own and downloads none");
  assert.deepEqual(readTrainLines(wide, realRtt, stations).settings, { diagram: true, map: true, routeBox: { west: -3.5, south: 52.5, east: 0.5, north: 55 } });
  for (const left of ["on", "off", "yes"]) for (const rtt of [null, realRtt]) assert.deepEqual(readTrainLines({ TRAIN_DIAGRAM: left, TRAIN_MAP_LINE: left }, rtt, stations), readTrainLines({}, rtt, stations), `a leftover line does nothing: ${left}`);
  assert.deepEqual(readRouteBox("-3.5,52.5,2.5,57"), { west: -3.5, south: 52.5, east: 2.5, north: 57 });
  for (const bad of ["-3.5,52.5,2.6,57", "-3.5,52.5,0.5,57.1", "-12,52,-10,53", "-3,52,-2.99,53", "a,b,c,d", "-3,52,-2,53,1", "-2,52,-3,53"]) assert.deepEqual([readRouteBox(bad), readTrainLines({ RAIL_ROUTE_BOX: bad }, realRtt, stations)], [null, { settings: { diagram: true, map: true, routeBox: null }, unread: ["RAIL_ROUTE_BOX"] }], bad);
});

test("rows keep each train's order, merge two branches between the same ends, and a long list keeps the ends, the changes and shared stations", () => {
  assert.deepEqual(orderRows([["A", "B", "C", "E"], ["A", "D", "E"]]), ["A", "B", "D", "C", "E"]);
  assert.deepEqual(orderRows([["P", "Q"], ["Q", "R", "S", "T", "U"]]), ["P", "Q", "R", "S", "T", "U"], "a change station late in one train and early in the next still comes before the next train's stops");
  assert.deepEqual(orderRows([["A", "B", "C"], ["C", "B", "A"]]).length, 3, "a loop still gives every station once");
  const long = Array.from({ length: 30 }, (_one, i) => `S${i}`);
  const kept = keptRows(long, new Set(["S0", "S29", "S7"]));
  assert.equal(kept.length, mostRows);
  for (const key of ["S0", "S29", "S7"]) assert.ok(kept.includes(key), key);
  assert.deepEqual(kept, [...kept].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))), "still in order");
  const crowded = keptRows(long, new Set(long.slice(0, 28)), mostRows, new Set(["S0", "S29"]));
  assert.deepEqual([crowded.length, crowded.includes("S0"), crowded.includes("S29")], [mostRows, true, true], "where he gets off is never what's left out");
  assert.deepEqual(ticksFor(at(480), at(480 + 50)).map((one) => one.label), ["08:00", "08:10", "08:20", "08:30", "08:40", "08:50"]);
  assert.ok(ticksFor(at(480), at(480 + 400)).length <= 8);
});

test("the diagram compares the journeys put up last: stations down the side, each train a line, the change where two lines meet at one station, at most 4 run reads and none again while kept", async () => {
  const time = clock(at(7 * 60));
  const counted = counting(standInClient(time.now));
  const explorer = createTrainExplorer(counted.client, { now: time.now });
  const search = createJourneySearch(counted.client, { now: time.now });
  const facts: Record<string, unknown>[] = [];
  const diagram = createTrainDiagram(explorer, search, { now: time.now, log: (one) => facts.push(one) });
  assert.deepEqual([(await diagram.page(false)).state, (await diagram.page(false)).what], ["none", null]);
  await search.search(journeyAsk());
  search.show(journeyAsk());
  time.pass(1);
  const searched = counted.services();
  const page = await diagram.page(false);
  assert.deepEqual([page.kind, page.state, page.what, page.from, page.to, page.mode, page.time, page.day, page.standIn], ["traindiagram", "ok", "journeys", "Alpha Central", "Golf Lane", "after", "08:00", "today", true]);
  assert.ok(page.options.length >= 2 && page.options.length <= 3);
  const names = page.stations.map((one) => one.name);
  assert.equal(names[0], "Alpha Central");
  assert.equal(names[names.length - 1], "Golf Lane");
  assert.equal(page.stations[0].kind, "end");
  assert.ok(page.stations.some((one) => one.kind === "change"));
  assert.ok(page.meets.length >= 2, "each option with a change has a meeting");
  for (const meet of page.meets) {
    assert.equal(page.stations[meet.row].kind, "change");
    assert.ok(meet.departs >= meet.arrives && meet.ok);
    assert.equal(meet.minutes, Math.round((meet.departs - meet.arrives) / 60_000));
  }
  for (const line of page.lines) {
    for (let i = 1; i < line.ride.length; i += 1) assert.ok(line.ride[i][1] >= line.ride[i - 1][1], "time only goes forward along a line");
    assert.ok(line.ride.length >= 2);
  }
  assert.ok(page.lines.some((line) => line.ride.length > 2), "stops between the ends come from the run");
  assert.ok(page.startMs < Math.min(...page.lines.map((line) => line.ride[0][1])) && page.endMs > Math.max(...page.lines.map((line) => line.ride[line.ride.length - 1][1])));
  assert.ok(page.ticks.length > 0 && page.ticks.every((tick) => tick.ms >= page.startMs && tick.ms <= page.endMs));
  const first = counted.services() - searched;
  assert.ok(first > 0 && first <= mostDiagramReads, `${first} run reads`);
  assert.equal(page.endsOnly, page.lines.length - first, "trains not read yet are drawn from their ends");
  time.pass(1);
  const filled = await diagram.page(false);
  assert.ok(filled.lines.every((line) => line.full), "the next read fills in the rest");
  const reads = counted.services();
  assert.ok(reads - searched <= 2 * mostDiagramReads);
  await diagram.page(false);
  assert.equal(counted.services(), reads, "kept: no reads again within 2 minutes");
  time.pass(3);
  await diagram.page(false);
  assert.equal(counted.services(), reads, "a whole diagram is kept for the journeys page's ten minutes");
  time.pass(10);
  await diagram.page(false);
  assert.ok(counted.services() > reads, "read again once old");
  for (const one of facts) for (const value of Object.values(one)) assert.ok(typeof value === "number" || typeof value === "boolean" || ["journeys", "train", "failed"].includes(value as string), `log ${JSON.stringify(one)}`);
});

test("with too few reads left the diagram draws each train from where you get on and off only, and says how many", async () => {
  const time = clock(at(7 * 60));
  const client = standInClient(time.now, { minute: 9, hour: 100, day: 1000 });
  const explorer = createTrainExplorer(client, { now: time.now });
  const search = createJourneySearch(client, { now: time.now });
  await search.search(journeyAsk());
  search.show(journeyAsk());
  const page = await createTrainDiagram(explorer, search, { now: time.now }).page(false);
  assert.equal(page.state, "ok");
  assert.ok(page.endsOnly > 0);
  assert.ok(page.lines.every((line) => line.full || line.ride.length === 2));
});

test("a diagram still missing its middle stops takes in delays and cancellations all the same", async () => {
  const time = clock(at(7 * 60));
  const client = standInClient(time.now, { minute: 9, hour: 200, day: 1000 });
  let off = false;
  const cancelling = {
    ...client,
    service: async (...asked: Parameters<RttClient["service"]>) => {
      const run = await client.service(...asked);
      return !off ? run : { ...run, calls: run.calls.map((call) => ({ ...call, departure: call.departure === null ? null : { ...call.departure, cancelled: true } })) };
    },
  };
  const search = createJourneySearch(cancelling, { now: time.now });
  let searches = 0;
  const counted = { ...search, search: (...asked: Parameters<typeof search.search>) => ((searches += 1), search.search(...asked)) };
  counted.show(journeyAsk());
  const diagram = createTrainDiagram(createTrainExplorer(cancelling, { now: time.now }), counted, { now: time.now });
  assert.ok((await diagram.page(false)).endsOnly > 0);
  assert.equal(searches, 1);
  off = true;
  time.pass(11);
  await diagram.page(false);
  assert.equal(searches, 2, "a cancelled train means looking again");
});

test("a train put up after the journeys shows alone: its whole run down the side, the part you ride bright and the rest faint", async () => {
  const time = clock(at(7 * 60));
  const client = standInClient(time.now);
  const explorer = createTrainExplorer(client, { now: time.now });
  const search = createJourneySearch(client, { now: time.now });
  search.show(journeyAsk());
  time.pass(1);
  explorer.show({ from: "XCP", at: "08:21", day, to: "XEB" });
  const page = await createTrainDiagram(explorer, search, { now: time.now }).page(false);
  assert.deepEqual([page.what, page.from, page.to, page.time, page.mode], ["train", "Charlie Parkway", "Echo Bridge", "08:21", "train"]);
  assert.deepEqual(page.stations.map((one) => one.name), ["Alpha Central", "Bravo Junction", "Charlie Parkway", "Delta Road", "Echo Bridge", "Hotel Halt"]);
  assert.deepEqual(page.stations.map((one) => one.kind), ["stop", "stop", "end", "stop", "end", "stop"]);
  const line = page.lines[0];
  assert.deepEqual([line.ride[0][0], line.ride[line.ride.length - 1][0]], [2, 4]);
  assert.equal(line.before[0][0], 0);
  assert.equal(line.after[line.after.length - 1][0], 5);
  explorer.show({ from: "XCP", at: "08:22", day, to: null });
  const failed = await createTrainDiagram(explorer, undefined, { now: time.now }).page(false);
  assert.deepEqual([failed.state, failed.why], ["failed", "No train leaves there at 08:22"]);
});

test("journey parts fall back to the two ends when a run doesn't fit; trainParts carries times past midnight forward", () => {
  const option = { departs: "08:03", arrives: "08:20", departsMs: at(483), arrivesMs: at(500), minutes: 17, changes: 0, legs: [{ identity: "T1", date: day, headcode: "2A", operator: null, origin: "O", destination: "D", from: { code: "TQA", name: "Testford", booked: "08:03", expected: null, late: null, platform: null, confirmed: false }, to: { code: "TQB", name: "Example Parkway", booked: "08:20", expected: null, late: null, platform: null, confirmed: false }, departsMs: at(483), arrivesMs: at(500), minutes: 17 }], checks: [], fastest: true, fewest: true, tight: false, gone: false };
  const parts = journeyParts([option], new Map([["T1|2026-03-10", null]]));
  assert.deepEqual(parts.rides[0].stops.map((one) => [one.code, one.arriveMs, one.departMs]), [["TQA", null, at(483)], ["TQB", at(500), null]]);
  const laid = layDiagram(parts, at(470));
  assert.deepEqual(laid.lines[0].ride, [[0, at(483)], [1, at(500)]]);
  assert.equal(laid.endsOnly, 1);
  const late = { day, stops: [{ name: "A", code: "TQA", arrive: null, depart: { booked: "23:50", expected: null, actual: false, late: null }, asked: "from" }, { name: "B", code: "TQB", arrive: { booked: "00:10", expected: null, actual: false, late: null }, depart: null, asked: null }], train: { headcode: null, late: null, cancelled: false } } as unknown as Parameters<typeof trainParts>[0];
  const rides = trainParts(late).rides[0];
  assert.equal((rides.stops[1].arriveMs ?? 0) - (rides.stops[0].departMs ?? 0), 20 * 60_000);
});

test("station places join the route box's and the radar box's by code, find a station by code or a name only one has, and work as the map marks' station book", async () => {
  const route = placesOf([{ code: "TQA", name: "Testford", lon: -2.8, lat: 52.1 }, { code: "TQC", name: "Faraway Halt", lon: -1, lat: 54 }, { code: "TQD", name: "Twin", lon: -1.5, lat: 53 }], "Route credit");
  const radar = placesOf([{ code: "TQA", name: "Testford", lon: -2.8, lat: 52.1 }, { code: "TQB", name: "Example Parkway", lon: -2.7, lat: 52.2 }, { code: "TQE", name: "Twin", lon: -1.6, lat: 53.1 }], "Radar credit");
  const joined = joinPlaces([route, null, radar]);
  assert.equal(joined.kept, 5);
  assert.deepEqual(joined.positionOf("tqc"), { code: "TQC", name: "Faraway Halt", lon: -1, lat: 54 });
  assert.equal(joined.find("Example parkway")?.code, "TQB");
  assert.equal(joined.find("TQB")?.code, "TQB");
  assert.equal(joined.find("Twin"), null, "two stations with one name: neither");
  assert.deepEqual(joined.credits, ["Route credit", "Radar credit"]);
  const book = stationBook(placesReader([async () => route, async () => { throw new Error("unreadable"); }]));
  const ask = readMarksAsk({ by: "claude", marks: [{ kind: "pin", at: { station: "Faraway Halt" }, label: "Far" }] });
  assert.ok(!("refused" in ask));
  const resolved = await resolveMarks(ask as Exclude<typeof ask, { refused: string }>, { books: [book] }, false);
  assert.ok("marks" in resolved || "shapes" in resolved || !("refused" in resolved), JSON.stringify(resolved));
  assert.deepEqual(await book.find("Nowhere Junction"), null);
});

test("the route box keeps its own file in its own folder, up to 1,200 stations, and names RAIL_ROUTE_BOX when there are too many", async () => {
  const dir = await mkdtemp(join(tmpdir(), "route-stations-"));
  try {
    const block = (code: string, lon: number, lat: number) => `<StopPoint Status="active"><Place><Location><Translation><Longitude>${lon}</Longitude><Latitude>${lat}</Latitude></Translation></Location></Place><StopClassification><StopType>RLY</StopType><OffStreet><Rail><AnnotatedRailRef><CrsRef>${code}</CrsRef><StationName>Made-up ${code} Rail Station</StationName></AnnotatedRailRef></Rail></OffStreet></StopClassification></StopPoint>`;
    const xml = `<StopPoints>${block("TQA", -2.8, 52.1)}${block("TQC", -1, 54)}${block("TQF", 1.9, 52)}</StopPoints>`;
    const fetcher = (async () => new Response(xml, { status: 200 })) as typeof fetch;
    assert.equal(createRouteStations(undefined), undefined);
    assert.equal(createRouteStations({ diagram: true, map: false, routeBox: null }), undefined);
    const store = createRouteStations({ diagram: true, map: true, routeBox: { west: -3.5, south: 51.5, east: 0.5, north: 55 } }, { dir, fetcher });
    assert.ok(store !== undefined);
    assert.equal(await store.refresh(new Date()), true);
    const file = join(dir, routeStationsFolder, "stations.json");
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")).stations.map((one: { code: string }) => one.code), ["TQA", "TQC"]);
    assert.deepEqual((await store.places())?.positionOf("TQC"), { code: "TQC", name: "Made-up TQC", lon: -1, lat: 54 });
    const many = `<StopPoints>${Array.from({ length: 3 }, (_one, i) => block(`TQ${"ABC"[i]}`, -2, 52)).join("")}</StopPoints>`;
    async function* once() {
      yield many;
    }
    await assert.rejects(readStations(once(), { west: -3, south: 51, east: 0, north: 55 }, new Date(), 2, "RAIL_ROUTE_BOX"), /over 2 stations are in RAIL_ROUTE_BOX/);
    assert.equal(mostRouteStations, 1200);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a route line joins the stops with known places in order; unknown stops are left out and the line jumps past them as a gap; the dot is placed between two known stops only", () => {
  const places = joinPlaces([standInPlaces()]);
  const route = [{ code: "XAC", name: "Alpha Central" }, { code: "XBJ", name: "Bravo Junction" }, { code: "TQZ", name: "Unknown" }, { code: "XCP", name: "Charlie Parkway" }, { code: null, name: "No code" }, { code: "XDR", name: "Delta Road" }];
  const lines = routeLines(places, route);
  assert.deepEqual(lines.path, [[[1.6, 55.2], [2.2, 55.6]], [[2.65, 55.38]]].filter((one) => one.length > 1));
  assert.deepEqual(lines.gaps, [[[2.2, 55.6], [2.65, 55.38]], [[2.65, 55.38], [3.1, 55.15]]]);
  assert.equal(lines.known, 4);
  const between = dotOf(places, route, { kind: "between", stop: 0, next: 1, fraction: 0.5, reported: true }, at(480));
  assert.deepEqual(between, { at: [1.9, 55.4], kind: "between", reported: true, asOf: "08:00" });
  assert.equal(dotOf(places, route, { kind: "between", stop: 1, next: 2, fraction: 0.5, reported: false }, at(480)), null, "next stop has no place");
  assert.deepEqual(dotOf(places, route, { kind: "at", stop: 3, next: null, fraction: 0, reported: false }, at(480))?.at, [2.65, 55.38]);
  assert.equal(dotOf(places, route, { kind: "unknown", stop: null, next: null, fraction: 0, reported: false }, at(480)), null);
});

test("the train map draws the explorer's train and watched trains (each route read once a day, the dot from the watcher), none in guest mode, and the summary has no positions", async () => {
  const time = clock(at(8 * 60 + 20));
  const counted = counting(standInClient(time.now));
  const explorer = createTrainExplorer(counted.client, { now: time.now });
  explorer.show({ from: "XCP", at: "08:21", day, to: "XEB" });
  const watch = { id: "0a1b2c3d", kind: "train-due", from: "Echo Bridge", fromCode: "XEB", at: "08:20", day, to: null, toCode: null, minutes: 10, stop: "Echo Bridge", stopCode: "XEB", side: "leave", booked: "08:20", identity: "SD0820", date: day, departsMs: at(500), bookedMs: at(500), standIn: true, what: "x", hours: 3, createdAt: "", expiresAt: "", lastCheck: null, waitingToSend: false, now: { dot: { kind: "between", stop: "XEB", next: "XGL", fraction: 0.5, reported: false, at: new Date(at(8 * 60 + 24)).toISOString() } } } as unknown as WatcherView;
  const facts: Record<string, unknown>[] = [];
  const map = createTrainMap(explorer, placesReader([async () => standInPlaces()]), { now: time.now, watched: () => [watch], log: (one) => facts.push(one) });
  const page = await map.page(false);
  assert.deepEqual([page.kind, page.state, page.trains.length, page.places], ["trainmap", "ok", 2, 8]);
  const [shown, watched] = page.trains;
  assert.deepEqual([shown.source, shown.label, shown.tone, shown.known, shown.total], ["shown", "08:21 from Charlie Parkway", "accent", 6, 6]);
  assert.deepEqual(shown.stops.filter((one) => one.end).map((one) => one.name), ["Charlie Parkway", "Echo Bridge"]);
  assert.ok(shown.dot !== null);
  assert.deepEqual([watched.source, watched.label, watched.tone, watched.total], ["watch", "08:20 from Echo Bridge", "mint", 4]);
  assert.deepEqual(watched.dot, { at: [3.9, 55.675], kind: "between", reported: false, asOf: "08:24" });
  const reads = counted.services();
  await map.page(false);
  assert.ok(counted.services() <= reads + 1, "the watched train's route isn't read again");
  explorer.show({ from: "XCP", at: "08:21", day, to: null });
  assert.deepEqual((await map.page(false)).trains[0].stops.filter((one) => one.end).map((one) => one.name), ["Charlie Parkway", "Hotel Halt"], "with no stop asked for, where it ends is named");
  explorer.show({ from: "XCP", at: "08:21", day, to: "XEB" });
  const guest = await map.page(true);
  assert.deepEqual(guest.trains.map((one) => one.source), ["shown"], "no watched trains in guest mode");
  const summary = await map.summary(false);
  assert.equal(summary.note, mapNote);
  assert.deepEqual(summary.trains.map((one) => [one.source, one.stops, one.placed, one.dot]), [["shown", 6, 6, "placed"], ["watch", 4, 4, "placed"]]);
  assert.ok(!/lon|lat|\[\s*-?\d+\.\d+\s*,/.test(JSON.stringify(summary)), "no positions in the summary");
  assert.deepEqual(summaryOf({ ...page, trains: [] }).trains, []);
  for (const one of facts) for (const value of Object.values(one)) assert.ok(typeof value === "number" || typeof value === "boolean", `log ${JSON.stringify(one)}`);
});

test("routes: 404s that say which switch while off; the show body is strict; it opens the right page, refuses while private, and reads nothing it wasn't given", async () => {
  const time = clock(at(7 * 60));
  const client = standInClient(time.now);
  const explorer = createTrainExplorer(client, { now: time.now });
  const search = createJourneySearch(client, { now: time.now });
  const off = Fastify();
  await off.register(trainLinesRoutes, {});
  assert.deepEqual([(await off.inject({ method: "GET", url: "/diagram" })).statusCode, (await off.inject({ method: "GET", url: "/diagram" })).json()], [404, diagramOff]);
  assert.deepEqual((await off.inject({ method: "GET", url: "/map" })).json(), mapOff);
  assert.deepEqual((await off.inject({ method: "POST", url: "/show", payload: { view: "diagram" } })).json(), linesOff);
  const opened: [string, string][] = [];
  let privateNow = false;
  const open: OpenLines = (view, by) => {
    if (privateNow) return "private";
    opened.push([view, by]);
    return "opened";
  };
  const diagram = createTrainDiagram(explorer, search, { now: time.now });
  const app = Fastify();
  await app.register(trainLinesRoutes, { explorer, search, diagram, openDiagram: open });
  for (const bad of [{}, { view: "graph" }, { view: "diagram", extra: 1 }, { view: "diagram", by: "claude" }, { view: "diagram", train: { from: "XBJ", at: "08:12" }, journeys: { from: "XAC", to: "XGL" } }, { view: "map", journeys: { from: "XAC", to: "XGL" } }, { view: "diagram", train: { from: "XBJ", at: "08:12", by: "jarvis" } }, { view: "diagram", train: "XBJ" }, { view: "diagram", journeys: { from: "XAC", to: "XGL", hours: 2 } }]) assert.equal((await app.inject({ method: "POST", url: "/show", payload: bad })).statusCode, 400, JSON.stringify(bad));
  assert.equal(typeof readLinesBody({ view: "diagram", train: { from: "XBJ", at: "08:12", day: 3 } }), "string");
  assert.deepEqual((await app.inject({ method: "POST", url: "/show", payload: { view: "map" } })).json(), mapOff);
  assert.equal((await app.inject({ method: "POST", url: "/show", payload: { view: "diagram", train: { from: "XBJ", at: "8:12" } } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/show", payload: { view: "diagram", train: { from: "XCP", at: "08:22" } } })).statusCode, 404);
  const shown = await app.inject({ method: "POST", url: "/show", payload: { view: "diagram", by: "jarvis", journeys: { from: "XAC", to: "XGL", leave: "08:00" } } });
  assert.deepEqual([shown.statusCode, shown.json().asked, shown.json().view], [200, "journeys", "diagram"]);
  assert.deepEqual(opened, [["diagram", "jarvis"]]);
  assert.deepEqual([search.shown()?.from, search.shown()?.to, search.shown()?.after], ["XAC", "XGL", "08:00"]);
  assert.equal((await app.inject({ method: "POST", url: "/show", payload: { view: "diagram" } })).json().asked, "shown");
  privateNow = true;
  assert.deepEqual((await app.inject({ method: "POST", url: "/show", payload: { view: "diagram" } })).json(), linesPrivate);
  const read = (await app.inject({ method: "GET", url: "/diagram" })).json() as DiagramPage;
  assert.equal(read.what, "journeys");
  const noWall = Fastify();
  await noWall.register(trainLinesRoutes, { explorer, diagram });
  assert.deepEqual((await noWall.inject({ method: "POST", url: "/show", payload: { view: "diagram" } })).json(), diagramWallOff);
  const mapNoWall = Fastify();
  await mapNoWall.register(trainLinesRoutes, { explorer, map: createTrainMap(explorer, placesReader([])) });
  assert.deepEqual((await mapNoWall.inject({ method: "POST", url: "/show", payload: { view: "map" } })).json(), mapWallOff);
  assert.equal((await mapNoWall.inject({ method: "GET", url: "/map" })).json().state, "none");
});

test("wiring: nothing without the switches; the pages need the wall (and the map, for the map), the station book only with the map line, the stand-in's own places with the stand-in", async () => {
  const time = clock(at(7 * 60));
  const explorer: TrainExplorer = createTrainExplorer(standInClient(time.now), { now: time.now });
  const open = () => "opened" as const;
  assert.deepEqual(trainLinesFor({ explorer, wall: true, wallMap: true, open }), { routes: {} });
  assert.deepEqual(trainLinesFor({ settings: { diagram: true, map: true, routeBox: null }, wall: true, wallMap: true, open }), { routes: {} });
  const both = trainLinesFor({ settings: { diagram: true, map: true, routeBox: null }, explorer, wall: true, wallMap: true, open });
  assert.ok(both.diagram !== undefined && both.map !== undefined && both.books?.length === 1 && both.routes.openDiagram !== undefined && both.routes.openMap !== undefined);
  assert.deepEqual(await both.books?.[0].find("Golf Lane"), [3.6, 55.85]);
  const noMap = trainLinesFor({ settings: { diagram: true, map: true, routeBox: null }, explorer, wall: true, wallMap: false, open });
  assert.ok(noMap.diagram !== undefined && noMap.map === undefined && noMap.routes.map !== undefined && noMap.routes.openMap === undefined);
  const noWall = trainLinesFor({ settings: { diagram: true, map: false, routeBox: null }, explorer, wall: false, wallMap: true, open });
  assert.ok(noWall.diagram === undefined && noWall.routes.diagram !== undefined && noWall.routes.openDiagram === undefined && noWall.books === undefined);
  assert.deepEqual(linePages, { diagram: "traindiagram", map: "trainmap" });
});

test("a watched train whose route can't be read yet (too few reads left) still shows: its station, the dot's two stations and the dot", async () => {
  const time = clock(at(8 * 60 + 20));
  const client = standInClient(time.now, { minute: 2, hour: 100, day: 1000 });
  const explorer = createTrainExplorer(client, { now: time.now });
  const dot = { kind: "between" as const, stop: "XEB", next: "XGL", fraction: 0.5, reported: false, at: new Date(at(8 * 60 + 24)).toISOString() };
  const watch = { id: "0a1b2c3d", kind: "train-due", from: "Echo Bridge", fromCode: "XEB", stop: "Echo Bridge", stopCode: "XEB", at: "08:20", identity: "SD0820", date: day, now: { dot } } as unknown as WatcherView;
  const page = await createTrainMap(explorer, placesReader([async () => standInPlaces()]), { now: time.now, watched: () => [watch] }).page(false);
  assert.deepEqual(page.trains.map((one) => [one.source, one.total, one.dot?.at]), [["watch", 2, [3.9, 55.675]]]);
  assert.deepEqual(guessedRoute({ fromCode: "XAC", from: "Alpha Central", stopCode: "XEB", stop: "Echo Bridge" }, { ...dot, stop: "XBJ", next: "XCP" }).map((one) => one.code), ["XAC", "XBJ", "XCP", "XEB"]);
  assert.deepEqual(guessedRoute({ fromCode: "XAC", from: "Alpha Central", stopCode: "XAC", stop: "Alpha Central" }, null).map((one) => one.code), ["XAC"]);
});

test("when the train put up can't be read, the map with a watched train on it says why, and keeps the last it had of that train beside the watched one's newest dot", async () => {
  const time = clock(at(8 * 60 + 30));
  const explorer = createTrainExplorer(standInClient(time.now), { now: time.now });
  explorer.show({ from: "XCP", at: "08:21", day, to: "XEB" });
  let failing = true;
  const flaky = { ...explorer, run: async (...asked: Parameters<typeof explorer.run>) => {
    if (failing) throw new RttError("unreachable", "Realtime Trains couldn't be reached (no connection)");
    return explorer.run(...asked);
  } };
  let fraction = 0.2;
  const watched = () => [{ kind: "train-due", from: "Echo Bridge", fromCode: "XEB", at: "08:20", day, stop: "Echo Bridge", stopCode: "XEB", identity: "SD0820", date: day, now: { state: "running", dot: { kind: "between", stop: "XEB", next: "XGL", fraction, reported: false, at: new Date(time.now()).toISOString() } } } as unknown as WatcherView];
  const why = "Couldn't get the train from Realtime Trains: Realtime Trains couldn't be reached (no connection)";
  const map = createTrainMap(flaky, placesReader([async () => standInPlaces()]), { now: time.now, watched });
  const missing = await map.page(false);
  assert.deepEqual([missing.state, missing.why, missing.trains.map((one) => one.source)], ["ok", why, ["watch"]]);
  failing = false;
  time.pass(4);
  const whole = await map.page(false);
  assert.deepEqual([whole.why, whole.trains.map((one) => one.source)], [null, ["shown", "watch"]]);
  failing = true;
  fraction = 0.8;
  time.pass(4);
  const kept = await map.page(false);
  assert.deepEqual([kept.state, kept.why], ["ok", why]);
  assert.deepEqual(kept.trains[0], whole.trains[0], "as it last was, with the time of its dot");
  assert.notDeepEqual(kept.trains[1].dot, whole.trains[1].dot, "the watched train still moves");
  assert.equal((await map.summary(false)).why, why);
  explorer.show({ from: "XAC", at: "08:33", day, to: null });
  assert.deepEqual((await map.page(false)).trains.map((one) => one.source), ["watch"], "never another train in its place");
});

test("left up on the wall for an hour of 3-second polls, the diagram and the map cost few reads, through the same kept page and shared reserve as the explorer's own pages", async () => {
  const time = clock(at(7 * 60));
  const counted = counting(standInClient(time.now));
  const explorer = createTrainExplorer(counted.client, { now: time.now });
  const search = createJourneySearch(counted.client, { now: time.now });
  const diagram = createTrainDiagram(explorer, search, { now: time.now });
  search.show(journeyAsk());
  for (let poll = 0; poll < 1_200; poll += 1) {
    assert.equal((await diagram.page(false)).state, "ok");
    time.pass(0.05);
  }
  const diagramReads = counted.services();
  assert.ok(diagramReads <= 60, `the journeys diagram cost ${diagramReads} run reads in an hour`);
  const allReads = 800 - counted.client.budget().left.day;
  assert.ok(allReads - diagramReads <= 6, `${allReads - diagramReads} reads besides the runs: one search, never a new one`);
  const mapTime = clock(at(7 * 60));
  const mapCounted = counting(standInClient(mapTime.now));
  const mapExplorer = createTrainExplorer(mapCounted.client, { now: mapTime.now });
  const map = createTrainMap(mapExplorer, placesReader([async () => standInPlaces()]), { now: mapTime.now });
  mapExplorer.show({ from: "XAC", at: "08:33", day, to: "XEB" });
  for (let poll = 0; poll < 1_200; poll += 1) {
    await map.page(false);
    mapTime.pass(0.05);
  }
  assert.ok(mapCounted.services() <= 21, `the map cost ${mapCounted.services()} run reads in an hour`);
});

test("the diagram's run reads stop at the shared reserve, which watched trains raise", async () => {
  const time = clock(at(7 * 60));
  const budget = createBudget(time.now);
  const client = createRttClient(standInRtt, { fetcher: createRttStandIn(time.now), now: time.now, budget });
  assert.equal(canRead(client), true);
  budget.addReserve(() => 75);
  assert.equal(canRead(client), false);
});

test("a train over midnight keeps its minutes on the night the clocks change", () => {
  const over = (from: string) => ({ day: from, stops: [{ name: "A", code: "TQA", arrive: null, depart: { booked: "23:50", expected: null, actual: false, late: null }, asked: "from" }, { name: "B", code: "TQB", arrive: { booked: "04:10", expected: null, actual: false, late: null }, depart: null, asked: null }], train: { headcode: null, late: null, cancelled: false } }) as unknown as Parameters<typeof trainParts>[0];
  const minutes = (from: string) => {
    const { stops } = trainParts(over(from)).rides[0];
    return ((stops[1].arriveMs ?? 0) - (stops[0].departMs ?? 0)) / 60_000;
  };
  assert.deepEqual([minutes("2026-10-24"), minutes("2027-03-27"), minutes("2026-11-24")], [320, 200, 260]);
});

test("a train boarded after midnight that set off before it, or due before midnight and running late past it, is drawn on its own night", () => {
  const stop = (name: string, arrive: string | null, depart: string | null, more: object = {}) => {
    const times = (text: string | null) => (text === null ? null : { booked: text.split(" ")[0], expected: text.split(" ")[1] ?? null, actual: false, late: null });
    return { name, code: null, arrive: times(arrive), depart: times(depart), cancelled: false, asked: null, ...more };
  };
  const drawn = (stops: object[]) => {
    const { stops: laid, board } = trainParts({ day, stops, train: { headcode: null, late: null, cancelled: false } } as unknown as Parameters<typeof trainParts>[0]).rides[0];
    return { board, times: laid.map((one) => [one.arriveMs, one.departMs].map((ms) => (ms === null ? null : (ms - at(0)) / 60_000))) };
  };
  assert.deepEqual(drawn([stop("A", null, "23:30"), stop("B", "23:58", "00:01"), stop("C", "00:04", "00:05", { asked: "from" }), stop("D", "00:20", null)]), { board: 2, times: [[null, -30], [-2, 1], [4, 5], [20, null]] });
  assert.deepEqual(drawn([stop("A", null, "23:40 23:56"), stop("B", "23:54 00:09", "23:55 00:10", { asked: "from" }), stop("C", "00:10 00:25", null)]).times, [[null, 1436], [1449, 1450], [1465, null]]);
  assert.deepEqual(drawn([stop("A", null, "23:30"), stop("B", "00:04", "00:05", { asked: "from", cancelled: true }), stop("C", "00:20", null)]).times, [[null, -30], [null, null], [20, null]], "a stop it skips still says which night it is");
});

test("the diagram and the map say when the train put up is a bus or cancelled, and a watched one that's cancelled", async () => {
  const time = clock(at(8 * 60 + 20));
  const client = standInClient(time.now);
  const explorer = createTrainExplorer(client, { now: time.now });
  explorer.show({ from: "XCP", at: "08:21", day, to: "XEB" });
  const changed = (more: object) => ({ ...explorer, run: async (...asked: Parameters<typeof explorer.run>) => {
    const view = await explorer.run(...asked);
    return { ...view, train: { ...view.train, ...more } };
  } });
  const watch = { kind: "train-due", from: "Echo Bridge", fromCode: "XEB", at: "08:20", day, stop: "Echo Bridge", stopCode: "XEB", identity: "SD0820", date: day, now: { state: "cancelled", dot: null } } as unknown as WatcherView;
  const labels = async (more: object, watched: WatcherView[] = []) => (await createTrainMap(changed(more), placesReader([async () => standInPlaces()]), { now: time.now, watched: () => watched }).page(false)).trains.map((one) => one.label);
  assert.deepEqual(await labels({}), ["08:21 from Charlie Parkway"]);
  assert.deepEqual(await labels({ bus: true }), ["08:21 bus from Charlie Parkway"]);
  assert.deepEqual(await labels({ cancelled: true }, [watch]), ["08:21 from Charlie Parkway, cancelled", "08:20 from Echo Bridge, cancelled"]);
  assert.equal((await createTrainDiagram(changed({ bus: true }), undefined, { now: time.now }).page(false)).bus, true);
  assert.equal((await createTrainDiagram(changed({}), undefined, { now: time.now }).page(false)).bus, undefined);
});

const phoneAsk = { from: "XAC", at: "08:33", day, to: "XEB" };
const watchedAt = (from: string, code: string, leaves: string, identity: string) => ({ kind: "train-due", from, fromCode: code, at: leaves, day, stop: "Golf Lane", stopCode: "XGL", identity, date: day, now: { state: "running", dot: { kind: "at", stop: code, next: null, fraction: 0, reported: true, at: new Date(at(8 * 60 + 30)).toISOString() } } }) as unknown as WatcherView;

test("the phone's map draws the train he asked for with its stops and dot, and the trains he's watching, and leaves what's on the wall alone", async () => {
  const time = clock(at(8 * 60 + 50));
  const explorer = createTrainExplorer(standInClient(time.now), { now: time.now });
  explorer.show({ from: "XCP", at: "08:21", day, to: "XEB" });
  const map = createTrainMap(explorer, placesReader([async () => standInPlaces()]), { now: time.now, watched: () => [watchedAt("Echo Bridge", "XEB", "08:20", "SD0820"), watchedAt("Alpha Central", "XAC", "08:33", "SA0833")] });
  const wall = await map.page(false);
  const page = await map.look(phoneAsk, false);
  assert.deepEqual([page.state, page.why, page.trains.map((one) => [one.source, one.label])], ["ok", null, [["shown", "08:33 from Alpha Central"], ["watch", "08:20 from Echo Bridge"]]], "a watched train that's the one he asked for is drawn once");
  assert.ok(page.trains[0].stops.length >= 5 && page.trains[0].known === page.trains[0].total);
  assert.deepEqual([page.trains[0].dot?.kind, page.trains[0].dot?.asOf, typeof page.trains[0].dot?.reported], ["between", "08:50", "boolean"]);
  assert.deepEqual([explorer.shown()?.from, await map.page(false)], ["XCP", wall], "the wall still has its own train");
  assert.deepEqual((await map.look(phoneAsk, true)).trains.map((one) => one.source), ["shown"], "no watched trains in guest mode");
  assert.deepEqual((await map.look(null, false)).trains.map((one) => one.source), ["watch", "watch"], "with none asked for, the ones he's watching");
  assert.deepEqual([(await map.look(null, true)).state, (await map.look(null, true)).trains], ["none", []]);
  const early = await map.look({ ...phoneAsk, at: "09:33" }, true);
  assert.equal(early.trains[0].dot?.kind, "waiting", "one that hasn't left yet waits at its first station");
});

test("the phone's map left open for an hour reads no more than the wall's, and with the hub's reads held back it uses only what's kept and asks nothing outside", async () => {
  const time = clock(at(8 * 60 + 20));
  const counted = counting(standInClient(time.now));
  const map = createTrainMap(createTrainExplorer(counted.client, { now: time.now }), placesReader([async () => standInPlaces()]), { now: time.now });
  for (let poll = 0; poll < 120; poll += 1) {
    await map.look(phoneAsk, false);
    time.pass(0.5);
  }
  assert.ok(counted.services() > 5 && counted.services() <= 21, `${counted.services()} run reads in an hour`);
  let asked = 0;
  const standIn = createRttStandIn(time.now);
  const budget = createBudget(time.now);
  const client = createRttClient(standInRtt, { fetcher: async (...sent) => {
    asked += 1;
    return standIn(...sent);
  }, now: time.now, budget });
  const explorer = createTrainExplorer(client, { now: time.now });
  let held = 75;
  budget.addReserve(() => held);
  const low = createTrainMap(explorer, placesReader([async () => standInPlaces()]), { now: time.now });
  const none = await low.look(phoneAsk, false);
  assert.deepEqual([none.state, none.why, asked], ["failed", heldBack, 0]);
  held = 0;
  assert.equal((await low.look(phoneAsk, false)).why, heldBack, "not tried again on every ask");
  time.pass(0.5);
  await explorer.run(phoneAsk, false);
  const before = asked;
  held = 75;
  assert.deepEqual([(await low.look(phoneAsk, false)).trains.length, asked], [1, before], "one he's just looked up is drawn from what's kept");
  time.pass(4);
  const stale = await low.look(phoneAsk, false);
  assert.deepEqual([stale.trains[0].dot?.asOf, stale.why, asked], [londonAsOf(time.now() - 4 * 60_000), heldBack, before], "then as it last was, with its time and why it's no newer");
  held = 0;
  time.pass(4);
  const again = await low.look(phoneAsk, false);
  assert.deepEqual([again.why, again.trains[0].dot?.asOf], [null, londonAsOf(time.now())]);
});

test("a look that starts with one read to spare stops at the reserve part-way instead of going past it", async () => {
  const time = clock(at(8 * 60 + 20));
  let asked = 0;
  const standIn = createRttStandIn(time.now);
  const budget = createBudget(time.now);
  const client = createRttClient(standInRtt, { fetcher: async (...sent) => {
    asked += 1;
    return standIn(...sent);
  }, now: time.now, budget });
  const base = budget.reserve();
  budget.addReserve(() => 79 - base);
  const page = await createTrainMap(createTrainExplorer(client, { now: time.now }), placesReader([async () => standInPlaces()]), { now: time.now }).look(phoneAsk, false);
  assert.deepEqual([asked, page.trains.length, page.why], [1, 0, heldBack]);
});

function londonAsOf(ms: number): string {
  return new Date(ms).toISOString().slice(11, 16);
}

test("the phone's map is for the phone's own login: strict about what's asked, nothing while locked down, no train home with guests here, and it opens nothing on the wall", async () => {
  const time = clock(Date.now());
  const today = londonDayOf(time.now());
  const explorer = createTrainExplorer(standInClient(time.now), { now: time.now });
  const opened: string[] = [];
  const looked: unknown[] = [];
  const made = createTrainMap(explorer, placesReader([async () => standInPlaces()]), { now: time.now });
  const map = { ...made, look: async (ask: Parameters<typeof made.look>[0], guest: boolean) => (looked.push([ask, guest]), made.look(null, guest)) };
  let caller: Caller = "login";
  let guest = false;
  let locked = false;
  const open = async (options: LinesRouteOptions) => {
    const app = Fastify();
    app.addHook("onRequest", async (request) => {
      request.caller = caller;
    });
    await app.register(trainLinesRoutes, options);
    return async (query = "") => {
      const got = await app.inject({ method: "GET", url: `/phone${query}` });
      return { code: got.statusCode, body: got.json(), stored: got.headers["cache-control"] };
    };
  };
  const mine: unknown[] = [];
  const get = await open({ explorer, map, openMap: () => (opened.push("map"), "opened"), guest: () => guest, locked: () => locked, mine: async (way, leaves, hidden) => (mine.push([way, leaves, hidden]), leaves === "08:00" ? null : { ...phoneAsk, day: today }) });
  for (const other of ["hub", "jarvis", "wall", "deckbuilder", "location", "none"] as const) {
    caller = other;
    assert.deepEqual([(await get()).code, (await get()).body], [403, phoneMapOnly], other);
  }
  caller = "login";
  assert.deepEqual([(await (await open({}))()).code, (await (await open({}))()).body], [404, mapOff]);
  for (const bad of ["?from=XAC", "?from=XAC&at=8:33", "?at=08:33", "?from=XAC&at=08:33&by=jarvis", "?mine=out", "?mine=there&at=08:33", "?mine=out&at=25:00", "?mine=out&at=08:33&from=XAC", "?from=XAC&from=XBJ&at=08:33"]) assert.equal((await get(bad)).code, 400, bad);
  assert.deepEqual(looked, []);
  const got = await get(`?from=XAC&at=08:33&to=XEB`);
  assert.deepEqual([got.code, got.body.kind, got.stored], [200, "trainmap", "no-store"]);
  await get("?mine=home&at=17:14");
  await get();
  assert.deepEqual(looked, [[{ from: "XAC", at: "08:33", day: today, to: "XEB" }, false], [{ ...phoneAsk, day: today }, false], [null, false]]);
  assert.deepEqual([(await get("?mine=out&at=08:00")).code, (await get("?mine=out&at=08:00")).body], [404, phoneMapNone]);
  guest = true;
  assert.deepEqual([(await get("?mine=home&at=17:14")).code, (await get("?mine=home&at=17:14")).body], [409, phoneMapGuest]);
  mine.length = 0;
  assert.equal((await get("?mine=out&at=08:31")).code, 200);
  assert.deepEqual(mine, [["out", "08:31", true]]);
  guest = false;
  locked = true;
  assert.deepEqual([(await get()).code, (await get()).body], [423, trainsLocked]);
  assert.deepEqual([opened, explorer.shown()], [[], null]);
});
