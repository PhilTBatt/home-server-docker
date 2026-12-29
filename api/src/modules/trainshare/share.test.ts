import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createRttClient, type RttClient } from "../rtt/client.js";
import { dayAfter, londonLocalMs } from "../rtt/clock.js";
import { createRttStandIn } from "../rtt/stand-in.js";
import { createTrainExplorer } from "../trainexplorer/explorer.js";
import { createPlatformMemory } from "../trainexplorer/platforms.js";
import { createOnBoard } from "../trains/change-watch.js";
import type { LeaveNudge, LeaveView } from "../trains/leave.js";
import { dayInReach, realDay, shareLink, shareLinkPattern, shareText, shareTitle, shareUnverified } from "./link.js";
import { readShareQuery, shareOff, trainShareRoutes } from "./routes.js";
import { readTrainShare } from "./settings.js";
import { createTrainShare, firstAfter, nothingToShare, ShareError, type ShareFacts } from "./share.js";
import { boardWaysFor, createShareTaps, shareTapKeptMs, stationAt, withShareTap, type BoardWay } from "./taps.js";

const day = "2026-03-10";
const at = (minutes: number) => londonLocalMs(day, minutes);
const morning: BoardWay[] = [{ from: 6 * 60 + 45, until: 9 * 60 + 30, station: "XAC" }, { from: 16 * 60 + 45, until: 19 * 60 + 30, station: "XEB" }];

function counted(now: () => number): { client: RttClient; asked: string[] } {
  const asked: string[] = [];
  const standIn = createRttStandIn(now);
  const fetcher: typeof fetch = async (input, init) => {
    asked.push(new URL(String(input)).pathname);
    return standIn(input, init);
  };
  return { client: createRttClient({ standIn: true, token: "", tokenKind: "access" }, { fetcher, now }), asked };
}

function setUp(clock: { now: number }, ways: BoardWay[] = morning) {
  const now = () => clock.now;
  const { client, asked } = counted(now);
  const explorer = createTrainExplorer(client, { now, platforms: createPlatformMemory({ memoryOnly: true }) });
  const taps = createShareTaps();
  const facts: ShareFacts[] = [];
  const share = createTrainShare(explorer, { view: "detailed", taps, ways, now, log: (one) => void facts.push(one) });
  return { explorer, taps, share, asked, facts };
}

test("the link is built only from a train identity of the documented shape and a date near today, on RTT's own public host, detailed or simple", () => {
  assert.equal(shareLink({ identity: "P35195", date: day, view: "detailed", standIn: false, today: day }), `https://www.realtimetrains.co.uk/service/gb-nr:P35195/${day}/detailed`);
  assert.equal(shareLink({ identity: "L01525", date: dayAfter(day, -1), view: "simple", standIn: false, today: day }), `https://www.realtimetrains.co.uk/service/gb-nr:L01525/${dayAfter(day, -1)}`);
  assert.equal(shareLink({ identity: "SA0833", date: day, view: "detailed", standIn: true, today: day }), `https://www.realtimetrains.co.uk/service/gb-nr:SA0833/${day}/detailed`);
  for (const identity of ["p35195", "P3519", "P351955", "SA0833", " P35195", "P35195 ", "P3519/", "../x", "P35195?x", "P35195#", "", "Ｐ35195", "P३5195"]) assert.equal(shareLink({ identity, date: day, view: "detailed", standIn: false, today: day }), null, identity);
  for (const identity of ["P35195", "SE0833", "SA083", "sa0833"]) assert.equal(shareLink({ identity, date: day, view: "detailed", standIn: true, today: day }), null, `stand-in ${identity}`);
  for (const date of [dayAfter(day, -2), dayAfter(day, 7), "2026-02-30", "2026-13-01", "2026-3-10", `${day}T08:00`, "", "2026-03-10/../x"]) assert.equal(shareLink({ identity: "P35195", date, view: "detailed", standIn: false, today: day }), null, date);
  assert.equal(shareLink({ identity: "P35195", date: day, view: "full" as "simple", standIn: false, today: day }), null);
  assert.ok(realDay("2028-02-29") && !realDay("2026-02-29"));
  assert.ok(dayInReach(dayAfter(day, 6), day) && !dayInReach(dayAfter(day, 7), day));
  for (const bad of ["http://www.realtimetrains.co.uk/service/gb-nr:P35195/2026-03-10", "https://realtimetrains.co.uk/service/gb-nr:P35195/2026-03-10", "https://www.realtimetrains.co.uk.evil.test/service/gb-nr:P35195/2026-03-10", "https://www.realtimetrains.co.uk/service/gb-nr:P35195/2026-03-10/detailed?x=1", "https://www.realtimetrains.co.uk/search/simple/gb-nr:XAC"]) assert.ok(!shareLinkPattern.test(bad), bad);
  assert.equal(shareTitle, "My train");
  assert.equal(shareText, "Follow my train on Realtime Trains");
  assert.ok(shareUnverified.length >= 3);
});

test("TRAIN_SHARE is off unless on, needs TRAIN_EXPLORER, and TRAIN_SHARE_VIEW is detailed unless simple", () => {
  assert.deepEqual(readTrainShare({}, false), { settings: null, notAllowed: [] });
  assert.deepEqual(readTrainShare({ TRAIN_SHARE: "off", TRAIN_SHARE_VIEW: "simple" }, false), { settings: null, notAllowed: [] });
  assert.deepEqual(readTrainShare({ TRAIN_SHARE: "on" }, true), { settings: { view: "detailed" }, notAllowed: [] });
  assert.deepEqual(readTrainShare({ TRAIN_SHARE: "on", TRAIN_SHARE_VIEW: "simple" }, true), { settings: { view: "simple" }, notAllowed: [] });
  assert.deepEqual(readTrainShare({ TRAIN_SHARE: "on" }, false).notAllowed, ["TRAIN_SHARE (on needs TRAIN_EXPLORER=on too)"]);
  assert.deepEqual(readTrainShare({ TRAIN_SHARE: "yes" }, true).notAllowed, ["TRAIN_SHARE (off or on)"]);
  assert.deepEqual(readTrainShare({ TRAIN_SHARE: "on", TRAIN_SHARE_VIEW: "full" }, true), { settings: null, notAllowed: ["TRAIN_SHARE_VIEW (detailed or simple: which of Realtime Trains' pages the link opens)"] });
});

test("On my way is noted for sharing with the nudge's train when the tap names none, kept three hours on the same London day, and passed on untouched", () => {
  const inner = createOnBoard();
  const taps = createShareTaps();
  const view: LeaveView = { state: "sent", day, usual: "07:14", train: "07:18", expected: "07:20", platform: null, usualCancelled: false, leaveAt: "07:00", lastCall: null, stoppedBy: null, board: "live" };
  const nudge = { view: () => view } as unknown as LeaveNudge;
  const wrapped = withShareTap(inner, taps, nudge);
  assert.ok(wrapped !== undefined);
  wrapped.tap(new Date(at(7 * 60 + 5)), null);
  assert.deepEqual(taps.last(at(7 * 60 + 6)), { at: at(7 * 60 + 5), leaves: "07:18" });
  assert.equal(inner.peek(new Date(at(7 * 60 + 6)))?.leaves, null, "the change watch still gets the tap as it was");
  wrapped.tap(new Date(at(7 * 60 + 10)), "07:33");
  assert.equal(taps.last(at(7 * 60 + 10))?.leaves, "07:33");
  assert.equal(shareTapKeptMs, 3 * 60 * 60_000);
  assert.equal(taps.last(at(7 * 60 + 10) + 3 * 60 * 60_000 + 1), null, "gone after three hours");
  assert.equal(taps.last(at(7 * 60 + 10) + 3 * 60 * 60_000 - 1)?.leaves, "07:33");
  const late = createShareTaps();
  late.note(new Date(at(23 * 60 + 50)), "23:55");
  assert.equal(late.last(at(24 * 60 + 5)), null, "gone at midnight");
  assert.equal(late.last(at(23 * 60 + 40)), null, "not before it happened");
  const stopped = createShareTaps();
  withShareTap(createOnBoard(), stopped, { view: () => ({ ...view, state: "stopped" }) } as unknown as LeaveNudge)?.tap(new Date(at(7 * 60)), null);
  assert.equal(stopped.last(at(7 * 60))?.leaves, null, "a stopped nudge names no train");
  assert.equal(withShareTap(undefined, taps), undefined);
  assert.equal(withShareTap(inner, undefined), inner);
});

test("the station he boards at is the morning's from TRAINS_FROM or the evening's from the way home, by the time of the tap", () => {
  const trains = { key: "k", from: "XAC", to: "XEB", boardUrl: "https://example.invalid" };
  const alerts = { days: [], start: 7 * 60, end: 8 * 60 + 30, reminder: 6 * 60 + 45 };
  const ways = boardWaysFor({ trains, alerts, home: { trains: { ...trains, from: "XEB", to: "XAC" }, alerts: { days: [], start: 17 * 60, end: 18 * 60 + 30, reminder: 16 * 60 + 45 } } });
  assert.deepEqual(ways, morning);
  assert.equal(stationAt(ways, 7 * 60), "XAC");
  assert.equal(stationAt(ways, 9 * 60 + 30), "XAC");
  assert.equal(stationAt(ways, 12 * 60), null);
  assert.equal(stationAt(ways, 17 * 60 + 40), "XEB");
  assert.deepEqual(boardWaysFor({ trains: { ...trains, from: "" }, alerts, home: null }), []);
});

test("the train he's on comes from On my way first, guessed as the next train when the tap names none; else the train on the wall; never his own in guest mode", async () => {
  const clock = { now: at(7 * 60 + 20) };
  const { explorer, taps, share, facts } = setUp(clock);
  await assert.rejects(share.link(null, false), (error: unknown) => error instanceof ShareError && error.problem === "nothing" && error.message === nothingToShare);
  taps.note(new Date(at(7 * 60 + 15)), "07:18");
  const boarded = await share.link(null, false);
  assert.deepEqual([boarded.link, boarded.source, boarded.guessed, boarded.train.departs, boarded.train.fromCode, boarded.train.from, boarded.standIn, boarded.title, boarded.text], [`https://www.realtimetrains.co.uk/service/gb-nr:SA0718/${day}/detailed`, "on-board", false, "07:18", "XAC", "Alpha Central", true, "My train", "Follow my train on Realtime Trains"]);
  assert.equal(boarded.train.to, "Hotel Halt");
  explorer.show({ from: "Echo Bridge", at: "07:50", day, to: null });
  assert.equal((await share.link(null, false)).source, "on-board", "On my way wins over the wall");
  const guest = await share.link(null, true);
  assert.deepEqual([guest.source, guest.link], ["shown", `https://www.realtimetrains.co.uk/service/gb-nr:SD0750/${day}/detailed`]);
  taps.note(new Date(at(7 * 60 + 21)), null);
  const guessed = await share.link(null, false);
  assert.deepEqual([guessed.source, guessed.guessed, guessed.train.departs], ["on-board", true, "07:33"]);
  const asked = await share.link({ from: "XBJ", at: "08:05", day, to: null }, false);
  assert.deepEqual([asked.source, asked.link], ["asked", `https://www.realtimetrains.co.uk/service/gb-nr:SC0805/${day}/detailed`]);
  const words = JSON.stringify(facts);
  for (const name of ["Alpha", "Echo", "Hotel", "XAC", "XEB", "SA07", "07:18", "realtimetrains"]) assert.ok(!words.includes(name), `no ${name} in the logs`);
  assert.ok(facts.every((one) => typeof one.ms === "number" && typeof one.outcome === "string"));
});

test("a tap that finds no train falls back to the wall's train and says so; one outside his train times is left out; a station name the wall used is matched", async () => {
  const clock = { now: at(7 * 60 + 20) };
  const { explorer, taps, share } = setUp(clock);
  taps.note(new Date(at(7 * 60 + 15)), "07:19");
  await assert.rejects(share.link(null, false), (error: unknown) => error instanceof Error && /No train leaves there at 07:19/.test(error.message));
  explorer.show({ from: "Bravo Junction", at: "08:05", day, to: null });
  const missed = await share.link(null, false);
  assert.deepEqual([missed.source, missed.onBoardMissed, missed.train.from], ["shown", true, "Bravo Junction"]);
  taps.note(new Date(at(12 * 60)), "12:03");
  clock.now = at(12 * 60 + 1);
  assert.deepEqual([(await share.link(null, false)).source, (await share.link(null, false)).onBoardMissed], ["shown", false]);
});

test("each train is found once and kept: sharing again asks Realtime Trains nothing new", async () => {
  const clock = { now: at(7 * 60 + 20) };
  const { taps, share, asked } = setUp(clock);
  taps.note(new Date(at(7 * 60 + 15)), "07:18");
  await share.link(null, false);
  const first = asked.length;
  assert.equal(first, 1, "one line-up read, no service read");
  clock.now += 5 * 60_000;
  await share.link(null, false);
  assert.equal(asked.length, first);
});

test("a guess is the first calling train from two minutes before the tap", () => {
  const service = (identity: string, booked: number, extra: { passenger?: boolean; display?: "CALL" | "PASS" } = {}) => ({ train: { identity, date: day, headcode: null, operatorCode: null, operator: null, mode: null, passenger: extra.passenger ?? true }, here: { place: { name: "n", code: "XAC" }, arrival: null, departure: { booked, actual: null, forecast: null, estimate: null, noReport: false, late: null, cancelled: false }, pass: null, display: extra.display ?? "CALL", booked: "ADVERTISED_OPEN" as const, now: "ADVERTISED_OPEN" as const, status: null, platform: { planned: null, forecast: null, actual: null }, requestStop: false, vehicles: null }, origin: [], destination: [] });
  const tap = at(8 * 60);
  const services = [service("A00001", tap + 10 * 60_000), service("A00002", tap - 3 * 60_000), service("A00003", tap - 60_000), service("A00004", tap + 60_000, { passenger: false }), service("A00005", tap + 30_000, { display: "PASS" })];
  assert.equal(firstAfter(services, tap)?.train.identity, "A00003");
  assert.equal(firstAfter(services.slice(0, 2), tap)?.train.identity, "A00001");
  assert.equal(firstAfter([services[1]], tap), null);
});

test("GET /train-share/link is a 404 naming its switch while off, takes nothing or from, at and day, and says when there's nothing to share", async () => {
  const off = Fastify();
  await off.register(trainShareRoutes, { prefix: "/train-share" });
  assert.deepEqual([(await off.inject({ url: "/train-share/link" })).statusCode, (await off.inject({ url: "/train-share/link" })).json()], [404, shareOff]);
  const clock = { now: Date.now() };
  const { share } = setUp(clock);
  const on = Fastify();
  await on.register(trainShareRoutes, { prefix: "/train-share", share });
  const none = await on.inject({ url: "/train-share/link" });
  assert.deepEqual([none.statusCode, none.json()], [404, { error: nothingToShare }]);
  for (const bad of ["?from=XAC", "?from=XAC&at=8:33", "?from=XAC&at=08:33&to=XEB", "?link=https://example.invalid", "?from=%3Cb%3E&at=08:33"]) assert.equal((await on.inject({ url: `/train-share/link${bad}` })).statusCode, 400, bad);
  const asked = await on.inject({ url: "/train-share/link?from=XAC&at=12:03&day=tomorrow" });
  assert.deepEqual([asked.statusCode, asked.headers["cache-control"], asked.json().source], [200, "no-store", "asked"]);
  assert.equal((await on.inject({ url: "/train-share/link?from=XAC&at=12:04" })).statusCode, 404, "no train then");
  assert.equal((await on.inject({ url: "/train-share/link?from=Nowhere%20Much&at=12:03" })).statusCode, 404);
  assert.equal(readShareQuery({}, Date.now()), null);
});

test("a tap taken back leaves no train to share, and takes the watch's tap back with it", () => {
  const at = new Date("2026-11-30T17:05:00Z");
  const back: Date[] = [];
  const taps = createShareTaps();
  const onBoard = withShareTap({ tap: () => {}, peek: () => null, clear: () => {}, untap: (when) => void back.push(when) }, taps);
  onBoard?.tap(at, "17:14");
  assert.equal(taps.last(at.getTime())?.leaves, "17:14");
  onBoard?.untap?.(at);
  assert.deepEqual([taps.last(at.getTime()), back], [null, [at]]);
});
