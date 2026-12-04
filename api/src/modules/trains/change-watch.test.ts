import assert from "node:assert/strict";
import { test } from "node:test";
import type { Notification } from "../notify/notifier.js";
import type { AlertSettings } from "./alerts.js";
import { changeWatch, chooseWatch, usualOf, createChangeWatch, createOnBoard, followBoarded, pickBoarded, readLeaves, tapKeptMs, type Boarded, type WatchKept } from "./change-watch.js";
import { journeysFrom, type FirstLeg, type JourneyBoards, type SecondLeg } from "./journeys.js";

const settings: AlertSettings = { days: ["mon", "wed"], start: 8 * 60, end: 8 * 60 + 40, reminder: 7 * 60 + 45 };

function first(leaves: string, arrives: string, more: Partial<FirstLeg> = {}): FirstLeg {
  return { leaves, expected: "On time", cancelled: false, bus: false, reason: null, arrives, arrivesExpected: "On time", platform: "8", ...more };
}

function second(leaves: string, arrives: string, more: Partial<SecondLeg> = {}): SecondLeg {
  return { leaves, expected: "On time", platform: "16", destination: "Epsilon", arrives, arrivesExpected: "On time", cancelled: false, bus: false, reason: null, ...more };
}

const usual = () => [second("08:30", "09:20"), second("08:45", "09:36", { platform: "4" }), second("09:00", "09:52", { destination: "Zeta" })];

function boards(firsts: FirstLeg[], seconds: SecondLeg[] = usual()): JourneyBoards {
  return { arrivals: { from: "Alpha", via: "Gamma", legs: firsts, messages: [] }, departures: { to: "Beta", legs: seconds, messages: [] } };
}

const at = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const on = (clock: string) => new Date(`2026-11-30T${clock}:00Z`);

test("without a tap, he's taken to be on the first train in the window to have left; a tap picks the next train after it, or the one named", () => {
  const inside = journeysFrom(boards([first("08:13", "08:22"), first("08:20", "08:29", { expected: "08:25", arrivesExpected: "08:34" }), first("08:33", "08:42")]), 3, at("08:10"), 10).journeys;
  assert.equal(pickBoarded(inside, at("08:10"), null), null);
  assert.equal(pickBoarded(inside, at("08:14"), null)?.leaves, "08:13");
  assert.equal(pickBoarded(inside, at("08:14"), { at: 0, minutes: at("08:14"), leaves: null })?.leaves, "08:20");
  assert.equal(pickBoarded(inside, at("08:30"), { at: 0, minutes: at("08:26"), leaves: null })?.leaves, "08:33");
  assert.equal(pickBoarded(inside, at("08:14"), { at: 0, minutes: at("08:14"), leaves: "08:33" })?.leaves, "08:33");
  assert.equal(pickBoarded(inside, at("08:14"), { at: 0, minutes: at("08:14"), leaves: "08:50" }), null);
  const cancelled = journeysFrom(boards([first("08:13", "08:22", { cancelled: true }), first("08:33", "08:42")]), 3, at("08:14"), 10).journeys;
  assert.equal(pickBoarded(cancelled, at("08:14"), null), null);
});

test("on board, the connection's platform change is sent once, and the watch ends when the connection leaves", () => {
  const boarded: Boarded = { first: "08:13", key: "08:13", connection: "08:30", platform: "16" };
  const same = followBoarded(boards([first("08:13", "08:22")]), boarded, at("08:15"), 3);
  assert.deepEqual([same.lines, same.done, same.cancelled], [[], false, false]);
  const moved = followBoarded(boards([], [second("08:30", "09:20", { platform: "2" }), ...usual().slice(1)]), boarded, at("08:24"), 3);
  assert.deepEqual([moved.lines, moved.cancelled, moved.boarded.platform], [["The 08:30 connection now leaves from platform 2, not 16."], false, "2"]);
  const again = followBoarded(boards([], [second("08:30", "09:20", { platform: "2" })]), moved.boarded, at("08:26"), 3);
  assert.deepEqual(again.lines, []);
  const late = followBoarded(boards([], [second("08:30", "09:20", { expected: "08:33", platform: "2" })]), moved.boarded, at("08:31"), 3);
  assert.deepEqual([late.lines, late.done], [[], false]);
  const gone = followBoarded(boards([], [second("08:30", "09:20", { expected: "08:33" })]), moved.boarded, at("08:34"), 3);
  assert.equal(gone.done, true);
  const offBoard = followBoarded(boards([], usual().slice(1)), moved.boarded, at("08:31"), 3);
  assert.deepEqual([offBoard.lines, offBoard.done], [[], true]);
});

test("a connection that fails gives a line with the next option, at high priority, and the watch moves to it", () => {
  const boarded: Boarded = { first: "08:13", key: "08:13", connection: "08:30", platform: "16" };
  const tight = followBoarded(boards([first("08:13", "08:22", { arrivesExpected: "08:28" })]), boarded, at("08:20"), 3);
  assert.deepEqual([tight.lines, tight.cancelled, tight.boarded.connection, tight.boarded.platform], [["The 08:13 is now expected in at 08:28, leaving 2 minutes for the 08:30, under your 3 minutes. Next option: the 08:45, platform 4, 17 minutes to change, in at 09:36."], true, "08:45", "4"]);
  const missed = followBoarded(boards([first("08:13", "08:22", { arrivesExpected: "08:35" })]), boarded, at("08:20"), 3);
  assert.equal(missed.lines[0], "The 08:13 is now expected in at 08:35, after the 08:30 leaves. Next option: the 08:45, platform 4, 10 minutes to change, in at 09:36.");
  const cancelled = followBoarded(boards([first("08:13", "08:22")], [second("08:30", "09:20", { cancelled: true, reason: "This train has been cancelled because of a fault" }), ...usual().slice(1)]), boarded, at("08:20"), 3);
  assert.deepEqual([cancelled.lines, cancelled.cancelled], [["The 08:30 connection is cancelled. This train has been cancelled because of a fault. Next option: the 08:45, platform 4, 23 minutes to change, in at 09:36."], true]);
  const arrived = followBoarded(boards([], [second("08:30", "09:20", { cancelled: true }), second("08:45", "09:36", { platform: null, arrivesExpected: "09:40", bus: true })]), boarded, at("08:25"), 3);
  assert.equal(arrived.lines[0], "The 08:30 connection is cancelled. Next option: the 08:45 (a bus), leaving in 20 minutes, in at 09:40.");
  const vanished = followBoarded(boards([first("08:13", "08:22")], usual().slice(1)), boarded, at("08:20"), 3);
  assert.deepEqual([vanished.lines, vanished.cancelled], [["The 08:30 connection has gone from the board. Next option: the 08:45, platform 4, 23 minutes to change, in at 09:36."], true]);
  const nothing = followBoarded(boards([], [second("08:30", "09:20", { cancelled: true })]), boarded, at("08:25"), 3);
  assert.deepEqual([nothing.lines, nothing.boarded.connection], [["The 08:30 connection is cancelled. No other connection on the board yet."], null]);
  const found = followBoarded(boards([first("08:13", "08:22")]), { ...boarded, connection: null, platform: null }, at("08:20"), 3);
  assert.deepEqual([found.lines, found.boarded.connection], [["The 08:13 now connects with the 08:30, platform 16, 8 minutes to change, in at 09:20."], "08:30"]);
});

test("the watch keeps telling the other trains' changes, follows his own, and a tap moves it to another train", () => {
  const onBoard = createOnBoard();
  let clock = on("08:00");
  const watch = changeWatch(settings, async () => boards([]), 3, onBoard, () => clock);
  let kept: WatchKept = watch.first(boards([first("08:13", "08:22"), first("08:33", "08:42")]), at("07:45"));
  let step = watch.changes(boards([first("08:13", "08:22"), first("08:33", "08:42")]), kept, at("08:10"));
  assert.deepEqual([step.lines, step.next.boarded], [[], null]);
  step = watch.changes(boards([first("08:13", "08:22"), first("08:33", "08:42")]), step.next, at("08:14"));
  assert.deepEqual(step.next.boarded, { first: "08:13", key: "08:13", connection: "08:30", platform: "16" });
  kept = step.next;
  step = watch.changes(boards([first("08:13", "08:22"), first("08:33", "08:42", { cancelled: true })], [second("08:30", "09:20", { platform: "1" }), ...usual().slice(1)]), kept, at("08:16"));
  assert.deepEqual([step.lines, step.cancelled], [["The 08:30 connection now leaves from platform 1, not 16.", "The 08:33 is cancelled."], true]);
  clock = on("08:17");
  onBoard.tap(clock, "08:20");
  step = watch.changes(boards([first("08:20", "08:29"), first("08:33", "08:42")]), step.next, at("08:17"));
  assert.deepEqual([step.next.boarded?.first, step.next.boarded?.connection], ["08:20", "08:45"]);
  onBoard.tap(clock, "08:50");
  step = watch.changes(boards([first("08:20", "08:29"), first("08:33", "08:42")]), step.next, at("08:17"));
  assert.deepEqual([step.next.boarded?.first, onBoard.peek(clock)?.leaves], ["08:20", "08:50"]);
  onBoard.tap(clock, "08:33");
  step = watch.changes(boards([first("08:33", "08:42", { expected: "08:36" })]), step.next, at("08:17"));
  assert.deepEqual([step.next.boarded?.first, step.next.boarded?.connection, onBoard.peek(clock)], ["08:33", "08:45", null]);
});

test("a tap is kept 30 minutes at most", () => {
  const onBoard = createOnBoard();
  onBoard.tap(on("08:00"));
  assert.deepEqual(onBoard.peek(on("08:10")), { at: on("08:00").getTime(), minutes: at("08:00"), leaves: null });
  assert.equal(onBoard.peek(new Date(on("08:00").getTime() + tapKeptMs + 1000)), null);
  assert.deepEqual([readLeaves(undefined), readLeaves(""), readLeaves("07:14"), readLeaves("7:14"), readLeaves(714)], [null, null, "07:14", undefined, undefined]);
});

test("the whole watch: the reminder, then his connection followed past the window's end until it leaves, then finished", async () => {
  const sent: Notification[] = [];
  let seen = boards([first("08:13", "08:22"), first("08:33", "08:42")], [second("08:30", "09:20"), second("09:30", "10:20")]);
  const check = createChangeWatch({ settings, send: async (notification) => void sent.push(notification), boards: async () => seen, walk: 3, onBoard: createOnBoard(), clock: () => on("08:00") });
  assert.equal(await check(on("07:45")), "reminded");
  assert.equal(await check(on("08:14")), "checked");
  seen = boards([], [second("08:30", "09:20", { expected: "09:25", platform: "3" }), second("09:30", "10:20")]);
  assert.equal(await check(on("08:41")), "changed");
  assert.equal(sent.at(-1)?.message, "The 08:30 connection now leaves from platform 3, not 16.");
  assert.equal(await check(on("08:44")), "checked");
  assert.equal(await check(on("09:20")), "checked");
  assert.equal(await check(on("09:26")), "finished");
  assert.equal(sent.length, 2);
});

test("with LEAVE_TRAIN set and no tap, he's on that train once it has left, or the next running one when it's cancelled; earlier trains leaving don't count", () => {
  const inside = journeysFrom(boards([first("08:13", "08:22"), first("08:20", "08:29"), first("08:33", "08:42")]), 3, at("08:10"), 10).journeys;
  assert.equal(pickBoarded(inside, at("08:14"), null, "08:20"), null, "the 08:13 has left, but it isn't his");
  assert.equal(pickBoarded(inside, at("08:21"), null, "08:20")?.leaves, "08:20");
  assert.equal(pickBoarded(inside, at("08:21"), { at: 0, minutes: at("08:21"), leaves: null }, "08:20")?.leaves, "08:33", "a tap still wins");
  const cancelled = journeysFrom(boards([first("08:13", "08:22"), first("08:20", "08:29", { cancelled: true }), first("08:33", "08:42")]), 3, at("08:10"), 10).journeys;
  assert.equal(pickBoarded(cancelled, at("08:21"), null, "08:20"), null);
  assert.equal(pickBoarded(cancelled, at("08:34"), null, "08:20")?.leaves, "08:33");
  assert.equal(pickBoarded(inside, at("08:14"), null, "08:50")?.leaves, "08:13", "not on the board: the first to have left, as before");
});

test("the change watch is chosen only with TRAINS_CHANGE_WATCH on: the leave nudge's tap alone keeps the plain journey watch", () => {
  const onBoard = createOnBoard();
  const make = { board: () => "board", journeys: () => "journeys", change: (tap: typeof onBoard) => (tap === onBoard ? "change" : "wrong") };
  assert.equal(chooseWatch({ journey: true, change: false, onBoard }, make), "journeys");
  assert.equal(chooseWatch({ journey: true, change: true, onBoard }, make), "change");
  assert.equal(chooseWatch({ journey: true, change: true }, make), "journeys");
  assert.equal(chooseWatch({ journey: false, change: true, onBoard }, make), "board");
});

test("the 06:58 repro: a tap with no train named starts the walk's length after the tap and prefers the usual train, so an earlier train he can't reach isn't taken", () => {
  const inside = journeysFrom(boards([first("07:00", "07:09"), first("07:14", "07:23"), first("07:29", "07:38")]), 3, at("06:50"), 10).journeys;
  const tap = { at: 0, minutes: at("06:58"), leaves: null };
  assert.equal(pickBoarded(inside, at("06:58"), tap, "07:14", 12)?.leaves, "07:14");
  assert.equal(pickBoarded(inside, at("06:58"), tap, undefined, 12)?.leaves, "07:14", "without LEAVE_TRAIN, the first he can walk to");
  assert.equal(pickBoarded(inside, at("06:58"), tap, "07:29", 0)?.leaves, "07:29", "the usual train wins over an earlier one he could reach");
  assert.equal(pickBoarded(inside, at("07:05"), { at: 0, minutes: at("07:05"), leaves: null }, "07:14", 12)?.leaves, "07:29", "too late for the usual: the next he can reach");
});

test("the usual train can be a setting or asked each time, so the change watch follows a train the leave planner chose for the day", () => {
  assert.equal(usualOf(undefined), undefined);
  assert.equal(usualOf("08:03"), "08:03");
  let chosen = "08:03";
  const follow = () => chosen;
  assert.equal(usualOf(follow), "08:03");
  chosen = "07:45";
  assert.equal(usualOf(follow), "07:45");
  const inside = journeysFrom(boards([first("07:45", "07:54"), first("08:03", "08:12")]), 3, at("07:30"), 10).journeys;
  assert.equal(pickBoarded(inside, at("08:05"), null, usualOf(follow))?.leaves, "07:45", "with no tap he's taken to be on the chosen train");
});
