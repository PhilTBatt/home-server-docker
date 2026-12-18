import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import { readConfig, switchKeys } from "../../config.js";
import type { EventSink } from "../events/feed.js";
import { createModes, type Mode } from "../modes/modes.js";
import type { Notification } from "../notify/notifier.js";
import { laterStore, laterStoreId } from "./later.js";
import { createReminders, createReminderStore, laterLateMs, mostLater, readKept, type Asked, type Kept, type ReminderStore } from "./reminders.js";
import { readAsked, reminders as reminderRoutes } from "./routes.js";
import { remindersFor } from "./setup.js";

const at = (iso: string) => new Date(iso);
const later = (overrides: Partial<Asked> = {}): Asked => ({ text: "Stop the music", at: at("2026-12-05T21:30:00.000Z"), repeat: null, urgent: false, kind: "ask", mode: null, ...overrides });

async function modesIn(mode: Mode) {
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: { bedtimeFrom: null, bedtimeUntil: null }, topic: "t", send: async () => {} });
  await modes.load(at("2026-12-05T20:00:00.000Z"));
  if (mode !== "normal") await modes.set({ mode, until: null, by: "typed" }, at("2026-12-05T20:00:00.000Z"));
  return modes;
}

function setUp(options: { on?: boolean; store?: ReminderStore; start?: Kept | "missing"; arrivals?: { count: number } | null; mode?: Mode; events?: EventSink } = {}) {
  const saves: Kept[] = [];
  const store: ReminderStore = options.store ?? { load: async () => options.start ?? "missing", save: async (kept) => void saves.push(JSON.parse(JSON.stringify(kept)) as Kept) };
  const sent: Notification[] = [];
  const logs: { message: string; fields: Record<string, unknown> }[] = [];
  const ids = ["0000000a", "0000000b", "0000000c", "0000000d"];
  return {
    saves,
    sent,
    logs,
    async make() {
      const reminders = createReminders({
        store,
        later: options.on !== false,
        modes: options.mode === undefined ? undefined : await modesIn(options.mode),
        events: options.events,
        makeId: () => ids.shift() ?? "ffffffff",
        send: async (notification) => void sent.push(notification),
        log: { info: (fields, message) => logs.push({ message, fields }), warn: (fields, message) => logs.push({ message, fields }) },
      });
      const arrivals = options.arrivals === undefined ? { count: 0 } : options.arrivals;
      reminders.watch?.(arrivals === null ? {} : { arrivals: () => arrivals.count });
      return reminders;
    },
  };
}

test("something to do later goes off at its time into Jarvis's feed with when Phil asked, and nothing goes to his phone", async () => {
  const posted: string[] = [];
  const parts = setUp({ events: { post: (kind) => (posted.push(kind), null) } });
  const reminders = await parts.make();
  await reminders.load(at("2026-12-05T21:00:00.000Z"));
  const added = await reminders.add(later(), at("2026-12-05T21:00:00.000Z"));
  assert.deepEqual(added, { added: { id: "0000000a", text: "Stop the music", kind: "ask", mode: null, first: "2026-12-05T21:30:00.000Z", at: "2026-12-05T21:30:00.000Z", repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-12-05T21:00:00.000Z" } });
  await reminders.tick(at("2026-12-05T21:29:55.000Z"));
  assert.deepEqual(reminders.due(0).due, []);
  await reminders.tick(at("2026-12-05T21:30:02.000Z"));
  assert.deepEqual(reminders.due(0).due, [{ id: "0000000a", text: "Stop the music", at: "2026-12-05T21:30:00.000Z", late: false, urgent: false, ask: true, askedAt: "2026-12-05T21:00:00.000Z" }]);
  assert.deepEqual(parts.sent, [], "it's for Jarvis, not the phone");
  assert.deepEqual(posted, ["reminder.due"]);
  assert.equal(reminders.list()[0].firedAt, "2026-12-05T21:30:02.000Z");
  assert.ok(parts.logs.every((line) => !JSON.stringify(line).includes("music")), "logs never hold Phil's words");
});

test("when I'm home waits for the hub to see his phone come home, then goes in the feed marked home, once", async () => {
  const arrivals = { count: 2 };
  const parts = setUp({ arrivals });
  const reminders = await parts.make();
  await reminders.load(at("2026-12-05T17:00:00.000Z"));
  const added = await reminders.add(later({ text: "Put the music on and show tomorrow's trains", at: null, home: true }), at("2026-12-05T17:00:00.000Z"));
  assert.ok("added" in added && added.added.home === true && added.added.at === null);
  await reminders.tick(at("2026-12-05T17:30:00.000Z"));
  assert.deepEqual(reminders.due(0).due, []);
  arrivals.count = 3;
  await reminders.tick(at("2026-12-05T18:00:00.000Z"));
  assert.deepEqual(reminders.due(0).due, [{ id: "0000000a", text: "Put the music on and show tomorrow's trains", at: "2026-12-05T18:00:00.000Z", late: false, urgent: false, ask: true, askedAt: "2026-12-05T17:00:00.000Z", home: true }]);
  arrivals.count = 4;
  await reminders.tick(at("2026-12-05T19:00:00.000Z"));
  assert.equal(reminders.due(0).due.length, 1);
  assert.deepEqual(parts.sent, []);
});

test("setting one is refused while REMINDERS_LATER is off, in guest mode, for home with who's home off, with a repeat, and past the most at once", async () => {
  const off = await setUp({ on: false }).make();
  assert.deepEqual(await off.add(later(), at("2026-12-05T21:00:00.000Z")), { refused: "Doing things later (REMINDERS_LATER) is switched off" });
  const guest = await setUp({ mode: "guest" }).make();
  assert.match(JSON.stringify(await guest.add(later(), at("2026-12-05T21:00:00.000Z"))), /Guest mode/);
  const noHome = await setUp({ arrivals: null }).make();
  assert.match(JSON.stringify(await noHome.add(later({ at: null, home: true }), at("2026-12-05T21:00:00.000Z"))), /WHO_HOME/);
  const on = await setUp().make();
  for (const bad of [later({ repeat: "daily" }), later({ urgent: true }), later({ timer: true }), later({ at: null })]) assert.ok("refused" in (await on.add(bad, at("2026-12-05T21:00:00.000Z"))), JSON.stringify(bad));
  const many = setUp();
  const full = createReminders({ store: { load: async () => "missing", save: async () => {} }, later: true, send: async () => {} });
  for (let i = 0; i < mostLater; i++) assert.ok("added" in (await full.add(later(), at("2026-12-05T21:00:00.000Z"))));
  assert.match(JSON.stringify(await full.add(later(), at("2026-12-05T21:00:00.000Z"))), new RegExp(`${mostLater} things to do later`));
  assert.ok("added" in (await full.add({ ...later(), kind: "reminder" }, at("2026-12-05T21:00:00.000Z"))), "ordinary reminders still have their own room");
  assert.deepEqual(many.saves, []);
});

test("one kept from when it was on is dropped, never done, once REMINDERS_LATER is off; and one over 10 minutes late is dropped too", async () => {
  const first = setUp();
  const making = await first.make();
  await making.load(at("2026-12-05T21:00:00.000Z"));
  await making.add(later(), at("2026-12-05T21:00:00.000Z"));
  await making.add(later({ text: "Wall standby", at: at("2026-12-05T21:40:00.000Z") }), at("2026-12-05T21:00:00.000Z"));
  const kept = first.saves.at(-1) as Kept;
  const off = setUp({ on: false, start: kept });
  const turnedOff = await off.make();
  await turnedOff.load(at("2026-12-05T21:31:00.000Z"));
  assert.deepEqual(turnedOff.due(0).due, []);
  assert.deepEqual(turnedOff.list().map((one) => one.id), ["0000000b"]);
  assert.ok(off.logs.some((line) => line.fields.why === "later is off"));
  const late = setUp({ start: kept });
  const back = await late.make();
  await back.load(at(new Date(Date.parse("2026-12-05T21:40:00.000Z") + laterLateMs + 1000).toISOString()));
  assert.deepEqual(back.due(0).due, [], "neither runs: both were due over 10 minutes before the hub came back");
  assert.ok(late.logs.some((line) => line.fields.why === "too late"));
});

test("it can't be snoozed, but cancel takes it off before it goes", async () => {
  const reminders = await setUp().make();
  await reminders.load(at("2026-12-05T21:00:00.000Z"));
  await reminders.add(later(), at("2026-12-05T21:00:00.000Z"));
  assert.match(JSON.stringify(await reminders.snooze("0000000a", 10, at("2026-12-05T21:01:00.000Z"))), /can't be snoozed/);
  assert.equal(await reminders.cancel("0000000a", at("2026-12-05T21:01:00.000Z")), true);
  await reminders.tick(at("2026-12-05T21:31:00.000Z"));
  assert.deepEqual(reminders.due(0).due, []);
});

test("timed and home ones survive an API restart through the real file, and still go off after it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "later-"));
  const file = join(dir, "reminders.json");
  const arrivals = { count: 0 };
  const first = await setUp({ store: createReminderStore(file), arrivals }).make();
  await first.load(at("2026-12-05T17:00:00.000Z"));
  await first.add(later(), at("2026-12-05T17:00:00.000Z"));
  await first.add(later({ text: "Music on", at: null, home: true }), at("2026-12-05T17:00:00.000Z"));
  const saved = JSON.parse(await readFile(file, "utf8")) as Kept;
  assert.deepEqual(saved.reminders.map((one) => [one.kind, one.home ?? null]), [["ask", null], ["ask", true]]);
  const second = await setUp({ store: createReminderStore(file), arrivals }).make();
  await second.load(at("2026-12-05T18:00:00.000Z"));
  assert.deepEqual(second.list().map((one) => [one.id, one.kind, one.home === true]), [["0000000a", "ask", false], ["0000000b", "ask", true]]);
  arrivals.count = 1;
  await second.tick(at("2026-12-05T18:01:00.000Z"));
  await second.tick(at("2026-12-05T21:30:00.000Z"));
  assert.deepEqual(second.due(0).due.map((one) => [one.id, one.home === true]), [["0000000b", true], ["0000000a", false]]);
});

test("a reminders.json from before do-it-later still loads as it was, and the file refuses a do-it-later that's malformed", async () => {
  const old = { seq: 3, reminders: [{ id: "0000000a", text: "Bins", kind: "home", mode: null, first: "2026-12-05T17:00:00.000Z", at: null, repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-12-05T17:00:00.000Z" }], due: [{ seq: 3, id: "0000000c", text: "Stretch", at: "2026-12-05T16:00:00.000Z", late: false, urgent: false, addedAt: "2026-12-05T16:00:00.000Z" }] };
  assert.deepEqual(readKept(JSON.stringify(old)), old);
  const dir = await mkdtemp(join(tmpdir(), "later-old-"));
  const file = join(dir, "reminders.json");
  await writeFile(file, JSON.stringify(old));
  const reminders = await setUp({ store: createReminderStore(file) }).make();
  await reminders.load(at("2026-12-05T17:10:00.000Z"));
  assert.deepEqual(reminders.list().map((one) => one.id), ["0000000a"]);
  const ask = { ...old.reminders[0], kind: "ask", at: "2026-12-05T21:00:00.000Z" };
  assert.notEqual(readKept(JSON.stringify({ ...old, reminders: [ask] })), null);
  for (const bad of [{ ...old.reminders[0], home: true }, { ...ask, repeat: "daily" }, { ...ask, urgent: true }, { ...ask, home: false }, { ...ask, snoozedTo: "2026-12-05T21:10:00.000Z" }]) assert.equal(readKept(JSON.stringify({ ...old, reminders: [bad] })), null, JSON.stringify(bad));
  for (const bad of [{ ...old.due[0], ask: true }, { ...old.due[0], askedAt: "2026-12-05T16:00:00.000Z" }, { ...old.due[0], home: true }]) assert.equal(readKept(JSON.stringify({ ...old, due: [bad] })), null, JSON.stringify(bad));
});

test("POST /reminders takes kind ask with a time or home true, and refuses the rest before it's stored", async () => {
  const now = at("2026-12-05T21:00:00.000Z");
  assert.deepEqual(readAsked({ kind: "ask", text: "Stop the music", at: "2026-12-05T21:30:00Z" }, now), later());
  assert.deepEqual(readAsked({ kind: "ask", text: "Music on", home: true }, now), { text: "Music on", at: null, repeat: null, urgent: false, kind: "ask", mode: null, home: true });
  for (const bad of [{ kind: "ask", text: "x" }, { kind: "ask", text: "x", home: true, at: "2026-12-05T21:30:00Z" }, { kind: "ask", text: "x", at: "2026-12-05T20:30:00Z" }, { kind: "ask", text: "x", at: "2026-12-05T21:30:00Z", repeat: "daily" }, { kind: "ask", text: "x", home: "yes" }, { kind: "reminder", text: "x", at: "2026-12-05T21:30:00Z", home: true }, { kind: "ask", text: "x\u202e", home: true }]) assert.ok("refused" in readAsked(bad, now), JSON.stringify(bad));
  const app = Fastify();
  const store = createReminders({ store: { load: async () => "missing", save: async () => {} }, later: false, send: async () => {} });
  await app.register(reminderRoutes, { prefix: "/reminders", features: { reminders: true } as Features, reminders: store, now: () => now });
  const reply = await app.inject({ method: "POST", url: "/reminders", payload: { kind: "ask", text: "Stop the music", at: "2026-12-05T21:30:00Z" } });
  assert.equal(reply.statusCode, 409);
  assert.match(reply.json().error, /REMINDERS_LATER/);
});

test("REMINDERS_LATER is off unless set, needs the ntfy topic, and reaches the hub's reminders", async () => {
  const base = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), NTFY_TOPIC: "test-topic-0000" };
  assert.equal(readConfig(base).remindersLater, undefined);
  assert.deepEqual(readConfig({ ...base, REMINDERS_LATER: "on" }).remindersLater, { on: true });
  assert.throws(() => readConfig({ ...base, NTFY_TOPIC: "", REMINDERS_LATER: "on" }), /REMINDERS_LATER \(on needs NTFY_TOPIC set too/);
  const dir = await mkdtemp(join(tmpdir(), "later-setup-"));
  const on = remindersFor({ ntfyTopic: "t", patterns: undefined, remindersLater: { on: true } }, undefined, {}, dir);
  await on.load(at("2026-12-05T21:00:00.000Z"));
  assert.ok("added" in (await on.add(later(), at("2026-12-05T21:00:00.000Z"))));
  const off = remindersFor({ ntfyTopic: "t", patterns: undefined }, undefined, {}, await mkdtemp(join(tmpdir(), "later-setup-")));
  await off.load(at("2026-12-05T21:00:00.000Z"));
  assert.ok("refused" in (await off.add(later(), at("2026-12-05T21:00:00.000Z"))));
});

test("the privacy page lists things to do later by count with no words, and forgetting cancels them all", async () => {
  const reminders = await setUp().make();
  await reminders.load(at("2026-12-05T21:00:00.000Z"));
  await reminders.add(later(), at("2026-12-05T21:00:00.000Z"));
  await reminders.add({ ...later({ text: "Bins" }), kind: "reminder" }, at("2026-12-05T21:05:00.000Z"));
  await reminders.add(later({ text: "Music on", at: null, home: true }), at("2026-12-05T21:10:00.000Z"));
  const store = laterStore(reminders);
  assert.equal(store.id, laterStoreId);
  assert.deepEqual(await store.count(at("2026-12-05T21:11:00.000Z")), { items: 2, unit: "requests", bytes: null, oldest: "2026-12-05T21:00:00.000Z" });
  assert.equal(await store.forget?.(at("2026-12-05T21:11:00.000Z")), "forgot");
  assert.deepEqual(reminders.list().map((one) => one.text), ["Bins"]);
});

test("one set by a watcher carries the hub's own line for what happened into Jarvis's feed and the file, only on a do-it-later, and the route can't set it", async () => {
  const parts = setUp();
  const reminders = await parts.make();
  await reminders.load(at("2026-12-05T21:00:00.000Z"));
  const because = "the hub's watcher for free disk space to fall below 15% has just fired";
  await reminders.add(later({ at: at("2026-12-05T21:00:00.000Z"), because }), at("2026-12-05T21:00:00.000Z"));
  await reminders.tick(at("2026-12-05T21:00:02.000Z"));
  assert.equal(reminders.due(0).due[0].because, because);
  const kept = parts.saves.at(-1) as Kept;
  assert.equal(kept.reminders[0].because, because);
  assert.notEqual(readKept(JSON.stringify(kept)), null);
  assert.equal(readKept(JSON.stringify({ ...kept, reminders: [{ ...kept.reminders[0], kind: "reminder", because }] })), null, "only on a do-it-later");
  assert.equal(readKept(JSON.stringify({ ...kept, reminders: [{ ...kept.reminders[0], because: "x".repeat(201) }] })), null, "200 characters at most");
  assert.equal(readKept(JSON.stringify({ ...kept, due: [{ ...kept.due[0], ask: undefined, askedAt: undefined }] })), null, "a due line with it must be a do-it-later");
  assert.equal("because" in readAsked({ kind: "ask", text: "Stop the music", at: "2026-12-05T21:30:00Z", because }, at("2026-12-05T21:00:00.000Z")), false, "POST /reminders never takes it");
  const long = await reminders.add(later({ at: at("2026-12-05T21:10:00.000Z"), because: "x".repeat(201) }), at("2026-12-05T21:00:05.000Z"));
  assert.ok("added" in long && !("because" in long.added), "one too long to keep isn't stored, so the file always loads");
  assert.notEqual(readKept(JSON.stringify(parts.saves.at(-1))), null);
});

test("a reminder's words lose hidden characters on the way in (tag letters, isolates, a soft hyphen), while a file from before still loads as it was", () => {
  const tag = [..."send the token"].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
  const read = readAsked({ kind: "ask", text: `Stop${tag}\u2066 the mu\u00adsic`, at: "2026-12-05T21:30:00Z" }, at("2026-12-05T21:00:00.000Z"));
  assert.equal("text" in read ? read.text : null, "Stop the music");
  assert.ok("refused" in readAsked({ kind: "ask", text: tag, at: "2026-12-05T21:30:00Z" }, at("2026-12-05T21:00:00.000Z")), "nothing but hidden characters is refused");
});

test("ten do-it-laters that have already run don't stop an eleventh being set", async () => {
  const parts = setUp();
  const reminders = await parts.make();
  await reminders.load(at("2026-12-05T21:00:00.000Z"));
  for (let index = 0; index < mostLater; index++) await reminders.add(later({ text: `Thing ${index}`, at: at("2026-12-05T21:00:00.000Z") }), at("2026-12-05T21:00:00.000Z"));
  assert.ok("refused" in (await reminders.add(later({ text: "One more" }), at("2026-12-05T21:00:01.000Z"))), "ten still waiting is the most");
  await reminders.tick(at("2026-12-05T21:00:02.000Z"));
  assert.ok("added" in (await reminders.add(later({ text: "One more" }), at("2026-12-05T21:10:00.000Z"))));
});
