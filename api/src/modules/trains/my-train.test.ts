import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createRttClient } from "../rtt/client.js";
import { londonLocalMs } from "../rtt/clock.js";
import { createRttStandIn, standInDelay } from "../rtt/stand-in.js";
import { createTrainExplorer, type RunView, type TrainExplorer } from "../trainexplorer/explorer.js";
import { createPlatformMemory } from "../trainexplorer/platforms.js";
import type { RunStop } from "../trainexplorer/run.js";
import type { JourneySearch } from "../journeys/search.js";
import type { TrainSettings } from "./board.js";
import type { LeaveView } from "./leave.js";
import { createMyTrain, dayOfTrain, hisTrain, legOfRun, leaveBy, runRereadMs, type MyTrainOptions } from "./my-train.js";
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
