import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createRttClient } from "../rtt/client.js";
import { londonLocalMs, minutesUntil } from "../rtt/clock.js";
import { createRttStandIn, standInDelay } from "../rtt/stand-in.js";
import { createTrainExplorer, type RunView, type TrainExplorer } from "../trainexplorer/explorer.js";
import { createPlatformMemory } from "../trainexplorer/platforms.js";
import type { RunStop } from "../trainexplorer/run.js";
import type { JourneySearch } from "../journeys/search.js";
import type { TrainSettings } from "./board.js";
import type { LeaveView } from "./leave.js";
import { createMyTrain, dayOfTrain, hisTrain, legOfRun, leaveBy, myRow, pickRow, runRereadMs, type MyRow, type MyTrainOptions } from "./my-train.js";
import { afterThatWords, askedWords, nothingTill, whereLine, yourTrainWords } from "./my-train-words.js";
import { readRunsAhead } from "./stops-ahead.js";

const day = "2026-12-22";
const at = (clock: string, seconds = 0) => new Date(londonLocalMs(day, Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)), seconds));
const trains = (from: string, to: string, more: Partial<TrainSettings> = {}): TrainSettings => ({ key: "not-a-key", from, to, boardUrl: "https://api1.raildata.org.uk/x/GetDepartureBoard", ...more });
const departure = (due: string, expected = "On time", platform: string | null = "2", cancelled = false) => ({ due, expected, platform, cancelled, reason: null, destination: "City" });
const board = (departures: ReturnType<typeof departure>[]) => ({ from: "Elmfield", to: "City", departures, buses: 0, messages: [] });
const evening = [departure("18:51"), departure("19:06"), departure("19:21", "Cancelled", null, true), departure("19:36")];

type Sizes = { asked: { board: string[]; run: string[]; ahead: string[] } };

function stopIn(name: string, clock: string, more: Partial<RunStop> = {}): RunStop {
  const times = { booked: clock, expected: clock, actual: false, late: 0 };
  return { name, code: null, arrive: times, depart: times, platform: { now: null, booked: null, confirmed: false, changed: false, usual: null }, cancelled: false, status: null, asked: null, requestStop: false, ...more };
}

const passed = (clock: string, late = -1) => ({ booked: clock, expected: clock, actual: true, late });

function runView(more: Partial<RunView> = {}): RunView {
  return {
    at: at("18:25").toISOString(), day, standIn: false,
    train: { headcode: "2A10", operator: null, departs: "18:51", from: "Elmfield", fromCode: "XAA", to: "City", toCode: "XBB", origin: "Stonebridge", destination: "City", cancelled: false, late: 0 },
    stops: [stopIn("Stonebridge", "18:10", { depart: passed("18:10") }), stopIn("Millbank", "18:18", { arrive: passed("18:18"), depart: passed("18:19") }), stopIn("Lakeside", "18:24", { arrive: passed("18:24") }), stopIn("Elmfield", "18:51", { asked: "from", vehicles: 4, platform: { now: "2", booked: "2", confirmed: false, changed: false, usual: null } }), stopIn("Riverside", "19:05"), stopIn("City", "19:23", { asked: "to" })],
    where: { kind: "at", stop: 2, next: null, fraction: 0, reported: true, words: "At Lakeside" },
    weather: null, reasons: [], credit: "Train times from Realtime Trains", left: { minute: 8, hour: 80, day: 800 }, ...more,
  };
}

function fakeExplorer(run: (from: string, clock: string) => RunView, asked: string[], left = 800): TrainExplorer {
  return { client: { standIn: false, credit: "Train times from Realtime Trains", budget: () => ({ left: { minute: 8, hour: 80, day: left }, told: { minute: null, hour: null, day: null, week: null }, holdUntil: null }) }, run: async (ask: { from: string; at: string }) => (asked.push(`${ask.from} ${ask.at}`), run(ask.from, ask.at)), shown: () => null } as unknown as TrainExplorer;
}

function reader(more: Partial<MyTrainOptions> = {}, replies: (settings: TrainSettings) => unknown = () => board(evening)) {
  const asked: Sizes["asked"] = { board: [], run: [], ahead: [] };
  const my = createMyTrain({
    out: { settings: trains("XAA", "XBB"), walk: 12, spare: 0 }, home: null, morningEnds: 9 * 60,
    board: async (settings) => (asked.board.push(settings.from), replies(settings)),
    ahead: async (_settings, from) => (asked.ahead.push(from), []),
    explorer: fakeExplorer(() => runView(), asked.run),
    ...more,
  });
  return { my, asked };
}

test("his train is the first he can still walk to, with every stop, where it is and how far off", async () => {
  const { my } = reader();
  const read = await my.read(at("18:25"));
  assert.deepEqual([read.state, read.way, read.train?.leaves, read.train?.leaveBy, read.train?.getsIn, read.train?.minutes, read.train?.stops, read.train?.coaches], ["ok", "out", "18:51", "18:39", "19:23", 32, 2, 4]);
  assert.deepEqual(read.legs[0].stops.map((stop) => [stop.name, stop.me]), [["Stonebridge", null], ["Millbank", null], ["Lakeside", null], ["Elmfield", "on"], ["Riverside", null], ["City", "off"]]);
  assert.deepEqual([read.legs[0].away, read.legs[0].where?.stop, read.legs[0].reported], [1, 2, { at: "18:24", late: -1 }]);
  assert.deepEqual(yourTrainWords(read), { kick: "Next train", big: "18:51", sub: "On time, platform 2. It\u2019s at Lakeside now, one stop away.", rows: [["Leave by", "18:39"], ["Gets in", "19:23"], ["Last reported", "18:24, 1 min early"]] });
  assert.deepEqual(afterThatWords(read), { kick: "If you miss it", big: "19:06", sub: "The 19:21\u2019s cancelled, so then it\u2019s 19:36.", rows: [["Leave by", "18:54"], ["On time now", "3 of 4"]] });
  const later = await my.read(at("18:41"));
  assert.equal(later.train?.leaves, "19:06", "twelve minutes away, he can't make the 18:51");
});

test("the train his leave nudge follows wins, and once he's tapped it stays his after it has left the board", async () => {
  let rows = evening;
  let his = { train: "19:06", going: false };
  const { my } = reader({ his: () => his }, () => board(rows));
  assert.equal((await my.read(at("18:25"))).train?.leaves, "19:06");
  his = { train: "19:06", going: true };
  const left = await my.read(at("18:58"));
  assert.deepEqual([left.train?.onIt, left.train?.leaveBy], [false, null], "he's told it he's gone, so there's no leaving time to give");
  rows = evening.slice(2);
  const gone = await my.read(at("19:10"));
  assert.deepEqual([gone.train?.leaves, gone.train?.onIt, gone.train?.leaveBy, gone.after[0].leaves], ["19:06", true, null, "19:21"]);
  assert.equal(yourTrainWords(gone).kick, "You\u2019re on it");
});

test("once he's set off, a train that's then cancelled is never one he's on: the next he can make is his", async () => {
  let rows = evening;
  const { my } = reader({ his: () => ({ train: "18:51", going: true }) }, () => board(rows));
  assert.equal((await my.read(at("18:40"))).train?.leaves, "18:51");
  rows = [departure("18:51", "Cancelled", null, true), ...evening.slice(1)];
  const cancelled = await my.read(at("18:43"));
  assert.deepEqual([cancelled.train?.leaves, cancelled.train?.onIt], ["19:06", false]);
  assert.notEqual(yourTrainWords(cancelled).kick, "You\u2019re on it");
  rows = evening.slice(1);
  assert.equal((await my.read(at("18:52"))).train?.leaves, "19:06", "nor once it has gone from the board");
});

test("the explorer is asked at most every three minutes, only for a train within forty, never when little of the day's reads is left", async () => {
  const { my, asked } = reader();
  await my.read(at("18:05"));
  assert.deepEqual(asked.run, [], "46 minutes off");
  await my.read(at("18:12"));
  await my.read(at("18:13"));
  await Promise.all([my.read(at("18:14")), my.read(at("18:14"))]);
  assert.deepEqual(asked.run, ["XAA 18:51"]);
  await my.read(new Date(at("18:12").getTime() + runRereadMs));
  assert.equal(asked.run.length, 2);
  await my.read(at("18:30"), { live: false });
  assert.equal(asked.run.length, 2);
  const low = reader({ explorer: undefined });
  const runs: string[] = [];
  low.my = createMyTrain({ out: { settings: trains("XAA", "XBB"), walk: 12, spare: 0 }, home: null, morningEnds: 540, board: async () => board(evening), ahead: async () => [], explorer: fakeExplorer(() => runView(), runs, 100) });
  assert.equal((await low.my.read(at("18:25"))).cantSee, true);
  assert.deepEqual(runs, []);
});

test("with no explorer the line is the stops ahead from the detailed board, with no train on it and that said", async () => {
  const run = { leaves: "18:51", platform: "2", stops: [{ name: "Elmfield", code: "XAA", booked: "18:51", expected: "18:55", cancelled: false }, { name: "Riverside", code: "XCC", booked: "19:05", expected: "19:09", cancelled: false }, { name: "City", code: "XBB", booked: "19:23", expected: "19:27", cancelled: false }] };
  const { my } = reader({ explorer: undefined, ahead: async () => [run] }, () => board([departure("18:51", "18:55"), ...evening.slice(1)]));
  const read = await my.read(at("18:25"));
  assert.deepEqual([read.cantSee, read.legs[0].where, read.legs[0].source, read.train?.getsIn, read.train?.stops, read.credit], [true, null, "board", "19:27", 2, null]);
  assert.equal(yourTrainWords(read).sub, "4 min late, expected 18:55, platform 2. Can\u2019t see where it is just now.");
  const bare = await reader({ explorer: undefined }).my.read(at("18:25"));
  assert.deepEqual([bare.legs[0].source, bare.legs[0].stops.map((stop) => stop.name), bare.train?.stops, bare.train?.getsIn], ["ends", ["Elmfield", "City"], null, null]);
});

const journey = { from: "Elmfield", via: "Millbank", to: "City", walk: 3, messages: [], journeys: [{ leaves: "18:51", expected: "On time", cancelled: false, bus: false, reason: null, arrives: "19:05", arrivesExpected: "On time", platform: "5", tight: null, best: { leaves: "19:12", expected: "On time", platform: "3", destination: "City", arrives: "19:30", arrivesExpected: "19:31", change: 7, bus: false, reason: null }, fallback: { leaves: "19:27", expected: "On time", platform: null, destination: "City", arrives: "19:45", arrivesExpected: "On time", change: 22, bus: false, reason: null } }] };
const withChange = trains("XAA", "XBB", { journey: { at: "XMM", walk: 3, arrivalsKey: "k", arrivalsUrl: "https://api1.raildata.org.uk/a", detailsUrl: "https://api1.raildata.org.uk/d" } });

test("a journey with a change is two lines joined there, one train followed live at a time, and never one line", async () => {
  const first = runView({ train: { ...runView().train, to: "Millbank" }, stops: [stopIn("Lakeside", "18:40"), stopIn("Elmfield", "18:51", { asked: "from" }), stopIn("Millbank", "19:05", { asked: "to" })], where: { kind: "at", stop: 0, next: null, fraction: 0, reported: true, words: "" } });
  const second = runView({ train: { ...runView().train, departs: "19:12", from: "Millbank" }, stops: [stopIn("Millbank", "19:12", { asked: "from" }), stopIn("City", "19:31", { asked: "to" })], where: { kind: "waiting", stop: 0, next: null, fraction: 0, reported: false, words: "" } });
  const runs: string[] = [];
  const { my } = reader({ out: { settings: withChange, walk: 12, spare: 0 }, explorer: fakeExplorer((from) => (from === "XAA" ? first : second), runs) }, () => journey);
  const read = await my.read(at("18:25"));
  assert.deepEqual(read.legs.map((leg) => [leg.from, leg.to]), [["Elmfield", "Millbank"], ["Millbank", "City"]]);
  assert.deepEqual(read.train?.change, { at: "Millbank", arrives: "19:05", leaves: "19:12", expected: "19:12", platform: "3", platformWas: null, minutes: 7, bus: false, tight: false, fallback: { leaves: "19:27", getsIn: "19:45" } });
  assert.deepEqual([read.train?.platform, read.train?.getsIn, read.train?.stops], [null, "19:31", 2], "5 is where it comes in at the change, not where he gets on");
  assert.match(yourTrainWords(read).sub, /Change at Millbank for the 19:12\./);
  await my.read(at("18:29"));
  await my.read(at("18:33"));
  assert.deepEqual(runs, ["XAA 18:51", "XMM 19:12", "XAA 18:51", "XAA 18:51"]);
});

test("a change is tight by its own minutes, never says a platform nobody knows, and says when there's no train on", async () => {
  const words = async (more: object) => yourTrainWords(await reader({ out: { settings: withChange, walk: 12, spare: 0 }, explorer: undefined }, () => ({ ...journey, journeys: [{ ...journey.journeys[0], ...more }] })).my.read(at("18:25"))).sub;
  const best = journey.journeys[0].best;
  assert.equal(await words({ tight: { ...best, leaves: "19:07", change: 2 } }), "On time. Can\u2019t see where it is just now. Change at Millbank for the 19:12.", "the tight one is the one before his");
  assert.match(await words({ best: { ...best, change: 4 } }), /for the 19:12, and it\u2019s tight\.$/);
  assert.match(await words({ best: { ...best, bus: true } }), /for the 19:12, a replacement bus\.$/);
  assert.match(await words({ best: null, fallback: null }), /I can\u2019t see a train on from Millbank yet\.$/);
});

test("a late train that a later one overtakes says so, and that one is never what's left if he misses it", async () => {
  const read = await reader({}, () => board([departure("18:51", "19:20"), departure("19:06"), departure("19:36", "Delayed")])).my.read(at("18:25"));
  assert.match(yourTrainWords(read).sub, /The 19:06 goes first\./);
  assert.deepEqual([afterThatWords(read).kick, afterThatWords(read).big], ["This one goes first", "19:06"]);
  const delayed = await reader({}, () => board([departure("18:51"), departure("19:06", "Delayed")])).my.read(at("18:25"));
  assert.equal(afterThatWords(delayed).sub, "Delayed, no new time yet.");
});

test("the way home is its own board from the end of the morning, with no leave time", async () => {
  const { my, asked } = reader({ home: trains("XBB", "XAA") }, (settings) => ({ ...board(evening), from: settings.from, to: settings.to }));
  assert.equal((await my.read(at("08:59"))).way, "out");
  const read = await my.read(at("18:25"));
  assert.deepEqual([read.way, read.from, read.train?.leaves, read.train?.leaveBy, read.walk], ["home", "XBB", "18:51", null, null]);
  assert.deepEqual(asked.board, ["XAA", "XBB"]);
  assert.equal(yourTrainWords(read).kick, "Your way home");
});

test("a train just after midnight is tomorrow's, one still running from before it is yesterday's, and the way home lasts into the night", async () => {
  const days: string[] = [];
  const explorer = { ...fakeExplorer(() => runView(), []), run: async (ask: { day: string }) => (days.push(ask.day), runView()) } as unknown as TrainExplorer;
  const { my } = reader({ explorer, home: trains("XBB", "XAA") }, () => board([departure("00:10")]));
  await my.read(at("23:50"));
  assert.deepEqual(days, ["2026-12-23"]);
  assert.deepEqual([dayOfTrain(at("00:05"), "23:58"), dayOfTrain(at("00:05"), "00:20"), dayOfTrain(at("18:25"), "18:51")], ["2026-12-21", day, day]);
  assert.deepEqual(["00:30", "02:59", "03:00", "08:59", "09:01"].map((clock) => my.way(at(clock))), ["home", "home", "out", "out", "home"]);
});

test("a board that stops answering says when it last worked, and never shows its old trains as now", async () => {
  let broken = false;
  const { my } = reader({}, () => {
    if (broken) throw new Error("no");
    return board(evening);
  });
  await my.read(at("18:05"));
  broken = true;
  assert.equal((await my.read(at("18:06"))).state, "ok");
  const failed = await my.read(at("18:08"));
  assert.deepEqual([failed.state, failed.train, failed.board], ["failed", null, []]);
  assert.deepEqual(yourTrainWords(failed), { kick: "No answer", big: "From the trains", sub: "It last worked at 18:05. I\u2019ll keep trying.", rows: [] });
  assert.match(yourTrainWords(await reader({}, () => { throw new Error("no"); }).my.read(at("18:05"))).sub, /haven\u2019t had an answer/);
});

test("nothing on the board and everything cancelled are said apart", async () => {
  const none = await reader({}, () => board([])).my.read(at("18:25"));
  assert.deepEqual([none.state, yourTrainWords(none).sub], ["empty", "No trains to City on the board right now."]);
  const off = await reader({}, () => board([departure("18:51", "Cancelled", null, true), departure("19:06", "Cancelled", null, true)])).my.read(at("18:25"));
  assert.deepEqual([yourTrainWords(off).big, yourTrainWords(off).sub], ["All cancelled", "The 18:51 and 19:06 are cancelled, and there\u2019s nothing after on the board yet."]);
});

test("the last train is looked up once a day, past midnight first, and only when the page asks", async () => {
  const searches: string[] = [];
  const search = { search: async (ask: { day: string; by: string }) => (searches.push(`${ask.day} ${ask.by}`), { options: ask.by === "23:59" ? [{ departs: "22:44", departsMs: 1 }, { departs: "23:14", departsMs: 2 }] : [] }) } as unknown as JourneySearch;
  const { my } = reader({ search });
  assert.equal((await my.read(at("18:25"))).last, null);
  assert.deepEqual(searches, []);
  assert.equal((await my.read(at("18:26"), { last: true })).last, "23:14");
  assert.equal((await my.read(at("18:40"), { last: true })).last, "23:14");
  assert.deepEqual(searches, ["2026-12-23 01:30", "2026-12-22 23:59"]);
});

test("where it is says so when it's only by the timetable, and a wide gap is told as one", () => {
  const where = { kind: "between" as const, stop: 0, next: 1, fraction: 0.5, reported: false, name: "Lakeside", nextName: "Elmfield" };
  assert.equal(whereLine(where, 1), "By the timetable it\u2019s between Lakeside and Elmfield, one stop away.");
  assert.equal(whereLine({ ...where, kind: "waiting", nextName: null }, 3), "It hasn\u2019t left Lakeside yet, three stops away.");
  assert.equal(whereLine({ ...where, kind: "unknown" }, null), null);
  const row = (leaves: string) => ({ leaves, expected: leaves, late: 0, delayed: false, cancelled: false, bus: false, platform: null, platformWas: null, leaveBy: null, getsIn: null, minutes: null });
  assert.equal(nothingTill(row("19:06"), ["18:51", "19:06", "19:36", "19:51"].map(row)), "19:36");
  assert.equal(nothingTill(row("19:06"), ["18:51", "19:06", "19:21", "19:36"].map(row)), null);
  assert.equal(leaveBy({ leaves: "00:05", expected: null, cancelled: false }, 12, 3), "23:50");
  const long = runView({ stops: [...Array.from({ length: 9 }, (_, index) => stopIn(`Stop ${index}`, "18:00")), ...runView().stops.slice(3)], where: { kind: "at", stop: 8, next: null, fraction: 0, reported: true, words: "" } });
  assert.deepEqual([legOfRun(long).before, legOfRun(long).stops[0].name, legOfRun(long).where?.stop], [5, "Stop 5", 3]);
});

test("the detailed board's stops are read strictly, up to his station", () => {
  const body = { crs: "XAA", locationName: "Elmfield", trainServices: [{ std: "18:51", etd: "18:55", platform: "2", subsequentCallingPoints: [{ callingPoint: [{ locationName: "Riverside", crs: "XCC", st: "19:05", et: "On time" }, { locationName: "City", crs: "XBB", st: "19:23", et: "19:27" }, { locationName: "Beyond", crs: "XZZ", st: "19:40", et: "On time" }] }] }, { std: "19:06", etd: "Cancelled", isCancelled: true, subsequentCallingPoints: [{ callingPoint: { locationName: "City", crs: "XBB", st: "19:40", et: "Cancelled" } }] }, { std: "bad" }, { std: "19:21", etd: "On time", subsequentCallingPoints: [] }] };
  const runs = readRunsAhead(body, "XAA", "XBB");
  assert.deepEqual(runs.map((run) => [run.leaves, run.stops.map((stop) => stop.name)]), [["18:51", ["Elmfield", "Riverside", "City"]], ["19:06", ["Elmfield", "City"]]]);
  assert.deepEqual(runs[0].stops.map((stop) => stop.expected), ["18:55", "19:05", "19:27"]);
  assert.deepEqual([runs[1].stops[0].expected, runs[1].stops[1].cancelled], [null, true]);
  assert.throws(() => readRunsAhead("x", "XAA", "XBB"));
});

test("it reads the stand-in's trains from end to end, says they're made up, and shows another train when one is asked for", async () => {
  const start = 18 * 60 + 18;
  const minute = Array.from({ length: 8 }, (_, step) => start + step * 15).find((one) => standInDelay(`SA${Math.floor(one / 60)}${String(one % 60).padStart(2, "0")}`, day) < 5) as number;
  const leaves = `${String(Math.floor((minute + 18) / 60)).padStart(2, "0")}:${String((minute + 18) % 60).padStart(2, "0")}`;
  const now = () => londonLocalMs(day, minute + 12);
  const explorer = createTrainExplorer(createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher: createRttStandIn(now), now }), { now, platforms: createPlatformMemory({ file: join(await mkdtemp(join(tmpdir(), "my-train-")), "platforms.json") }) });
  const my = createMyTrain({ out: { settings: trains("XCP", "XEB"), walk: 0, spare: 0 }, home: null, morningEnds: 540, explorer, board: async () => ({ ...board([departure(leaves)]) }), ahead: async () => [] });
  const read = await my.read(new Date(now()));
  assert.deepEqual([read.state, read.standIn, read.legs[0].source, read.legs[0].coaches, read.cantSee], ["ok", true, "live", 4, false]);
  assert.match(yourTrainWords(read).sub, /made-up trains/);
  assert.equal((await my.asked(new Date(now()))).state, "none");
  explorer.show({ from: "XCP", at: leaves, day, to: "XEB" });
  const other = await my.asked(new Date(now()));
  assert.deepEqual([other.state, other.row?.leaves, askedWords(other)?.big], ["ok", leaves, leaves]);
});

test("the nudge's train is his while it's waiting, sent or stopped, and going once he's stopped it", () => {
  const view = (state: LeaveView["state"], train: string | null = "07:44") => ({ view: () => ({ state, train }) as LeaveView });
  assert.deepEqual((["waiting", "sent", "stopped", "done", "off today"] as const).map((state) => hisTrain(view(state), at("07:30"))?.going ?? null), [false, false, true, null, null]);
  assert.equal(hisTrain(view("waiting", null), at("07:30")), null);
  assert.equal(hisTrain(undefined, at("07:30")), null);
});

const busAt = (due: string, expected = "On time") => ({ ...departure(due, expected, null), bus: true as const });

test("a replacement bus is his when it's the next one out, says it's a bus everywhere, has no platform, and is never looked for as a train", async () => {
  const ahead = [{ leaves: "18:51", platform: "2", stops: [{ name: "Elmfield", code: "XAA", booked: "18:51", expected: null, cancelled: true }, { name: "City", code: "XBB", booked: "19:23", expected: null, cancelled: true }] }, { leaves: "18:51", platform: null, bus: true as const, stops: [{ name: "Elmfield", code: "XAA", booked: "18:51", expected: "18:51", cancelled: false }, { name: "City", code: "XBB", booked: "19:50", expected: "19:50", cancelled: false }] }];
  const { my, asked } = reader({ ahead: async () => ahead }, () => ({ ...board([departure("18:51", "Cancelled", "2", true), departure("19:36")]), busDepartures: [busAt("18:51"), busAt("19:10", "19:15")], buses: 2 }));
  const read = await my.read(at("18:25"));
  assert.deepEqual([read.train?.leaves, read.train?.bus, read.train?.platform, read.train?.getsIn], ["18:51", true, null, "19:50"]);
  assert.deepEqual(asked.run, [], "Realtime Trains is never asked where a bus is");
  assert.deepEqual([yourTrainWords(read).kick, yourTrainWords(read).sub], ["Replacement bus", "It\u2019s a replacement bus. On time."]);
  assert.deepEqual(read.after.map((row) => [row.leaves, row.bus]), [["19:10", true], ["19:36", false]], "buses and trains in the order they leave");
  assert.deepEqual([afterThatWords(read).big, afterThatWords(read).sub], ["19:10", "It\u2019s a replacement bus. 5 min late, expected 19:15. Then the 19:36."]);
});

test("a bus after his change has no platform, whatever the board gives", async () => {
  const best = { ...journey.journeys[0].best, bus: true, platform: "3" };
  const read = await reader({ out: { settings: withChange, walk: 12, spare: 0 }, explorer: undefined }, () => ({ ...journey, journeys: [{ ...journey.journeys[0], best }] })).my.read(at("18:25"));
  assert.deepEqual([read.train?.change?.bus, read.train?.change?.platform], [true, null]);
});

test("a delayed train with no new time is still his after the time it was due, and he isn't on it until it has gone", async () => {
  let rows = [departure("18:51", "Delayed"), departure("19:06")];
  const { my } = reader({ his: () => ({ train: "18:51", going: true }) }, () => board(rows));
  const waiting = await my.read(at("18:58"));
  assert.deepEqual([waiting.train?.leaves, waiting.train?.onIt], ["18:51", false]);
  assert.match(yourTrainWords(waiting).sub, /^Delayed, no new time yet/);
  rows = [departure("19:06")];
  assert.deepEqual([(await my.read(at("19:01"))).train?.leaves, (await my.read(at("19:01"))).train?.onIt], ["18:51", true]);
  const home = await reader({ home: trains("XBB", "XAA") }, () => board([departure("18:51", "Delayed"), departure("19:06")])).my.read(at("18:58"));
  assert.equal(home.train?.leaves, "18:51", "on the way home it's the next one out, since it hasn't gone");
});

test("where a train was seen isn't said as now once it's over six minutes old, though what it last reported still is", async () => {
  let down = false;
  const { my } = reader({ explorer: fakeExplorer(() => {
    if (down) throw new Error("no answer");
    return runView();
  }, []) });
  assert.match(yourTrainWords(await my.read(at("18:25"))).sub, /at Lakeside now, one stop away/);
  down = true;
  assert.match(yourTrainWords(await my.read(at("18:30"))).sub, /at Lakeside now/);
  const old = yourTrainWords(await my.read(at("18:32")));
  assert.match(old.sub, /Can\u2019t see where it is just now\.$/);
  assert.deepEqual(old.rows[2], ["Last reported", "18:24, 1 min early"]);
});

test("a train that has left his station is never said to be at it", () => {
  const leg = legOfRun(runView({ where: { kind: "between", stop: 3, next: 4, fraction: 0.2, reported: true, words: "" } }));
  assert.equal(leg.away, null);
  assert.equal(legOfRun(runView({ where: { kind: "at", stop: 3, next: null, fraction: 0, reported: true, words: "" } })).away, 0);
});

test("where the train after his change is isn't told as if it were his first one", async () => {
  const second = runView({ train: { ...runView().train, departs: "19:12", from: "Millbank" }, stops: [stopIn("Millbank", "19:12", { asked: "from" }), stopIn("City", "19:31", { asked: "to" })], where: { kind: "waiting", stop: 0, next: null, fraction: 0, reported: false, words: "" } });
  const { my } = reader({ out: { settings: withChange, walk: 12, spare: 0 }, explorer: fakeExplorer((from) => {
    if (from === "XAA") throw new Error("no answer");
    return second;
  }, []) }, () => journey);
  assert.equal(yourTrainWords(await my.read(at("18:25"))).sub, "On time. Can\u2019t see where it is just now. Change at Millbank for the 19:12.");
});

test("a change he hasn't time for is told with its minutes, not as nothing there", async () => {
  const tight = { ...journey.journeys[0].best, leaves: "19:07", change: 2 };
  const read = await reader({ out: { settings: withChange, walk: 12, spare: 0 }, explorer: undefined }, () => ({ ...journey, journeys: [{ ...journey.journeys[0], best: null, fallback: null, tight }] })).my.read(at("18:25"));
  assert.match(yourTrainWords(read).sub, /At Millbank I can only see the 19:07, with 2 min to change\.$/);
});

test("once the last train has gone it says none are left, and tonight's isn't called gone in the morning", async () => {
  const search = { search: async (ask: { by: string }) => ({ options: ask.by === "23:59" ? [{ departs: "22:44", departsMs: 1 }] : [] }) } as unknown as JourneySearch;
  const night = await reader({ search }, () => board([])).my.read(at("23:20"), { last: true });
  assert.deepEqual([yourTrainWords(night).big, yourTrainWords(night).sub], ["None left", "The last one to City went at 22:44."]);
  const morning = await reader({ search }, () => board([])).my.read(at("07:10"), { last: true });
  assert.deepEqual([yourTrainWords(morning).big, yourTrainWords(morning).rows], ["Nothing yet", [["Last train", "22:44"]]]);
});

test("on his train, the next one is the one after his, never what's left if he misses it", async () => {
  let rows = evening;
  const { my } = reader({ his: () => ({ train: "18:51", going: true }) }, () => board(rows));
  await my.read(at("18:40"));
  rows = evening.slice(1);
  assert.equal(afterThatWords(await my.read(at("18:55"))).kick, "The one after yours");
  rows = [];
  assert.equal(afterThatWords(await my.read(at("18:57"))).kick, "The one after yours");
});

test("on the nights the clocks change a train is as far off as it really is", () => {
  const row = (leaves: string): MyRow => myRow({ leaves, expected: "On time", late: false, cancelled: false, bus: false, platform: null, destination: null, arrives: null, arrivesExpected: null, change: null, tight: false, platformWas: null, changeWas: null, tightChange: null, fallback: null }, "home", { walk: 0, spare: 0 }, false);
  const pick = (now: string, rows: string[], walk: number) => pickRow(rows.map(row), 0, walk, null, (clock) => minutesUntil(new Date(now), clock));
  assert.equal(pick("2026-10-25T00:50:00Z", ["01:10"], 0), 0, "at the first 01:50, the 01:10 is twenty minutes ahead");
  assert.equal(pick("2027-03-28T00:50:00Z", ["02:10", "02:40"], 45), 1, "at 00:50 the 02:10 is only twenty minutes off");
});

test("a train asked for says which day it's for, that it's a bus, and only that it's cancelled when it is", async () => {
  const asking = (view: RunView, on = day) => {
    const explorer = { ...fakeExplorer(() => view, []), shown: () => ({ from: "XAA", at: "18:51", day: on, to: "XBB" }) } as unknown as TrainExplorer;
    return reader({ explorer }).my.asked(at("18:25")).then((asked) => askedWords(asked));
  };
  assert.doesNotMatch((await asking(runView()))?.sub ?? "", /That\u2019s/);
  assert.match((await asking(runView(), "2026-12-23"))?.sub ?? "", /^That\u2019s tomorrow\./);
  assert.match((await asking(runView(), "2026-12-26"))?.sub ?? "", /^That\u2019s on Saturday 26 December\./);
  assert.match((await asking(runView({ train: { ...runView().train, bus: true } })))?.sub ?? "", /^It\u2019s a replacement bus\. On time\. It\u2019s at Lakeside now/);
  const off = await asking(runView({ train: { ...runView().train, cancelled: true } }));
  assert.deepEqual([off?.sub, off?.rows], ["Cancelled.", [["Last reported", "18:24, 1 min early"], ["Coaches", "4"]]]);
});

test("once he's on a train he's never moved to the one after it", async () => {
  let rows = evening;
  let his = { train: "18:51", going: true };
  const { my } = reader({ his: () => his }, () => board(rows));
  await my.read(at("18:45"));
  rows = evening.slice(1);
  his = { train: "19:06", going: true };
  const riding = await my.read(at("18:58"));
  assert.deepEqual([riding.train?.leaves, riding.train?.onIt], ["18:51", true]);
});

test("a run that doesn't go to his station isn't his train, so nothing of it is told", async () => {
  const elsewhere = runView({ stops: runView().stops.map((stop) => ({ ...stop, asked: stop.asked === "to" ? null : stop.asked })) });
  const read = await reader({ explorer: fakeExplorer(() => elsewhere, []) }).my.read(at("18:25"));
  assert.deepEqual([read.legs[0].source, read.legs[0].where, read.credit], ["ends", null, null]);
});

test("a train he's on stays his until it gets in, past the end of the morning too, and only then is it the way home", async () => {
  const seen = [departure("08:51"), departure("09:06")];
  const ride = { ...runView(), stops: [stopIn("Elmfield", "08:51", { asked: "from" }), stopIn("City", "09:23", { asked: "to" })] };
  let rows = seen;
  const { my } = reader({ home: trains("XBB", "XAA"), his: () => ({ train: "08:51", going: true }), explorer: fakeExplorer(() => ride, []) }, (settings) => (settings.from === "XAA" ? board(rows) : board([departure("09:10")])));
  await my.read(at("08:45"));
  rows = seen.slice(1);
  const riding = await my.read(at("09:05"));
  assert.deepEqual([riding.way, riding.train?.leaves, riding.train?.onIt], ["out", "08:51", true]);
  assert.equal((await my.read(at("09:46"))).way, "home");
});

test("his train cancelled after he set off makes the next one his, before it goes and after it has left the board", async () => {
  const off = (due: string) => departure(due, "Cancelled", null, true);
  let rows = [off("18:51"), departure("19:06"), departure("19:21")];
  const { my } = reader({ his: () => ({ train: "18:51", going: true }) }, () => board(rows));
  const see = async (clock: string) => { const { train } = await my.read(at(clock)); return [train?.leaves, train?.onIt, train?.insteadOf]; };
  assert.deepEqual(await see("18:55"), ["19:06", false, "18:51"]);
  rows = [departure("19:06"), departure("19:21")];
  assert.deepEqual(await see("18:58"), ["19:06", false, "18:51"], "the cancelled one has gone from the board");
  rows = [off("18:51"), departure("19:21")];
  assert.deepEqual(await see("19:09"), ["19:06", true, "18:51"], "the cancelled one is still listed after his has gone");
  rows = [departure("19:21")];
  assert.deepEqual(await see("19:12"), ["19:06", true, "18:51"]);
});

test("when the next one is cancelled too it moves on again, and a train put back on is his again", async () => {
  const off = (due: string) => departure(due, "Cancelled", null, true);
  let rows = [off("18:51"), departure("19:06"), departure("19:21")];
  const { my } = reader({ his: () => ({ train: "18:51", going: true }) }, () => board(rows));
  const see = async (clock: string) => { const { train } = await my.read(at(clock)); return [train?.leaves, train?.insteadOf]; };
  assert.deepEqual(await see("18:40"), ["19:06", "18:51"]);
  rows = [departure("18:51"), departure("19:06"), departure("19:21")];
  assert.deepEqual(await see("18:43"), ["18:51", undefined]);
  rows = [off("18:51"), off("19:06"), departure("19:21")];
  assert.deepEqual(await see("18:52"), ["19:21", "18:51"]);
});

const homeward = (more: Partial<MyTrainOptions> = {}, rows: () => ReturnType<typeof departure>[] = () => evening) => reader({ home: trains("XBB", "XAA"), ...more }, (settings) => board(settings.from === "XBB" ? rows() : [departure("08:02"), departure("08:17")])).my;

test("the train home he says he's on is his before it goes, once it's left the board and till he's there, and then it isn't", async () => {
  let rows = evening;
  const my = homeward({}, () => rows);
  assert.deepEqual((await my.home(at("18:45"))).trains.map((row) => row.leaves), ["18:51", "19:06", "19:36"], "a cancelled one can't be got on");
  assert.equal(my.going(at("18:45")), null);
  assert.equal(await my.take(at("18:45"), "19:06"), true);
  assert.deepEqual([my.going(at("18:46")), (await my.home(at("18:46"))).on], ["19:06", "19:06"]);
  const waiting = await my.read(at("18:47"));
  assert.deepEqual([waiting.way, waiting.train?.leaves, waiting.train?.onIt], ["home", "19:06", false]);
  rows = [departure("19:36")];
  const riding = await my.read(at("19:10"));
  assert.deepEqual([riding.train?.leaves, riding.train?.onIt], ["19:06", true]);
  const there = at("20:30");
  assert.deepEqual([(await my.read(there)).train?.leaves, (await my.home(there)).on], [undefined, null]);
  assert.equal(my.going(new Date(at("08:00").getTime() + 86_400_000)), null, "yesterday's train home is nobody's today");
});

test("one that's just left can still be picked, not one long gone, and he can change his mind", async () => {
  let rows = evening;
  const my = homeward({}, () => rows);
  await my.home(at("18:45"));
  rows = [departure("19:06"), departure("19:36")];
  assert.deepEqual((await my.home(at("18:55"))).trains.map((row) => row.leaves), ["18:51", "19:06", "19:36"]);
  assert.equal(await my.take(at("18:55"), "18:51"), true);
  assert.deepEqual([(await my.read(at("18:56"))).train?.leaves, (await my.read(at("18:56"))).train?.onIt], ["18:51", true]);
  assert.equal(await my.take(at("18:57"), "19:06"), true);
  assert.equal((await my.read(at("18:57"))).train?.leaves, "19:06");
  assert.equal(await my.take(at("18:58"), null), true);
  assert.deepEqual([my.going(at("18:58")), (await my.home(at("18:58"))).on], [null, null]);
  assert.equal(await my.take(at("19:12"), "18:51"), false);
  assert.equal(await my.take(at("19:12"), "12:00"), false);
});

test("a train home that's cancelled after he picked it moves him to the next, and one past midnight stays his", async () => {
  let rows = evening;
  const my = homeward({}, () => rows);
  await my.take(at("18:45"), "18:51");
  rows = [departure("18:51", "Cancelled", null, true), departure("19:06")];
  assert.deepEqual([(await my.home(at("18:49"))).on, (await my.read(at("18:49"))).train?.insteadOf], ["19:06", "18:51"]);
  const late = homeward({}, () => rows);
  rows = [departure("23:50")];
  assert.equal(await late.take(at("23:45"), "23:50"), true);
  rows = [];
  const past = new Date(at("23:45").getTime() + 20 * 60_000);
  assert.deepEqual([(await late.read(past)).train?.leaves, late.going(past)], ["23:50", "23:50"]);
});

test("in the morning there's no train home to pick", async () => {
  const my = homeward();
  assert.deepEqual(await my.home(at("07:45")), { trains: [], on: null });
  assert.equal(await my.take(at("07:45"), "08:02"), false);
});

test("his own train stays in the list till he's there, so it can be taken back, and then the pick is over", async () => {
  let rows = evening;
  const my = homeward({}, () => rows);
  await my.take(at("18:45"), "18:51");
  await my.home(at("19:05"));
  rows = [departure("19:36"), departure("19:51")];
  const riding = await my.home(at("19:40"));
  assert.deepEqual([riding.on, riding.trains[0].leaves], ["18:51", "18:51"]);
  assert.equal(await my.take(at("19:41"), null), true);
  assert.deepEqual([(await my.home(at("19:41"))).trains.some((row) => row.leaves === "18:51"), my.going(at("19:41"))], [false, null]);
  await my.take(at("19:42"), "19:51");
  await my.read(at("21:30"));
  assert.equal(my.going(at("21:30")), null);
});

test("a train cancelled while only the wall was looking is never offered as one that's just left", async () => {
  let rows = evening;
  const my = homeward({}, () => rows);
  await my.home(at("18:45"));
  rows = [departure("18:51", "Cancelled", null, true), departure("19:06")];
  await my.read(at("18:49"));
  rows = [departure("19:06")];
  assert.deepEqual((await my.home(at("18:55"))).trains.map((row) => row.leaves), ["19:06"]);
});

test("the train for the phone's map is the card's own by its station codes, the one he's on once he's said so, and the second one after he's changed", async () => {
  let rows = evening;
  let his: { train: string; going: boolean } | null = null;
  const plain = reader({ his: () => his, home: trains("XBB", "XAA") }, () => board(rows));
  assert.deepEqual(await plain.my.mapped(at("18:25"), "out", "18:51", false), { from: "XAA", at: "18:51", day, to: "XBB" });
  assert.deepEqual(await plain.my.mapped(at("23:50"), "home", "00:10", false), { from: "XBB", at: "00:10", day: "2026-12-23", to: "XAA" });
  assert.deepEqual([plain.asked.board, plain.asked.run], [[], []], "nothing's asked to find it");
  assert.equal(await reader().my.mapped(at("18:25"), "home", "18:51", false), null, "no way home set");
  const { my } = reader({ his: () => his }, () => board(rows));
  his = { train: "18:51", going: true };
  await my.read(at("18:40"));
  rows = evening.slice(1);
  assert.equal((await my.mapped(at("18:58"), "out", "19:06", false))?.at, "18:51", "he's on it, whatever the board's next is");
  assert.equal((await my.mapped(at("18:58"), "out", "19:06", true))?.at, "19:06", "with guests here, only what the card says");
  const journey = { from: "Elmfield", via: "Middleton", to: "City", walk: 5, messages: [], journeys: [{ leaves: "08:31", expected: "On time", cancelled: false, bus: false, reason: null, arrives: "09:02", arrivesExpected: "On time", platform: "2", tight: null, best: { leaves: "09:10", expected: "On time", platform: "4", destination: "City", arrives: "09:40", arrivesExpected: "On time", change: 8, bus: false, reason: null }, fallback: null, tram: null }] };
  const changing = reader({ morningEnds: 600, out: { settings: trains("XAA", "XBB", { journey: { at: "XMM", walk: 5 } as TrainSettings["journey"] }), walk: 0, spare: 0 }, his: () => ({ train: "08:31", going: true }) }, () => journey);
  assert.deepEqual(await changing.my.mapped(at("08:40"), "out", "08:31", false), { from: "XAA", at: "08:31", day, to: "XMM" });
  assert.deepEqual(await changing.my.mapped(at("09:05"), "out", "08:31", false), { from: "XMM", at: "09:10", day, to: "XBB" });
});
