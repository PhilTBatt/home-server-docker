import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { aMonthOf, countSender, createEmailStore, emailFileText, emailKeptMs, mostJudged, newData, readEmailFile, readKeptMail, tidyData, type KeptMail } from "./store.js";

const dayMs = 86_400_000;
const at = Date.parse("2026-12-23T10:00:00.000Z");
const sender = "0123456789abcdef";
const mail = (more: Partial<KeptMail> = {}): KeptMail => ({ key: "a-one", threadId: "one", at, judgedAt: at, by: "claude", verdict: "matters", kind: "bill", line: "Your water bill", doBy: "2027-01-03", waiting: false, secret: false, warn: null, sender, state: "open", read: false, inbox: true, list: false, remindAt: null, tell: null, grave: false, ...more });
const folder = () => mkdtempSync(join(tmpdir(), "email-store-"));

test("what's saved is read back the same, and one wrong thing anywhere refuses the file", () => {
  const data = newData();
  data.judged.set("a-one", mail());
  data.waiting.set("a-two", { key: "a-two", score: 0.4, at, since: at, next: "sort", of: "look", alone: false, deep: false, known: true, grave: true, tries: 0, able: 60_000 });
  countSender(data, sender, { key: "a-one", at, unopened: true });
  data.wrote.set(sender, at);
  data.answered.set("a-one", at);
  data.lessons = [{ sender, kind: "bill", from: [{ key: "a-one", list: false }], at }];
  data.opened = [["a-one", at]];
  data.reminders = [["0a1b2c3d", "a-one"]];
  data.history.a = "8123456";
  data.behind.a = { to: "8123499", ids: ["one", "two"] };
  data.readAt.a = at;
  data.failing.b = { ms: 60_000, at, told: true };
  data.missed.b = { from: at - 90 * dayMs, until: at - 60 * dayMs };
  data.stuck.b = [{ id: "three", at }];
  data.aside.undo = at;
  const text = emailFileText(data);
  assert.deepEqual(readEmailFile(text), data);
  const wrong: ((value: Record<string, unknown>) => void)[] = [
    (value) => (value.v = 2),
    (value) => (value.more = 1),
    (value) => ((value.judged as Record<string, unknown>[])[0].from = "Someone"),
    (value) => ((value.judged as Record<string, unknown>[])[0].key = "c-one"),
    (value) => ((value.waiting as Record<string, unknown>[])[0].next = "other"),
    (value) => ((value.judged as Record<string, unknown>[])[0].grave = "yes"),
    (value) => (value.opened = [["a-one", at, "Someone"]]),
    (value) => (value.opened = Array.from({ length: 21 }, (_, i) => [`a-${i}`, at])),
    (value) => (value.reminders = [["not one", "a-one"]]),
    (value) => (value.reminders = [["0a1b2c3d", "Someone"]]),
    (value) => ((value.senders as Record<string, unknown>[])[0].sender = "someone@example.com"),
    (value) => ((value.wrote as unknown[])[0] = ["someone@example.com", 1]),
    (value) => ((value.answered as unknown[])[0] = ["one", 1]),
    (value) => ((value.lessons as Record<string, unknown>[])[0].kind = "spam"),
    (value) => ((value.look as Record<string, unknown>).state = "sleeping"),
    (value) => (value.history = { a: "x", b: null }),
    (value) => (value.day = { day: "today", sorted: 0, strangers: 0, full: 0 }),
    (value) => ((value.waiting as Record<string, unknown>[])[0].known = "yes"),
    (value) => (value.behind = { a: { to: "1", ids: ["../one"] }, b: null }),
    (value) => (value.behind = { a: { to: "one", ids: [] }, b: null }),
    (value) => (value.readAt = { a: "now", b: null }),
    (value) => (value.failing = { a: { ms: 1, at, told: 1 }, b: null }),
    (value) => (value.missed = { a: { from: at }, b: null }),
    (value) => (value.stuck = { a: [], b: null }),
    (value) => (value.stuck = { a: [{ id: "../one", at }], b: [] }),
    (value) => (value.stuck = { a: [{ id: "one", at, subject: "Hello" }], b: [] }),
    (value) => delete (value.waiting as Record<string, unknown>[])[0].able,
    (value) => (value.aside = { judged: at, key: null, undo: null }),
    (value) => ((value.look as Record<string, unknown>).skippedWhy = "tired"),
    (value) => (value.buzzedAt = -1),
  ];
  for (const [i, change] of wrong.entries()) {
    const value = JSON.parse(text) as Record<string, unknown>;
    change(value);
    assert.equal(readEmailFile(JSON.stringify(value)), null, `wrong ${i}`);
  }
  assert.equal(readEmailFile("{"), null);
  assert.equal(readKeptMail({ ...mail(), line: "x".repeat(141) }), null);
  assert.notEqual(readKeptMail({ ...mail(), line: "\u{1F697}".repeat(140) }), null);
});

test("a broken file is kept as .bad and it starts again; the folder is his alone", async () => {
  const dir = join(folder(), "email");
  mkdirSync(dir);
  chmodSync(dir, 0o755);
  const store = createEmailStore({ file: join(dir, "judged.json"), now: () => at });
  await store.load();
  store.data().judged.set("a-one", mail());
  await store.save();
  assert.deepEqual([statSync(dir).mode & 0o777, statSync(join(dir, "judged.json")).mode & 0o777, statSync(join(dir, "key")).mode & 0o777], [0o700, 0o600, 0o600]);
  writeFileSync(join(dir, "judged.json"), "not json");
  const lines: string[] = [];
  const again = createEmailStore({ file: join(dir, "judged.json"), now: () => at, note: (_facts, line) => lines.push(line) });
  assert.equal((await again.load()).judged.size, 0);
  assert.deepEqual(readdirSync(dir).sort(), ["judged.json.bad", "key"]);
  assert.ok(lines.some((line) => line.includes(".bad")));
});

test("a sender's fingerprint needs the key in the folder, stays the same after a restart, and isn't the address", async () => {
  const dir = folder();
  const one = createEmailStore({ file: join(dir, "judged.json"), now: () => at });
  await one.load();
  const print = one.senderOf("Someone@Example.com");
  assert.match(print, /^[0-9a-f]{16}$/);
  assert.equal(one.senderOf("someone@example.com "), print);
  one.data().wrote.set(print, at);
  await one.save();
  const two = createEmailStore({ file: join(dir, "judged.json"), now: () => at });
  await two.load();
  assert.equal(two.senderOf("someone@example.com"), print);
  const other = createEmailStore({ file: join(folder(), "judged.json"), now: () => at });
  await other.load();
  assert.notEqual(other.senderOf("someone@example.com"), print);
  writeFileSync(join(dir, "key"), "broken");
  const three = createEmailStore({ file: join(dir, "judged.json"), now: () => at });
  assert.equal((await three.load()).wrote.size, 0, "old fingerprints mean nothing without the old key");
  assert.notEqual(three.senderOf("someone@example.com"), print);
});

test("at most 4,000 are kept: the oldest that don't matter go first, and nothing over two years stays", () => {
  const data = newData();
  for (let i = 0; i < mostJudged; i += 1) data.judged.set(`a-r${i}`, mail({ key: `a-r${i}`, verdict: "rest", at: at - i * 60_000 }));
  data.judged.set("a-old", mail({ key: "a-old", at: at - 600 * dayMs }));
  data.judged.set("a-ancient", mail({ key: "a-ancient", at: at - emailKeptMs - dayMs }));
  tidyData(data, at);
  assert.equal(data.judged.size, mostJudged);
  assert.ok(data.judged.has("a-old"));
  assert.ok(!data.judged.has("a-ancient") && !data.judged.has(`a-r${mostJudged - 1}`) && data.judged.has("a-r0"));
});

test("a sender's month is the last three months' emails, or the time there's been", () => {
  const data = newData();
  for (let i = 0; i < 90; i += 1) countSender(data, sender, { key: `a-s${i}`, at: at - i * dayMs, unopened: i % 2 === 0 });
  const one = data.senders.get(sender);
  assert.ok(one !== undefined);
  assert.deepEqual([one.total, one.unopened, one.sample], [90, 45, "a-s0"]);
  assert.ok(aMonthOf(one, at) >= 25 && aMonthOf(one, at) <= 31, String(aMonthOf(one, at)));
  assert.equal(aMonthOf(one, at + 200 * dayMs), 0);
});

test("saves wait their turn, a failed one is tried again, and Forget leaves nothing but a new key", async () => {
  const dir = folder();
  const file = join(dir, "judged.json");
  let fails = 1;
  const store = createEmailStore({
    file,
    now: () => at,
    everyMs: 5,
    save: async (path, text) => {
      if (fails > 0) {
        fails -= 1;
        throw new Error("disk full");
      }
      writeFileSync(path, text, { mode: 0o600 });
    },
  });
  await store.load();
  const print = store.senderOf("someone@example.com");
  store.data().judged.set("a-one", mail());
  store.changed();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(readEmailFile(readFileSync(file, "utf8"))?.judged.size, 1);
  fails = 1;
  await assert.rejects(store.save());
  writeFileSync(join(dir, "judged.json.0123456789abcdef.saving"), "half written");
  await store.forget();
  assert.deepEqual(readdirSync(dir), ["key"]);
  assert.equal(store.data().judged.size, 0);
  assert.notEqual(store.senderOf("someone@example.com"), print);
  await store.close();
  assert.deepEqual(readdirSync(dir), ["key"]);
});

test("half-saved files a power cut left behind are cleared the next time it starts, and nothing else is", async () => {
  const dir = mkdtempSync(join(tmpdir(), "email-store-"));
  for (const name of ["judged.json.0123456789abcdef.saving", "undo.json.0123456789abcdef.saving", "undo.json", "judged.json.bad"]) writeFileSync(join(dir, name), "x");
  const store = createEmailStore({ file: join(dir, "judged.json"), now: () => at });
  await store.load();
  await store.close();
  assert.deepEqual(readdirSync(dir).sort(), ["judged.json.bad", "key", "undo.json"]);
});
