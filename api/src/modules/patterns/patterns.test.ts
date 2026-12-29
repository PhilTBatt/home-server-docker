import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventFeed, eventKinds, titleFor, type EventKind, type Facts, type HubEvent } from "../events/feed.js";
import { createReminders, type Kept as ReminderKept, type Reminder, type Reminders } from "../reminders/reminders.js";
import type { Mode } from "../modes/modes.js";
import { actionFor, createPatternStore, emptyDay, emptyKept, findPatterns, leaveEarlierText, prune, readKept, tallyEvent, trainRepeat, type Context, type Kept } from "./patterns.js";
import { createPatterns } from "./service.js";

const at = (iso: string) => new Date(iso);
let nextSeq = 1;

function event(when: string, kind: EventKind, facts: Facts = {}): HubEvent {
  return { seq: nextSeq++, at: when, kind, audience: eventKinds[kind], title: titleFor(kind, facts), facts };
}

function reminder(more: Partial<Reminder> = {}): Reminder {
  return { id: "0000000a", text: "Water the plants", kind: "reminder", mode: null, first: "2026-11-29T09:00:00.000Z", at: null, repeat: null, urgent: false, snoozedTo: null, firedAt: "2026-11-29T09:00:00.000Z", createdAt: "2026-11-28T09:00:00.000Z", ...more };
}

const quiet: Context = { reminders: [], bedtimeFrom: null, trainDays: null, trainReminder: null };

function keptWith(days: Record<string, Partial<ReturnType<typeof emptyDay>>>, since = "2026-11-15"): Kept {
  const kept = emptyKept(at("2026-11-29T12:00:00.000Z"));
  kept.since = since;
  for (const [day, tally] of Object.entries(days)) kept.days[day] = { ...emptyDay(), ...tally };
  return kept;
}

test("the tally counts only what patterns need from the feed: Phil's own switches to bedtime by evening, snoozes by reminder id, train changes and backups, each event once", () => {
  const kept = emptyKept(at("2026-11-29T12:00:00.000Z"));
  const events = [
    event("2026-11-27T23:05:00.000Z", "mode.switched", { to: "bedtime", from: "normal", by: "voice" }),
    event("2026-11-27T23:40:00.000Z", "mode.switched", { to: "bedtime", from: "normal", by: "phone" }),
    event("2026-11-29T00:30:00.000Z", "mode.switched", { to: "bedtime", from: "gaming", by: "typed" }),
    event("2026-11-26T22:00:00.000Z", "mode.switched", { to: "bedtime", from: "normal", by: "schedule" }),
    event("2026-11-26T22:30:00.000Z", "mode.switched", { to: "gaming", from: "normal", by: "voice" }),
    event("2026-11-29T09:05:00.000Z", "reminder.snoozed", { id: "0000000a" }),
    event("2026-11-29T09:15:00.000Z", "reminder.snoozed", { id: "0000000a" }),
    event("2026-11-29T07:10:00.000Z", "trains.changed", { count: 2 }),
    event("2026-11-29T02:00:00.000Z", "backup.ran", { ok: true }),
    event("2026-11-28T02:00:00.000Z", "backup.ran", { ok: false }),
    event("2026-11-29T10:00:00.000Z", "phone.rang"),
  ];
  for (const one of events) assert.equal(tallyEvent(kept, one), true);
  assert.equal(tallyEvent(kept, events[5] as HubEvent), false, "an event already counted is skipped by its seq");
  assert.equal(kept.seq, (events.at(-1) as HubEvent).seq);
  assert.equal(kept.days["2026-11-27"]?.bedtime, 23 * 60 + 5, "the first switch of an evening is kept");
  assert.equal(kept.days["2026-11-28"]?.bedtime, 24 * 60 + 30, "after midnight counts for the evening before, as minutes past 24:00");
  assert.equal(kept.days["2026-11-26"]?.bedtime ?? null, null, "a switch on a timer isn't Phil's own");
  assert.deepEqual(kept.days["2026-11-29"]?.snoozes, { "0000000a": 2 });
  assert.deepEqual([kept.days["2026-11-29"]?.trains, kept.days["2026-11-29"]?.backupsOk, kept.days["2026-11-28"]?.backupsFailed], [1, 1, 1]);
  assert.doesNotMatch(JSON.stringify(kept), /Water|plants/, "no words are kept, only ids and counts");
});

test("the saved file is read strictly and only 14 days and 8 days of offers are kept", async () => {
  const kept = keptWith({ "2026-11-29": { trains: 2, snoozes: { "0000000a": 3 } }, "2026-11-01": { trains: 1 } });
  kept.offers.push({ key: "bedtime", at: "2026-11-29T10:00:00.000Z", accepted: false }, { key: "trains", at: "2026-11-10T10:00:00.000Z", accepted: true });
  prune(kept, at("2026-11-29T12:00:00.000Z"));
  assert.deepEqual(Object.keys(kept.days), ["2026-11-29"]);
  assert.deepEqual(kept.offers.map((one) => one.key), ["bedtime"]);
  assert.deepEqual(readKept(JSON.stringify(kept)), kept);
  for (const bad of ["{", "[]", JSON.stringify({ ...kept, extra: 1 }), JSON.stringify({ ...kept, offers: [{ key: "rm -rf", at: "2026-11-29T10:00:00.000Z", accepted: false }] }), JSON.stringify({ ...kept, days: { "2026-11-29": { ...emptyDay(), snoozes: { "Water plants": 3 } } } }), JSON.stringify({ ...kept, days: { "2026-11-29": { ...emptyDay(), bedtime: 3000 } } })]) assert.equal(readKept(bad), null, bad);
  const dir = await mkdtemp(join(tmpdir(), "b81-patterns-"));
  const store = createPatternStore(join(dir, "patterns.json"));
  assert.equal(await store.load(), "missing");
  await store.save(kept);
  assert.equal((await stat(join(dir, "patterns.json"))).mode & 0o777, 0o600);
  assert.deepEqual(await store.load(), kept);
  await writeFile(join(dir, "patterns.json"), "not json");
  assert.equal(await store.load(), null);
  assert.equal(await readFile(join(dir, "patterns.json.bad"), "utf8"), "not json");
});

test("a reminder snoozed 3 times today or yesterday that's still there is a pattern, offered as tomorrow for a one-off and its next time for a repeat", () => {
  const now = at("2026-11-29T12:00:00.000Z");
  const kept = keptWith({ "2026-11-29": { snoozes: { "0000000a": 3, "0000000b": 2 } }, "2026-11-28": { snoozes: { "0000000c": 4, "0000000d": 5 } } });
  const context: Context = { ...quiet, reminders: [reminder(), reminder({ id: "0000000b" }), reminder({ id: "0000000c", repeat: "daily", at: "2026-11-30T09:00:00.000Z" })] };
  const found = findPatterns(kept, now, context);
  assert.deepEqual(found.map((one) => one.key), ["snooze-0000000a", "snooze-0000000c"], "two snoozes aren't enough, and a reminder that's gone isn't offered");
  assert.match(found[0]?.seen ?? "", /3 times today/);
  assert.match(found[1]?.seen ?? "", /4 times yesterday/);
  assert.deepEqual(actionFor(found[0] as never, now, context), { kind: "snooze", id: "0000000a", minutes: 21 * 60 });
  assert.deepEqual(actionFor(found[1] as never, now, context), { kind: "done", id: "0000000c" });
  assert.deepEqual(findPatterns(kept, now, { ...context, reminders: null }), [], "without reminders there's nothing to offer");
});

test("a yes after midnight moves the reminder to the day he'll wake up to, not the day after it", () => {
  const minutes = (first: string, now: string) => actionFor({ key: "snooze-0000000a", kind: "snooze", seen: "", offer: "", at: null }, at(now), { ...quiet, reminders: [reminder({ first })] });
  const evening = "2026-11-28T21:00:00.000Z";
  assert.deepEqual(minutes(evening, "2026-11-28T23:50:00.000Z"), { kind: "snooze", id: "0000000a", minutes: 21 * 60 + 10 });
  assert.deepEqual(minutes(evening, "2026-11-29T00:20:00.000Z"), { kind: "snooze", id: "0000000a", minutes: 20 * 60 + 40 });
  assert.deepEqual(minutes(evening, "2026-11-29T04:00:00.000Z"), { kind: "snooze", id: "0000000a", minutes: 41 * 60 });
  assert.deepEqual(minutes("2026-11-28T00:30:00.000Z", "2026-11-29T00:20:00.000Z"), { kind: "snooze", id: "0000000a", minutes: 24 * 60 + 10 }, "one due in the small hours waits for the next night");
});

test("bedtime by hand at about the same time on 5 of the last 7 nights is a pattern, unless BEDTIME_FROM or a nightly switch already does it", () => {
  const now = at("2026-11-29T12:00:00.000Z");
  const nights = { "2026-11-22": { bedtime: 23 * 60 - 10 }, "2026-11-23": { bedtime: 23 * 60 + 5 }, "2026-11-24": { bedtime: 23 * 60 }, "2026-11-26": { bedtime: 23 * 60 + 20 }, "2026-11-28": { bedtime: 22 * 60 + 55 } };
  const found = findPatterns(keptWith(nights), now, quiet);
  assert.deepEqual(found.map((one) => [one.key, one.at]), [["bedtime", "23:00"]]);
  assert.match(found[0]?.seen ?? "", /about 23:00 on 5 of the last 7 nights/);
  const action = actionFor(found[0] as never, now, quiet);
  assert.deepEqual(action, { kind: "add", asked: { text: "Bedtime", at: at("2026-11-29T23:00:00.000Z"), repeat: "daily", urgent: false, kind: "mode", mode: "bedtime" } });
  assert.deepEqual(findPatterns(keptWith({ ...nights, "2026-11-28": { bedtime: 24 * 60 + 30 } }), now, quiet), [], "one night 90 minutes out makes it no pattern");
  const { "2026-11-28": _gone, ...four } = nights;
  assert.deepEqual(findPatterns(keptWith(four), now, quiet), [], "4 nights isn't enough");
  assert.deepEqual(findPatterns(keptWith(nights), now, { ...quiet, bedtimeFrom: 23 * 60 }), []);
  assert.deepEqual(findPatterns(keptWith(nights), now, { ...quiet, reminders: [reminder({ kind: "mode", mode: "bedtime", repeat: "daily" })] }), []);
  const late = findPatterns(keptWith({ "2026-11-22": { bedtime: 1440 + 20 }, "2026-11-23": { bedtime: 1440 + 25 }, "2026-11-24": { bedtime: 1440 + 35 }, "2026-11-25": { bedtime: 1440 + 30 }, "2026-11-27": { bedtime: 1440 + 40 } }), now, quiet);
  assert.equal(late[0]?.at, "00:30", "past midnight is worked out as one evening");
});

test("a watched train changing on each of the last 4 train days is a pattern on weekdays or every day, skipping days without alerts and today until it has one", () => {
  const now = at("2026-11-27T12:00:00.000Z");
  const context: Context = { ...quiet, trainDays: ["mon", "tue", "wed", "thu", "fri"], trainReminder: 7 * 60 + 15 };
  const days = { "2026-11-20": { trains: 1 }, "2026-11-23": { trains: 2 }, "2026-11-24": { trains: 1 }, "2026-11-25": { trains: 1 }, "2026-11-26": { trains: 3 } };
  const found = findPatterns(keptWith(days), now, context);
  assert.deepEqual(found.map((one) => [one.key, one.at]), [["trains", "07:05"]]);
  assert.match(found[0]?.offer ?? "", /07:05 on weekdays/);
  const action = actionFor(found[0] as never, now, context);
  assert.deepEqual(action, { kind: "add", asked: { text: "Trains have been late lately: time to leave", at: at("2026-11-30T07:05:00.000Z"), repeat: "weekdays", urgent: false, kind: "reminder", mode: null } }, "the next one is on Monday, not Saturday");
  assert.deepEqual(findPatterns(keptWith(days), now, { ...context, reminders: [reminder({ text: leaveEarlierText, repeat: "weekdays" })] }), [], "once he has taken it up it isn't offered again");
  assert.deepEqual(findPatterns(keptWith({ ...days, "2026-11-25": { trains: 0 } }), now, context), []);
  assert.deepEqual(findPatterns(keptWith(days, "2026-11-24"), now, context), [], "days before the count began aren't known");
  assert.deepEqual(findPatterns(keptWith(days), now, { ...context, trainDays: ["mon", "wed"] }), [], "only weekdays or every day can be one reminder");
  const january = { "2026-12-29": { trains: 1 }, "2026-12-30": { trains: 1 }, "2026-12-31": { trains: 2 }, "2027-01-04": { trains: 1 } };
  assert.equal(findPatterns(keptWith(january), at("2027-01-04T10:00:00.000Z"), context).length, 1, "a bank holiday has no alerts, so it's skipped");
  assert.deepEqual([trainRepeat(["mon", "tue", "wed", "thu", "fri"]), trainRepeat(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]), trainRepeat(["sat"])], ["weekdays", "daily", null]);
});

test("no good backup on the last 2 days is a pattern when one failed, or when backups ran well before", () => {
  const now = at("2026-11-29T12:00:00.000Z");
  assert.deepEqual(findPatterns(keptWith({ "2026-11-27": { backupsFailed: 1 } }), now, quiet).map((one) => one.key), ["backup"]);
  assert.deepEqual(findPatterns(keptWith({ "2026-11-20": { backupsOk: 1 } }), now, quiet).map((one) => one.key), ["backup"]);
  assert.deepEqual(findPatterns(keptWith({}), now, quiet), [], "no backups ever seen says nothing");
  assert.deepEqual(findPatterns(keptWith({ "2026-11-20": { backupsOk: 1 }, "2026-11-28": { backupsOk: 1, backupsFailed: 1 } }), now, quiet), []);
  assert.deepEqual(findPatterns(keptWith({ "2026-11-27": { backupsFailed: 1 } }, "2026-11-28"), now, quiet), [], "not before 2 whole days were counted");
  const found = findPatterns(keptWith({ "2026-11-27": { backupsFailed: 1 } }), now, quiet)[0];
  assert.deepEqual(actionFor(found as never, now, quiet), { kind: "add", asked: { text: "Look at the backup: it hasn't run well lately", at: at("2026-11-30T10:00:00.000Z"), repeat: null, urgent: false, kind: "reminder", mode: null } });
});

function memoryReminders(start: Reminder[], ids = ["0000000e"]): Reminders {
  let kept: ReminderKept = { seq: 0, reminders: start, due: [] };
  return createReminders({ store: { load: async () => kept, save: async (next) => void (kept = next) }, send: async () => {}, clear: async () => {}, modes: {} as never, makeId: () => ids.shift() ?? "ffffffff" });
}

async function setUp(options: { events: HubEvent[]; mode?: Mode | null; start?: Reminder[] }) {
  const saves: Kept[] = [];
  const logs: string[] = [];
  let mode: Mode | null = options.mode ?? "normal";
  const events = [...options.events];
  const reminders = memoryReminders(options.start ?? []);
  await reminders.load(at("2026-11-20T12:00:00.000Z"));
  const patterns = createPatterns({
    store: { load: async () => "missing", save: async (kept) => void saves.push(kept) },
    feed: { answer: (after) => ({ day: "2026-11-29", seq: 0, all: false, events: events.filter((one) => one.seq > after), more: 0 }) },
    context: () => ({ reminders: reminders.list(), bedtimeFrom: null, trainDays: null, trainReminder: null }),
    mode: () => mode,
    reminders,
    log: { info: (fields, message) => void logs.push(`${message} ${JSON.stringify(fields)}`), warn: (fields, message) => void logs.push(`${message} ${JSON.stringify(fields)}`) },
  });
  return { patterns, saves, logs, reminders, events, setMode: (next: Mode | null) => void (mode = next) };
}

const snoozes = (id: string, when = "2026-11-29T09:") => [0, 1, 2].map((i) => event(`${when}1${i}:00.000Z`, "reminder.snoozed", { id }));

test("one suggestion a day at most, never in bedtime or guest mode, never the same twice in a week, and only one the hub found", async () => {
  const { patterns, saves, setMode, events } = await setUp({ events: [...snoozes("0000000a"), ...snoozes("0000000b")], start: [reminder(), reminder({ id: "0000000b" })] });
  const now = at("2026-11-29T12:00:00.000Z");
  await patterns.load(now);
  assert.deepEqual(patterns.view(now).patterns.map((one) => one.key), ["snooze-0000000a", "snooze-0000000b"]);
  assert.equal(patterns.view(now).offerable, true);
  for (const [mode, words] of [["bedtime", /bedtime mode/], ["guest", /guest mode/]] as const) {
    setMode(mode);
    assert.deepEqual([patterns.view(now).offerable, patterns.view(now).blocked], [false, mode]);
    const refused = await patterns.offer("snooze-0000000a", now);
    assert.ok("refused" in refused && refused.status === 409 && words.test(refused.refused));
  }
  setMode("normal");
  assert.deepEqual(await patterns.offer("bedtime", now), { refused: "No pattern with that key", status: 404 });
  assert.deepEqual(await patterns.offer("snooze-0000000a", now), { offered: "snooze-0000000a" });
  assert.deepEqual([patterns.view(now).offerable, patterns.view(now).blocked, patterns.view(now).offered?.key], [false, "offered today", "snooze-0000000a"]);
  assert.deepEqual(patterns.view(now).patterns.map((one) => one.key), ["snooze-0000000b"], "an offered one isn't listed again");
  const second = await patterns.offer("snooze-0000000b", now);
  assert.ok("refused" in second && /one a day/.test(second.refused));
  const tomorrow = at("2026-11-30T12:00:00.000Z");
  events.push(...snoozes("0000000a", "2026-11-30T09:"));
  await patterns.sync(tomorrow);
  const again = await patterns.offer("snooze-0000000a", tomorrow);
  assert.ok("refused" in again && /last week/.test(again.refused), "not the same one within a week, though it's a pattern again");
  assert.deepEqual(await patterns.offer("snooze-0000000b", tomorrow), { offered: "snooze-0000000b" }, "yesterday's other one can be the next day's");
  assert.ok(saves.length > 0);
  assert.doesNotMatch(JSON.stringify(saves), /Water/);
});

test("a suggestion is done only after it was offered, once, and changes only the fixed thing: the reminder moved to tomorrow", async () => {
  const { patterns, reminders, logs, setMode } = await setUp({ events: snoozes("0000000a"), start: [reminder()] });
  const now = at("2026-11-29T12:00:00.000Z");
  await patterns.load(now);
  const early = await patterns.accept("snooze-0000000a", now);
  assert.ok("refused" in early && early.status === 409 && /offer it first/.test(early.refused));
  assert.equal(reminders.list()[0]?.snoozedTo, null, "nothing changed without an offer");
  await patterns.offer("snooze-0000000a", now);
  setMode("guest");
  assert.ok("refused" in (await patterns.accept("snooze-0000000a", now)));
  setMode("normal");
  assert.deepEqual(await patterns.accept("snooze-0000000a", now), { done: "moved the reminder 0000000a to tomorrow" });
  assert.equal(reminders.list()[0]?.snoozedTo, "2026-11-30T09:00:00.000Z");
  const twice = await patterns.accept("snooze-0000000a", now);
  assert.ok("refused" in twice && /already done/.test(twice.refused));
  assert.ok(logs.every((line) => !/Water/.test(line)), "logs hold keys and counts only");
});

test("accepting a bedtime pattern sets a nightly timed switch, and a pattern that's gone since changes nothing", async () => {
  const evenings = ["2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"].map((day) => event(`${day}T23:00:00.000Z`, "mode.switched", { to: "bedtime", from: "normal", by: "voice" }));
  const { patterns, reminders } = await setUp({ events: evenings });
  const now = at("2026-11-28T12:00:00.000Z");
  await patterns.load(now);
  assert.deepEqual(await patterns.offer("bedtime", now), { offered: "bedtime" });
  assert.deepEqual(await patterns.accept("bedtime", now), { done: "set a timed switch to bedtime every night, the reminder 0000000e" });
  assert.deepEqual(reminders.list().map((one) => [one.kind, one.mode, one.repeat, one.at]), [["mode", "bedtime", "daily", "2026-11-28T23:00:00.000Z"]]);
  const other = await setUp({ events: snoozes("0000000a"), start: [reminder()] });
  await other.patterns.load(at("2026-11-29T12:00:00.000Z"));
  await other.patterns.offer("snooze-0000000a", at("2026-11-29T12:00:00.000Z"));
  await other.reminders.done("0000000a", at("2026-11-29T12:01:00.000Z"));
  const gone = await other.patterns.accept("snooze-0000000a", at("2026-11-29T12:02:00.000Z"));
  assert.ok("refused" in gone && /isn't there any more/.test(gone.refused));
});

test("two yeses at once do a suggestion once, and one that couldn't be saved can be tried again", async () => {
  const evenings = ["2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"].map((day) => event(`${day}T23:00:00.000Z`, "mode.switched", { to: "bedtime", from: "normal", by: "voice" }));
  const { patterns, reminders } = await setUp({ events: evenings });
  const now = at("2026-11-28T12:00:00.000Z");
  await patterns.load(now);
  await patterns.offer("bedtime", now);
  const add = reminders.add;
  reminders.add = async () => Promise.reject(new Error("disk full"));
  await assert.rejects(patterns.accept("bedtime", now), /disk full/);
  reminders.add = add;
  const [first, second] = await Promise.all([patterns.accept("bedtime", now), patterns.accept("bedtime", now)]);
  assert.deepEqual(first, { done: "set a timed switch to bedtime every night, the reminder 0000000e" });
  assert.ok("refused" in second && second.status === 409 && /already done/.test(second.refused));
  assert.equal(reminders.list().length, 1);
});

test("events posted in the last minute before midnight, after the last count, are still counted the next day, and the feed's own answer is as before", async () => {
  let clock = at("2026-11-29T23:58:30.000Z");
  const feed = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 }, now: () => clock });
  await feed.load();
  const saves: Kept[] = [];
  const patterns = createPatterns({ store: { load: async () => "missing", save: async (kept) => void saves.push(kept) }, feed, context: () => quiet, mode: () => "normal" });
  await patterns.load(clock);
  feed.post("reminder.snoozed", { id: "0000000a" }, clock);
  assert.equal(await patterns.sync(clock), 1);
  clock = at("2026-11-29T23:59:30.000Z");
  feed.post("reminder.snoozed", { id: "0000000a" }, clock);
  feed.post("reminder.snoozed", { id: "0000000b" }, clock);
  clock = at("2026-11-30T00:00:30.000Z");
  const today = feed.answer(0, "owner");
  assert.deepEqual([today.day, today.events.length], ["2026-11-30", 0], "the feed's answer still starts the new day empty");
  feed.post("reminder.snoozed", { id: "0000000a" }, clock);
  assert.equal(await patterns.sync(clock), 3);
  assert.deepEqual(saves.at(-1)?.days["2026-11-29"]?.snoozes, { "0000000a": 2, "0000000b": 1 });
  assert.deepEqual(saves.at(-1)?.days["2026-11-30"]?.snoozes, { "0000000a": 1 });
  assert.equal(await patterns.sync(clock), 0, "nothing is counted twice");
});

test("forgetting the patterns starts the tally again from today, saves that at once, and never counts the feed's old events again", async () => {
  const clock = at("2026-11-29T12:00:00.000Z");
  const feed = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 }, now: () => clock });
  await feed.load();
  const saves: Kept[] = [];
  const patterns = createPatterns({ store: { load: async () => "missing", save: async (kept) => void saves.push(kept) }, feed, context: () => quiet, mode: () => "normal" });
  await patterns.load(clock);
  feed.post("reminder.snoozed", { id: "0000000a" }, clock);
  assert.equal(await patterns.sync(clock), 1);
  assert.equal(patterns.kept?.().days, 1);
  const seq = saves.at(-1)?.seq ?? 0;
  await patterns.forget?.(at("2026-11-30T09:00:00.000Z"));
  assert.deepEqual(saves.at(-1), { since: "2026-11-30", seq, days: {}, offers: [] });
  assert.deepEqual(patterns.kept?.(), { days: 0, offers: 0, since: "2026-11-30" });
  assert.equal(await patterns.sync(clock), 0, "nothing old is counted again");
});

test("forgetting the patterns takes the damaged copy it had set aside too", async () => {
  const clock = at("2026-11-29T12:00:00.000Z");
  const dir = await mkdtemp(join(tmpdir(), "patterns-aside-"));
  await writeFile(join(dir, "patterns.json"), "not json");
  const feed = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 }, now: () => clock });
  const patterns = createPatterns({ store: createPatternStore(join(dir, "patterns.json")), feed, context: () => quiet, mode: () => "normal" });
  await patterns.load(clock);
  assert.deepEqual(await readdir(dir), ["patterns.json.bad"]);
  await patterns.forget?.(clock);
  assert.deepEqual(await readdir(dir), ["patterns.json"]);
});
