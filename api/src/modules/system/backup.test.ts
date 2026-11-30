import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { backupGraceMs, backupMissing, backupView, defaultBackupStaleDays, lastGoodTime, mostBackupStaleDays, parseLastRun, readBackupState, readStaleDays } from "./backup.js";

const dirs: string[] = [];

async function statusDir(files: Record<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), "backup-"));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(dir, name), text);
  }
  return dir;
}

after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

test("parseLastRun returns nothing for an empty file", () => {
  assert.equal(parseLastRun(""), null);
  assert.equal(parseLastRun("\n"), null);
});

test("parseLastRun reads a good run as no problem", () => {
  assert.deepEqual(parseLastRun("2026-11-15T03:31:12Z ok\n"), { time: "2026-11-15T03:31:12Z", problem: null });
});

test("parseLastRun keeps the whole reason for a failed run", () => {
  assert.deepEqual(parseLastRun("2026-11-15T03:31:12Z couldn't open the backup repository\n"), {
    time: "2026-11-15T03:31:12Z",
    problem: "couldn't open the backup repository",
  });
});

test("parseLastRun doesn't treat a line with no result as a good run", () => {
  assert.deepEqual(parseLastRun("2026-11-15T03:31:12Z\n"), { time: "2026-11-15T03:31:12Z", problem: "no result recorded" });
});

test("readBackupState says never run when there are no files", async () => {
  assert.deepEqual(await readBackupState(await statusDir({})), { lastRun: null, lastSuccess: null });
});

test("readBackupState says never run when the folder doesn't exist", async () => {
  assert.deepEqual(await readBackupState(join(tmpdir(), "no-such-backup-status-here")), { lastRun: null, lastSuccess: null });
});

test("readBackupState reads both files", async () => {
  const dir = await statusDir({
    "backup-last-run": "2026-11-16T03:30:05Z couldn't open the backup repository\n",
    "backup-last-success": "2026-11-15T03:31:10Z\n",
  });
  assert.deepEqual(await readBackupState(dir), {
    lastRun: { time: "2026-11-16T03:30:05Z", problem: "couldn't open the backup repository" },
    lastSuccess: "2026-11-15T03:31:10Z",
  });
});

test("readBackupState gives no last success if that file is empty", async () => {
  const dir = await statusDir({ "backup-last-run": "2026-11-16T03:30:05Z it isn't set up yet\n", "backup-last-success": "\n" });
  assert.equal((await readBackupState(dir)).lastSuccess, null);
});

test("readBackupState passes on errors other than a missing file", async () => {
  const dir = await statusDir({});
  await mkdir(join(dir, "backup-last-run"));
  await assert.rejects(readBackupState(dir), { code: "EISDIR" });
});
test("BACKUP_STALE_DAYS is a whole number of days from 1 to 30, 2 when it isn't set", () => {
  assert.equal(defaultBackupStaleDays, 2);
  assert.equal(mostBackupStaleDays, 30);
  assert.equal(readStaleDays(""), 2);
  for (const [text, days] of [["1", 1], ["7", 7], ["30", 30]] as const) assert.equal(readStaleDays(text), days, text);
  for (const text of ["0", "31", "01", "2.5", "-1", " 2", "two", "100"]) assert.equal(readStaleDays(text), null, text);
});

test("a backup is missing when no run has worked, or the last good one is older than the days allowed", () => {
  const at = new Date("2026-11-30T12:00:00Z");
  assert.deepEqual(backupMissing({ lastRun: null, lastSuccess: null }, 2, at), { lastGood: null });
  assert.deepEqual(backupMissing({ lastRun: { time: "2026-11-30T03:30:00Z", problem: "restic exited 1" }, lastSuccess: null }, 2, at), { lastGood: null });
  assert.equal(backupMissing({ lastRun: { time: "2026-11-30T03:30:00Z", problem: "restic exited 1" }, lastSuccess: "2026-11-29T03:30:00Z" }, 2, at), null, "one failed night with a good backup the night before isn't missing");
  assert.deepEqual(backupMissing({ lastRun: { time: "2026-11-30T03:30:00Z", problem: "restic exited 1" }, lastSuccess: "2026-11-27T03:30:00Z" }, 2, at), { lastGood: "2026-11-27T03:30:00Z" });
  assert.equal(backupGraceMs, 6 * 60 * 60 * 1000);
  assert.equal(backupMissing({ lastRun: { time: "2026-11-28T06:00:00Z", problem: null }, lastSuccess: null }, 2, at), null, "the days allowed and 6 hours is still fine");
  assert.deepEqual(backupMissing({ lastRun: { time: "2026-11-28T05:59:59Z", problem: null }, lastSuccess: null }, 2, at), { lastGood: "2026-11-28T05:59:59Z" });
  assert.deepEqual(backupMissing({ lastRun: { time: "not a time", problem: null }, lastSuccess: null }, 2, at), { lastGood: "not a time" });
  assert.equal(lastGoodTime({ lastRun: { time: "2026-11-30T03:30:00Z", problem: null }, lastSuccess: "2026-11-01T03:30:00Z" }), "2026-11-30T03:30:00Z");
});

test("the backup's view adds expected only while BACKUP_EXPECTED is on", () => {
  const at = new Date("2026-11-30T12:00:00Z");
  const never = { lastRun: null, lastSuccess: null };
  assert.deepEqual(backupView(never, undefined, at), never);
  assert.deepEqual(backupView(never, 2, at), { ...never, expected: { staleDays: 2, missing: true } });
  const fresh = { lastRun: { time: "2026-11-30T03:30:00Z", problem: null }, lastSuccess: "2026-11-30T03:30:00Z" };
  assert.deepEqual(backupView(fresh, 2, at), { ...fresh, expected: { staleDays: 2, missing: false } });
});

test("with BACKUP_STALE_DAYS at 1, a nightly run that finishes a few minutes later than the night before is never missing", () => {
  const ran = { lastRun: { time: "2026-11-29T03:52:00Z", problem: null }, lastSuccess: "2026-11-29T03:52:00Z" };
  assert.equal(backupMissing(ran, 1, new Date("2026-11-30T03:57:00Z")), null, "tonight's run is still going at 03:57");
  assert.equal(backupMissing(ran, 1, new Date("2026-11-30T09:52:00Z")), null);
  assert.deepEqual(backupMissing(ran, 1, new Date("2026-11-30T09:53:00Z")), { lastGood: "2026-11-29T03:52:00Z" }, "missing once it's 6 hours past");
  assert.equal(backupMissing({ lastRun: { time: "2026-11-30T03:58:00Z", problem: null }, lastSuccess: "2026-11-30T03:58:00Z" }, 1, new Date("2026-11-30T04:00:00Z")), null);
});
