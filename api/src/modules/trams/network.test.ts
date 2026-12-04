import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleFeed, sampleStops } from "./fixtures.js";
import { buildTimetable } from "./gtfs.js";
import { isNetwork, metresBetween, mostPathPoints, projectStops, thinPath, fittedPath, type LonLat, type NetworkFacts, type TramNetwork } from "./network.js";
import { linesFrom, radarFeed } from "./radar-fixtures.js";
import { isTimetable, matches } from "./timetable.js";

const built = new Date("2026-11-30T03:00:00.000Z");
const none = { out: null, home: null };

async function network(files = radarFeed): Promise<TramNetwork> {
  const timetable = await buildTimetable(linesFrom(files), none, built, true);
  assert.ok(timetable.network !== undefined);
  return timetable.network;
}

test("with the radar off the kept timetable is exactly as before: no network key and the same JSON", async () => {
  const plain = await buildTimetable(linesFrom(sampleFeed), sampleStops, built);
  const off = await buildTimetable(linesFrom(sampleFeed), sampleStops, built, false);
  assert.equal("network" in plain, false);
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
  const on = await buildTimetable(linesFrom(sampleFeed), sampleStops, built, true);
  assert.deepEqual({ ...on, network: undefined }, { ...plain, network: undefined });
});

test("the network keeps each tram station once (platforms joined to their station, placed from the station or its platforms), never a bus stop, with every platform's code pointing at its station", async () => {
  const kept = await network();
  assert.deepEqual(kept.stations.map((one) => one.name).sort(), ["Alder Cross", "Birch Lane", "Cedar Hill", "Dell End", "Elm Quay"]);
  const birch = kept.stations.find((one) => one.name === "Birch Lane");
  assert.deepEqual(birch?.at, [3.02, 55]);
  assert.ok(!kept.stations.some((one) => one.name.includes("Bus")));
  const alder = kept.stations.findIndex((one) => one.name === "Alder Cross");
  assert.equal(kept.codes["ST-A1"], alder);
  assert.equal(kept.codes["ST-A2"], alder);
  assert.equal(kept.codes["ST-A"], alder);
  assert.equal("BS-1" in kept.codes, false);
});

test("trips that call at the same stations towards the same end are one pattern, busiest first, with average minutes between stops and every trip's service and start", async () => {
  const kept = await network();
  assert.deepEqual(kept.patterns.map((one) => [one.to, one.stops.length, one.trips.length]), [["Dell End", 4, 3], ["Alder Cross", 4, 1], ["Elm Quay", 4, 1]]);
  const east = kept.patterns[0];
  assert.deepEqual(east.minutes, [0, 2, 4.3, 6.3]);
  assert.deepEqual(east.trips, [["ALL", 480], ["ALL", 490], ["LATE", 1438]]);
  assert.equal(kept.patterns[1].to, "Alder Cross", "the headsign's (… Metrolink) is dropped");
});

test("shapes.txt draws the line where a trip has a shape near every stop; otherwise it's straight lines between the stops", async () => {
  const kept = await network();
  const [east, west, quay] = kept.patterns;
  assert.equal(kept.shapes, true);
  assert.equal(east.shaped, true);
  assert.equal(west.shaped, true);
  assert.ok(east.path.length > 10);
  assert.equal(quay.shaped, false);
  assert.deepEqual(quay.path, quay.stops.map((index) => kept.stations[index].at));
  assert.deepEqual(quay.at, [0, 1, 2, 3]);
  for (const pattern of [east, west]) {
    pattern.stops.forEach((station, index) => assert.ok(metresBetween(pattern.path[pattern.at[index]], kept.stations[station].at) < 60, `stop ${index} sits on the line`));
  }
  const { "shapes.txt": _shapes, ...noShapes } = radarFeed;
  const straight = await network(noShapes);
  assert.equal(straight.shapes, false);
  assert.ok(straight.patterns.every((one) => !one.shaped && one.path.length === one.stops.length));
  const far = radarFeed["shapes.txt"].replace(/^SE,([\d.]+),/gm, (_all, lat: string) => `SE,${(Number(lat) + 0.01).toFixed(6)},`);
  const off = await network({ ...radarFeed, "shapes.txt": far });
  assert.equal(off.patterns[0].shaped, false, "a shape over 400 m from a stop isn't trusted");
});

test("the network's numbers are told for the logs: counts only", async () => {
  let told: NetworkFacts | null = null;
  await buildTimetable(linesFrom(radarFeed), none, built, true, (facts) => (told = facts));
  assert.deepEqual(told, { stations: 5, patterns: 3, shaped: 2, points: (await network()).patterns.reduce((sum, one) => sum + one.path.length, 0), trips: 5, dropped: 0 });
  assert.ok(Object.values(told ?? {}).every((value) => typeof value === "number"));
});

test("the services the network's trips use are kept, so a radar-only timetable still knows which days they run", async () => {
  const timetable = await buildTimetable(linesFrom(radarFeed), none, built, true);
  assert.deepEqual(Object.keys(timetable.services).sort(), ["ALL", "LATE"]);
  const plain = await buildTimetable(linesFrom(radarFeed), none, built);
  assert.deepEqual(Object.keys(plain.services), []);
});

test("thinning keeps every stop's point and the ends, drops points closer than 20 m, and a path too long is thinned harder until it fits", () => {
  const path: LonLat[] = Array.from({ length: 101 }, (_, index) => [3 + index * 0.0001, 55]);
  const thinned = thinPath(path, [0, 37, 100]);
  assert.ok(thinned.path.length < 40);
  assert.deepEqual(thinned.at.map((index) => thinned.path[index]), [path[0], path[37], path[100]].map((one) => [Math.round(one[0] * 1e5) / 1e5, one[1]]));
  const long: LonLat[] = Array.from({ length: 30_000 }, (_, index) => [3 + index * 0.0004, 55]);
  const fitted = fittedPath(long, [0, 29_999]);
  assert.ok(fitted.path.length <= mostPathPoints);
  assert.deepEqual(fitted.at, [0, fitted.path.length - 1]);
});

test("stops are placed on a shape in order, never backwards, and a stop far from it fails the shape", () => {
  const shape: LonLat[] = [[3, 55], [3.01, 55], [3.02, 55], [3.01, 55.0001], [3, 55.0001]];
  assert.deepEqual(projectStops(shape, [[3, 55], [3.02, 55], [3, 55.0001]]), [0, 2, 4]);
  assert.equal(projectStops(shape, [[3, 55], [3, 55.1]]), null);
});

test("a kept network is checked strictly when read back: bad places, indexes out of range, minutes going backwards, wrong trip shapes and extra codes are refused", async () => {
  const kept = await network();
  assert.equal(isNetwork(kept), true);
  const copy = () => JSON.parse(JSON.stringify(kept)) as TramNetwork;
  const broken: ((one: TramNetwork) => void)[] = [
    (one) => (one.stations[0].at = [200, 55]),
    (one) => (one.patterns[0].stops[0] = 99),
    (one) => (one.patterns[0].minutes = [0, 3, 2, 4]),
    (one) => (one.patterns[0].at = [0, 1]),
    (one) => (one.patterns[0].trips[0] = ["ALL", 3000]),
    (one) => (one.codes["ST-Z"] = 77),
    (one) => (one.patterns[0].path = [[3, 55]]),
    (one) => (one.stations[0].name = "x".repeat(61)),
  ];
  for (const change of broken) {
    const one = copy();
    change(one);
    assert.equal(isNetwork(one), false);
  }
  const timetable = await buildTimetable(linesFrom(radarFeed), none, built, true);
  assert.equal(isTimetable(timetable), true);
  assert.equal(isTimetable({ ...timetable, network: { ...kept, patterns: "no" } }), false);
});

test("a timetable kept without the network isn't used once the radar is on, and one with it isn't used once it's off, so the next check downloads again", async () => {
  const withNetwork = await buildTimetable(linesFrom(radarFeed), none, built, true);
  const without = await buildTimetable(linesFrom(radarFeed), none, built);
  assert.equal(matches(withNetwork, { ...none, network: true }), true);
  assert.equal(matches(without, { ...none, network: true }), false);
  assert.equal(matches(withNetwork, none), false);
  assert.equal(matches(without, none), true);
});
