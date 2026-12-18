import assert from "node:assert/strict";
import { test } from "node:test";
import type { Notification } from "../notify/notifier.js";
import type { LeaveState } from "../trains/leave.js";
import { createReminders, readKept, type Asked, type Kept, type ReminderStore } from "./reminders.js";
import { readAsked } from "./routes.js";
import { officeMomentFor, reminderWatch, type OfficeMoment } from "./waits.js";

const at = (iso: string) => new Date(iso);

function setUp(start: Kept | "missing" = "missing", hooks: { moment?: OfficeMoment | null; arrivals?: number | null; gate?: () => Promise<void> } = {}) {
  const saves: Kept[] = [];
  const store: ReminderStore = { load: async () => start, save: async (kept) => void saves.push(JSON.parse(JSON.stringify(kept)) as Kept) };
  const sent: Notification[] = [];
  const ids = ["0000000a", "0000000b", "0000000c"];
  const state = { moment: hooks.moment === undefined ? ("waiting" as OfficeMoment) : hooks.moment, arrivals: hooks.arrivals === undefined ? 0 : hooks.arrivals, asked: 0 };
  const reminders = createReminders({ store, makeId: () => ids.shift() ?? "ffffffff", send: async (notification) => (await hooks.gate?.(), void sent.push(notification)) });
  reminders.watch?.({
    ...(state.moment === null ? {} : { officeMoment: () => state.moment as OfficeMoment }),
    ...(state.arrivals === null ? {} : { arrivals: () => (state.asked++, state.arrivals as number) }),
  });
  return { reminders, sent, saves, state };
}

const ask = (kind: "office" | "home", text = "Bring the charger"): Asked => ({ text, at: null, repeat: null, urgent: false, kind, mode: null });

test("a next-office-day reminder waits, then goes off once with the leave nudge, titled for the office day and in Jarvis's feed", async () => {
  const { reminders, sent, state } = setUp();
  await reminders.load(at("2026-11-30T20:00:00.000Z"));
  const added = await reminders.add(ask("office"), at("2026-11-30T20:00:00.000Z"));
  assert.deepEqual(added, { added: { id: "0000000a", text: "Bring the charger", kind: "office", mode: null, first: "2026-11-30T20:00:00.000Z", at: null, repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-11-30T20:00:00.000Z" } });
  state.moment = "home day";
  await reminders.tick(at("2026-12-01T07:00:00.000Z"));
  state.moment = "waiting";
  await reminders.tick(at("2026-12-01T07:01:00.000Z"));
  assert.equal(sent.length, 0);
  state.moment = "now";
  await reminders.tick(at("2026-12-01T07:02:00.000Z"));
  await reminders.tick(at("2026-12-01T07:02:05.000Z"));
  assert.deepEqual(sent, [{ title: "Office day reminder", message: "Bring the charger", tags: "alarm_clock", click: "https://hub.home/#lists/reminders", sequence: "reminder-0000000a" }]);
  assert.deepEqual(reminders.due(0).due, [{ id: "0000000a", text: "Bring the charger", at: "2026-12-01T07:02:00.000Z", late: false, urgent: false }]);
  assert.equal(reminders.list()[0].firedAt, "2026-12-01T07:02:00.000Z");
});

test("set after today's nudge on an office day, it waits for the next office day, not this one", async () => {
  const { reminders, sent, state } = setUp("missing", { moment: "now" });
  await reminders.load(at("2026-12-01T12:00:00.000Z"));
  const added = await reminders.add(ask("office"), at("2026-12-01T12:00:00.000Z"));
  assert.ok("added" in added);
  assert.equal(added.added.first, "2026-12-02T00:00:00.000Z");
  await reminders.tick(at("2026-12-01T12:00:05.000Z"));
  await reminders.tick(at("2026-12-01T23:59:00.000Z"));
  assert.equal(sent.length, 0);
  state.moment = "waiting";
  await reminders.tick(at("2026-12-03T06:00:00.000Z"));
  state.moment = "now";
  await reminders.tick(at("2026-12-03T07:02:00.000Z"));
  assert.equal(sent.length, 1);
});

test("a when-I'm-home reminder goes to the phone once on the next arrival, never twice on a false one, and stays fired after a restart", async () => {
  const { reminders, sent, saves, state } = setUp("missing", { arrivals: 3 });
  await reminders.load(at("2026-12-01T09:00:00.000Z"));
  await reminders.add(ask("home", "Put the bins out"), at("2026-12-01T09:00:00.000Z"));
  await reminders.tick(at("2026-12-01T09:00:05.000Z"));
  assert.equal(sent.length, 0, "no arrival yet");
  state.arrivals = 4;
  await reminders.tick(at("2026-12-01T18:00:00.000Z"));
  assert.deepEqual(sent, [{ title: "Now you're home", message: "Put the bins out", tags: "alarm_clock", click: "https://hub.home/#lists/reminders", sequence: "reminder-0000000a" }]);
  assert.deepEqual(reminders.due(0), { seq: 0, due: [] }, "the phone only, as Phil chose");
  state.arrivals = 5;
  await reminders.tick(at("2026-12-01T18:30:00.000Z"));
  state.arrivals = 9;
  await reminders.tick(at("2026-12-01T19:00:00.000Z"));
  assert.equal(sent.length, 1, "a quiet phone coming back counts as an arrival, but a fired one never goes off again");
  const kept = saves.at(-1) as Kept;
  assert.equal(kept.reminders[0].firedAt, "2026-12-01T18:00:00.000Z");
  const again = setUp(kept, { arrivals: 0 });
  await again.reminders.load(at("2026-12-01T19:10:00.000Z"));
  again.state.arrivals = 1;
  await again.reminders.tick(at("2026-12-01T19:20:00.000Z"));
  assert.equal(again.sent.length, 0);
  assert.equal(again.reminders.list()[0].firedAt, "2026-12-01T18:00:00.000Z");
});

test("after a restart a waiting when-I'm-home reminder takes the new count and waits for the next arrival", async () => {
  const first = setUp("missing", { arrivals: 7 });
  await first.reminders.load(at("2026-12-01T09:00:00.000Z"));
  await first.reminders.add(ask("home"), at("2026-12-01T09:00:00.000Z"));
  const kept = first.saves.at(-1) as Kept;
  const { reminders, sent, state } = setUp(kept, { arrivals: 0 });
  state.arrivals = 2;
  await reminders.load(at("2026-12-01T10:00:00.000Z"));
  await reminders.tick(at("2026-12-01T10:00:05.000Z"));
  assert.equal(sent.length, 0);
  state.arrivals = 3;
  await reminders.tick(at("2026-12-01T18:00:00.000Z"));
  state.arrivals = 4;
  await reminders.tick(at("2026-12-01T18:01:00.000Z"));
  assert.equal(sent.length, 1);
});

test("who's home is asked only while a when-I'm-home reminder waits", async () => {
  const { reminders, state } = setUp("missing", { arrivals: 0 });
  await reminders.load(at("2026-12-01T09:00:00.000Z"));
  await reminders.tick(at("2026-12-01T09:00:05.000Z"));
  assert.equal(state.asked, 0);
  const added = await reminders.add(ask("home"), at("2026-12-01T09:00:10.000Z"));
  await reminders.tick(at("2026-12-01T09:00:15.000Z"));
  assert.equal(state.asked, 2);
  assert.ok("added" in added);
  await reminders.cancel(added.added.id, at("2026-12-01T09:00:20.000Z"));
  await reminders.tick(at("2026-12-01T09:00:25.000Z"));
  assert.equal(state.asked, 2);
});

test("they're refused with their source off, can't repeat, and can be snoozed only once they've gone off", async () => {
  const off = setUp("missing", { moment: null, arrivals: null });
  await off.reminders.load(at("2026-12-01T09:00:00.000Z"));
  assert.deepEqual(await off.reminders.add(ask("office"), at("2026-12-01T09:00:00.000Z")), { refused: "Office days (OFFICE_DAYS) or the train alerts (TRAIN_ALERTS) are off, so a next-office-day reminder can't be set" });
  assert.deepEqual(await off.reminders.add(ask("home"), at("2026-12-01T09:00:00.000Z")), { refused: "Who's home (WHO_HOME) is off, so a when-I'm-home reminder can't be set" });
  const { reminders, sent, state } = setUp("missing", { arrivals: 0 });
  await reminders.load(at("2026-12-01T09:00:00.000Z"));
  assert.ok("refused" in (await reminders.add({ ...ask("home"), repeat: "daily" }, at("2026-12-01T09:00:00.000Z"))));
  await reminders.add(ask("home"), at("2026-12-01T09:00:00.000Z"));
  assert.deepEqual(await reminders.snooze("0000000a", 10, at("2026-12-01T09:01:00.000Z")), { refused: "It hasn't gone off yet: it waits for you to get home" });
  state.arrivals = 1;
  await reminders.tick(at("2026-12-01T18:00:00.000Z"));
  const snoozed = await reminders.snooze("0000000a", 10, at("2026-12-01T18:01:00.000Z"));
  assert.ok(snoozed !== null && "snoozed" in snoozed);
  await reminders.tick(at("2026-12-01T18:11:00.000Z"));
  assert.deepEqual(sent.map((one) => one.title), ["Now you're home", "Reminder snoozed", "Now you're home"]);
});

test("the saved file keeps the two kinds, and a repeating one is refused as unreadable", () => {
  const one = { id: "0000000a", text: "Charger", kind: "office", mode: null, first: "2026-12-01T09:00:00.000Z", at: null, repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-12-01T09:00:00.000Z" };
  assert.equal(readKept(JSON.stringify({ seq: 0, reminders: [one, { ...one, id: "0000000b", kind: "home" }], due: [] }))?.reminders.length, 2);
  assert.equal(readKept(JSON.stringify({ seq: 0, reminders: [{ ...one, repeat: "daily" }], due: [] })), null);
  assert.equal(readKept(JSON.stringify({ seq: 0, reminders: [{ ...one, kind: "office", mode: "gaming" }], due: [] })), null);
});

test("POST /reminders takes kind office or home with no time, and refuses a time, a repeat or a mode with them", () => {
  const now = at("2026-12-01T09:00:00.000Z");
  assert.deepEqual(readAsked({ text: " Charger ", kind: "office" }, now), { text: "Charger", at: null, repeat: null, urgent: false, kind: "office", mode: null });
  assert.deepEqual(readAsked({ text: "Bins", kind: "home", urgent: true, at: null, repeat: null }, now), { text: "Bins", at: null, repeat: null, urgent: true, kind: "home", mode: null });
  for (const body of [{ text: "a", kind: "home", at: "2026-12-01T19:00:00Z" }, { text: "a", kind: "office", repeat: "daily" }, { text: "a", kind: "office", mode: "gaming" }, { text: "a", kind: "home", urgent: "yes" }, { text: "", kind: "home" }]) assert.ok("refused" in readAsked(body, now), JSON.stringify(body));
  assert.ok("refused" in readAsked({ text: "a", at: "2026-12-01T19:00:00Z", mode: "gaming" }, now));
});

test("the office moment follows the leave nudge, or the alerts' start with the nudge off or not running that day", () => {
  const nudge = (state: LeaveState, leaveAt: string | null = "06:40") => ({ view: () => ({ state, leaveAt }) as unknown as ReturnType<import("../trains/leave.js").LeaveNudge["view"]> });
  const office = { officeToday: () => true, start: 7 * 60 };
  const tue = at("2026-12-01T06:30:00.000Z");
  assert.equal(officeMomentFor({ ...office, leave: nudge("waiting") })(tue), "waiting");
  assert.deepEqual(["06:40:59", "06:41:00"].map((time) => officeMomentFor({ ...office, leave: nudge("waiting") })(at(`2026-12-01T${time}.000Z`))), ["waiting", "now"], "once it's past leaving time, though the nudge couldn't be sent");
  assert.equal(officeMomentFor({ ...office, leave: nudge("waiting", null) })(at("2026-12-01T09:00:00.000Z")), "waiting");
  for (const state of ["sent", "stopped", "done"] as const) assert.equal(officeMomentFor({ ...office, leave: nudge(state) })(tue), "now", state);
  assert.equal(officeMomentFor({ ...office, leave: nudge("off today") })(tue), "waiting");
  assert.equal(officeMomentFor({ ...office, leave: nudge("off today") })(at("2026-12-01T07:00:00.000Z")), "now");
  assert.equal(officeMomentFor(office)(at("2026-12-01T06:59:00.000Z")), "waiting");
  assert.equal(officeMomentFor(office)(at("2026-12-01T07:00:00.000Z")), "now");
  assert.equal(officeMomentFor({ ...office, officeToday: () => false, leave: nudge("sent") })(tue), "home day");
});

test("the hooks are given only for what's on", () => {
  assert.deepEqual(Object.keys(reminderWatch({})), []);
  assert.deepEqual(Object.keys(reminderWatch({ office: { officeToday: () => true } })), []);
  assert.deepEqual(Object.keys(reminderWatch({ office: { officeToday: () => true }, alerts: { start: 420 }, arrivals: () => 0 })), ["officeMoment", "arrivals"]);
});

test("an office-day or back-home reminder cancelled, or marked done, while an earlier one in the same check is still being sent doesn't go off", { timeout: 5_000 }, async () => {
  for (const [kind, how] of [["office", "cancel"], ["home", "cancel"], ["office", "done"], ["home", "done"]] as const) {
    let open: () => void = () => {};
    const held = new Promise<void>((resolve) => (open = resolve));
    let sends = 0;
    const { reminders, sent, state } = setUp("missing", { gate: () => (sends++ === 0 ? held : Promise.resolve()) });
    await reminders.load(at("2026-11-30T20:00:00.000Z"));
    await reminders.add(ask(kind, "First"), at("2026-11-30T20:00:00.000Z"));
    await reminders.add(ask(kind, "Second"), at("2026-11-30T20:00:00.000Z"));
    await reminders.tick(at("2026-11-30T20:00:05.000Z"));
    assert.equal(sent.length, 0, kind);
    state.moment = "now";
    state.arrivals = 1;
    const ticking = reminders.tick(at("2026-12-01T07:02:00.000Z"));
    await new Promise((resolve) => setImmediate(resolve));
    if (how === "cancel") assert.equal(await reminders.cancel("0000000b", at("2026-12-01T07:02:00.500Z")), true, kind);
    else assert.deepEqual(await reminders.done("0000000b", at("2026-12-01T07:02:00.500Z")), { done: null }, kind);
    open();
    await ticking;
    assert.deepEqual(sent.map((one) => one.message), ["First"], `${kind}, ${how}`);
  }
});
