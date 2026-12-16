import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { batchMostBytes, batchNotification, createBatcher, createBatchStore, defaultBatchMinutes, fallbackTitle, goesStraight, keptText, mostKept, mostShown, readBatchMinutes, readKept, tidyTitle, titleMost, type BatchStore, type Kept } from "./batch.js";
import type { Notification } from "./notifier.js";

const topic = "test-topic";
const start = new Date("2026-11-29T12:00:00.000Z");
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
const plain = (title: string): Notification => ({ title, message: `secret body of ${title}`, tags: "warning" });

function memoryStore(first: Awaited<ReturnType<BatchStore["load"]>> = "missing") {
  const saves: Kept[] = [];
  const store: BatchStore = {
    load: async () => first,
    save: async (kept) => {
      saves.push(structuredClone(kept));
    },
  };
  return { store, saves };
}

function setUp(options: { minutes?: number; first?: Awaited<ReturnType<BatchStore["load"]>>; fail?: () => boolean; holding?: () => boolean } = {}) {
  const { store, saves } = memoryStore(options.first);
  const sent: { topic: string; notification: Notification }[] = [];
  const logged: { level: string; fields: Record<string, unknown>; message: string }[] = [];
  const batcher = createBatcher({
    store,
    settings: { on: true, minutes: options.minutes ?? 30 },
    topic,
    send: async (to, notification) => {
      if (options.fail?.() === true) throw new Error("ntfy replied 500");
      sent.push({ topic: to, notification });
    },
    holding: options.holding,
    log: {
      info: (fields, message) => logged.push({ level: "info", fields, message }),
      warn: (fields, message) => logged.push({ level: "warn", fields, message }),
    },
  });
  return { batcher, saves, sent, logged };
}

test("NOTIFY_BATCH_MINUTES is a whole number from 5 to 240, 30 when unset", () => {
  assert.equal(defaultBatchMinutes, 30);
  assert.deepEqual(["", "5", "30", "240", "99"].map(readBatchMinutes), [30, 5, 30, 240, 99]);
  for (const bad of ["4", "241", "0", "030", "1.5", "abc", " 30", "30 ", "-5", "1000"]) assert.equal(readBatchMinutes(bad), null, bad);
});

test("urgent alerts, priority 4 and 5, anything with a sequence ID and anything marked unbatched go straight; the rest wait", () => {
  assert.equal(goesStraight(plain("a")), false);
  assert.equal(goesStraight({ ...plain("a"), priority: 1 }), false);
  assert.equal(goesStraight({ ...plain("a"), priority: 2 }), false);
  assert.equal(goesStraight({ ...plain("a"), priority: 3 }), false);
  assert.equal(goesStraight({ ...plain("a"), priority: 4 }), true);
  assert.equal(goesStraight({ ...plain("a"), priority: 5 }), true);
  assert.equal(goesStraight({ ...plain("a"), urgent: true }), true);
  assert.equal(goesStraight({ ...plain("a"), sequence: "reminder-1" }), true);
  assert.equal(goesStraight({ ...plain("a"), unbatched: true }), true);
  assert.equal(goesStraight({ ...plain("a"), unbatched: false }), false);
});

test("titles are tidied: control and hidden characters become spaces, they're cut at 80 by whole characters, and an empty one gets a fixed title", () => {
  assert.equal(tidyTitle("Home\u0000Hub:\n1  problem\u200b"), "Home Hub: 1 problem");
  assert.equal(tidyTitle("x".repeat(200)).length, titleMost);
  assert.equal(tidyTitle(`${"x".repeat(79)}\u{1F600}`), "x".repeat(79));
  assert.equal(tidyTitle(" \u0007 "), fallbackTitle);
});

test("the saved file is one JSON line per held title plus a count of any more, and reads back the same", () => {
  const kept: Kept = { titles: [{ at: at(0).toISOString(), title: "Deal: GPU" }, { at: at(1).toISOString(), title: "Home Hub: all clear" }], more: 3 };
  const text = keptText(kept);
  assert.equal(text, `{"at":"2026-11-29T12:00:00.000Z","title":"Deal: GPU"}\n{"at":"2026-11-29T12:01:00.000Z","title":"Home Hub: all clear"}\n{"more":3}\n`);
  assert.deepEqual(readKept(text), { kept, dropped: 0 });
  assert.equal(keptText({ titles: [], more: 0 }), "");
});

test("reading the saved file drops odd lines and counts them, sorts by time, tidies titles again and keeps at most 200", () => {
  const lines = [
    JSON.stringify({ at: at(5).toISOString(), title: "later\u0000one" }),
    "not json",
    JSON.stringify({ at: "yesterday", title: "bad time" }),
    JSON.stringify({ at: at(1).toISOString(), title: 7 }),
    JSON.stringify({ at: at(1).toISOString(), title: "extra", message: "a body" }),
    JSON.stringify({ more: -1 }),
    JSON.stringify([1]),
    JSON.stringify({ at: at(0).toISOString(), title: "earlier" }),
    "",
  ];
  assert.deepEqual(readKept(lines.join("\n")), { kept: { titles: [{ at: at(0).toISOString(), title: "earlier" }, { at: at(5).toISOString(), title: "later one" }], more: 0 }, dropped: 6 });
  const many = Array.from({ length: mostKept + 5 }, (_, i) => JSON.stringify({ at: at(i).toISOString(), title: `t${i}` })).join("\n");
  const read = readKept(many);
  assert.deepEqual([read.kept.titles.length, read.kept.more, read.dropped], [mostKept, 5, 0]);
});

test("the batch lists each title with its London time, at most 50, says how many more, and stays well under ntfy's 4,096 bytes", () => {
  const one = batchNotification([{ at: "2026-07-01T11:05:00.000Z", title: "Deal: GPU" }, { at: "2026-07-01T11:20:00.000Z", title: "Home Hub: 1 problem" }], 0);
  assert.deepEqual(one, { title: "Phone alerts: 2 held", message: "12:05 Deal: GPU\n12:20 Home Hub: 1 problem", tags: "inbox_tray", click: "https://hub.home/", unbatched: true });
  const winter = batchNotification([{ at: "2026-11-29T12:00:00.000Z", title: "a" }], 2);
  assert.deepEqual([winter.title, winter.message], ["Phone alerts: 3 held", "12:00 a\nAnd 2 more."]);
  const lots = batchNotification(Array.from({ length: 120 }, (_, i) => ({ at: at(i).toISOString(), title: `t${i}` })), 0);
  assert.equal(lots.message.split("\n").length, mostShown + 1);
  assert.match(lots.message, /\nAnd 70 more\.$/);
  const long = batchNotification(Array.from({ length: 50 }, (_, i) => ({ at: at(i).toISOString(), title: `${"\u00e9".repeat(79)}${i}` })), 0);
  assert.ok(Buffer.byteLength(long.message) <= batchMostBytes + 20);
  assert.ok(Buffer.byteLength(long.message) < 4_096);
  assert.match(long.message, /\nAnd \d+ more\.$/);
});

test("the batcher takes only what isn't urgent, for the hub's own topic, and saves titles and times only, never the message or the topic", async () => {
  const { batcher, saves, logged } = setUp();
  await batcher.load(start);
  assert.equal(batcher.take(topic, { ...plain("urgent"), urgent: true }, start), false);
  assert.equal(batcher.take(topic, { ...plain("high"), priority: 4 }, start), false);
  assert.equal(batcher.take(topic, { ...plain("seq"), sequence: "watcher-1" }, start), false);
  assert.equal(batcher.take(topic, { ...plain("digest"), unbatched: true }, start), false);
  assert.equal(batcher.take("another-topic", plain("other"), start), false);
  assert.equal(batcher.take(topic, plain("Deal: GPU"), start), true);
  assert.equal(batcher.take(topic, { ...plain("Home Hub: stopped watching"), priority: 2 }, at(1)), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(saves.at(-1), { titles: [{ at: start.toISOString(), title: "Deal: GPU" }, { at: at(1).toISOString(), title: "Home Hub: stopped watching" }], more: 0 });
  const all = JSON.stringify({ saves, logged });
  for (const hidden of ["secret body", topic]) assert.ok(!all.includes(hidden), hidden);
  assert.deepEqual(batcher.view(at(2)), { minutes: 30, count: 2, titles: [{ at: start.toISOString(), title: "Deal: GPU" }, { at: at(1).toISOString(), title: "Home Hub: stopped watching" }], nextAt: at(30).toISOString() });
});

test("nothing is sent until the oldest has waited the full minutes, then everything held goes as one message, and the file is emptied", async () => {
  const { batcher, saves, sent, logged } = setUp({ minutes: 30 });
  await batcher.load(start);
  batcher.take(topic, plain("first"), start);
  batcher.take(topic, plain("second"), at(20));
  await batcher.tick(at(29));
  assert.equal(sent.length, 0);
  await batcher.tick(at(30));
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], { topic, notification: { title: "Phone alerts: 2 held", message: "12:00 first\n12:20 second", tags: "inbox_tray", click: "https://hub.home/", unbatched: true } });
  assert.deepEqual(saves.at(-1), { titles: [], more: 0 });
  assert.deepEqual(batcher.view(at(31)), { minutes: 30, count: 0, titles: [], nextAt: null });
  await batcher.tick(at(90));
  assert.equal(sent.length, 1);
  assert.ok(logged.some((line) => line.message === "passed the held phone alerts on as one message" && line.fields.sent === 2));
});

test("an empty batcher never sends anything", async () => {
  const { batcher, sent } = setUp();
  await batcher.load(start);
  await batcher.tick(at(1000));
  assert.equal(sent.length, 0);
});

test("a batch that can't be sent is kept and tried again at the next tick", async () => {
  let failing = true;
  const { batcher, sent, logged } = setUp({ minutes: 5, fail: () => failing });
  await batcher.load(start);
  batcher.take(topic, plain("one"), start);
  await batcher.tick(at(5));
  assert.equal(sent.length, 0);
  assert.equal(batcher.view(at(5)).count, 1);
  assert.ok(logged.some((line) => line.level === "warn" && line.message === "the held phone alerts couldn't be sent, and will be tried again"));
  failing = false;
  await batcher.tick(at(6));
  assert.equal(sent.length, 1);
  assert.equal(batcher.view(at(6)).count, 0);
});

test("an alert held while the batch is being sent stays for the next batch", async () => {
  const { store } = memoryStore();
  const sent: Notification[] = [];
  let release: () => void = () => {};
  const batcher = createBatcher({
    store,
    settings: { on: true, minutes: 5 },
    topic,
    send: async (_to, notification) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      sent.push(notification);
    },
  });
  await batcher.load(start);
  batcher.take(topic, plain("one"), start);
  const sending = batcher.tick(at(5));
  await new Promise((resolve) => setImmediate(resolve));
  batcher.take(topic, plain("two"), at(5));
  await batcher.tick(at(5));
  release();
  await sending;
  assert.equal(sent.length, 1);
  assert.deepEqual(batcher.view(at(5)).titles.map((one) => one.title), ["two"]);
  assert.equal(batcher.view(at(5)).nextAt, at(10).toISOString());
});

test("past 200 held, only a count is kept, and the batch says how many more", async () => {
  const { batcher, sent } = setUp({ minutes: 5 });
  await batcher.load(start);
  for (let i = 0; i < mostKept + 7; i++) batcher.take(topic, plain(`t${i}`), start);
  assert.equal(batcher.view(start).count, mostKept + 7);
  assert.equal(batcher.view(start).titles.length, mostShown);
  await batcher.tick(at(5));
  assert.equal(sent[0].notification.title, `Phone alerts: ${mostKept + 7} held`);
  assert.match(sent[0].notification.message, new RegExp(`\\nAnd ${mostKept + 7 - mostShown} more\\.$`));
  assert.equal(batcher.view(at(5)).count, 0);
});

test("after a restart, saved alerts that are due are sent straight away, and ones that aren't wait their turn", async () => {
  const due = setUp({ minutes: 30, first: { kept: { titles: [{ at: start.toISOString(), title: "from before" }], more: 1 }, dropped: 0 } });
  await due.batcher.load(at(45));
  assert.deepEqual(due.sent.map((one) => one.notification.message), ["12:00 from before\nAnd 1 more."]);
  const waiting = setUp({ minutes: 30, first: { kept: { titles: [{ at: start.toISOString(), title: "from before" }], more: 0 }, dropped: 2 } });
  await waiting.batcher.load(at(10));
  assert.equal(waiting.sent.length, 0);
  assert.equal(waiting.batcher.view(at(10)).nextAt, at(30).toISOString());
  assert.ok(waiting.logged.some((line) => line.level === "warn" && line.fields.dropped === 2));
  await waiting.batcher.tick(at(30));
  assert.equal(waiting.sent.length, 1);
});

test("an unreadable file starts empty with a warning", async () => {
  const { batcher, logged } = setUp({ first: null });
  await batcher.load(start);
  assert.equal(batcher.view(start).count, 0);
  assert.ok(logged.some((line) => line.level === "warn" && line.message === "the held phone alerts couldn't be read, so they start empty"));
});

test("a save that fails is logged with the count only and the alerts stay held in memory", async () => {
  const store: BatchStore = { load: async () => "missing", save: async () => Promise.reject(new Error("disk full")) };
  const logged: string[] = [];
  const batcher = createBatcher({ store, settings: { on: true, minutes: 5 }, topic, send: async () => {}, log: { warn: (fields, message) => logged.push(`${message} ${JSON.stringify(fields)}`) } });
  await batcher.load(start);
  assert.equal(batcher.take(topic, plain("kept"), start), true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(logged, ['the held phone alerts couldn\'t be saved, so a restart may lose them {"held":1}']);
  assert.equal(batcher.view(start).count, 1);
});

test("the file store makes its folder, writes the file with mode 600, reads it back, and says missing or unreadable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "notify-batch-"));
  const path = join(dir, "notify", "held.jsonl");
  const store = createBatchStore(path);
  assert.equal(await store.load(), "missing");
  const kept: Kept = { titles: [{ at: start.toISOString(), title: "Deal: GPU" }], more: 0 };
  await store.save(kept);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.equal(await readFile(path, "utf8"), keptText(kept));
  assert.deepEqual(await store.load(), { kept, dropped: 0 });
  await writeFile(`${path}.tmp`, "", { mode: 0o644 });
  await store.save({ titles: [], more: 0 });
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  const unreadable = join(dir, "folder");
  await mkdir(unreadable);
  assert.equal(await createBatchStore(unreadable).load(), null);
  await assert.rejects(createBatchStore(join(unreadable)).save(kept), /Couldn't save the held phone alerts/);
});

test("while bedtime holds, a due batch isn't handed over: its titles stay in the file, so a restart keeps them, and it goes once bedtime ends", async () => {
  let bedtime = true;
  const first = setUp({ minutes: 30, holding: () => bedtime });
  await first.batcher.load(start);
  first.batcher.take(topic, plain("before bed"), start);
  await first.batcher.tick(at(45));
  assert.equal(first.sent.length, 0);
  assert.deepEqual(first.saves.at(-1), { titles: [{ at: start.toISOString(), title: "before bed" }], more: 0 });
  assert.equal(first.batcher.view(at(45)).count, 1);
  const restarted = setUp({ minutes: 30, first: { kept: first.saves.at(-1) as Kept, dropped: 0 }, holding: () => bedtime });
  await restarted.batcher.load(at(60));
  assert.deepEqual([restarted.sent.length, restarted.batcher.view(at(60)).titles], [0, [{ at: start.toISOString(), title: "before bed" }]]);
  bedtime = false;
  await restarted.batcher.tick(at(600));
  assert.deepEqual(restarted.sent.map((one) => one.notification.message), ["12:00 before bed"]);
  assert.deepEqual(restarted.saves.at(-1), { titles: [], more: 0 });
});
