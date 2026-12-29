import assert from "node:assert/strict";
import { test } from "node:test";
import type { Notification } from "../notify/notifier.js";
import type { AlertSettings } from "./alerts.js";
import { connectionText, journeyChanges, journeyKept } from "./journey-alerts.js";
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
  const held = followBoarded(boards([], [second("08:30", "09:20", { expected: "Delayed" })]), moved.boarded, at("08:33"), 3);
  assert.equal(held.done, false, "one that's delayed with no time given hasn't gone");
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
  assert.deepEqual(step.next.boarded, { first: "08:13", key: "08:13", connection: "08:30", platform: "16", late: 0 });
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

test("after a tap and before his train has left, it hasn't gone from the board, and he's told when it runs late, is cancelled or really goes", () => {
  const tapped = (firsts: FirstLeg[], then: FirstLeg[], minute = "08:16") => {
    const onBoard = createOnBoard();
    const watch = changeWatch(settings, async () => boards([]), 3, onBoard, () => on("08:14"), "08:20", 5);
    const kept = watch.first(boards(firsts), at("07:45"));
    onBoard.tap(on("08:14"));
    const step = watch.changes(boards(firsts), kept, at("08:14"));
    assert.deepEqual([step.lines, step.cancelled, step.next.boarded?.first, [...step.next.first.keys()].sort()], [[], false, "08:20", firsts.map((one) => one.leaves).sort()]);
    return { watch, step: watch.changes(boards(then), step.next, at(minute)) };
  };
  const firsts = [first("08:13", "08:22"), first("08:20", "08:29"), first("08:33", "08:42")];
  assert.deepEqual(tapped(firsts, firsts).step.lines, []);
  assert.deepEqual(tapped(firsts, [firsts[0], first("08:20", "08:29", { expected: "08:27", arrivesExpected: "08:36" }), firsts[2]]).step.lines, ["The 08:20 is now expected 08:27, 7 minutes late."]);
  const cancelled = tapped(firsts, [firsts[0], first("08:20", "08:29", { cancelled: true }), firsts[2]]);
  assert.deepEqual([cancelled.step.lines, cancelled.step.cancelled, cancelled.step.next.boarded], [["The 08:20 is cancelled."], true, null]);
  const later = cancelled.watch.changes(boards([first("08:20", "08:29", { cancelled: true }), firsts[2]]), cancelled.step.next, at("08:34"));
  assert.deepEqual([later.lines, later.next.boarded?.first], [[], "08:33"], "said once, and the next one's his when it has left");
  assert.deepEqual(tapped(firsts, [firsts[0], firsts[2]]).step.lines, ["The 08:20 has gone from the board before it was due. It may have been cancelled or replaced by a bus."]);
  assert.deepEqual(tapped(firsts, [firsts[2]], "08:21").step.lines, [], "it has left");
});

test("a late train cancelled after it was due but before it left is still said, as is one still delayed, and once it has left it isn't", () => {
  const seenAt = (minute: string, more: Partial<FirstLeg>, before: Partial<FirstLeg> = { expected: "08:29", arrivesExpected: "08:38" }) => {
    const firsts = [first("08:13", "08:22"), first("08:20", "08:29", before), first("08:33", "08:42")];
    const onBoard = createOnBoard();
    const watch = changeWatch(settings, async () => boards([]), 3, onBoard, () => on("08:14"), "08:20", 5);
    onBoard.tap(on("08:14"));
    const step = watch.changes(boards(firsts), watch.first(boards(firsts), at("07:45")), at("08:19"));
    return watch.changes(boards([first("08:20", "08:29", more), firsts[2]]), step.next, at(minute));
  };
  const cancelled = seenAt("08:24", { expected: "Cancelled", arrivesExpected: "Cancelled", cancelled: true });
  assert.deepEqual([cancelled.lines, cancelled.cancelled, cancelled.next.boarded], [["The 08:20 is cancelled."], true, null]);
  assert.deepEqual(seenAt("08:21", { expected: "Delayed", arrivesExpected: "Delayed" }, {}).lines, ["The 08:20 is delayed, with no expected time yet."]);
  assert.deepEqual(seenAt("08:30", { expected: "08:29", arrivesExpected: "08:38" }).lines, []);

});

test("after a cancelled one the next to leave is his, not one that had left before it, with or without LEAVE_TRAIN", () => {
  const onBoard = createOnBoard();
  const firsts = [first("08:13", "08:42"), first("08:20", "08:49"), first("08:33", "09:02")];
  const off = first("08:20", "08:49", { cancelled: true });
  for (const [usualTrain, named, his] of [[undefined, null, "08:20"], ["08:13", "08:20", "08:20"]] as const) {
    const watch = changeWatch(settings, async () => boards([]), 3, onBoard, () => on("08:14"), usualTrain);
    onBoard.tap(on("08:14"), named);
    let step = watch.changes(boards(firsts), watch.first(boards(firsts), at("07:45")), at("08:14"));
    assert.equal(step.next.boarded?.first, his);
    step = watch.changes(boards([firsts[0], off, firsts[2]]), step.next, at("08:16"));
    assert.deepEqual([step.lines, step.next.boarded], [["The 08:20 is cancelled."], null]);
    step = watch.changes(boards([firsts[0], off, firsts[2]]), step.next, at("08:18"));
    assert.equal(step.next.boarded, null, "the 08:13 left before he set off");
    step = watch.changes(boards([firsts[0], off, firsts[2]]), step.next, at("08:34"));
    assert.equal(step.next.boarded?.first, "08:33");
  }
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
  assert.equal(sent.at(-1)?.message, "The 08:30 connection now leaves from platform 3, not 16.\nThe 08:30 connection is now expected 09:25, 55 minutes late.");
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

test("on board, his connection running late is said once, again only when it gets five minutes worse, and with the next option when that gets in sooner", () => {
  const boarded: Boarded = { first: "08:13", key: "08:13", connection: "08:30", platform: "16", late: 0 };
  const late = (expected: string, arrivesExpected: string, others: SecondLeg[] = [second("09:30", "10:20")]) => boards([first("08:13", "08:22")], [second("08:30", "09:20", { expected, arrivesExpected }), ...others]);
  const told = followBoarded(late("08:40", "09:30"), boarded, at("08:15"), 3);
  assert.deepEqual([told.lines, told.cancelled, told.boarded.late, told.done], [["The 08:30 connection is now expected 08:40, 10 minutes late. It's now due in at 09:30."], false, 10, false]);
  const again = followBoarded(late("08:42", "09:32"), told.boarded, at("08:17"), 3);
  assert.deepEqual([again.lines, again.boarded.late], [[], 10], "two minutes more isn't said again");
  const worse = followBoarded(late("08:46", "09:36"), again.boarded, at("08:19"), 3);
  assert.deepEqual(worse.lines, ["The 08:30 connection is now expected 08:46, 16 minutes late. It's now due in at 09:36."]);
  const sooner = followBoarded(late("08:40", "09:30", [second("08:35", "09:24", { platform: "4" })]), boarded, at("08:15"), 3);
  assert.deepEqual(sooner.lines, ["The 08:30 connection is now expected 08:40, 10 minutes late. It's now due in at 09:30. Next option: the 08:35, platform 4, 13 minutes to change, in at 09:24."]);
  const small = followBoarded(late("08:33", "09:23"), boarded, at("08:15"), 3);
  assert.deepEqual(small.lines, [], "under five minutes is left unsaid");
  const noField = followBoarded(late("08:40", "09:30"), { first: "08:13", key: "08:13", connection: "08:30", platform: "16" }, at("08:15"), 3);
  assert.deepEqual([noField.lines, noField.boarded.late], [[], 10], "a watch kept from before this takes today's lateness as told, so it doesn't repeat an old line");
});

test("before he's on a train, the connection he was told running late with nothing sooner is one line, however many first trains share it", () => {
  const firsts = [first("08:13", "08:22"), first("08:20", "08:27")];
  const before = boards(firsts, [second("08:30", "09:20"), second("09:30", "10:20")]);
  const window = { start: 8 * 60, end: 8 * 60 + 40 };
  const kept = journeyKept(journeysFrom(before, 3, at("08:00"), 10), window);
  assert.equal(kept.links.get("08:13")?.late, 0);
  const lateBoards = boards(firsts, [second("08:30", "09:20", { expected: "08:40", arrivesExpected: "09:30" }), second("09:30", "10:20")]);
  const changed = journeyChanges(lateBoards, kept, at("08:05"), 3, window);
  assert.deepEqual([changed.lines, changed.cancelled], [["The 08:30 connection is now expected 08:40, 10 minutes late. It's now due in at 09:30."], false]);
  assert.deepEqual([changed.next.links.get("08:13")?.late, changed.next.links.get("08:20")?.late], [10, 10]);
  assert.deepEqual(journeyChanges(lateBoards, changed.next, at("08:07"), 3, window).lines, [], "said once");
  const back = journeyChanges(before, changed.next, at("08:09"), 3, window);
  assert.deepEqual(back.lines, ["The 08:30 connection is back on time."]);
});

test("a connection's line says when it's expected, if that isn't when it's due", () => {
  const connection = { leaves: "08:30", expected: "On time", platform: "16", destination: "Epsilon", arrives: "09:20", arrivesExpected: "On time", change: 8, bus: false, reason: null };
  assert.equal(connectionText(connection), "the 08:30, platform 16, 8 minutes to change, in at 09:20");
  assert.equal(connectionText({ ...connection, expected: "08:41", arrivesExpected: "09:31" }), "the 08:30 (expected 08:41), platform 16, 8 minutes to change, in at 09:31");
  assert.equal(connectionText({ ...connection, expected: "08:30" }), "the 08:30, platform 16, 8 minutes to change, in at 09:20");
  assert.equal(connectionText({ ...connection, expected: "Delayed" }), "the 08:30 (delayed), platform 16, 8 minutes to change, in at 09:20");
});

test("moving to another connection starts its lateness afresh, so the old one's isn't said about the new one, and what the switch already said isn't said twice", () => {
  const boarded: Boarded = { first: "08:13", key: "08:13", connection: "08:30", platform: "16", late: 12 };
  const cancelled = boards([first("08:13", "08:22")], [second("08:30", "09:20", { cancelled: true }), second("09:30", "10:20")]);
  const moved = followBoarded(cancelled, boarded, at("08:15"), 3);
  assert.deepEqual([moved.boarded.connection, moved.boarded.late], ["09:30", 0]);
  assert.deepEqual(followBoarded(cancelled, moved.boarded, at("08:17"), 3).lines, [], "an on-time connection isn't called back on time");
  const toLate = boards([first("08:13", "08:22")], [second("08:30", "09:20", { cancelled: true }), second("09:30", "10:20", { expected: "09:40", arrivesExpected: "10:30" })]);
  const switched = followBoarded(toLate, { ...boarded, late: 0 }, at("08:15"), 3);
  assert.ok(switched.lines[0].includes("the 09:30 (expected 09:40)"), switched.lines[0]);
  assert.equal(switched.boarded.late, 10);
  assert.deepEqual(followBoarded(toLate, switched.boarded, at("08:17"), 3).lines, [], "the switch said when it's expected, so it isn't sent again as a late line");
  const none = followBoarded(boards([first("08:13", "08:22")], [second("08:30", "09:20", { cancelled: true })]), boarded, at("08:15"), 3);
  assert.deepEqual([none.boarded.connection, "late" in none.boarded], [null, false]);
});
