import assert from "node:assert/strict";
import { test } from "node:test";
import { readBoard } from "../trains/board.js";
import { monthLines, monthsBefore, monthStats, reliableLeastDays, reliableOf, worstOf } from "./month.js";
import { after, caughtLink, freshSeen, isLate, journeyOf, lateFrom, lateOf, noteSighting, pickTaken, sightingOfBoard, sightingOfJourneys, timetabledLink, type CommuteJourney, type SeenConnection, type SeenTrain, type Sighting, type WaySettings } from "./record.js";

const plain: WaySettings = { way: "morning", start: 7 * 60, end: 8 * 60 + 30, from: 6 * 60 + 45, until: 9 * 60 + 30, walk: null, planned: "07:14", walkTo: 0 };
const changing: WaySettings = { ...plain, walk: 5 };

function train(leaves: string, expected = "On time", more: Partial<SeenTrain> = {}): SeenTrain {
  return { leaves, expected, cancelled: false, arrives: null, arrivesExpected: null, platform: null, ...more };
}

function leg(leaves: string, arrives: string, more: Partial<SeenConnection> = {}): SeenConnection {
  return { leaves, expected: "On time", cancelled: false, arrives, arrivesExpected: "On time", ...more };
}

function journeyFrom(settings: WaySettings, sightings: Sighting[], tap: { minutes: number; leaves: string | null } | null = null): CommuteJourney | null {
  const seen = freshSeen(settings);
  for (const one of sightings) noteSighting(seen, one, settings);
  seen.tap = tap;
  return journeyOf("2026-12-02", seen, settings);
}

test("late means 5 minutes or more, as Phil said, and a train's lateness is never below 0 or a word", () => {
  assert.equal(lateFrom, 5);
  assert.deepEqual([isLate(4), isLate(5), isLate(null)], [false, true, false]);
  assert.equal(lateOf("07:14", "On time"), 0);
  assert.equal(lateOf("07:14", "07:21"), 7);
  assert.equal(lateOf("07:14", "07:10"), 0);
  assert.equal(lateOf("07:14", "Delayed"), null);
  assert.equal(lateOf("23:58", "00:04"), 6);
  assert.equal(after("23:50", "00:10"), 20);
});

test("a board's departures and a journey's two boards become one shape, with the change's legs only for a journey", () => {
  assert.deepEqual(sightingOfBoard({ from: "A", to: "B", departures: [{ due: "07:14", expected: "07:20", platform: "2", cancelled: false, reason: null, destination: "Example Town" }], buses: 0, messages: [] }), { trains: [train("07:14", "07:20", { platform: "2" })], connections: null });
  const boards = { arrivals: { from: "A", via: "C", legs: [{ leaves: "07:14", expected: "On time", cancelled: false, bus: false, reason: null, arrives: "07:40", arrivesExpected: "07:42", platform: "5" }], messages: [] }, departures: { to: "B", legs: [{ leaves: "07:46", expected: "On time", platform: "1", destination: null, arrives: "08:10", arrivesExpected: "On time", cancelled: false, bus: false, reason: null }], messages: [] } };
  assert.deepEqual(sightingOfJourneys(boards), { trains: [train("07:14", "On time", { arrives: "07:40", arrivesExpected: "07:42" })], connections: [leg("07:46", "08:10")] }, "5 is where it comes in at the change, not where he got on");
});

test("a bus listed with the trains is still on the board the log reads, so it isn't missed for the train after it", () => {
  const read = readBoard({ crs: "AAA", trainServices: [{ std: "07:14", etd: "On time", platform: "BUS" }, { std: "07:44", etd: "On time", platform: "2" }] }, { from: "AAA", to: "BBB" });
  assert.deepEqual(sightingOfBoard(read), { trains: [train("07:14", "On time"), train("07:44", "On time", { platform: "2" })], connections: null });
});

test("with no tap, the train taken is the usual one, its lateness the last time the board gave before it left, and only trains in the window are kept", () => {
  const journey = journeyFrom(plain, [{ trains: [train("06:40"), train("07:14", "07:18"), train("07:44")], connections: null }, { trains: [train("07:14", "07:21"), train("07:44")], connections: null }]);
  assert.deepEqual(journey, { day: "2026-12-02", way: "morning", planned: "07:14", taken: "07:14", by: "usual", late: 7, cancelled: false, change: null, lost: 7, platform: null, ride: null, tram: null, trains: [{ due: "07:14", late: 7, cancelled: false }, { due: "07:44", late: 0, cancelled: false }] });
});

test("a cancelled usual train is counted as cancelled, and the next one running is taken instead", () => {
  const journey = journeyFrom(plain, [{ trains: [train("07:14", "Cancelled", { cancelled: true }), train("07:44", "07:49")], connections: null }]);
  assert.equal(journey?.cancelled, true);
  assert.deepEqual([journey?.taken, journey?.by, journey?.late, journey?.lost], ["07:44", "usual", 5, 5]);
  assert.deepEqual(journey?.trains[0], { due: "07:14", late: null, cancelled: true });
});

test("a tap takes the train it names, or else the first one still to leave after the tap and the walk", () => {
  const trains = [train("07:14", "07:21"), train("07:31"), train("07:44")];
  assert.deepEqual(pickTaken(trains, plain, { minutes: 7 * 60 + 30, leaves: null }), { train: trains[1], by: "tap" });
  assert.deepEqual(pickTaken(trains, { ...plain, walkTo: 5 }, { minutes: 7 * 60 + 30, leaves: null }), { train: trains[2], by: "tap" });
  assert.deepEqual(pickTaken(trains, plain, { minutes: 7 * 60 + 10, leaves: null }), { train: trains[0], by: "tap" }, "the late 07:14 still counts as leaving after a 07:10 tap");
  assert.deepEqual(pickTaken(trains, plain, { minutes: 7 * 60 + 30, leaves: "07:14" }), { train: trains[0], by: "tap" });
  assert.equal(pickTaken(trains, { ...plain, planned: null }, null), null, "with no usual train and no tap, the train taken isn't known");
  const journey = journeyFrom({ ...plain, planned: null }, [{ trains, connections: null }]);
  assert.deepEqual([journey?.taken, journey?.by, journey?.late, journey?.lost, journey?.trains.length], [null, null, null, null, 3]);
});

test("with a change, the timetabled connection is the earliest in after the walk, the one caught is worked out from the times last shown, and the minutes lost are at the end of the journey", () => {
  const late = train("07:14", "07:18", { arrives: "07:40", arrivesExpected: "07:47" });
  const connections = [leg("07:43", "08:05"), leg("07:46", "08:10"), leg("07:58", "08:20", { arrivesExpected: "08:22" })];
  assert.equal(timetabledLink(late, connections, 5)?.leaves, "07:46", "07:43 leaves under the 5-minute walk");
  assert.equal(caughtLink(late, connections, 5)?.leaves, "07:58");
  const journey = journeyFrom(changing, [{ trains: [late], connections }]);
  assert.deepEqual(journey?.change, { planned: "07:46", caught: "07:58", made: false, late: 2 });
  assert.deepEqual([journey?.late, journey?.lost], [7, 12], "late at the change, and 12 minutes lost at the end: 08:22 instead of 08:10");
  const onTime = journeyFrom(changing, [{ trains: [train("07:14", "On time", { arrives: "07:40", arrivesExpected: "On time" })], connections }]);
  assert.deepEqual([onTime?.change, onTime?.lost, onTime?.late], [{ planned: "07:46", caught: "07:46", made: true, late: 0 }, 0, 0]);
});

test("a cancelled connection is a change missed, and a connection that left the board keeps its last times", () => {
  const into = train("07:14", "On time", { arrives: "07:40", arrivesExpected: "On time" });
  const journey = journeyFrom(changing, [{ trains: [into], connections: [leg("07:46", "08:10"), leg("07:58", "08:20")] }, { trains: [into], connections: [leg("07:46", "08:10", { cancelled: true, expected: "Cancelled" })] }]);
  assert.deepEqual(journey?.change, { planned: "07:46", caught: "07:58", made: false, late: 0 });
  assert.equal(journey?.lost, 10);
  const cancelled = journeyFrom({ ...changing, planned: null }, [{ trains: [into], connections: [leg("07:46", "08:10")] }], null);
  assert.deepEqual(cancelled?.change, { planned: null, caught: null, made: null, late: null }, "with no train known, the change isn't known either");
});

test("an earlier connection running late that gets him in sooner is a change made, and one he only got because he'd missed his own isn't", () => {
  const late803 = (expected: string, arrivesExpected: string) => leg("08:03", "08:13", { expected, arrivesExpected });
  const onTime = train("07:14", "On time", { arrives: "08:00", arrivesExpected: "On time" });
  const sooner = journeyFrom(changing, [{ trains: [onTime], connections: [late803("08:10", "08:20"), leg("08:12", "08:25")] }]);
  assert.deepEqual([sooner?.change, sooner?.lost], [{ planned: "08:12", caught: "08:03", made: true, late: 7 }, 0]);
  const missed = journeyFrom(changing, [{ trains: [train("07:14", "07:34", { arrives: "08:00", arrivesExpected: "08:20" })], connections: [late803("08:26", "08:36"), leg("08:12", "08:25")] }]);
  assert.deepEqual([missed?.change?.caught, missed?.change?.made, missed?.lost], ["08:03", false, 11], "the 08:12 had gone by the time he got there");
  const cancelled = journeyFrom(changing, [{ trains: [onTime], connections: [late803("08:10", "08:20"), leg("08:12", "08:25", { cancelled: true, expected: "Cancelled" })] }]);
  assert.deepEqual([cancelled?.change?.caught, cancelled?.change?.made], ["08:03", false], "a cancelled one is still a change missed");
});

test("trams aren't counted: every journey keeps an empty slot for the tram leg", () => {
  assert.equal(journeyFrom(plain, [{ trains: [train("07:14")], connections: null }])?.tram, null);
  assert.equal(journeyFrom(plain, [{ trains: [train("06:10")], connections: null }]), null, "no train in the window, no journey");
});

function made(day: string, more: Partial<CommuteJourney> = {}): CommuteJourney {
  return { day, way: "morning", planned: "07:14", taken: "07:14", by: "usual", late: 0, cancelled: false, change: null, lost: 0, platform: null, ride: null, tram: null, trains: [{ due: "07:14", late: 0, cancelled: false }], ...more };
}

test("a month counts trains late, minutes lost, cancellations and changes missed, from that month's journeys only", () => {
  const journeys = [
    made("2026-11-30", { late: 9, lost: 9 }),
    made("2026-12-01", { late: 6, lost: 6, change: { planned: "07:46", caught: "07:58", made: false, late: 5 } }),
    made("2026-12-02", { change: { planned: "07:46", caught: "07:46", made: true, late: 0 } }),
    made("2026-12-03", { taken: null, by: null, late: null, lost: null, cancelled: true }),
    made("2026-12-03", { way: "evening", planned: null, late: 4, lost: 4 }),
  ];
  const stats = monthStats("2026-12", journeys);
  assert.deepEqual({ ...stats, reliable: null, worst: null }, { month: "2026-12", journeys: 4, known: 3, trains: 5, late: 2, cancelled: 1, lost: 10, changes: { made: 1, missed: 1 }, reliable: null, worst: null });
  assert.equal(monthStats("2026-10", journeys).changes, null, "no change in a month is null, not 0 of 0");
  assert.deepEqual(monthLines("2026-12", journeys, 2), [{ month: "2026-11", journeys: 1, late: 1, lost: 9 }, { month: "2026-12", journeys: 4, late: 2, lost: 10 }]);
  assert.deepEqual(monthsBefore("2026-02", 3), ["2025-12", "2026-01", "2026-02"]);
});

test("the most reliable train is the one most often on time over at least three days, then the least late on average", () => {
  assert.equal(reliableLeastDays, 3);
  const day = (n: number, trains: CommuteJourney["trains"]) => made(`2026-12-0${n}`, { trains });
  const journeys = [
    day(1, [{ due: "07:14", late: 6, cancelled: false }, { due: "07:44", late: 0, cancelled: false }, { due: "08:14", late: 0, cancelled: false }]),
    day(2, [{ due: "07:14", late: 0, cancelled: false }, { due: "07:44", late: 2, cancelled: false }, { due: "08:14", late: 1, cancelled: false }]),
    day(3, [{ due: "07:14", late: null, cancelled: true }, { due: "07:44", late: 1, cancelled: false }, { due: "08:14", late: 0, cancelled: false }]),
    day(4, [{ due: "08:30", late: 0, cancelled: false }]),
  ];
  assert.deepEqual(reliableOf(journeys), { way: "morning", train: "08:14", days: 3, onTime: 3, averageLate: 0.3 });
  assert.equal(reliableOf(journeys.slice(3)), null, "a train seen on fewer than three days isn't ranked");
});

test("a day a train was cancelled or its lateness wasn't known isn't counted as on time in its average", () => {
  const seen = (due: string, lates: (number | "cancelled" | null)[]) => lates.map((late, n) => made(`2026-12-0${n + 1}`, { trains: [{ due, late: late === "cancelled" ? null : late, cancelled: late === "cancelled" }] }));
  assert.equal(reliableOf(seen("07:14", [20, null, null, null]))?.averageLate, 20);
  assert.equal(reliableOf(seen("07:14", [0, 4, "cancelled"]))?.averageLate, 2);
  const often = seen("07:14", [20, null, "cancelled"]);
  const little = seen("07:44", [7, 7, 7]);
  assert.deepEqual([reliableOf([...often, ...little])?.train, worstOf([...often, ...little])?.train], ["07:44", "07:14"], "7 minutes each day beats 20 minutes and two days it wasn't there");
  const never = seen("07:14", ["cancelled", "cancelled", null]);
  assert.equal(reliableOf(never), null, "one that was never seen to run isn't the most reliable");
  assert.deepEqual(worstOf([...never, ...little]), { way: "morning", train: "07:14", days: 3, onTime: 0, averageLate: null });
});

test("the worst train needs three days like the best, must have let him down at least once, and is never the only train there is", () => {
  const day = (date: string, late714: number, late744: number, cancelled = false) => made(date, { trains: [{ due: "07:14", late: late714, cancelled: false }, { due: "07:44", late: late744, cancelled }] });
  const month = [day("2026-12-01", 0, 9), day("2026-12-02", 1, 0), day("2026-12-03", 0, 7)];
  assert.deepEqual(worstOf(month), { way: "morning", train: "07:44", days: 3, onTime: 1, averageLate: 5.3 });
  assert.equal(worstOf(month.slice(0, 2)), null, "two days aren't enough to say");
  assert.equal(worstOf([day("2026-12-01", 0, 4), day("2026-12-02", 1, 0), day("2026-12-03", 0, 3)]), null, "nothing late, so nothing's the worst");
  assert.equal(worstOf([made("2026-12-01", { trains: [{ due: "07:14", late: 9, cancelled: false }] }), made("2026-12-02"), made("2026-12-03")]), null, "one train on its own is both, so neither is said");
  assert.equal(worstOf([day("2026-12-01", 0, 0, true), day("2026-12-02", 0, 0), day("2026-12-03", 0, 0)])?.train, "07:44", "a cancelled one counts");
});

test("a journey keeps its platform after the board drops it, and its ride only when the arrival was seen", () => {
  const journey = journeyFrom(plain, [{ trains: [train("07:14", "On time", { platform: "3" })], connections: null }, { trains: [train("07:14", "07:16")], connections: null }]);
  assert.deepEqual([journey?.platform, journey?.ride], ["3", null], "a plain board never says when it gets in");
  const joined = journeyFrom(changing, [{ trains: [train("07:14", "07:20", { arrives: "07:40", arrivesExpected: "07:41" })], connections: [leg("07:46", "08:10", { arrivesExpected: "08:12" })] }]);
  assert.equal(joined?.ride, 52, "07:20 to 08:12");
  assert.equal(sightingOfBoard({ from: "A", to: "B", departures: [{ due: "07:14", expected: "On time", platform: "Bus", cancelled: false, reason: null, destination: null }], buses: 0, messages: [] }).trains[0].platform, null);
});
