import assert from "node:assert/strict";
import { test } from "node:test";
import { createTrainAlerts, type AlertSettings } from "../trains/alerts.js";
import type { Board } from "../trains/board.js";
import type { Connection, Journey, JourneyBoards, Journeys } from "../trains/journeys.js";
import type { Notification } from "../notify/notifier.js";
import type { TramBoard, TramsView } from "./board.js";
import { arrivalOf, tramWaitMs, eveningTramLines, morningTramLines, tramAfter, tramLines, tramOfTrain, tramWords, withTramLegs, withTrams } from "./legs.js";

const at = (hours: number, minutes: number) => hours * 60 + minutes;
const tram = (leaves: string, inMinutes = 0) => ({ leaves, inMinutes, destination: "Example Quay", platform: null, status: "due" as const, carriages: null });
const board = (...times: string[]): TramBoard => ({ from: "Example Square", to: "Example Quay", trams: times.map((one) => tram(one)), message: null, updated: null, stale: false });
const view = (out: TramBoard, home: TramBoard = board()): TramsView => ({ at: "2026-12-01T08:30:00.000Z", change: 8, out, home });
const best = (arrives: string, arrivesExpected = "On time"): Connection => ({ leaves: "08:10", expected: "On time", platform: "4", destination: null, arrives, arrivesExpected, change: 6, bus: false, reason: null });
const journey = (leaves: string, connection: Connection | null, cancelled = false): Journey => ({ leaves, expected: "On time", cancelled, bus: false, reason: null, arrives: "08:01", arrivesExpected: "On time", platform: null, tight: null, best: connection, fallback: null });

test("the tram after a train is the first one leaving at least the change minutes after the train gets in", () => {
  assert.deepEqual(tramAfter("08:40", board("08:42", "08:47", "08:48", "08:54"), 8, at(8, 30)), { leaves: "08:48", inMinutes: 0, destination: "Example Quay", platform: null, catch: 8, tight: false });
});

test("with none far enough after it, the earliest that leaves a minute or more after it is given as tight, and none at all is null", () => {
  assert.deepEqual(tramAfter("08:40", board("08:39", "08:40", "08:43", "08:45"), 8, at(8, 30))?.leaves, "08:43");
  assert.equal(tramAfter("08:40", board("08:39", "08:43"), 8, at(8, 30))?.tight, true);
  assert.equal(tramAfter("08:40", board("08:39", "08:40"), 8, at(8, 30)), null);
  assert.equal(tramAfter("09:40", board("08:39", "08:43"), 8, at(8, 30)), null);
  assert.equal(tramAfter(null, board("08:50"), 8, at(8, 30)), null);
  assert.equal(tramAfter("8:40", board("08:50"), 8, at(8, 30)), null);
});

test("a stale board gives no tram, in the rows, the morning lines or the evening line", () => {
  const old = { ...board("08:48"), stale: true };
  assert.equal(tramAfter("08:40", old, 8, at(8, 30)), null);
  assert.deepEqual(eveningTramLines(view(board(), { ...board("17:32"), stale: true })), []);
});

test("in summer time the row's tram is counted on London's clock", () => {
  const journeys: Journeys = { from: "Alpha", via: "Gamma", to: "Beta", walk: 3, journeys: [journey("07:14", best("08:40"))], messages: [] };
  const joined = withTramLegs(journeys, view(board("08:48")), new Date("2026-07-01T07:30:00Z"));
  assert.deepEqual(joined.journeys[0].tram, { leaves: "08:48", inMinutes: 0, destination: "Example Quay", platform: null, catch: 8, tight: false });
});

test("a tram read that never answers still gives the train times within the wait, with the tram null, and the tram read starts with the board's", async () => {
  const journeys: Journeys = { from: "Alpha", via: "Gamma", to: "Beta", walk: 3, journeys: [journey("07:14", best("08:40"))], messages: [] };
  const order: string[] = [];
  const started = Date.now();
  const slowBoard = async () => {
    order.push("board asked");
    await new Promise((resolve) => setTimeout(resolve, 20));
    order.push("board read");
    return journeys;
  };
  const read = await withTrams(slowBoard, () => (order.push("trams asked"), new Promise<TramsView>(() => {})), () => new Date("2026-12-01T08:30:00Z"), 50)();
  assert.ok(Date.now() - started < 1_000);
  assert.deepEqual((read as Journeys & { journeys: { tram: unknown }[] }).journeys[0].tram, null);
  assert.ok(order.indexOf("trams asked") < order.indexOf("board read"), order.join(", "));
});

test("it works across midnight", () => {
  assert.deepEqual(tramAfter("23:55", board("00:01", "00:05"), 8, at(23, 50))?.leaves, "00:05");
});

test("the train's arrival is the best connection's expected time, or its timetable when on time, and nothing for a cancelled train or one with no connection or time", () => {
  assert.equal(arrivalOf(journey("07:14", best("08:40", "08:43"))), "08:43");
  assert.equal(arrivalOf(journey("07:14", best("08:40"))), "08:40");
  assert.equal(arrivalOf(journey("07:14", best("08:40", "Delayed"))), null);
  assert.equal(arrivalOf(journey("07:14", best("08:40"), true)), null);
  assert.equal(arrivalOf(journey("07:14", null)), null);
  assert.equal(arrivalOf({ ...journey("07:14", null), tight: best("08:36", "08:37") }), "08:37");
  assert.equal(arrivalOf({ ...journey("07:14", best("08:40")), tight: best("08:36") }), "08:40");
});

test("each journey row gets its tram, and a row whose tram isn't on the board, or with TfGM unread, gets null", () => {
  const journeys: Journeys = { from: "Alpha", via: "Gamma", to: "Beta", walk: 3, journeys: [journey("07:14", best("08:40")), journey("07:44", best("09:40"))], messages: [] };
  const now = new Date("2026-12-01T08:30:00Z");
  const joined = withTramLegs(journeys, view(board("08:48")), now);
  assert.deepEqual(joined.journeys.map((row) => row.tram?.leaves ?? null), ["08:48", null]);
  assert.deepEqual(withTramLegs(journeys, null, now).journeys.map((row) => row.tram), [null, null]);
  assert.deepEqual({ ...joined, journeys: joined.journeys.map(({ tram: _tram, ...row }) => row) }, journeys);
});

test("a row with no tram from the timetable says the tram is the scheduled kind, also when only the timetable is on and it can't be read; a live board's row never does", async () => {
  const journeys: Journeys = { from: "Alpha", via: "Gamma", to: "Beta", walk: 3, journeys: [journey("07:14", best("08:40")), journey("07:44", best("09:40"))], messages: [] };
  const now = new Date("2026-12-01T08:30:00Z");
  const scheduled = withTramLegs(journeys, view({ ...board("08:48"), scheduled: true }), now);
  assert.deepEqual(scheduled.journeys.map((row) => [row.tram?.leaves ?? null, row.tramScheduled ?? null]), [["08:48", null], [null, true]]);
  assert.deepEqual(withTramLegs(journeys, view(board("08:48")), now).journeys.map((row) => "tramScheduled" in row), [false, false]);
  assert.deepEqual(withTramLegs(journeys, null, now, true).journeys.map((row) => row.tramScheduled), [true, true]);
  assert.deepEqual(withTramLegs(journeys, null, now).journeys.map((row) => "tramScheduled" in row), [false, false]);
  const unread = await withTrams(async () => journeys, async () => Promise.reject(new Error("not yet")), () => now, tramWaitMs, true)();
  assert.deepEqual((unread as { journeys: { tramScheduled?: true }[] }).journeys.map((row) => row.tramScheduled), [true, true]);
});

test("the trains board gets trams only when it follows a journey, and a TfGM failure never stops the train times", async () => {
  const journeys: Journeys = { from: "Alpha", via: "Gamma", to: "Beta", walk: 3, journeys: [journey("07:14", best("08:40"))], messages: [] };
  const plain: Board = { from: "Alpha", to: "Beta", departures: [], buses: 0, messages: [] };
  const now = () => new Date("2026-12-01T08:30:00Z");
  let asked = 0;
  const trams = async () => (asked++, view(board("08:49")));
  assert.equal(await withTrams(async () => plain, trams, now)(), plain);
  assert.equal(asked, 1, "asked alongside the board, from the shared minute's answer");
  const joined = await withTrams(async () => journeys, trams, now)();
  assert.equal(tramOfTrain(joined, "07:14")?.leaves, "08:49");
  assert.equal(tramOfTrain(joined, "07:44"), null);
  assert.equal(tramOfTrain(joined, null), null);
  assert.equal(tramOfTrain(plain, "07:14"), null);
  const failing = await withTrams(async () => journeys, async () => {
    throw new Error("TfGM replied 500");
  }, now)();
  assert.deepEqual((failing as Journeys & { journeys: { tram: unknown }[] }).journeys[0].tram, null);
  await assert.rejects(withTrams(async () => {
    throw new Error("the board refused the key (401)");
  }, trams, now)(), { message: "the board refused the key (401)" });
});

test("a tram in words names no stop and no destination, only times, a platform and minutes", () => {
  assert.equal(tramWords({ leaves: "08:48", inMinutes: 18, destination: "Example Quay", platform: null, catch: 8, tight: false }), "the 08:48 tram, 8 minutes to change");
  assert.equal(tramWords({ leaves: "08:43", inMinutes: 13, destination: "Example Quay", platform: "B", catch: 1, tight: true }), "the 08:43 tram, platform B, 1 minute to change, tight, so only if you hurry");
  assert.equal(tramWords({ leaves: "08:48", inMinutes: 18, destination: "Example Quay", platform: null, catch: 8, tight: false, scheduled: true }), "the scheduled 08:48 tram, 8 minutes to change");
});

const arrivals = { generatedAt: "2026-12-01T07:00:00+00:00", crs: "CCC", locationName: "Gamma", filterLocationName: "Alpha", trainServices: [{ sta: "07:50", eta: "On time", platform: "8", previousCallingPoints: [{ callingPoint: [{ locationName: "Alpha", crs: "AAA", st: "07:14", et: "On time" }] }] }] };
const departures = { generatedAt: "2026-12-01T07:00:00+00:00", crs: "CCC", filterLocationName: "Beta", trainServices: [{ std: "07:58", etd: "On time", platform: "4", subsequentCallingPoints: [{ callingPoint: [{ locationName: "Beta", crs: "BBB", st: "08:40", et: "On time" }] }] }] };

test("the morning reminder's tram lines say each train in the window's tram, naming no stop, and nothing for a plain board", async () => {
  const { readArrivals, readDepartures } = await import("../trains/journeys.js");
  const seen: JourneyBoards = { arrivals: readArrivals(arrivals, { from: "AAA", at: "CCC" }), departures: readDepartures(departures, { at: "CCC", to: "BBB" }) };
  const lines = morningTramLines(seen, view(board("08:44", "08:50")), { start: at(7, 0), end: at(7, 30) }, 3, at(8, 30));
  assert.deepEqual(lines, ["The 07:14: then the 08:50 tram, 10 minutes to change."]);
  assert.deepEqual(morningTramLines(seen, view(board("08:44", "08:50")), { start: at(7, 20), end: at(7, 30) }, 3, at(8, 30)), []);
  assert.deepEqual(morningTramLines({ from: "Alpha", to: "Beta", departures: [], buses: 0, messages: [] }, view(board("08:50")), { start: 0, end: 1439 }, 3, at(8, 30)), []);
  for (const line of lines) for (const name of ["Example", "Alpha", "Beta", "Gamma"]) assert.equal(line.includes(name), false);
});

test("the evening line lists the next trams from the way home's stop by time only", () => {
  assert.deepEqual(eveningTramLines(view(board(), board("17:32", "17:44", "17:56", "18:08"))), ["Trams to the station: 17:32, 17:44 and 17:56."]);
  assert.deepEqual(eveningTramLines(view(board(), board("17:32"))), ["Trams to the station: 17:32."]);
  assert.deepEqual(eveningTramLines(view(board(), board())), []);
  assert.deepEqual(eveningTramLines(view(board(), { ...board("17:32", "17:44"), scheduled: true })), ["Scheduled trams to the station: 17:32 and 17:44."]);
});

test("a tram from a scheduled board is marked scheduled; a live one has no such part at all", () => {
  assert.deepEqual(tramAfter("08:40", { ...board("08:50"), scheduled: true }, 8, at(8, 30)), { leaves: "08:50", inMinutes: 0, destination: "Example Quay", platform: null, catch: 10, tight: false, scheduled: true });
  assert.equal("scheduled" in (tramAfter("08:40", board("08:50"), 8, at(8, 30)) ?? {}), false);
});

test("the tram read waits at most 2 seconds", () => {
  assert.equal(tramWaitMs, 2_000);
});

test("tram lines from a TfGM that fails are no lines", async () => {
  const lines = tramLines(async () => {
    throw new Error("TfGM replied 500");
  }, () => ["never"]);
  assert.deepEqual(await lines(null, 0), []);
  assert.deepEqual(await tramLines(async () => view(board()), () => ["a line"])(null, 0), ["a line"]);
});

test("a train reminder gets its tram lines at the end, and lines that fail or are empty leave it as it was", async () => {
  const settings: AlertSettings = { days: ["tue"], start: at(7, 0), end: at(8, 30), reminder: at(6, 45) };
  const trainBoard: Board = { from: "Alpha", to: "Beta", departures: [{ due: "07:14", expected: "On time", platform: "2", cancelled: false, reason: null, destination: "Beta" }], buses: 0, messages: [] };
  const sent: Notification[][] = [[], [], []];
  const mores = [async () => ["Trams to the station: 17:32."], async () => {
    throw new Error("TfGM replied 500");
  }, undefined];
  for (const [index, more] of mores.entries()) {
    const check = createTrainAlerts({ settings, board: async () => trainBoard, send: async (notification) => void sent[index].push(notification), ...(more === undefined ? {} : { more }) });
    assert.equal(await check(new Date("2026-12-01T06:50:00Z")), "reminded");
  }
  assert.equal(sent[0][0].message, `${sent[2][0].message}\nTrams to the station: 17:32.`);
  assert.equal(sent[1][0].message, sent[2][0].message);
});
