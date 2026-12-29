import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { DrillRead } from "../drill/types.js";
import type { Notification } from "../notify/notifier.js";
import type { BackupState } from "./backup.js";
import { backupCheckMs, backupNotification, backupSentFile, backupTimerCommand, createBackupWatch, drillAlertOf, readSent, startBackupWatch, unreadableChecks, type BackupSeen, type BackupWatchLog, type DrillAlert } from "./backup-watch.js";

const never: BackupState = { lastRun: null, lastSuccess: null };
const fresh: BackupState = { lastRun: { time: "2026-11-30T03:30:00Z", problem: null }, lastSuccess: "2026-11-30T03:30:00Z" };
const old: BackupState = { lastRun: { time: "2026-11-26T03:30:00Z", problem: null }, lastSuccess: "2026-11-26T03:30:00Z" };
const drillMessage = "The last backup restore drill failed: restic couldn't restore the file.";
const drillFailed: DrillAlert = { at: "2026-11-01T05:00:12.000Z", message: drillMessage, failed: true };
const nextDrill: DrillAlert = { at: "2026-12-01T05:00:09.000Z", message: drillMessage };
const timerLine = `${backupTimerCommand} says when the nightly backup last ran and runs next.`;
const morning = new Date("2026-11-30T09:00:00Z");
const evening = new Date("2026-11-30T23:30:00Z");
const nextDay = new Date("2026-12-01T00:30:00Z");

async function folder(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "p111-backupwatch-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function watchIn(file: string, failing = false, staleDays = 2) {
  const sent: Notification[] = [];
  const lines: { facts: Record<string, number | string>; line: string }[] = [];
  const log: BackupWatchLog = (facts, line) => lines.push({ facts, line });
  const watch = createBackupWatch({
    staleDays,
    file,
    log,
    send: async (notification) => {
      if (failing) throw new Error("ntfy said no");
      sent.push(notification);
    },
  });
  return { watch, sent, lines };
}

test("no backup ever sends one phone alert a London day, not urgent, kept in a small file (mode 600) so a restart doesn't repeat it", async (t) => {
  assert.equal(backupSentFile, "/data/backup-watch/sent.json");
  assert.equal(backupCheckMs, 15 * 60_000);
  const file = join(await folder(t), "backup-watch", "sent.json");
  const one = watchIn(file);
  assert.equal(await one.watch.check(fresh, null, morning), "fine");
  assert.equal(await one.watch.check(never, null, morning), "sent");
  assert.equal(await one.watch.check(never, null, evening), "already sent");
  assert.equal(one.sent.length, 1);
  const [note] = one.sent;
  assert.deepEqual(one.sent, [{ title: "Home Hub: backups are missing", message: `No backup has worked yet, and backups are expected.\n${timerLine}`, tags: "floppy_disk", click: "https://hub.home/#health" }]);
  assert.equal(note.urgent, undefined, "not urgent: bedtime holds it");
  assert.equal(note.unbatched, undefined);
  assert.equal(await readFile(file, "utf8"), '{"day":"2026-11-30"}\n');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = watchIn(file);
  assert.equal(await again.watch.check(never, null, evening), "already sent");
  assert.equal(await again.watch.check(never, null, nextDay), "sent");
  assert.equal(again.sent.length, 1);
  assert.deepEqual(one.lines.map((line) => line.facts), [{ event: "sent", missing: 1, drill: 0 }]);
});

test("a good backup older than BACKUP_STALE_DAYS and 6 hours alerts with its time, and one exactly that old doesn't", async (t) => {
  const { watch, sent } = watchIn(join(await folder(t), "sent.json"));
  assert.equal(await watch.check(old, null, morning), "sent");
  assert.equal(sent[0].message.split("\n")[0], "The last good backup was 26 Nov at 03:30, more than 2 days ago.");
  assert.equal(backupNotification({ lastRun: { time: "2026-11-28T03:00:00Z", problem: null }, lastSuccess: null }, null, 2, morning), null);
  assert.notEqual(backupNotification({ lastRun: { time: "2026-11-28T02:59:59Z", problem: null }, lastSuccess: null }, null, 2, morning), null);
  assert.equal(backupNotification(old, null, 7, morning), null, "a longer BACKUP_STALE_DAYS waits longer");
  assert.match(backupNotification(old, null, 1, morning)?.message ?? "", /more than 1 day ago/);
});

test("failed runs with an old last good backup are missing too, but one failed night after a good one isn't", () => {
  const failingOld: BackupState = { lastRun: { time: "2026-11-30T03:30:00Z", problem: "restic exited 1" }, lastSuccess: "2026-11-20T03:30:00Z" };
  assert.match(backupNotification(failingOld, null, 2, morning)?.message ?? "", /^The last good backup was 20 Nov at 03:30, more than 2 days ago\./);
  assert.equal(backupNotification({ lastRun: { time: "2026-11-30T03:30:00Z", problem: "restic exited 1" }, lastSuccess: "2026-11-29T03:30:00Z" }, null, 2, morning), null, "the alerts already send a failed run");
});

test("the words of each alert: the drill alone, both together, and an unreadable backup status alone sends nothing", () => {
  assert.deepEqual(backupNotification(fresh, drillMessage, 2, morning), { title: "Home Hub: the restore drill failed", message: drillMessage, tags: "floppy_disk", click: "https://hub.home/#health" });
  const both = backupNotification(never, drillMessage, 2, morning);
  assert.equal(both?.title, "Home Hub: backups are missing, and the restore drill failed");
  assert.deepEqual(both?.message.split("\n"), ["No backup has worked yet, and backups are expected.", timerLine, drillMessage]);
  assert.equal(backupNotification(null, null, 2, morning), null);
  assert.equal(backupNotification(null, drillMessage, 2, morning)?.title, "Home Hub: the restore drill failed");
});

test("a failed drill alerts once per drill result, not every day, and never uses up the day's backup alert", async (t) => {
  const file = join(await folder(t), "sent.json");
  const { watch, sent, lines } = watchIn(file);
  assert.equal(await watch.check(null, null, morning), "fine");
  assert.equal(await watch.check(fresh, drillFailed, morning), "sent");
  assert.equal(await watch.check(fresh, drillFailed, nextDay), "already sent", "the same failed drill the next day says nothing");
  assert.equal(await watch.check(never, drillFailed, nextDay), "sent", "missing backups still get their day's alert");
  assert.deepEqual(sent.map((one) => one.title), ["Home Hub: the restore drill failed", "Home Hub: backups are missing"]);
  assert.equal(await watch.check(never, nextDrill, nextDay), "sent", "a new failed drill result is said, even after the day's backup alert");
  assert.equal(sent[2].title, "Home Hub: the restore drill failed");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { day: "2026-12-01", drill: nextDrill.at });
  assert.deepEqual(lines.map((line) => line.facts), [{ event: "sent", missing: 0, drill: 1 }, { event: "sent", missing: 1, drill: 0 }, { event: "sent", missing: 0, drill: 1 }]);
  const restarted = watchIn(file);
  assert.equal(await restarted.watch.check(never, nextDrill, new Date("2026-12-01T20:00:00Z")), "already sent", "after a restart, the day and the drill are both remembered");
});

test("a failed drill said earlier the same day doesn't stop that day's alert for missing backups", async (t) => {
  const { watch, sent } = watchIn(join(await folder(t), "sent.json"));
  assert.equal(await watch.check(fresh, drillFailed, morning), "sent");
  assert.equal(await watch.check(never, drillFailed, evening), "sent");
  assert.deepEqual(sent.map((one) => one.title), ["Home Hub: the restore drill failed", "Home Hub: backups are missing"]);
});

test("a new day with missing backups and a new failed drill sends one alert with both", async (t) => {
  const { watch, sent } = watchIn(join(await folder(t), "sent.json"));
  assert.equal(await watch.check(never, drillFailed, morning), "sent");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].title, "Home Hub: backups are missing, and the restore drill failed");
});

test("drillAlertOf gives a failed drill's time and words, and nothing for a pass, an unread file or no reader", () => {
  const read = (over: Partial<DrillRead>): DrillRead => ({ source: { state: "ok", why: null }, checkedAt: "2026-11-01T05:00:12.000Z", result: "fail", bytes: null, step: "restore", stale: false, ...over });
  assert.deepEqual(drillAlertOf(read({})), drillFailed);
  assert.equal(drillAlertOf(read({ result: "pass", bytes: 10, step: null })), null);
  const unread = drillAlertOf(read({ source: { state: "failed", why: "The file was odd" }, checkedAt: null, result: null, step: null }), morning);
  assert.deepEqual(unread, { at: "2026-11-30T00:00:00Z", message: "The file was odd, so nothing says whether a backup can be put back.", failed: false }, "a result nobody can read is said once a day");
  const overdue = drillAlertOf(read({ result: "pass", bytes: 10, step: null, stale: true }));
  assert.equal(overdue?.failed, false);
  assert.match(overdue?.message ?? "", /last ran more than \d+ days ago/);
  assert.equal(drillAlertOf(null), null);
});

test("a backup nobody could read for an hour is told, and a drill that's late isn't called failed", async (t) => {
  assert.equal(backupNotification("unreadable", null, 2, morning)?.title, "Home Hub: backups can't be checked");
  assert.match(backupNotification("unreadable", null, 2, morning)?.message ?? "", /can't tell whether backups are working/);
  assert.equal(backupNotification(null, "late", 2, morning, false)?.title, "Home Hub: the restore drill needs a look");
  assert.equal(backupNotification("unreadable", "late", 2, morning, false)?.title, "Home Hub: backups can't be checked, and the restore drill needs a look");
  const seen: BackupSeen[] = [];
  const stop = startBackupWatch({
    watch: {
      async check(backup) {
        seen.push(backup);
        return "fine";
      },
    },
    read: async () => Promise.reject(new Error("no such file")),
    drill: async () => null,
    log: () => undefined,
    every: 5,
  });
  t.after(stop);
  for (let tries = 0; tries < 3_000 && seen.length < unreadableChecks; tries++) await new Promise((resolve) => setTimeout(resolve, 5));
  stop();
  assert.deepEqual(seen.slice(0, unreadableChecks), [...Array.from({ length: unreadableChecks - 1 }, () => null), "unreadable"]);
});

test("readSent takes only a day, a drill time, both or neither, each in its own shape", () => {
  assert.deepEqual(readSent('{"day":"2026-11-30"}'), { day: "2026-11-30", drill: null });
  assert.deepEqual(readSent('{"drill":"2026-11-01T05:00:12.000Z"}'), { day: null, drill: "2026-11-01T05:00:12.000Z" });
  assert.deepEqual(readSent("{}"), { day: null, drill: null });
  for (const text of ['{"day":"2026-13-01"}', '{"drill":"yesterday"}', '{"day":"2026-11-30","extra":1}', "[]", "null", "not json", '{"day":5}']) assert.equal(readSent(text), null, text);
});

test("a send that fails isn't marked as sent, so the next check tries again", async (t) => {
  const dir = await folder(t);
  const file = join(dir, "sent.json");
  const failing = watchIn(file, true);
  await assert.rejects(failing.watch.check(never, drillFailed, morning), /ntfy said no/);
  await assert.rejects(readFile(file, "utf8"), { code: "ENOENT" });
  const working = watchIn(file);
  assert.equal(await working.watch.check(never, drillFailed, morning), "sent");
  let fail = true;
  const sent: string[] = [];
  const flaky = createBackupWatch({ staleDays: 2, file: join(dir, "flaky.json"), send: async (notification) => {
    if (fail) throw new Error("ntfy said no");
    sent.push(notification.title);
  } });
  await assert.rejects(flaky.check(never, drillFailed, morning), /ntfy said no/);
  fail = false;
  assert.equal(await flaky.check(never, drillFailed, morning), "sent", "the same watch tries again, not only after a restart");
  assert.deepEqual(sent, ["Home Hub: backups are missing, and the restore drill failed"]);
});

test("a sent file of the wrong shape, or one that can't be saved, is logged without words and doesn't stop the alert", async (t) => {
  const dir = await folder(t);
  const file = join(dir, "sent.json");
  await writeFile(file, '{"day":"2026-11-30","extra":1}');
  const bad = watchIn(file);
  assert.equal(await bad.watch.check(never, null, morning), "sent");
  assert.deepEqual(bad.lines[0].facts, { event: "bad file" });
  const lines: string[] = [];
  const unsaved = createBackupWatch({ staleDays: 2, file: join(dir, "other.json"), send: async () => undefined, save: async () => Promise.reject(new Error("read-only")), log: (facts) => lines.push(String(facts.event)) });
  assert.equal(await unsaved.check(never, null, morning), "sent");
  assert.equal(await unsaved.check(never, null, evening), "already sent", "remembered in memory until a restart");
  assert.deepEqual(lines, ["sent", "not saved"]);
  const unreadable = watchIn(dir);
  assert.equal(await unreadable.watch.check(never, null, morning), "sent");
  assert.deepEqual(unreadable.lines[0].facts, { event: "unreadable" });
});

test("checks run one at a time, so two at once send one alert", async (t) => {
  const { watch, sent } = watchIn(join(await folder(t), "sent.json"));
  const results = await Promise.all([watch.check(never, drillFailed, morning), watch.check(never, drillFailed, morning)]);
  assert.deepEqual(results, ["sent", "already sent"]);
  assert.equal(sent.length, 1);
});

test("startBackupWatch checks at once and then on its timer, with the drill's alert, passes unreadable reads as null, and logs a send that fails", async (t) => {
  const seen: { backup: BackupSeen; drill: DrillAlert | null }[] = [];
  const logged: string[] = [];
  let reads = 0;
  const stop = startBackupWatch({
    watch: {
      check: async (backup, drill) => {
        seen.push({ backup, drill });
        throw new Error("ntfy said no");
      },
    },
    read: async () => {
      reads += 1;
      if (reads === 2) throw new Error("no such file");
      return never;
    },
    drill: async () => {
      if (reads === 2) throw new Error("drill unreadable");
      return drillFailed;
    },
    log: (facts) => logged.push(String(facts.event)),
    every: 20,
  });
  t.after(stop);
  for (let tries = 0; tries < 3_000 && (seen.length < 2 || logged.length < 2); tries++) await new Promise((resolve) => setTimeout(resolve, 10));
  stop();
  assert.ok(seen.length >= 2);
  assert.deepEqual([seen[0].backup, seen[0].drill], [never, drillFailed]);
  assert.deepEqual([seen[1].backup, seen[1].drill], [null, null], "unreadable reads are passed on as null");
  assert.ok(logged.filter((event) => event === "not sent").length >= 2);
  assert.deepEqual([logged.filter((event) => event === "backup unread").length, logged.every((event) => ["not sent", "backup unread"].includes(event))], [1, true]);
});
