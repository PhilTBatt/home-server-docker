import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { printerUpkeepStore } from "./privacy.js";
import { intervalsChecked, upkeepTasks, upkeepWiki, type UpkeepTask } from "./upkeep-tasks.js";
import { checkEveryMs, createUpkeep, dueState, overdueFrom, readUpkeepFile, snoozeMs, soonFrom, upkeepFileName, upkeepNotification, type Upkeep } from "./upkeep.js";

const day = 24 * 60 * 60_000;
const start = Date.parse("2026-12-30T10:00:00.000Z");
const few: UpkeepTask[] = [
  { id: "plate", title: "Wash the build plate", everyHours: 50, everyDays: null, interval: "every 50 print hours", guess: true, steps: ["Wash it."], link: upkeepWiki },
  { id: "x-rail", title: "Clean and oil the X rail", everyHours: null, everyDays: 30, interval: "Bambu says monthly", guess: false, steps: ["Oil it."], link: upkeepWiki },
  { id: "both", title: "Check both", everyHours: 100, everyDays: 90, interval: "either", guess: false, steps: ["Look."], link: upkeepWiki },
  { id: "belts", title: "Re-tension the belts", everyHours: null, everyDays: null, interval: "When the printer asks", guess: false, steps: ["Loosen."], link: upkeepWiki },
];

type Bench = { upkeep: Upkeep; clock: { now: number; hours: number }; pings: Notification[]; file: string; logs: string[]; pass(ms: number): Promise<void>; again(): Promise<Bench> };

async function bench(dir?: string, clock = { now: start, hours: 0 }, tasks: readonly UpkeepTask[] = few): Promise<Bench> {
  const folder = dir ?? (await mkdtemp(join(tmpdir(), "upkeep-")));
  const pings: Notification[] = [];
  const logs: string[] = [];
  const file = join(folder, upkeepFileName);
  const upkeep = createUpkeep({ file, now: () => clock.now, hours: () => clock.hours, send: async (note) => void pings.push(note), log: (event) => void logs.push(event), tasks });
  await upkeep.load();
  return {
    upkeep,
    clock,
    pings,
    file,
    logs,
    async pass(ms) {
      clock.now += ms;
      upkeep.tick();
      await upkeep.settled();
    },
    again: () => bench(folder, clock, tasks),
  };
}

const states = (on: Bench) => Object.fromEntries(on.upkeep.view().tasks.map((task) => [task.id, task.state]));

test("a job's due state comes from print hours, days, or whichever comes first, and a job with no interval is never due", () => {
  const hours = { everyHours: 50, everyDays: null };
  assert.deepEqual([0, 39.9, 40, 49.9, 50, 74.9, 75, 500].map((since) => dueState(hours, since, 9999)), ["fine", "fine", "soon", "soon", "due", "due", "overdue", "overdue"]);
  const days = { everyHours: null, everyDays: 30 };
  assert.deepEqual([0, 23, 24, 29, 30, 44, 45].map((since) => dueState(days, 9999, since)), ["fine", "fine", "soon", "soon", "due", "due", "overdue"]);
  const both = { everyHours: 100, everyDays: 90 };
  assert.deepEqual([dueState(both, 10, 10), dueState(both, 100, 1), dueState(both, 1, 90), dueState(both, 85, 1), dueState(both, 1, 200)], ["fine", "due", "due", "soon", "overdue"]);
  assert.equal(dueState({ everyHours: null, everyDays: null }, 99_999, 99_999), "when needed");
  assert.deepEqual([soonFrom, overdueFrom], [0.8, 1.5]);
});

test("counting starts when the hub first sees the printer's switch on, and each job moves from fine to due soon, due and overdue as hours and days pass", async () => {
  const on = await bench();
  assert.deepEqual(states(on), { plate: "fine", "x-rail": "fine", both: "fine", belts: "when needed" });
  assert.deepEqual(on.upkeep.brief(), { due: [], soon: [] });
  on.clock.hours = 41;
  await on.pass(10 * day);
  assert.deepEqual(states(on), { plate: "soon", "x-rail": "fine", both: "fine", belts: "when needed" });
  assert.deepEqual([on.upkeep.brief(), on.pings], [{ due: [], soon: ["Wash the build plate"] }, []], "due soon is shown but not pinged");
  on.clock.hours = 50;
  await on.pass(15 * day);
  assert.deepEqual(states(on), { plate: "due", "x-rail": "soon", both: "fine", belts: "when needed" });
  const plate = on.upkeep.view().tasks.find((task) => task.id === "plate");
  assert.deepEqual([plate?.hoursSince, plate?.hoursLeft, plate?.daysSince, plate?.daysLeft, plate?.doneAt], [50, 0, null, null, null]);
  on.clock.hours = 80;
  await on.pass(21 * day);
  assert.deepEqual(states(on), { plate: "overdue", "x-rail": "overdue", both: "soon", belts: "when needed" });
  assert.deepEqual(on.upkeep.view().tasks.map((task) => task.id), ["plate", "x-rail", "both", "belts"], "what's most overdue comes first");
  const rail = on.upkeep.view().tasks.find((task) => task.id === "x-rail");
  assert.deepEqual([rail?.daysSince, rail?.daysLeft, rail?.hoursSince], [46, -16, null]);
});

test("one ordinary ping when a job becomes due, never a second for the same job, and several at once share one ping", async () => {
  const on = await bench();
  on.clock.hours = 50;
  await on.pass(checkEveryMs);
  assert.deepEqual(on.pings, [{ title: "Printer upkeep", message: "Wash the build plate is due. The steps are on the Workshop page.", tags: "wrench", click: appLinks.filament }]);
  assert.ok(!("priority" in on.pings[0]) && !("urgent" in on.pings[0]), "an ordinary ping, which bedtime holds");
  for (let passed = 0; passed < 3; passed++) await on.pass(day);
  on.clock.hours = 90;
  await on.pass(day);
  assert.equal(on.pings.length, 1, "overdue is the same job, already told");
  const restarted = await on.again();
  await restarted.pass(day);
  assert.equal(restarted.pings.length, 0, "a restart doesn't say it again");
  on.clock.hours = 120;
  await on.pass(60 * day);
  assert.equal(on.pings.length, 2);
  assert.equal(on.pings[1].message, "Clean and oil the X rail is due, and one more job. The steps are on the Workshop page.");
  assert.deepEqual([upkeepNotification([]), upkeepNotification(["A", "B", "C"])?.message], [null, "A is due, and 2 more jobs. The steps are on the Workshop page."]);
  const quick = await bench();
  quick.clock.hours = 50;
  quick.upkeep.tick();
  quick.clock.now += checkEveryMs - 1;
  quick.clock.hours = 0;
  quick.upkeep.tick();
  await quick.upkeep.settled();
  assert.equal(quick.pings.length, 1, "it looks once a minute, not every second");
});

test("a ping that can't be sent isn't counted as told: it's tried again at the next look until it goes, once", async () => {
  const folder = await mkdtemp(join(tmpdir(), "upkeep-unsent-"));
  const file = join(folder, upkeepFileName);
  const clock = { now: start, hours: 0 };
  const pings: Notification[] = [];
  let reaches = false;
  const made = () => createUpkeep({ file, now: () => clock.now, hours: () => clock.hours, send: async (note) => (reaches ? void pings.push(note) : Promise.reject(new Error("no answer"))), tasks: few });
  const upkeep = made();
  await upkeep.load();
  const look = async (on: Upkeep) => {
    clock.now += checkEveryMs;
    on.tick();
    await new Promise((resolve) => setImmediate(resolve));
    await on.settled();
  };
  clock.hours = 50;
  await look(upkeep);
  assert.equal(readUpkeepFile(await readFile(file, "utf8"), few.map((task) => task.id))?.tasks.plate.told, false);
  reaches = true;
  const restarted = made();
  await restarted.load();
  for (const on of [upkeep, restarted]) {
    pings.length = 0;
    await look(on);
    await look(on);
    assert.deepEqual(pings.map((note) => note.message), ["Wash the build plate is due. The steps are on the Workshop page."]);
  }
});

test("Done records when and at how many hours and starts the count again; Snooze a week hides it and pings again after", async () => {
  const on = await bench();
  on.clock.hours = 60;
  await on.pass(5 * day);
  assert.equal(on.pings.length, 1);
  const done = await on.upkeep.done("plate");
  assert.deepEqual([done?.state, done?.doneAt, done?.doneHours, done?.hoursSince, done?.hoursLeft], ["fine", new Date(on.clock.now).toISOString(), 60, 0, 50]);
  await on.upkeep.done("both");
  assert.deepEqual(on.upkeep.brief(), { due: [], soon: [] });
  on.clock.hours = 111;
  await on.pass(day);
  assert.deepEqual([states(on).plate, on.pings.length], ["due", 2], "due again 50 hours after it was done, and told again");
  const snoozed = await on.upkeep.snooze("plate");
  assert.deepEqual([snoozed?.state, snoozed?.snoozedUntil], ["due", new Date(on.clock.now + snoozeMs).toISOString()]);
  assert.deepEqual(on.upkeep.brief(), { due: [], soon: [] }, "a snoozed job isn't counted as due");
  await on.pass(6 * day);
  assert.equal(on.pings.length, 2);
  await on.pass(day + checkEveryMs);
  assert.deepEqual([on.pings.length, on.upkeep.view().tasks.find((task) => task.id === "plate")?.snoozedUntil, on.upkeep.brief().due], [3, null, ["Wash the build plate"]], "a week on it's due again, once");
  await on.pass(day);
  assert.equal(on.pings.length, 3);
  assert.deepEqual([await on.upkeep.done("nothing"), await on.upkeep.snooze("../x")], [null, null]);
  const restarted = await on.again();
  assert.deepEqual(restarted.upkeep.view().tasks.map((task) => [task.id, task.doneHours]), on.upkeep.view().tasks.map((task) => [task.id, task.doneHours]));
});

test("the file is strict and private, a damaged one starts the count again, and one that can't be saved changes nothing", async () => {
  const on = await bench();
  await on.upkeep.done("plate");
  const text = await readFile(on.file, "utf8");
  const ids = few.map((task) => task.id);
  assert.deepEqual(readUpkeepFile(text, ids), { v: 1, since: { at: new Date(start).toISOString(), hours: 0 }, tasks: { plate: { doneAt: new Date(start).toISOString(), doneHours: 0, snoozedUntil: null, told: false } } });
  const good = JSON.parse(text);
  for (const bad of ["{", "[]", JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, more: 1 }), JSON.stringify({ ...good, since: { at: "yesterday", hours: 0 } }), JSON.stringify({ ...good, since: { at: good.since.at, hours: -1 } }), JSON.stringify({ ...good, tasks: { "not-a-job": good.tasks.plate } }), JSON.stringify({ ...good, tasks: { plate: { ...good.tasks.plate, doneHours: null } } }), JSON.stringify({ ...good, tasks: { plate: { ...good.tasks.plate, told: "yes" } } }), JSON.stringify({ ...good, tasks: { plate: { ...good.tasks.plate, extra: 1 } } }), JSON.stringify({ ...good, tasks: { __proto__: null, constructor: good.tasks.plate } })]) assert.equal(readUpkeepFile(bad, ids), null, bad.slice(0, 80));
  await writeFile(on.file, "{ not json");
  const damaged = await on.again();
  assert.deepEqual([damaged.logs, damaged.upkeep.view().tasks.every((task) => task.doneAt === null)], [["unreadable"], true]);
  const dir = await mkdtemp(join(tmpdir(), "upkeep-full-"));
  const clock = { now: start, hours: 0 };
  let fail = false;
  const stuck = createUpkeep({ file: join(dir, upkeepFileName), now: () => clock.now, hours: () => clock.hours, tasks: few, save: async (file, body) => {
    if (fail) throw new Error("disk full");
    await writeFile(file, body);
  } });
  await stuck.load();
  fail = true;
  assert.equal(await stuck.done("plate"), null);
  assert.equal(stuck.view().tasks.find((task) => task.id === "plate")?.doneAt, null);
});

test("if the hours count is forgotten the jobs count from the new figure, and Forget on the privacy page starts everything again", async () => {
  const on = await bench();
  on.clock.hours = 45;
  await on.pass(day);
  await on.upkeep.done("plate");
  on.clock.hours = 3;
  await on.pass(day);
  const plate = on.upkeep.view().tasks.find((task) => task.id === "plate");
  assert.deepEqual([plate?.doneHours, plate?.hoursSince, plate?.state], [3, 0, "fine"]);
  const store = printerUpkeepStore(on.upkeep, on.file);
  assert.deepEqual([store.id, store.place], ["printer-upkeep", "disk"]);
  const counted = await store.count(new Date());
  assert.deepEqual([counted.items, counted.unit, (counted.bytes ?? 0) > 0, counted.oldest], [1, "jobs done", true, new Date(start).toISOString()]);
  assert.equal(await store.forget?.(new Date()), "forgot");
  assert.deepEqual([(await store.count(new Date())).items, on.upkeep.view().tasks.every((task) => task.doneAt === null), readUpkeepFile(await readFile(on.file, "utf8"), few.map((task) => task.id))?.since.hours], [0, true, 3]);
});

test("the A1's jobs: each has steps in the hub's own words, an honest interval and Bambu's maintenance page, and nothing claims to be checked yet", () => {
  assert.equal(intervalsChecked, false);
  assert.deepEqual(upkeepTasks.map((task) => task.id), ["plate", "fans", "x-rail", "y-rails", "hotend", "z-screws", "idlers", "cutter", "ptfe", "belts", "extruder", "wiper", "sock"]);
  assert.equal(new Set(upkeepTasks.map((task) => task.id)).size, upkeepTasks.length);
  for (const task of upkeepTasks) {
    assert.match(task.id, /^[a-z-]{1,20}$/);
    assert.match(task.title, /^[A-Z][A-Za-z' -]{3,58}$/, task.id);
    assert.ok(task.steps.length >= 2 && task.steps.length <= 8 && task.steps.every((step) => /^[\x20-\x7e]{10,240}$/.test(step) && step.endsWith(".")), task.id);
    assert.equal(task.link, upkeepWiki);
    assert.match(task.interval, /^[\x20-\x7e]{5,240}$/);
    if (task.guess) assert.match(task.interval, /hub's own (pick|estimate)|its own estimate/, `${task.id}: a guessed interval says so`);
    if (task.everyHours !== null) assert.equal(task.guess, true, `${task.id}: Bambu gives no interval in hours, so every hours figure is the hub's guess`);
    assert.ok((task.everyHours ?? 1) > 0 && (task.everyDays ?? 1) > 0);
  }
  const by = Object.fromEntries(upkeepTasks.map((task) => [task.id, [task.everyHours, task.everyDays]]));
  assert.deepEqual([by.fans, by["x-rail"], by["y-rails"], by.hotend, by["z-screws"], by.idlers, by.belts], [[null, 7], [null, 30], [null, 30], [null, 30], [null, 90], [null, 90], [null, null]]);
  assert.match(upkeepTasks.find((task) => task.id === "x-rail")?.steps.join(" ") ?? "", /oil here, not grease/);
  assert.match(upkeepTasks.find((task) => task.id === "z-screws")?.steps.join(" ") ?? "", /grease here, not oil/);
});

test("a damaged file is never written over, whatever's marked or comes due, until it's forgotten; and while past prints can't be read their hours are left as they were", async () => {
  const on = await bench();
  on.clock.hours = 45;
  await on.upkeep.done("plate");
  await writeFile(on.file, "{ not json");
  const damaged = await on.again();
  assert.deepEqual([damaged.upkeep.damaged(), damaged.upkeep.view().damaged, await damaged.upkeep.done("plate"), await damaged.upkeep.snooze("plate")], [true, true, null, null]);
  await damaged.pass(400 * day);
  assert.equal(await readFile(on.file, "utf8"), "{ not json");
  await damaged.upkeep.forget();
  assert.deepEqual([damaged.upkeep.damaged(), damaged.upkeep.view().damaged, (await damaged.upkeep.done("plate"))?.id], [false, undefined, "plate"]);

  let known = true;
  const clock = { now: start, hours: 45 };
  const file = join(await mkdtemp(join(tmpdir(), "upkeep-hours-")), upkeepFileName);
  const upkeep = createUpkeep({ file, now: () => clock.now, hours: () => clock.hours, hoursKnown: () => known, tasks: few });
  clock.hours = 40;
  await upkeep.load();
  clock.hours = 45;
  await upkeep.done("plate");
  const kept = await readFile(file, "utf8");
  known = false;
  clock.hours = 0;
  clock.now += checkEveryMs * 2;
  upkeep.tick();
  await upkeep.settled();
  assert.deepEqual([await readFile(file, "utf8"), upkeep.view().hoursUnread, upkeep.view().hours], [kept, true, 45]);
  const shut = join(await mkdtemp(join(tmpdir(), "upkeep-shut-")), upkeepFileName);
  await mkdir(shut);
  const unopened = createUpkeep({ file: shut, now: () => clock.now, hours: () => 0, tasks: few });
  await unopened.load();
  assert.equal(unopened.view().damaged, true, "a file the hub isn't let open is no more an empty one than a broken one");
});
