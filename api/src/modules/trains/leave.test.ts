import assert from "node:assert/strict";
import { test } from "node:test";
import type { Notification } from "../notify/notifier.js";
import { createOnBoard } from "./change-watch.js";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createChosenStore, createLeaveNudge, createLeaveStore, readLeaveKept, departsAt, leaveNotification, leavePlan, pickFirstIn, pickUsual, teeTrains, trainsOfBoard, trainsOfJourneys, withLeave, withLeaveTap, type LeaveTrain } from "./leave.js";
import { wallLeave } from "./leave-page.js";
import { defaultLeaveLink, type LeaveSettings } from "./leave-settings.js";
import type { Mode } from "../modes/modes.js";

const settings: LeaveSettings = { nudge: true, train: "07:14", walk: 12, spare: 4, link: "https://hub.test/" };
const on = (clock: string, day = "2026-12-01") => new Date(`${day}T${clock}:00Z`);
const train = (due: string, more: Partial<LeaveTrain> = {}): LeaveTrain => ({ due, expected: "On time", platform: "2", cancelled: false, ...more });

function nudgeWith(more: { board?: () => Promise<LeaveTrain[]>; officeDay?: (now: Date) => boolean; spare?: number; mode?: () => Mode | null } = {}) {
  const sent: Notification[] = [];
  const nudge = createLeaveNudge({ ...settings, spare: more.spare ?? settings.spare }, { days: ["tue", "thu"], officeDay: more.officeDay, send: async (notification) => void sent.push(notification), board: more.board, mode: more.mode });
  return { nudge, sent };
}

test("the usual train is the set time, or the next running train after it when it's cancelled or gone", () => {
  const trains = [train("06:58"), train("07:14", { cancelled: true }), train("07:29"), train("07:44")];
  assert.equal(pickUsual(trains, "07:14", (one) => one.due, (one) => one.cancelled)?.due, "07:29");
  assert.equal(pickUsual([train("07:44"), train("07:14")], "07:14", (one) => one.due, (one) => one.cancelled)?.due, "07:14");
  assert.equal(pickUsual([train("06:58")], "07:14", (one) => one.due, (one) => one.cancelled), null);
  assert.equal(pickUsual(trains, "soon", (one) => one.due, (one) => one.cancelled), null);
});

test("leaving is the train's expected time less the walk and the spare minutes; the last call is less the walk alone, and only with spare minutes", () => {
  assert.equal(departsAt(train("07:14", { expected: "07:20" })), 7 * 60 + 20);
  assert.equal(departsAt(train("07:14", { expected: "Delayed" })), 7 * 60 + 14);
  assert.equal(departsAt(train("07:14", { expected: "07:10" })), 7 * 60 + 14);
  assert.deepEqual(leavePlan(train("07:14"), settings), { leaveAt: 6 * 60 + 58, lastCall: 7 * 60 + 2, departs: 7 * 60 + 14 });
  assert.deepEqual(leavePlan(train("07:14", { expected: "07:21" }), { walk: 10, spare: 0 }), { leaveAt: 7 * 60 + 11, lastCall: null, departs: 7 * 60 + 21 });
});

test("the nudge says only the one train, at high priority, past bedtime and batching, replacing itself, with the On my way button", () => {
  const leave = leaveNotification("leave", train("07:14"), { due: "07:14", cancelled: false }, true, "2026-12-01", "https://hub.test/");
  assert.deepEqual(leave, { title: "Time to go", message: "Leave now for the 07:14, platform 2.", tags: "walking", priority: 4, urgent: true, unbatched: true, sequence: "leave-2026-12-01", click: "https://hub.test/", view: { label: "On my way", url: "https://hub.test/#on-my-way" } });
  const usual = leaveNotification("leave", train("07:14"), { due: "07:14", cancelled: false }, true, "2026-12-01", defaultLeaveLink);
  assert.deepEqual([usual.click, usual.view], ["https://hub.home/#travel/now", { label: "On my way", url: "https://hub.home/#on-my-way" }], "a tap opens the next train, the button says he's on his way");
  assert.equal(leaveNotification("leave", train("07:29", { expected: "07:33", platform: null }), { due: "07:14", cancelled: true }, true, "2026-12-01", null).message, "Leave now for the 07:29, expected 07:33. The 07:14 is cancelled.");
  const last = leaveNotification("last", train("07:14", { expected: "Delayed" }), { due: "07:14", cancelled: false }, false, "2026-12-01", null);
  assert.deepEqual([last.title, last.message, "view" in last, "click" in last], ["Last call", "Leave now to make the 07:14, platform 2, delayed. The board couldn't be read, so that's its timetabled time.", false, false]);
});

test("on an office day it buzzes at the leave time and again at the last call, once each, and a late train moves both back", async () => {
  const { nudge, sent } = nudgeWith();
  nudge.see([train("06:58"), train("07:14"), train("07:29")], on("06:40"));
  assert.equal(await nudge.tick(on("06:57")), "waiting");
  assert.equal(sent.length, 0);
  nudge.see([train("06:58"), train("07:14", { expected: "07:19" }), train("07:29")], on("06:57"));
  assert.equal(await nudge.tick(on("06:58")), "waiting", "five minutes late: leave at 07:03 instead");
  assert.equal(await nudge.tick(on("07:03")), "sent");
  assert.deepEqual(sent.map((one) => [one.title, one.message]), [["Time to go", "Leave now for the 07:14, platform 2, expected 07:19."]]);
  assert.equal(await nudge.tick(on("07:04")), "sent");
  assert.equal(sent.length, 1, "once");
  assert.equal(await nudge.tick(on("07:07")), "sent");
  assert.deepEqual(sent.map((one) => one.title), ["Time to go", "Last call"]);
  assert.equal(await nudge.tick(on("07:08")), "sent");
  assert.equal(sent.length, 2);
  assert.equal(await nudge.tick(on("07:20")), "done");
  assert.equal(sent.length, 2);
});

test("a late train that's put back on time after the time to go has passed still gets its last call", async () => {
  const { nudge, sent } = nudgeWith();
  nudge.see([train("07:14", { expected: "07:30" })], on("06:50"));
  assert.equal(await nudge.tick(on("07:03")), "waiting");
  nudge.see([train("07:14")], on("07:04"));
  await nudge.tick(on("07:04"));
  assert.deepEqual(sent.map((one) => one.title), ["Last call"]);
  await nudge.tick(on("07:05"));
  assert.equal(sent.length, 1);
});

test("a cancelled usual train moves the nudge to the next one, and it sticks with that train after the buzz even when it leaves the board", async () => {
  const { nudge, sent } = nudgeWith();
  nudge.see([train("07:14", { cancelled: true }), train("07:29", { platform: "3" })], on("06:50"));
  assert.equal(await nudge.tick(on("06:58")), "waiting");
  nudge.see([train("07:14", { cancelled: true }), train("07:29", { platform: "3" })], on("07:10"));
  assert.equal(await nudge.tick(on("07:13")), "sent");
  assert.deepEqual(sent.map((one) => one.message), ["Leave now for the 07:29, platform 3. The 07:14 is cancelled."]);
  assert.deepEqual(nudge.view(on("07:14")), { state: "sent", day: "2026-12-01", usual: "07:14", train: "07:29", expected: "07:29", platform: "3", usualCancelled: true, leaveAt: "07:13", lastCall: "07:17", stoppedBy: null, board: "live" });
  nudge.see([train("07:44")], on("07:30"));
  assert.equal(await nudge.tick(on("07:30")), "done");
  assert.deepEqual(sent.length, 1);
});

test("On my way, through the change watch's tap, stops it before or after the buzz, and the tap still reaches the change watch", async () => {
  const { nudge, sent } = nudgeWith();
  const onBoard = withLeaveTap(createOnBoard(), nudge);
  nudge.see([train("07:14")], on("06:50"));
  onBoard.tap(on("06:55"), null);
  assert.equal(onBoard.peek(on("06:55"))?.leaves, "07:14", "the nudge's train goes with the tap");
  assert.equal(await nudge.tick(on("06:58")), "stopped");
  assert.equal(sent.length, 0);
  assert.equal(nudge.view(on("06:59")).stoppedBy, "tap");
  const after = nudgeWith();
  after.nudge.see([train("07:14")], on("06:50"));
  await after.nudge.tick(on("06:58"));
  after.nudge.stop("tap", on("07:00"));
  assert.equal(await after.nudge.tick(on("07:02")), "stopped");
  assert.deepEqual(after.sent.map((one) => one.title), ["Time to go"]);
});

test("On my way while the board is being read stops the buzz that look was about to send, and the last call too", async () => {
  let answer: (trains: LeaveTrain[]) => void = () => undefined;
  const board = () => new Promise<LeaveTrain[]>((resolve) => void (answer = resolve));
  const early = nudgeWith({ board });
  const look = early.nudge.tick(on("06:58"));
  early.nudge.stop("tap", on("06:58"));
  answer([train("07:14")]);
  assert.equal(await look, "stopped");
  assert.deepEqual(early.sent, []);
  const later = nudgeWith({ board });
  later.nudge.see([train("07:14")], on("06:57"));
  assert.equal(await later.nudge.tick(on("06:58")), "sent");
  const last = later.nudge.tick(on("07:02"));
  later.nudge.stop("tap", on("07:02"));
  answer([train("07:14")]);
  assert.equal(await last, "stopped");
  assert.deepEqual(later.sent.map((one) => one.title), ["Time to go"]);
});

test("who's home seeing the phone leave after the buzz stops the last call; a leave seen before the buzz doesn't count", async () => {
  const { nudge, sent } = nudgeWith();
  let left = 0;
  nudge.watchHome(() => left);
  nudge.see([train("07:14")], on("06:50"));
  left = 1;
  await nudge.tick(on("06:55"));
  await nudge.tick(on("06:58"));
  assert.equal(sent.length, 1, "the earlier leave didn't stop the buzz");
  left = 2;
  assert.equal(await nudge.tick(on("07:00")), "stopped");
  assert.equal(await nudge.tick(on("07:02")), "stopped");
  assert.deepEqual([sent.length, nudge.view(on("07:02")).stoppedBy], [1, "home"]);
});

test("on a home day, another weekday, or a dropped office day it does nothing; a new day starts again", async () => {
  let office = false;
  const { nudge, sent } = nudgeWith({ officeDay: () => office });
  nudge.see([train("07:14")], on("06:50"));
  assert.equal(await nudge.tick(on("06:58")), "off today");
  assert.equal(nudge.timer(on("06:50"), true), null);
  assert.equal(nudge.view(on("06:58")).state, "off today");
  office = true;
  assert.equal(await nudge.tick(on("06:58", "2026-12-02")), "off today", "a Wednesday");
  nudge.stop("tap", on("06:40", "2026-12-03"));
  assert.equal(await nudge.tick(on("06:58", "2026-12-08")), "sent", "the next Tuesday");
  assert.equal(sent.length, 1);
});

test("a bank holiday has no nudge and no train to choose for it, unless office days say he's going in", async () => {
  const make = (officeDay?: (now: Date) => boolean) => createLeaveNudge(settings, { days: ["mon", "tue", "thu"], officeDay, send: async () => {} });
  const plain = make();
  plain.see([train("07:14")], on("06:50", "2026-12-28"));
  assert.equal(await plain.tick(on("06:58", "2026-12-28")), "off today");
  assert.deepEqual(plain.canChoose("2026-12-28", on("20:00", "2026-12-27")), { ok: false, why: "not-office" });
  assert.deepEqual(plain.canChoose("2026-12-29", on("20:00", "2026-12-28")), { ok: true });
  const going = make(() => true);
  going.see([train("07:14")], on("06:50", "2026-12-28"));
  assert.equal(await going.tick(on("06:58", "2026-12-28")), "sent");
});

test("without a fresh board it asks for one from half an hour before, at most every 2 minutes, and falls back to the timetable", async () => {
  let asked = 0;
  let failing = true;
  const { nudge, sent } = nudgeWith({
    board: async () => {
      asked++;
      if (failing) throw new Error("no answer");
      return [train("07:14", { expected: "07:16" })];
    },
  });
  await nudge.tick(on("06:20"));
  assert.equal(asked, 0);
  await nudge.tick(on("06:28"));
  await nudge.tick(on("06:29"));
  assert.equal(asked, 1);
  await nudge.tick(on("06:31"));
  assert.equal(asked, 2);
  assert.equal(nudge.view(on("06:31")).board, "timetable");
  failing = false;
  await nudge.tick(on("06:34"));
  assert.deepEqual([asked, nudge.view(on("06:34")).leaveAt, nudge.view(on("06:34")).board], [3, "07:00", "live"]);
  await nudge.tick(on("06:35"));
  assert.equal(asked, 3);
  const quiet = nudgeWith();
  assert.equal(await quiet.nudge.tick(on("06:58")), "sent");
  assert.match(quiet.sent[0].message, /timetabled time/);
  assert.equal(sent.length, 0);
});

test("started too late to make the train, it doesn't buzz", async () => {
  const { nudge, sent } = nudgeWith({ spare: 0 });
  nudge.see([train("07:14")], on("07:02"));
  assert.equal(await nudge.tick(on("07:03")), "sent");
  assert.equal(sent.length, 0);
});

test("the wall gets a countdown to the leave time within its last hour, then to the last call, and none once stopped", async () => {
  const { nudge } = nudgeWith();
  nudge.see([train("07:14")], on("05:50"));
  assert.equal(nudge.timer(on("05:57"), true), null, "over an hour away");
  assert.deepEqual(nudge.timer(on("06:30"), true), { text: "Leave for the 07:14", due: "2026-12-01T06:58:00.000Z", from: "2026-12-01T05:58:00.000Z", timer: true });
  assert.deepEqual(nudge.timer(on("06:30"), false), { text: "Leave for the 07:14", due: "2026-12-01T06:58:00.000Z", from: "2026-12-01T05:58:00.000Z" });
  await nudge.tick(on("06:58"));
  assert.deepEqual(nudge.timer(on("06:59"), true), { text: "Last call, the 07:14", due: "2026-12-01T07:02:00.000Z", from: "2026-12-01T05:58:00.000Z", timer: true });
  nudge.stop("tap", on("07:00"));
  assert.equal(nudge.timer(on("07:00"), true), null);
});

test("the picture gets the countdown among its timers, soonest first and at most three, only with the nudge", async () => {
  const { nudge } = nudgeWith();
  nudge.see([train("07:14")], on("06:20"));
  const picture = { at: "x", timers: [{ text: "a", due: "2026-12-01T06:40:00.000Z", from: "2026-12-01T06:00:00.000Z" }, { text: "b", due: "2026-12-01T07:40:00.000Z", from: "2026-12-01T06:00:00.000Z" }, { text: "c", due: "2026-12-01T08:40:00.000Z", from: "2026-12-01T06:00:00.000Z" }], bigTimer: true as const };
  const made = await withLeave(Promise.resolve(picture), nudge, () => on("06:30"));
  assert.deepEqual(made.timers.map((one) => one.text), ["a", "Leave for the 07:14", "b"]);
  assert.equal((made.timers.find((one) => one.text === "Leave for the 07:14") as { timer?: true } | undefined)?.timer, true, "patch 72's flag, so the big countdown shows it");
  assert.equal(made.at, "x");
  assert.equal(await withLeave(Promise.resolve(picture), undefined), picture);
});

test("the alerts' boards feed the nudge as they're read, the plain board's trains or the first legs of a journey", async () => {
  const { nudge } = nudgeWith();
  const board = { from: "A", to: "B", departures: [{ due: "07:14", expected: "07:18", platform: "1", cancelled: false, reason: null, destination: null }], buses: 0, messages: [] };
  assert.deepEqual(trainsOfBoard(board), [{ due: "07:14", expected: "07:18", platform: "1", cancelled: false }]);
  const got = teeTrains(async () => board, nudge, trainsOfBoard, () => on("06:40"));
  assert.equal(await got(), board);
  assert.equal(nudge.view(on("06:41")).leaveAt, "07:02");
  const plain = async () => board;
  assert.equal(teeTrains(plain, undefined, trainsOfBoard), plain);
  const legs = trainsOfJourneys({ arrivals: { from: "A", via: "C", legs: [{ leaves: "07:14", expected: "On time", cancelled: true, bus: false, reason: null, arrives: "07:40", arrivesExpected: "On time", platform: "9" }], messages: [] }, departures: { to: "B", legs: [], messages: [] } });
  assert.deepEqual(legs, [{ due: "07:14", expected: "On time", platform: null, cancelled: true, arrives: "07:40" }]);
});

test("the 06:58 repro: On my way from the buzz names the nudge's train to the change watch, the next one when the usual is cancelled, and nothing once the nudge is done or off", async () => {
  const { nudge } = nudgeWith();
  const onBoard = withLeaveTap(createOnBoard(), nudge);
  nudge.see([train("07:00"), train("07:14")], on("06:50"));
  assert.equal(await nudge.tick(on("06:58")), "sent");
  onBoard.tap(on("06:58"), null);
  assert.equal(onBoard.peek(on("06:58"))?.leaves, "07:14");
  onBoard.tap(on("06:59"), "07:00");
  assert.equal(onBoard.peek(on("06:59"))?.leaves, "07:00", "a named train still wins");
  const moved = nudgeWith();
  const movedTap = withLeaveTap(createOnBoard(), moved.nudge);
  moved.nudge.see([train("07:14", { cancelled: true }), train("07:29")], on("07:00"));
  movedTap.tap(on("07:05"), null);
  assert.equal(movedTap.peek(on("07:05"))?.leaves, "07:29");
  const evening = nudgeWith();
  const eveningTap = withLeaveTap(createOnBoard(), evening.nudge);
  evening.nudge.see([train("07:14")], on("06:50"));
  assert.equal(await evening.nudge.tick(on("07:30")), "done");
  eveningTap.tap(on("17:20"), null);
  assert.equal(eveningTap.peek(on("17:20"))?.leaves, null);
  const home = nudgeWith({ officeDay: () => false });
  const homeTap = withLeaveTap(createOnBoard(), home.nudge);
  homeTap.tap(on("06:58"), null);
  assert.equal(homeTap.peek(on("06:58"))?.leaves, null);
});

test("a restart on the day remembers the buzz, the last call and a stop, so nothing comes twice; another day's file is ignored", async () => {
  let file: unknown = null;
  const store = { load: async () => file, save: async (kept: unknown) => void (file = kept) };
  const sent: Notification[] = [];
  const make = () => createLeaveNudge(settings, { days: ["tue", "thu"], send: async (notification) => void sent.push(notification), store });
  const first = make();
  await first.load(on("06:50"));
  first.see([train("07:14")], on("06:50"));
  assert.equal(await first.tick(on("06:58")), "sent");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(file, { day: "2026-12-01", sent: true, lastSent: false, stoppedBy: null });
  const again = make();
  await again.load(on("07:00"));
  again.see([train("07:14")], on("07:00"));
  assert.equal(await again.tick(on("07:00")), "sent");
  assert.deepEqual(sent.map((one) => one.title), ["Time to go"], "no second buzz after the restart");
  assert.equal(await again.tick(on("07:02")), "sent");
  assert.deepEqual(sent.map((one) => one.title), ["Time to go", "Last call"]);
  again.stop("tap", on("07:03"));
  await new Promise((resolve) => setImmediate(resolve));
  const third = make();
  await third.load(on("07:04"));
  assert.equal(third.view(on("07:04")).stoppedBy, "tap");
  file = { day: "2026-11-26", sent: true, lastSent: true, stoppedBy: "home" };
  const fresh = make();
  await fresh.load(on("06:50"));
  fresh.see([train("07:14")], on("06:50"));
  assert.equal(await fresh.tick(on("06:58")), "sent");
  assert.equal(sent.length, 3, "yesterday's file doesn't stop today's buzz");
  for (const wrong of ["no", { day: "2026-12-01", sent: "yes" }, { day: "2026-12-01", sent: true, lastSent: false, stoppedBy: "cat" }, { day: "2026-12-01", sent: true, lastSent: false, stoppedBy: null, more: 1 }]) assert.equal(readLeaveKept(wrong), null, JSON.stringify(wrong));
});

test("the leave nudge's file is written mode 600 and a missing or broken file reads as nothing kept", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leave-kept-"));
  try {
    const store = createLeaveStore(join(dir, "leave-nudge.json"));
    assert.equal(await store.load(), null);
    await store.save({ day: "2026-12-01", sent: true, lastSent: false, stoppedBy: null });
    assert.equal((await stat(join(dir, "leave-nudge.json"))).mode & 0o777, 0o600);
    assert.deepEqual(await store.load(), { day: "2026-12-01", sent: true, lastSent: false, stoppedBy: null });
    await writeFile(join(dir, "leave-nudge.json"), "{not json");
    assert.equal(await store.load(), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("what the nudge has sent and the trains picked are each saved one at a time, the last one asked for wins, and a save that fails doesn't stop the next", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leave-turns-"));
  try {
    const nudge = createLeaveStore(join(dir, "data", "leave-nudge.json"));
    const picks = createChosenStore(join(dir, "data", "leave-chosen.json"));
    const kept = (stoppedBy: "tap" | null) => ({ day: "2026-12-01", sent: true, lastSent: false, stoppedBy });
    const picked = (train: string) => [{ day: "2026-12-01", train }];
    await assert.rejects(nudge.save(kept(null)));
    await assert.rejects(picks.save(picked("07:14")));
    await mkdir(join(dir, "data"));
    for (let round = 0; round < 10; round++) {
      await Promise.all([nudge.save(kept("tap")), nudge.save(kept(null)), nudge.save(kept("tap")), picks.save(picked("07:14")), picks.save(picked("07:28")), picks.save(picked("07:44"))]);
      assert.deepEqual([await nudge.load(), await picks.load()], [kept("tap"), picked("07:44")]);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("in away or guest mode the nudge skips (no buzz, no last call, no countdown, off today), and it keeps going through bedtime, since the morning is when it's needed", async () => {
  for (const quiet of ["away", "guest"] as const) {
    const { nudge, sent } = nudgeWith({ mode: () => quiet });
    nudge.see([train("07:14")], on("06:50"));
    assert.equal(nudge.timer(on("06:50"), false), null, quiet);
    assert.equal(await nudge.tick(on("06:58")), "off today", quiet);
    assert.equal(await nudge.tick(on("07:02")), "off today", quiet);
    assert.equal(nudge.view(on("07:02")).state, "off today", quiet);
    assert.equal(sent.length, 0, quiet);
  }
  let mode: Mode | null = "guest";
  const back = nudgeWith({ mode: () => mode });
  back.nudge.see([train("07:14")], on("06:50"));
  assert.equal(await back.nudge.tick(on("06:58")), "off today");
  mode = "normal";
  assert.equal(await back.nudge.tick(on("06:59")), "sent", "once the mode is back it buzzes if there's still time");
  for (const awake of ["bedtime", "normal", "gaming", "coding", null] as const) {
    const { nudge, sent } = nudgeWith({ mode: () => awake });
    nudge.see([train("07:14")], on("06:50"));
    assert.notEqual(nudge.timer(on("06:50"), false), null, String(awake));
    assert.equal(await nudge.tick(on("06:58")), "sent", String(awake));
    await nudge.tick(on("07:02"));
    assert.deepEqual(sent.map((one) => one.title), ["Time to go", "Last call"], String(awake));
  }
});

function shakyNudge(more: { spare?: number } = {}) {
  const sent: Notification[] = [];
  const said: string[] = [];
  const kept: unknown[] = [];
  const phone = { down: true, tries: 0 };
  const nudge = createLeaveNudge({ ...settings, spare: more.spare ?? settings.spare }, {
    days: ["tue", "thu"],
    send: async (notification) => {
      phone.tries++;
      if (phone.down) throw new Error("ntfy replied 503");
      sent.push(notification);
    },
    warn: (line) => void said.push(line),
    store: { load: async () => null, save: async (one) => void kept.push(one) },
  });
  return { nudge, sent, said, kept, phone };
}

test("Time to go that can't reach the phone is tried again at each look, and only counts as sent once it has gone", async () => {
  const { nudge, sent, said, kept, phone } = shakyNudge();
  nudge.see([train("07:14")], on("06:57"));
  assert.equal(await nudge.tick(on("06:58")), "waiting", "nothing has reached him yet");
  assert.equal(await nudge.tick(new Date("2026-12-01T06:58:30Z")), "waiting");
  assert.deepEqual([phone.tries, said.length, (kept as { sent: boolean }[]).some((one) => one.sent)], [2, 1, false], "one line in the log, and nothing kept as sent for a restart to trust");
  assert.match(said[0], /couldn't reach the phone.*ntfy replied 503/);
  phone.down = false;
  assert.equal(await nudge.tick(on("06:59")), "sent");
  assert.deepEqual(sent.map((one) => one.title), ["Time to go"]);
  await nudge.tick(on("07:02"));
  assert.deepEqual(sent.map((one) => one.title), ["Time to go", "Last call"]);
});

test("once it's the last call, a Time to go that never went is sent as the last call, once", async () => {
  const { nudge, sent, phone } = shakyNudge();
  nudge.see([train("07:14")], on("06:57"));
  for (const at of ["06:58", "06:59", "07:00", "07:01"]) await nudge.tick(on(at));
  phone.down = false;
  assert.equal(await nudge.tick(on("07:02")), "sent");
  await nudge.tick(on("07:03"));
  assert.deepEqual(sent.map((one) => one.title), ["Last call"]);
});

test("it keeps trying for five minutes past the time and no longer, with no spare minutes too, and never says it was sent", async () => {
  const { nudge, sent, phone } = shakyNudge({ spare: 0 });
  nudge.see([train("07:14")], on("07:01"));
  for (const at of ["07:02", "07:03", "07:04", "07:05", "07:06"]) assert.equal(await nudge.tick(on(at)), "waiting");
  const again = shakyNudge({ spare: 0 });
  again.nudge.see([train("07:14")], on("07:01"));
  await again.nudge.tick(on("07:02"));
  again.phone.down = false;
  assert.equal(await again.nudge.tick(on("07:07")), "sent", "the fifth minute still counts");
  assert.equal(again.sent.length, 1);
  phone.down = false;
  assert.equal(await nudge.tick(on("07:08")), "waiting");
  assert.equal(phone.tries, 5);
  assert.equal(await nudge.tick(on("07:15")), "done");
  assert.equal(sent.length, 0);
});

test("a last call that can't reach the phone is tried again too, and stops after five minutes", async () => {
  const { nudge, sent, phone } = shakyNudge();
  phone.down = false;
  nudge.see([train("07:14")], on("06:57"));
  await nudge.tick(on("06:58"));
  phone.down = true;
  await nudge.tick(on("07:02"));
  phone.down = false;
  await nudge.tick(on("07:04"));
  await nudge.tick(on("07:05"));
  assert.deepEqual(sent.map((one) => one.title), ["Time to go", "Last call"]);
  const late = shakyNudge();
  late.phone.down = false;
  late.nudge.see([train("07:14")], on("06:57"));
  await late.nudge.tick(on("06:58"));
  late.phone.down = true;
  await late.nudge.tick(on("07:02"));
  late.phone.down = false;
  await late.nudge.tick(on("07:08"));
  assert.deepEqual(late.sent.map((one) => one.title), ["Time to go"]);
});

test("a hub that starts too late to make the train still says nothing, and one who has left while it was trying isn't buzzed", async () => {
  const late = shakyNudge();
  late.phone.down = false;
  late.nudge.see([train("07:14")], on("07:03"));
  assert.equal(await late.nudge.tick(on("07:04")), "sent");
  assert.equal(late.phone.tries, 0);
  const { nudge, sent, phone } = shakyNudge();
  let left = 3;
  nudge.watchHome(() => left);
  nudge.see([train("07:14")], on("06:57"));
  await nudge.tick(on("06:58"));
  left = 4;
  phone.down = false;
  assert.equal(await nudge.tick(on("06:59")), "stopped");
  assert.equal(sent.length, 0);
});

test("while Time to go can't reach the phone, the wall's countdown still moves on to the last call", async () => {
  const { nudge } = shakyNudge();
  nudge.see([train("07:14")], on("06:57"));
  assert.equal(nudge.timer(on("06:57"), false)?.text, "Leave for the 07:14");
  await nudge.tick(on("06:58"));
  assert.deepEqual([nudge.view(on("06:59")).state, nudge.timer(on("06:59"), false)?.text, nudge.timer(on("06:59"), false)?.due], ["waiting", "Last call, the 07:14", "2026-12-01T07:02:00.000Z"]);
  assert.equal(nudge.timer(on("07:03"), false), null);
});

test("it keeps trying until five minutes past the last call, however many spare minutes there are", async () => {
  for (const [spare, back, title] of [[5, "07:03", "Last call"], [10, "07:03", "Last call"], [10, "07:07", "Last call"]] as const) {
    const { nudge, sent, phone } = shakyNudge({ spare });
    nudge.see([train("07:14")], on("06:50"));
    const at = Date.parse("2026-12-01T06:50:00Z");
    for (let minute = 0; at + minute * 60_000 < on(back).getTime(); minute++) await nudge.tick(new Date(at + minute * 60_000));
    assert.equal(sent.length, 0);
    phone.down = false;
    await nudge.tick(on(back));
    assert.deepEqual(sent.map((one) => one.title), [title], `${spare} spare, back at ${back}`);
  }
  const late = shakyNudge({ spare: 10 });
  late.nudge.see([train("07:14")], on("06:50"));
  await late.nudge.tick(on("06:52"));
  late.phone.down = false;
  await late.nudge.tick(on("07:08"));
  assert.equal(late.sent.length, 0);
});

test("a replacement bus is told as one, on the phone and to the wall, whether it comes from the plain board or a journey's", async () => {
  const board = { from: "A", to: "B", departures: [{ due: "07:14", expected: "Cancelled", platform: "1", cancelled: true, reason: null, destination: null }, { due: "07:44", expected: "On time", platform: "1", cancelled: false, reason: null, destination: null }], busDepartures: [{ due: "07:14", expected: "On time", platform: null, cancelled: false, reason: null, destination: null, bus: true as const }], buses: 1, messages: [] };
  assert.deepEqual(trainsOfBoard(board).at(-1), { due: "07:14", expected: "On time", platform: null, cancelled: false, bus: true });
  assert.deepEqual(trainsOfJourneys({ arrivals: { from: "A", via: "C", messages: [], legs: [{ leaves: "07:14", expected: "On time", cancelled: false, bus: true, reason: null, arrives: "07:40", arrivesExpected: "On time", platform: null }] }, departures: { to: "B", legs: [], messages: [] } }), [{ due: "07:14", expected: "On time", platform: null, cancelled: false, bus: true, arrives: "07:40" }]);
  const { nudge, sent } = nudgeWith();
  nudge.see(trainsOfBoard(board), on("06:58"));
  await nudge.tick(on("06:58"));
  assert.equal(sent[0].message, "Leave now for the 07:14, a replacement bus.");
  assert.deepEqual([nudge.view(on("06:58")).train, nudge.view(on("06:58")).bus, nudge.view(on("06:58")).platform], ["07:14", true, null]);
  assert.equal(wallLeave(nudge, settings, on("06:58"))?.bus, true);
});

test("when a replacement bus goes before the next train it's whichever gets in first, and the bus when either's time isn't known", () => {
  const bus = train("07:14", { bus: true, platform: null, arrives: "08:05" });
  const pick = (...trains: LeaveTrain[]) => { const { train: one, slowBus } = pickFirstIn(trains, "07:14"); return [one?.due ?? null, slowBus]; };
  assert.deepEqual(pick(bus, train("07:29", { arrives: "07:55" })), ["07:29", "07:14"]);
  assert.deepEqual(pick(bus, train("07:29", { arrives: "08:05" })), ["07:29", "07:14"], "in together: the train, which leaves later");
  assert.deepEqual(pick(bus, train("07:29", { arrives: "08:06" })), ["07:14", null]);
  assert.deepEqual(pick(bus, train("07:29", { cancelled: true, arrives: "07:55" }), train("07:44", { arrives: "08:10" })), ["07:14", null]);
  assert.deepEqual(pick(bus, train("07:29", { arrives: undefined })), ["07:14", null]);
  assert.deepEqual(pick({ ...bus, arrives: undefined }, train("07:29", { arrives: "07:55" })), ["07:14", null]);
  assert.deepEqual(pick(train("07:14", { arrives: "08:00" }), train("07:20", { bus: true, arrives: "07:50" })), ["07:14", null], "only a bus is ever passed over");
  assert.deepEqual(pick(bus), ["07:14", null]);
  assert.equal(pickFirstIn([train("23:50", { bus: true, arrives: "00:40" }), train("23:58", { arrives: "00:20" })], "23:50").train?.due, "23:58", "past midnight");
  const late = { from: "A", via: "C", messages: [], legs: [{ leaves: "07:14", expected: "On time", cancelled: false, bus: true, reason: null, arrives: "07:40", arrivesExpected: "07:52", platform: null }, { leaves: "07:29", expected: "Delayed", cancelled: false, bus: false, reason: null, arrives: "07:45", arrivesExpected: "Delayed", platform: "1" }] };
  assert.deepEqual(trainsOfJourneys({ arrivals: late, departures: { to: "B", legs: [], messages: [] } }).map((one) => one.arrives), ["07:52", undefined]);
});

test("a slower bus is passed over in words, his own pick isn't, and once he's been told to go it doesn't change its mind", async () => {
  const slow = [train("07:14", { bus: true, platform: null, arrives: "08:05" }), train("07:29", { arrives: "07:55" })];
  const { nudge, sent } = nudgeWith();
  nudge.see(slow, on("06:58"));
  assert.equal(await nudge.tick(on("06:58")), "waiting");
  assert.deepEqual([nudge.view(on("06:58")).train, nudge.view(on("06:58")).slowBus, nudge.view(on("06:58")).usualCancelled, wallLeave(nudge, settings, on("06:58"))?.slowBus], ["07:29", "07:14", false, "07:14"]);
  nudge.see(slow, on("07:13"));
  await nudge.tick(on("07:13"));
  assert.equal(sent[0].message, "Leave now for the 07:29, platform 2. The 07:14 is a replacement bus and doesn't get in any sooner.");
  const faster = nudgeWith();
  faster.nudge.see([{ ...slow[0], arrives: "07:50" }, slow[1]], on("06:58"));
  assert.equal(await faster.nudge.tick(on("06:58")), "sent");
  faster.nudge.see(slow, on("07:00"));
  await faster.nudge.tick(on("07:02"));
  assert.deepEqual(faster.sent.map((one) => one.message), ["Leave now for the 07:14, a replacement bus.", "Leave now to make the 07:14, a replacement bus."]);
  const both = nudgeWith();
  const gone = train("07:14", { cancelled: true });
  both.nudge.see([gone, { ...slow[0], arrives: "07:50" }, slow[1]], on("06:58"));
  assert.equal(await both.nudge.tick(on("06:58")), "sent");
  both.nudge.see([gone, ...slow], on("07:00"));
  await both.nudge.tick(on("07:02"));
  assert.deepEqual(both.sent.map((one) => one.message), faster.sent.map((one) => one.message), "the board lists the cancelled train beside its bus");
  const passed = nudgeWith();
  passed.nudge.see([gone, ...slow], on("07:13"));
  await passed.nudge.tick(on("07:13"));
  assert.equal(passed.sent[0].message, "Leave now for the 07:29, platform 2. The 07:14 is a replacement bus and doesn't get in any sooner.");
  const picked = createLeaveNudge({ ...settings, train: "06:44" }, { days: ["tue"], send: async () => undefined });
  assert.deepEqual(await picked.choose("2026-12-01", "07:14", on("06:20")), { ok: true });
  picked.see(slow, on("06:21"));
  assert.equal(picked.view(on("06:21")).train, "07:14");
});

test("a delayed train with no new time says so, and one that isn't on a board it can read is never taken for one on time", () => {
  const { nudge } = nudgeWith();
  nudge.see([train("07:14", { expected: "Delayed" })], on("06:50"));
  assert.deepEqual([nudge.view(on("06:50")).delayed, nudge.view(on("06:50")).notListed, wallLeave(nudge, settings, on("06:50"))?.delayed], [true, undefined, true]);
  nudge.see([], on("06:52"));
  assert.deepEqual([nudge.view(on("06:52")).train, nudge.view(on("06:52")).board, nudge.view(on("06:52")).notListed, wallLeave(nudge, settings, on("06:52"))?.notListed], ["07:14", "live", true, true]);
  nudge.see([train("07:14")], on("06:54"));
  assert.deepEqual([nudge.view(on("06:54")).delayed, nudge.view(on("06:54")).notListed, nudge.view(on("06:54")).bus], [undefined, undefined, undefined]);
});

test("the train he set off for stays his once it has left the board, never the one after it, and after a restart too", async () => {
  const kept = { day: "2026-12-01", sent: true, lastSent: false, stoppedBy: "tap" as const };
  const { nudge } = nudgeWith();
  nudge.see([train("07:14"), train("07:29")], on("06:50"));
  nudge.stop("tap", on("06:50"));
  nudge.see([train("07:29"), train("07:44")], on("07:16"));
  assert.deepEqual([nudge.view(on("07:16")).state, nudge.view(on("07:16")).train], ["stopped", "07:14"]);
  const again = createLeaveNudge(settings, { days: ["tue", "thu"], send: async () => undefined, store: { load: async () => kept, save: async () => undefined } });
  await again.load(on("07:16"));
  again.see([train("07:29"), train("07:44")], on("07:16"));
  assert.deepEqual([again.view(on("07:16")).state, again.view(on("07:16")).train], ["stopped", "07:14"]);
  const swapped = nudgeWith().nudge;
  swapped.see([train("07:14", { cancelled: true }), train("07:29")], on("06:50"));
  swapped.stop("tap", on("06:50"));
  assert.equal(swapped.view(on("06:50")).train, "07:29", "when his usual is cancelled it's the next one he set off for");
});
