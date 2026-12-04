import assert from "node:assert/strict";
import { test } from "node:test";
import { dominates, keepBest, minuteMs, optionsAfter, optionsBy, prepareTimetable, scanEarliest, scanLatest, type Connection, type Journey } from "./csa.js";

const m = (minutes: number) => minutes * minuteMs;

type Stop = { at: string; arrive: number; depart: number; board?: boolean; alight?: boolean };
type Trip = { id: string; stops: Stop[] };

function connectionsOf(trips: readonly Trip[]): Connection[] {
  return trips.flatMap((trip) => trip.stops.slice(0, -1).map((stop, i) => ({ trip: trip.id, from: stop.at, to: trip.stops[i + 1].at, departs: m(stop.depart), arrives: m(trip.stops[i + 1].arrive), board: stop.board, alight: trip.stops[i + 1].alight })));
}

function line(id: string, ...stops: [string, number, number?][]): Trip {
  return { id, stops: stops.map(([at, arrive, depart]) => ({ at, arrive, depart: depart ?? arrive })) };
}

function rides(journey: Journey<Connection> | null): string[] {
  return journey === null ? [] : journey.steps.map((step) => (step.kind === "ride" ? `${step.enter.trip}:${step.enter.from}-${step.exit.to}` : `walk:${step.from}-${step.to}`));
}

const network = [line("T1", ["A", 0], ["B", 10, 11], ["C", 20, 21], ["D", 30]), line("T2", ["B", 14], ["E", 24], ["F", 34]), line("T3", ["B", 16], ["E", 22], ["F", 28]), line("T4", ["C", 25], ["F", 33]), line("T5", ["A", 5], ["F", 50])];

test("a connection is one hop of one train between two stops; the scan takes them in departure order once and gives each station its earliest arrival", () => {
  const table = prepareTimetable(connectionsOf(network));
  assert.deepEqual(table.byDeparture.map((one) => one.departs), [...table.byDeparture.map((one) => one.departs)].sort((a, b) => a - b));
  const scan = scanEarliest(table, "A", 0, { changeMs: m(3) });
  assert.deepEqual(scan.arrival("D"), { arrives: m(30), trips: 1 }, "staying on the same train needs no change time");
  assert.deepEqual(scan.arrival("F"), { arrives: m(28), trips: 2 });
  assert.deepEqual(rides(scan.journeyTo("F")), ["T1:A-B", "T3:B-F"], "the 16 from B: 10 in plus 3 to change is 13, so the 14 and the 16 both make it and the 16 gets there first");
  assert.deepEqual(scan.journeyTo("A"), null, "no journey to where you already are");
  assert.deepEqual([...scan.reached().keys()].sort(), ["A", "B", "C", "D", "E", "F"]);
});

test("the change rule: a change needs arrival plus the change minutes no later than the next train leaves, exactly enough is enough, and the start needs none", () => {
  const exact = scanEarliest(prepareTimetable(connectionsOf(network)), "A", 0, { changeMs: m(6) });
  assert.deepEqual(rides(exact.journeyTo("F")), ["T1:A-B", "T3:B-F"], "10 in, 6 to change: the 16 leaves on the dot");
  const short = scanEarliest(prepareTimetable(connectionsOf(network)), "A", 0, { changeMs: (station) => (station === "B" ? m(7) : m(5)) });
  assert.deepEqual(rides(short.journeyTo("F")), ["T1:A-C", "T4:C-F"], "a minute short at B, so it changes at C instead (20 in, 5 to change, 25 out)");
  assert.equal(short.arrival("F")?.arrives, m(33));
  assert.deepEqual(rides(scanEarliest(prepareTimetable(connectionsOf(network)), "A", 0, { changeMs: m(7) }).journeyTo("F")), ["T5:A-F"], "seven everywhere misses both changes, so only the direct train is left");
  const late = scanEarliest(prepareTimetable(connectionsOf(network)), "A", 0, { changeMs: (station) => (station === "C" ? m(10) : m(7)) });
  assert.deepEqual(rides(late.journeyTo("F")), ["T5:A-F"], "change times per station: with ten at C and seven at B, only the direct train is left");
  const startNow = scanEarliest(prepareTimetable(connectionsOf([line("X", ["A", 0], ["B", 5])])), "A", 0, { changeMs: m(30) });
  assert.equal(startNow.arrival("B")?.arrives, m(5), "the first train needs no change time, however long the change time");
  const tooEarly = scanEarliest(prepareTimetable(connectionsOf([line("X", ["A", 0], ["B", 5])])), "A", m(1), { changeMs: 0 });
  assert.equal(tooEarly.arrival("B"), null, "a train that's left before you start isn't caught");
});

test("one change at most: with two trips allowed a journey needing a second change isn't found, and with one trip only direct trains count", () => {
  const chain = [line("P", ["A", 0], ["B", 10]), line("Q", ["B", 15], ["C", 25]), line("R", ["C", 30], ["D", 40])];
  const table = prepareTimetable(connectionsOf(chain));
  assert.equal(scanEarliest(table, "A", 0, { changeMs: m(2) }).arrival("D"), null, "A to D needs two changes");
  assert.equal(scanEarliest(table, "A", 0, { changeMs: m(2), mostTrips: 3 }).arrival("D")?.arrives, m(40), "with three trips it's found");
  assert.equal(scanEarliest(table, "A", 0, { changeMs: m(2) }).arrival("C")?.trips, 2);
  assert.deepEqual(scanEarliest(prepareTimetable(connectionsOf(network)), "A", 0, { changeMs: m(3), mostTrips: 1 }).arrival("F"), { arrives: m(50), trips: 1 }, "direct only");
  assert.deepEqual(scanEarliest(prepareTimetable(connectionsOf(network)), "A", 0, { changeMs: m(3) }).arrival("F", 1), { arrives: m(50), trips: 1 }, "or capped when read");
  assert.equal(scanLatest(table, "D", m(60), { changeMs: m(2) }).departure("A"), null, "the reverse scan is limited the same way");
});

test("a fewer-trip boarding later on the same train wins: riding from the origin beats reaching that train through a change", () => {
  const trips = [line("S", ["A", 0], ["B", 5]), line("L", ["B", 8], ["A", 12, 13], ["C", 20])];
  const scan = scanEarliest(prepareTimetable(connectionsOf(trips)), "A", 0, { changeMs: m(1) });
  assert.deepEqual(scan.arrival("C"), { arrives: m(20), trips: 1 });
  assert.deepEqual(rides(scan.journeyTo("C")), ["L:A-C"]);
});

test("set-down-only and pick-up-only stops, avoided trains and closed stations", () => {
  const trips: Trip[] = [{ id: "U", stops: [{ at: "A", arrive: 0, depart: 0 }, { at: "B", arrive: 10, depart: 11, alight: false }, { at: "C", arrive: 20, depart: 20 }] }, { id: "V", stops: [{ at: "B", arrive: 15, depart: 15 }, { at: "D", arrive: 25, depart: 25 }] }];
  const table = prepareTimetable(connectionsOf(trips));
  const scan = scanEarliest(table, "A", 0, { changeMs: 0 });
  assert.equal(scan.arrival("B"), null, "pick-up only at B: no getting off");
  assert.equal(scan.arrival("C")?.arrives, m(20), "but the train carries on");
  assert.equal(scan.arrival("D"), null, "so no change at B either");
  const pickUp = prepareTimetable(connectionsOf([{ id: "W", stops: [{ at: "A", arrive: 0, depart: 0, board: false }, { at: "B", arrive: 5, depart: 5 }] }]));
  assert.equal(scanEarliest(pickUp, "A", 0, { changeMs: 0 }).arrival("B"), null, "set down only at A: no getting on");
  const base = prepareTimetable(connectionsOf(network));
  assert.deepEqual(rides(scanEarliest(base, "A", 0, { changeMs: m(3), avoidTrips: new Set(["T3", "T4"]) }).journeyTo("F")), ["T1:A-B", "T2:B-F"], "cancelled trains are left out");
  assert.deepEqual(rides(scanEarliest(base, "A", 0, { changeMs: m(3), avoidStations: new Set(["B"]) }).journeyTo("F")), ["T1:A-C", "T4:C-F"], "a closed station can't be a change, but trains still run through it");
  assert.equal(scanEarliest(base, "A", 0, { changeMs: m(3), avoidStations: new Set(["B"]) }).arrival("D")?.arrives, m(30));
});

test("walks between stations: a walk replaces the change time and can start or end a journey", () => {
  const trips = [line("G", ["A", 0], ["B", 10]), line("H", ["C", 14], ["D", 20])];
  const table = prepareTimetable(connectionsOf(trips));
  const footpaths = [{ from: "B", to: "C", ms: m(4) }];
  const scan = scanEarliest(table, "A", 0, { changeMs: m(10), footpaths });
  assert.equal(scan.arrival("D")?.arrives, m(20));
  assert.deepEqual(rides(scan.journeyTo("D")), ["G:A-B", "walk:B-C", "H:C-D"]);
  assert.equal(scanEarliest(table, "A", 0, { changeMs: 0, footpaths: [{ from: "B", to: "C", ms: m(5) }] }).arrival("D"), null, "a five-minute walk misses the 14");
  const back = scanLatest(table, "D", m(20), { changeMs: m(10), footpaths });
  assert.equal(back.departure("A")?.arrives, 0);
  assert.deepEqual(rides(back.journeyFrom("A")), ["G:A-B", "walk:B-C", "H:C-D"]);
  const start = scanEarliest(table, "Z", 0, { changeMs: 0, footpaths: [{ from: "Z", to: "C", ms: m(3) }] });
  assert.deepEqual(rides(start.journeyTo("D")), ["walk:Z-C", "H:C-D"]);
});

test("arrive by: the reverse scan takes connections latest arrival first and gives the latest you can leave and still make it", () => {
  const table = prepareTimetable(connectionsOf(network));
  const scan = scanLatest(table, "F", m(34), { changeMs: m(3) });
  assert.deepEqual(scan.departure("A"), { arrives: m(0), trips: 2 });
  assert.deepEqual(rides(scan.journeyFrom("F")), []);
  assert.equal(scan.journeyFrom("F"), null);
  assert.deepEqual(rides(scan.journeyFrom("B")), ["T3:B-F"], "from B the 16 leaves later than the 14 and still gets in by 34");
  assert.deepEqual(rides(scanLatest(table, "F", m(34), { changeMs: m(3), avoidTrips: new Set(["T3"]) }).journeyFrom("B")), ["T2:B-F"]);
  assert.equal(scanLatest(table, "F", m(50), { changeMs: m(3) }).departure("A")?.arrives, m(5), "by 50 the direct 05 is the latest");
  assert.equal(scanLatest(table, "F", m(27), { changeMs: m(3) }).departure("A"), null, "nothing gets in by 27");
  assert.equal(scanLatest(table, "F", m(28), { changeMs: m(7) }).departure("A"), null, "with seven minutes at B the 16 is missed, so nothing by 28");
});

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function randomTrips(random: () => number): Trip[] {
  const stations = ["A", "B", "C", "D", "E", "F"];
  return Array.from({ length: 10 }, (_one, n) => {
    const pool = [...stations].sort(() => random() - 0.5);
    const count = 2 + Math.floor(random() * 4);
    let time = Math.floor(random() * 60);
    const stops: Stop[] = [];
    for (let i = 0; i < count; i += 1) {
      const arrive = time;
      const depart = arrive + Math.floor(random() * 3);
      stops.push({ at: pool[i], arrive, depart, board: random() > 0.1, alight: random() > 0.1 });
      time = depart + 1 + Math.floor(random() * 15);
    }
    return { id: `R${n}`, stops };
  });
}

function legsOf(trips: readonly Trip[]) {
  return trips.flatMap((trip) => trip.stops.flatMap((on, i) => trip.stops.slice(i + 1).map((off) => ({ trip: trip.id, from: on.at, to: off.at, departs: m(on.depart), arrives: m(off.arrive), board: on.board !== false && i < trip.stops.length - 1, alight: off.alight !== false }))));
}

function bruteEarliest(trips: readonly Trip[], from: string, to: string, after: number, change: number, mostTrips: number): number | null {
  const legs = legsOf(trips).filter((one) => one.board && one.alight);
  let best: number | null = null;
  for (const first of legs) {
    if (first.from !== from || first.departs < after) continue;
    if (first.to === to) best = best === null ? first.arrives : Math.min(best, first.arrives);
    if (mostTrips < 2) continue;
    for (const second of legs) if (second.trip !== first.trip && second.from === first.to && second.departs >= first.arrives + change && second.to === to) best = best === null ? second.arrives : Math.min(best, second.arrives);
  }
  return best;
}

function bruteLatest(trips: readonly Trip[], from: string, to: string, by: number, change: number): number | null {
  const legs = legsOf(trips).filter((one) => one.board && one.alight);
  let best: number | null = null;
  for (const first of legs) {
    if (first.from !== from) continue;
    if (first.to === to && first.arrives <= by) best = best === null ? first.departs : Math.max(best, first.departs);
    for (const second of legs) if (second.trip !== first.trip && second.from === first.to && second.departs >= first.arrives + change && second.to === to && second.arrives <= by) best = best === null ? first.departs : Math.max(best, first.departs);
  }
  return best;
}

test("checked against every journey worked out by hand: 300 made-up timetables, every pair of stations, direct and with one change, earliest arrival and latest departure agree", () => {
  const random = seeded(241);
  let compared = 0;
  let found = 0;
  for (let round = 0; round < 300; round += 1) {
    const trips = randomTrips(random);
    const table = prepareTimetable(connectionsOf(trips));
    const change = m(Math.floor(random() * 4));
    const after = m(Math.floor(random() * 30));
    const by = m(40 + Math.floor(random() * 60));
    for (const from of ["A", "B", "C"]) {
      const forward = scanEarliest(table, from, after, { changeMs: change });
      const direct = scanEarliest(table, from, after, { changeMs: change, mostTrips: 1 });
      for (const to of ["D", "E", "F"]) {
        const want = bruteEarliest(trips, from, to, after, change, 2);
        assert.equal(forward.arrival(to)?.arrives ?? null, want, `round ${round} ${from}-${to} earliest`);
        assert.equal(direct.arrival(to)?.arrives ?? null, bruteEarliest(trips, from, to, after, change, 1), `round ${round} ${from}-${to} direct`);
        const journey = forward.journeyTo(to);
        if (journey !== null) {
          found += 1;
          assert.ok(journey.departs >= after && journey.arrives === want && journey.trips <= 2);
          const rideSteps = journey.steps.filter((step) => step.kind === "ride");
          for (let i = 1; i < rideSteps.length; i += 1) {
            const before = rideSteps[i - 1];
            const next = rideSteps[i];
            if (before.kind === "ride" && next.kind === "ride") {
              assert.equal(before.exit.to, next.enter.from, "each change is at one station");
              assert.ok(next.enter.departs >= before.exit.arrives + change, "and keeps the change time");
            }
          }
        }
        assert.equal(scanLatest(table, to, by, { changeMs: change }).departure(from)?.arrives ?? null, bruteLatest(trips, from, to, by, change), `round ${round} ${from}-${to} latest`);
        compared += 1;
      }
    }
  }
  assert.equal(compared, 2700);
  assert.ok(found > 500, `enough journeys exist to mean something (${found})`);
});

test("options: leaving after gives the next few, each leaving as late as it can for its arrival; arriving by gives the last few that make it; none is beaten on all three of leaving, arriving and changes", () => {
  const regular = Array.from({ length: 8 }, (_one, n) => line(`A${n}`, ["A", n * 15], ["B", n * 15 + 9, n * 15 + 10], ["C", n * 15 + 30])).concat(Array.from({ length: 4 }, (_one, n) => line(`C${n}`, ["B", n * 30 + 14], ["D", n * 30 + 27]))).concat([line("SLOW", ["A", 2], ["D", 80])]);
  const table = prepareTimetable(connectionsOf(regular));
  const after = optionsAfter(table, "A", "D", 0, { changeMs: m(3) }, 4);
  assert.ok(after.length >= 3);
  for (let i = 1; i < after.length; i += 1) assert.ok(after[i].departs >= after[i - 1].departs, "sorted by leaving");
  for (const one of after) for (const other of after) assert.ok(!dominates(other, one));
  assert.deepEqual(after.map((one) => [one.departs / minuteMs, one.arrives / minuteMs, one.trips]), [[0, 27, 2], [2, 80, 1], [30, 57, 2], [60, 87, 2], [90, 117, 2]], "the 00:15 would also make the 00:57, but the 00:30 leaves later for the same arrival, so 00:15 is dropped; the slow direct one stays, since nothing else needs no change");
  assert.ok(!after.some((one) => one.departs === m(15)));
  const by = optionsBy(table, "A", "D", m(90), { changeMs: m(3) }, 3);
  assert.ok(by.every((one) => one.arrives <= m(90)));
  assert.equal(Math.max(...by.map((one) => one.departs)), m(60), "the 01:00 is the last that makes 01:30");
  const withDirect = optionsAfter(prepareTimetable(connectionsOf([...regular, line("FAST", ["A", 1], ["D", 28])])), "A", "D", 0, { changeMs: m(3) }, 4);
  assert.ok(withDirect.some((one) => one.trips === 1), "a direct train that isn't beaten is offered");
});

test("keepBest drops repeats and journeys beaten on leaving, arriving and changes", () => {
  const ride = (trip: string, departs: number, arrives: number): Journey<Connection> => ({ from: "A", to: "B", departs, arrives, trips: 1, steps: [{ kind: "ride", enter: { trip, from: "A", to: "B", departs, arrives }, exit: { trip, from: "A", to: "B", departs, arrives } }] });
  const kept = keepBest([ride("x", 10, 20), ride("x", 10, 20), ride("y", 5, 20), ride("z", 12, 30)]);
  assert.deepEqual(kept.map((one) => one.steps[0].kind === "ride" ? one.steps[0].enter.trip : ""), ["x", "z"]);
});
