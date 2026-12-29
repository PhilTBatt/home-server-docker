import assert from "node:assert/strict";
import { test } from "node:test";
import type { CommuteView } from "../../commute/log.js";
import { monthLines, monthStats } from "../../commute/month.js";
import type { CommuteJourney } from "../../commute/record.js";
import type { AskedTrain, MyLeg, MyRow, MyStop, MyTrain, MyTrainAsk } from "../../trains/my-train.js";
import type { LookAsk, LookBody, LookPage } from "../types.js";
import { lineDraw, openedFor, queueDraw, trainAt, trainLook, type LineDraw, type QueueDraw, type TrainParts } from "./train.js";

const now = new Date("2026-12-22T18:25:00Z");
const ask: LookAsk = { tab: null, guest: false, now, picked: null };
const stop = (name: string, clock: string | null, more: Partial<MyStop> = {}): MyStop => ({ name, booked: clock, expected: clock, late: 0, platform: null, cancelled: false, seen: false, me: null, ...more });
const row = (leaves: string, more: Partial<MyRow> = {}): MyRow => ({ leaves, expected: leaves, late: 0, delayed: false, cancelled: false, bus: false, platform: "2", platformWas: null, leaveBy: null, getsIn: null, minutes: null, ...more });
const leg = (more: Partial<MyLeg> = {}): MyLeg => ({
  leaves: "18:51", from: "Elmfield", to: "City", before: 0, away: 1, reported: { at: "18:24", late: -1 }, coaches: 4, source: "live",
  stops: [stop("Stonebridge", "18:05"), stop("Millbank", "18:14"), stop("Lakeside", "18:25"), stop("Elmfield", "18:51", { me: "on" }), stop("City", "19:23", { me: "off" })],
  where: { kind: "at", stop: 2, next: null, fraction: 0, reported: true, name: "Lakeside", nextName: null }, ...more,
});
const cancelled = row("19:21", { cancelled: true, expected: null, late: null });
const after = [row("19:06", { getsIn: "19:38", leaveBy: "18:54" }), cancelled, row("19:36", { late: 4, expected: "19:40" }), row("19:51")];
const my = (more: Partial<MyTrain> = {}): MyTrain => ({ state: "ok", way: "out", from: "Elmfield", via: null, to: "City", checked: "18:25", standIn: false, credit: "Train times from Realtime Trains", walk: 12, cantSee: false, last: null, legs: [leg()], after, board: [row("18:51"), ...after], train: { ...row("18:51", { leaveBy: "18:39", getsIn: "19:23", minutes: 32 }), onIt: false, stops: 1, coaches: 4, change: null }, ...more });

async function read(parts: TrainParts, more: Partial<LookAsk> = {}): Promise<LookPage> {
  return (await trainLook(parts)?.({ ...ask, ...more })) as LookPage;
}
const bodyIn = (page: LookPage, tab: string) => page.tabs.find((one) => one.id === tab)?.body as LookBody;
const linesIn = (page: LookPage) => (bodyIn(page, "train").draw as { lines: LineDraw[] }).lines;

test("there's no page without his trains, and a guest is given nothing at all, without a train being asked for", async () => {
  assert.equal(trainLook({}), undefined);
  let asked = 0;
  const page = await read({ read: async () => (asked++, my()) }, { guest: true });
  assert.deepEqual([page.tabs, page.under, asked], [[], "", 0]);
});

test("his train is one line, with what it has left behind, where it is, him, and the end", async () => {
  const page = await read({ read: async () => my() });
  assert.deepEqual([page.title, page.under, page.tabs.map((tab) => tab.name)], ["Your trains", "Elmfield to City", ["Your train", "After that"]]);
  const body = bodyIn(page, "train");
  assert.deepEqual([body.big, body.tone, body.credit, body.rows[2]], ["18:51", "watch", "Train times from Realtime Trains", ["Last reported", "18:24, 1\u00a0min early"]]);
  const [line] = linesIn(page);
  assert.deepEqual([line.at, line.mark], [2, { head: "It\u2019s here now", under: "One stop away" }]);
  assert.deepEqual(line.stops.map((one) => [one.name, one.time, one.gone, one.you]), [["Stonebridge", "18:05", true, false], ["Millbank", "18:14", true, false], ["Lakeside", "18:25", false, false], ["Elmfield", "18:51", false, true], ["City", "19:23", false, false]]);
});

test("where the train is comes only from what's known: between stops, by the timetable, or not at all", () => {
  const where = (more: object) => leg({ where: { kind: "between", stop: 1, next: 2, fraction: 0.5, reported: true, name: "Millbank", nextName: "Lakeside", ...more } as MyLeg["where"] });
  assert.equal(trainAt(where({})), 1.5);
  assert.equal(trainAt(where({ fraction: 9 })), 2);
  assert.equal(trainAt(where({ kind: "unknown" })), null);
  assert.equal(trainAt(where({ stop: null })), null);
  assert.equal(trainAt(leg({ where: null })), null);
  assert.equal(lineDraw(where({ reported: false }), { onIt: false, mine: true }).mark?.head, "About here by now");
  assert.deepEqual(lineDraw(leg({ where: null }), { onIt: false, mine: true }), { at: null, mark: null, stops: lineDraw(leg({ where: null }), { onIt: false, mine: true }).stops.map((one) => ({ ...one, gone: false })) });
  const waiting = lineDraw(leg({ away: 3, where: { kind: "waiting", stop: 0, next: null, fraction: 0, reported: false, name: "Stonebridge", nextName: null } }), { onIt: false, mine: true });
  assert.deepEqual([waiting.at, waiting.mark, waiting.stops[0].gone], [0, { head: "Not left yet", under: "Three stops away" }, false]);
});

test("once he's on it the train is him, and it counts the stops to go", async () => {
  const on = my({ train: { ...(my().train as NonNullable<MyTrain["train"]>), onIt: true, leaveBy: null }, legs: [leg({ away: null, where: { kind: "at", stop: 3, next: null, fraction: 0, reported: true, name: "Elmfield", nextName: null } })] });
  const [line] = linesIn(await read({ read: async () => on }));
  assert.deepEqual([line.mark, line.stops.some((one) => one.you)], [{ head: "You\u2019re on it", under: "One stop to go" }, false]);
});

test("a change is two lines, and only the train he's waiting for or on is marked", async () => {
  const first = leg({ to: "Millbank", stops: [stop("Elmfield", "18:51", { me: "on" }), stop("Millbank", "19:05", { me: "off" })], where: { kind: "arrived", stop: 1, next: null, fraction: 1, reported: true, name: "Millbank", nextName: null }, away: null });
  const second = leg({ from: "Millbank", away: 0, stops: [stop("Millbank", "19:12", { me: "on" }), stop("City", "19:31", { me: "off" })], where: { kind: "at", stop: 0, next: null, fraction: 0, reported: true, name: "Millbank", nextName: null } });
  const change = { at: "Millbank", arrives: "19:05", leaves: "19:12", expected: "19:12", platform: "3", platformWas: null, minutes: 7, bus: false, tight: false, fallback: null };
  const lines = linesIn(await read({ read: async () => my({ via: "Millbank", legs: [first, second], train: { ...(my().train as NonNullable<MyTrain["train"]>), change } }) }));
  assert.equal(lines.length, 2);
  assert.deepEqual(lines.map((line) => [line.at, line.mark === null]), [[1, true], [0, false]]);
  assert.equal(lines[1].stops.some((one) => one.you), false, "you is only where he sets off");
});

test("after that is up to three trains in a row, each with a word, and a cancelled one gets in nowhere", async () => {
  const draw = queueDraw(my()) as QueueDraw;
  assert.deepEqual(draw.trains.map((one) => [one.time, one.word, one.tone, one.under]), [["19:06", "on time", "watch", "gets in 19:38"], ["19:21", "cancelled", "bad", null], ["19:36", "4\u00a0min late", "next", "platform 2"]]);
  const asks: MyTrainAsk[] = [];
  const parts: TrainParts = { read: async (_now, how) => (asks.push(how), my()) };
  await read(parts);
  const page = await read(parts, { tab: "nexttrains" });
  assert.deepEqual(asks.map((one) => one.last), [false, true], "the last train is only looked up when its tab is up");
  assert.equal(bodyIn(page, "nexttrains").big, "19:06");
});

test("nothing on the board, all cancelled and no answer each say so, and none of them draws a train", async () => {
  const empty = await read({ read: async () => my({ state: "empty", train: null, legs: [], after: [], board: [] }) });
  assert.deepEqual([bodyIn(empty, "train").state, bodyIn(empty, "train").big, linesIn(empty)[0].at, linesIn(empty)[0].stops.map((one) => one.time)], ["empty", "Nothing yet", null, [null, null]]);
  const gone = await read({ read: async () => my({ state: "empty", train: null, legs: [], after: [], board: [cancelled, { ...cancelled, leaves: "19:36" }] }) });
  assert.deepEqual([bodyIn(gone, "train").big, bodyIn(gone, "train").tone], ["All cancelled", "bad"]);
  const failed = await read({ read: async () => my({ state: "failed", train: null, legs: [], after: [], board: [], checked: "18:05" }) });
  assert.deepEqual([bodyIn(failed, "train").state, bodyIn(failed, "train").sub, bodyIn(failed, "train").draw, bodyIn(failed, "nexttrains").draw], ["failed", "It last worked at 18:05. I\u2019ll keep trying.", null, null]);
  const thrown = await read({ read: async () => Promise.reject(new Error("no")) });
  assert.deepEqual(thrown.tabs.map((tab) => tab.body?.state), ["failed", "failed"]);
});

test("the way home says so", async () => {
  assert.equal((await read({ read: async () => my({ way: "home", from: "City", to: "Elmfield" }) })).under, "The way home, City to Elmfield");
});

test("a train asked for is shown here instead of his, never as his, and only while it's wanted", async () => {
  const other: AskedTrain = { state: "ok", leg: leg({ from: "Millbank", stops: leg().stops.map((one) => ({ ...one, me: one.name === "Millbank" ? "on" as const : one.name === "City" ? "off" as const : null })), away: null }), row: row("18:14"), day: "2026-12-22", destination: "City", standIn: true, credit: "Made-up trains" };
  const parts: TrainParts = { read: async () => my(), asked: async () => other, wanted: (given) => given.picked === "trainrun" };
  assert.equal(bodyIn(await read(parts), "train").big, "18:51");
  const page = await read(parts, { picked: "trainrun" });
  const body = bodyIn(page, "train");
  assert.deepEqual([page.tabs[0].name, body.kick, body.big, body.credit], ["That train", "Millbank to City", "18:14", "Made-up trains"]);
  assert.match(body.sub, /This is a made-up train\.$/);
  assert.equal(linesIn(page)[0].stops.some((one) => one.you), false);
  assert.equal(bodyIn(page, "nexttrains").big, "19:06");
  assert.equal(bodyIn(await read({ ...parts, asked: async () => ({ ...other, state: "failed", leg: null, row: null }) }, { picked: "trainrun" }), "train").state, "failed");
  assert.equal(bodyIn(await read({ ...parts, asked: async () => ({ ...other, state: "none", leg: null, row: null }) }, { picked: "trainrun" }), "train").big, "18:51");
});

test("a page opened for a train is one opened as it was asked for, not one opened later that day", () => {
  assert.equal(openedFor(60_000, now.getTime() - 60_500, now), true);
  assert.equal(openedFor(1_000, now.getTime() - 3_600_000, now), false);
  assert.equal(openedFor(null, now.getTime(), now), false);
  assert.equal(openedFor(1_000, null, now), false);
});

test("a bus is marked for the drawing on his line, after the change and in the queue, and is never drawn as a train", async () => {
  const change = { at: "Millbank", arrives: "19:05", leaves: "19:12", expected: "19:12", platform: null, platformWas: null, minutes: 7, bus: true, tight: false, fallback: null };
  const train = { ...(my().train as NonNullable<MyTrain["train"]>), bus: true, platform: null };
  const second = leg({ from: "Millbank", where: null, away: null, stops: [stop("Millbank", "19:12", { me: "on" }), stop("City", "19:31", { me: "off" })] });
  assert.deepEqual(linesIn(await read({ read: async () => my({ train, legs: [leg({ where: null })] }) })).map((line) => line.bus), [true]);
  assert.deepEqual(linesIn(await read({ read: async () => my({ via: "Millbank", legs: [leg(), second], train: { ...train, bus: false, change } }) })).map((line) => line.bus), [undefined, true]);
  const queue = queueDraw(my({ after: [row("19:06", { bus: true, platform: null, getsIn: "19:50" }), row("19:21", { bus: true, platform: null }), row("19:36")] }));
  assert.deepEqual(queue.trains.map((one) => [one.under, one.bus]), [["bus, in 19:50", true], ["a bus", true], ["platform 2", undefined]]);
});

test("the train after his change starts at the change, whatever stops it made before, so its time out is the one there", async () => {
  const first = leg({ to: "Millbank", stops: [stop("Elmfield", "18:51", { me: "on" }), stop("Millbank", "19:05", { me: "off" })] });
  const coming = (where: MyLeg["where"]) => leg({ from: "Millbank", stops: [stop("Stonebridge", "18:55"), stop("Lakeside", "19:02"), stop("Millbank", "19:12", { me: "on" }), stop("City", "19:31", { me: "off" })], where, away: 1 });
  const change = { at: "Millbank", arrives: "19:05", leaves: "19:12", expected: "19:12", platform: "3", platformWas: null, minutes: 7, bus: false, tight: false, fallback: null };
  const lines = async (one: MyLeg, two: MyLeg) => linesIn(await read({ read: async () => my({ via: "Millbank", legs: [one, two], train: { ...(my().train as NonNullable<MyTrain["train"]>), change } }) }));
  const at = (stopAt: number) => ({ kind: "at" as const, stop: stopAt, next: null, fraction: 0, reported: true, name: "x", nextName: null });
  const [, second] = await lines(first, coming(at(0)));
  assert.deepEqual(second.stops.map((one) => [one.name, one.time]), [["Millbank", "19:12"], ["City", "19:31"]]);
  const off = { ...first, where: { kind: "arrived" as const, stop: 1, next: null, fraction: 1, reported: true, name: "Millbank", nextName: null }, away: null };
  assert.deepEqual([(await lines(off, coming(at(1))))[1].at, (await lines(off, coming(at(1))))[1].mark], [null, null], "still on its way to the change, it isn't on this line yet");
  assert.deepEqual([(await lines(off, coming(at(2))))[1].at, (await lines(off, coming(at(2))))[1].mark?.head], [0, "It\u2019s here now"]);
});

test("a train that hasn't set off starts there, since nobody has seen it there yet", () => {
  const waiting = lineDraw(leg({ away: 0, stops: leg().stops.slice(3), where: { kind: "waiting", stop: 0, next: null, fraction: 0, reported: false, name: "Elmfield", nextName: null } }), { onIt: false, mine: true });
  assert.deepEqual(waiting.mark, { head: "Not left yet", under: "Starts at Elmfield" });
});

test("journeys put up on the wall aren't his trains: the page gives way, only while it was opened for them", async () => {
  let up = true;
  const parts: TrainParts = { read: async () => my(), wanted: (given) => given.picked === "trainrun", journeys: () => up };
  assert.deepEqual((await read(parts, { picked: "trainrun" })).tabs, []);
  assert.equal(bodyIn(await read(parts), "train").big, "18:51");
  up = false;
  assert.equal(bodyIn(await read(parts, { picked: "trainrun" }), "train").big, "18:51");
});

const day = "2026-05-12";
const mayDay = new Date(`${day}T20:40:00Z`);
const journey = (on: string, more: Partial<CommuteJourney> = {}): CommuteJourney => ({ day: on, way: "morning", planned: "07:44", taken: "07:44", by: "tap", late: 0, cancelled: false, change: null, lost: 0, platform: "1", ride: 32, tram: null, trains: [{ due: "07:44", late: 0, cancelled: false }, { due: "07:59", late: 9, cancelled: false }], ...more });
const commuteOf = (journeys: CommuteJourney[], month = "2026-05"): CommuteView => ({ at: mayDay.toISOString(), month, lateFrom: 5, stats: monthStats(month, journeys), months: monthLines(month, journeys), journeys: journeys.filter((one) => one.day.startsWith(month)).reverse(), today: [], kept: { journeys: journeys.length, from: null }, trams: "not counted" });
const inMonth = (journeys: CommuteJourney[]) => read({ read: async () => my(), commute: async (_now, month) => commuteOf(journeys, month) }, { tab: "commute", now: mayDay });
const said = (page: LookPage, tab: string) => {
  const body = bodyIn(page, tab);
  return [body.kick, body.big, body.sub, body.rows];
};
const plain = (value: unknown) => JSON.parse(JSON.stringify(value).replace(/\u00a0/g, " "));

test("this month is only counted while its tab's open, and without his trains it's the page by itself", async () => {
  let reads = 0;
  const commute = async () => (reads++, commuteOf([journey(day)]));
  const page = await read({ read: async () => my(), commute });
  assert.deepEqual([page.tabs.map((tab) => [tab.id, tab.name, tab.body === null]), reads], [[["train", "Your train", false], ["nexttrains", "After that", false], ["commute", "This month", true]], 0]);
  await read({ read: async () => my(), commute }, { tab: "commute", now: mayDay });
  assert.equal(reads, 1);
  const alone = await read({ commute }, { now: mayDay });
  assert.deepEqual(alone.tabs.map((tab) => [tab.id, tab.body?.big]), [["commute", "1 of 1"]]);
  const broken = await read({ read: async () => my(), commute: async () => { throw new Error("bad file"); } }, { tab: "commute" });
  assert.equal(bodyIn(broken, "commute").state, "failed");
});

test("this month counts his journeys, says so when some weren't seen, and shows last month until this one has a journey", async () => {
  const kept = [journey("2026-05-07"), journey("2026-05-08"), journey("2026-05-11", { late: 38, lost: 38 }), journey(day, { taken: null, by: null, late: null, lost: null, ride: null })];
  const page = await inMonth(kept);
  assert.deepEqual(plain(said(page, "commute")), ["Your commute this month", "2 of 3", "On time, of the ones I saw.", [["Lost to delays", "38 min"], ["Best train", "the 07:44"], ["Worst", "the 07:59"]]]);
  assert.deepEqual((bodyIn(page, "commute").draw?.marks as { state: string }[]).map((mark) => mark.state), ["ok", "ok", "late", "unknown"]);
  const first = await inMonth([journey("2026-04-30")]);
  assert.deepEqual(bodyIn(first, "commute").kick, "Your commute in April");
  const none = await inMonth([]);
  assert.equal(bodyIn(none, "commute").state, "empty");
});

test("this month counts only trains whose lateness is known, a late train after the change is a late day, and the dots agree with the count", async () => {
  const change = (late: number | null) => ({ planned: "07:55", caught: "07:55", made: true, late });
  const kept = [journey("2026-05-07", { change: change(0) }), journey("2026-05-08", { change: change(12) }), journey("2026-05-11", { late: null, lost: null }), journey(day, { late: 0 })];
  const page = await inMonth(kept);
  assert.deepEqual(plain(said(page, "commute")).slice(0, 3), ["Your commute this month", "4 of 5", "On time, counting the train after each change, of the ones I saw."]);
  assert.deepEqual((bodyIn(page, "commute").draw?.marks as { state: string; late: number | null }[]).map((mark) => [mark.state, mark.late]), [["ok", 0], ["late", 12], ["unknown", null], ["ok", 0]]);
});

test("this month with nothing it can count says why, for the month it's showing, and never that nothing was lost", async () => {
  const words = async (journeys: CommuteJourney[]) => plain(said(await inMonth(journeys), "commute")) as string[];
  assert.deepEqual((await words([])).slice(0, 3), ["Your commute this month", "No trains yet", "Your next office day starts the count."]);
  assert.deepEqual((await words([journey("2026-04-30", { taken: null, by: null, late: null })])).slice(0, 2), ["Your commute in April", "No trains yet"]);
  assert.equal((await words([journey(day, { late: null, lost: null })]))[2], "I saw your trains, but not how late they ran.");
  const unknown = await words([journey(day, { lost: null })]);
  assert.ok(!JSON.stringify(unknown[3]).includes("Lost to delays"));
  const busy = await inMonth(Array.from({ length: 30 }, (_, i) => journey(`2026-05-${String((i >> 1) + 1).padStart(2, "0")}`, { way: i % 2 ? "evening" : "morning" })));
  assert.equal((bodyIn(busy, "commute").draw?.marks as unknown[]).length, 30, "every journey counted is drawn");
});
