import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { Notification } from "../notify/notifier.js";
import { beszelRead, host } from "./fixtures.test.js";
import { createMemoryWatch, memorySentFile, readSentDay, startMemoryWatch, type MemoryLog, type MemoryWatch } from "./watch.js";

const high = beszelRead({ host: host({ swap: { totalMB: 4096, usedMB: 3500 } }) });
const fine = beszelRead();
const morning = new Date("2026-11-28T08:00:00Z");
const evening = new Date("2026-11-28T23:30:00Z");
const nextDay = new Date("2026-11-29T00:30:00Z");

async function folder(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "b83-memwatch-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function watchIn(file: string, failing = false) {
  const sent: Notification[] = [];
  const lines: { facts: Record<string, number | string>; line: string }[] = [];
  const log: MemoryLog = (facts, line) => lines.push({ facts, line });
  const watch = createMemoryWatch({
    file,
    log,
    send: async (notification) => {
      if (failing) throw new Error("ntfy said no");
      sent.push(notification);
    },
  });
  return { watch, sent, lines };
}

test("swap over 75% sends one phone warning a London day, kept in a file of the day alone (mode 600) so a restart doesn't repeat it", async (t) => {
  assert.equal(memorySentFile, "/data/memory-watch/sent.json");
  const file = join(await folder(t), "memory-watch", "sent.json");
  const one = watchIn(file);
  assert.equal(await one.watch.check(fine, morning), "fine");
  assert.equal(await one.watch.check(high, morning), "sent");
  assert.equal(await one.watch.check(high, evening), "sent today");
  assert.equal(one.sent.length, 1);
  assert.equal(one.sent[0].title, "Home Hub: swap is 85% full");
  assert.equal(one.sent[0].urgent, undefined, "not urgent: bedtime holds it and batching may batch it");
  assert.equal(one.sent[0].unbatched, undefined);
  assert.equal(await readFile(file, "utf8"), '{"day":"2026-11-28"}\n');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = watchIn(file);
  assert.equal(await again.watch.check(high, evening), "sent today");
  assert.equal(await again.watch.check(high, nextDay), "sent");
  assert.equal(again.sent.length, 1);
  for (const line of [...one.lines, ...again.lines]) assert.doesNotMatch(JSON.stringify(line.facts), /jellyfin|swap is/);
});

test("an unread Beszel, a failed read or an unknown swap sends nothing", async (t) => {
  const { watch, sent } = watchIn(join(await folder(t), "sent.json"));
  assert.equal(await watch.check(null, morning), "unread");
  assert.equal(await watch.check(beszelRead({ source: { state: "failed", why: "couldn't reach Beszel" }, host: null }), morning), "unread");
  assert.equal(await watch.check(beszelRead({ host: host({ swap: null }) }), morning), "unread");
  assert.equal(await watch.check(beszelRead({ host: host({ swap: { totalMB: 0, usedMB: 0 } }) }), morning), "fine");
  assert.equal(sent.length, 0);
});

test("a warning that can't be sent isn't marked as sent, so the next check tries again", async (t) => {
  const file = join(await folder(t), "sent.json");
  const failing = watchIn(file, true);
  await assert.rejects(failing.watch.check(high, morning));
  await assert.rejects(stat(file));
  const working = watchIn(file);
  assert.equal(await working.watch.check(high, morning), "sent");
});

test("a bad or unreadable sent file is said in the log with fixed words, and the warning may go again", async (t) => {
  const dir = await folder(t);
  const file = join(dir, "sent.json");
  await writeFile(file, '{"day":"2026-11-28","extra":1}\n');
  const bad = watchIn(file);
  assert.equal(await bad.watch.check(high, morning), "sent");
  assert.deepEqual(bad.lines.map((one) => one.facts.event), ["bad file", "sent"]);
  const unreadable = watchIn(dir);
  assert.equal(await unreadable.watch.check(high, morning), "sent");
  assert.deepEqual(unreadable.lines.map((one) => one.facts.event), ["unreadable", "sent", "not saved"]);
  for (const text of ["", "x", "[]", "null", '{"day":"28-11-2026"}', '{"day":5}', '{"when":"2026-11-28"}']) assert.equal(readSentDay(text), null, text);
  assert.equal(readSentDay('{"day":"2026-11-28"}'), "2026-11-28");
});

test("two checks at once send one warning", async (t) => {
  const { watch, sent } = watchIn(join(await folder(t), "sent.json"));
  const both = await Promise.all([watch.check(high, morning), watch.check(high, morning)]);
  assert.deepEqual(both.sort(), ["sent", "sent today"]);
  assert.equal(sent.length, 1);
});

test("the timer checks straight away and again on its interval, and a failed read or send is logged with fixed words only", async (t) => {
  const { watch } = watchIn(join(await folder(t), "sent.json"), true);
  const lines: string[] = [];
  let reads = 0;
  const stop = startMemoryWatch({ watch, read: async () => (reads++, high), log: (facts, line) => lines.push(`${JSON.stringify(facts)} ${line}`), every: 20 });
  await until(() => reads >= 2 && lines.length >= 1);
  stop();
  assert.ok(reads >= 2);
  assert.ok(lines.length >= 1);
  for (const line of lines) assert.equal(line, '{"event":"not sent"} a swap warning couldn\'t be sent to the phone and will be tried again');
  const failedRead = watchIn(join(await folder(t), "sent2.json"));
  const checked: string[] = [];
  const checking: MemoryWatch = {
    check: async (read, at) => {
      const said = await failedRead.watch.check(read, at);
      checked.push(`${read === null ? "nothing read" : "a read"}: ${said}`);
      return said;
    },
  };
  const stopRead = startMemoryWatch({ watch: checking, read: async () => Promise.reject(new Error("no")), log: () => undefined, every: 1000 });
  await until(() => checked.length >= 1);
  stopRead();
  assert.equal(checked[0], "nothing read: unread", "a read that failed is checked as nothing read");
  assert.equal(failedRead.sent.length, 0);
});

async function until(check: () => boolean) {
  for (let tries = 0; tries < 3_000 && !check(); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
}
