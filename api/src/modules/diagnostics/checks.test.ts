import assert from "node:assert/strict";
import { test } from "node:test";
import type { ConnectionRow, ConnectionsView } from "../connections/view.js";
import type { ChoreResult } from "../chores/chores.js";
import type { NightlyView } from "../chores/nightly.js";
import type { DoctorReport } from "../system/doctor.js";
import type { SecurityPage } from "../wall/security.js";
import { backupResult, connectionsResult, cutNeed, diagnosticIds, diagnosticNames, doctorResult, mostNeedChars, securityResult, suitesResult } from "./checks.js";

const now = new Date("2026-11-30T09:00:00.000Z");

test("the five checks run in a fixed order, each with a name and what's happening while it runs", () => {
  assert.deepEqual([...diagnosticIds], ["doctor", "connections", "backup", "security", "suites"]);
  assert.deepEqual(Object.keys(diagnosticNames), [...diagnosticIds]);
  for (const id of diagnosticIds) assert.ok(diagnosticNames[id].name.length > 0 && diagnosticNames[id].doing.length > 0);
});

test("a need is one line of at most 90 characters", () => {
  assert.equal(cutNeed("  two\nlines  "), "two lines");
  const long = cutNeed("x".repeat(200));
  assert.equal([...long].length, mostNeedChars);
  assert.ok(long.endsWith("…"));
});

test("the doctor's tick is its own state, counting the checks that aren't off, and each problem or warning is a need, problems first", () => {
  const report: DoctorReport = {
    state: "problem",
    summary: "",
    checkedAt: now.toISOString(),
    checks: [
      { name: "Disk", state: "warn", detail: "15% free", next: null },
      { name: "Memory", state: "ok", detail: "fine", next: null },
      { name: "Jellyfin", state: "problem", detail: "Not answering", next: null },
      { name: "Train times", state: "off", detail: "off", next: null },
    ],
  };
  assert.deepEqual(doctorResult(report), { state: "problem", detail: "1 of 3 checks fine", needs: ["Jellyfin: Not answering", "Disk: 15% free"] });
  assert.deepEqual(doctorResult({ ...report, state: "ok", checks: [{ name: "Disk", state: "ok", detail: "fine", next: null }] }), { state: "ok", detail: "1 of 1 check fine", needs: [] });
});

function row(id: string, state: ConnectionRow["state"], needsLook = false): ConnectionRow {
  return { id, name: id.toUpperCase(), switches: ["X"], on: state !== "off", state, lastOkAt: null, lastFailedAt: null, lastFailure: null, status: null, calls: 0, failed: 0, limit: null, expiry: null, needsLook };
}

function connections(rows: ConnectionRow[]): ConnectionsView {
  const count = (state: string) => rows.filter((one) => one.state === state).length;
  return { since: now.toISOString(), at: now.toISOString(), allWorking: count("failing") === 0, summary: "", counts: { on: rows.filter((one) => one.on).length, ok: count("ok"), failing: count("failing"), waiting: count("waiting"), off: count("off"), needsLook: rows.filter((one) => one.needsLook).length }, unlisted: 0, expiryList: "ok", connections: rows };
}

test("connections: off in a hub without the page, a problem while one is failing, a warning while one needs a look, never naming an off one", () => {
  assert.deepEqual(connectionsResult(null), { state: "off", detail: "Switched off", needs: [] });
  assert.deepEqual(connectionsResult(connections([row("a", "ok"), row("b", "failing", true), row("c", "waiting", true), row("d", "off", true)])), { state: "problem", detail: "1 of 3 working, 1 not asked yet", needs: ["B isn't working", "C needs a look: a limit nearly used or a key near expiry"] });
  assert.deepEqual(connectionsResult(connections([row("a", "ok", true)])), { state: "warn", detail: "1 of 1 working", needs: ["A needs a look: a limit nearly used or a key near expiry"] });
  assert.deepEqual(connectionsResult(connections([row("a", "ok")])), { state: "ok", detail: "1 of 1 working", needs: [] });
  assert.deepEqual(connectionsResult(connections([row("d", "off")])), { state: "ok", detail: "None switched on", needs: [] });
  assert.deepEqual(connectionsResult(connections([row("a", "waiting"), row("b", "waiting")])), { state: "warn", detail: "None of 2 asked since the API started", needs: ["Connections: none has been used since the API started, so there's nothing to check yet"] }, "never a tick for connections nothing has used");
  assert.equal(connectionsResult(connections([row("a", "ok"), row("b", "waiting")])).state, "ok");
});

test("backups: none yet and a stale one are warnings, a failed one a problem with its own words, a recent one fine", () => {
  assert.deepEqual(backupResult({ lastRun: null, lastSuccess: null }, now), { state: "off", detail: "BACKUP_EXPECTED is off, and no backup has run yet", needs: [] });
  assert.deepEqual(backupResult({ lastRun: { time: "2026-11-30T03:00:00Z", problem: "restic exited 1" }, lastSuccess: null }, now), { state: "problem", detail: "The last backup failed", needs: ["The last backup failed: restic exited 1"] });
  assert.deepEqual(backupResult({ lastRun: { time: "2026-11-30T03:00:00Z", problem: null }, lastSuccess: "2026-11-30T03:00:00Z" }, now), { state: "ok", detail: "Last backup 30 Nov at 03:00", needs: [] });
  assert.deepEqual(backupResult({ lastRun: { time: "2026-11-28T03:00:00Z", problem: null }, lastSuccess: null }, now), { state: "ok", detail: "Last backup 28 Nov at 03:00, 2 days ago", needs: [] });
  assert.deepEqual(backupResult({ lastRun: { time: "2026-11-22T03:00:00Z", problem: null }, lastSuccess: null }, now), { state: "warn", detail: "Last backup 22 Nov at 03:00, 8 days ago", needs: ["The last backup was 8 days ago"] });
  assert.equal(backupResult({ lastRun: { time: "yesterday", problem: null }, lastSuccess: null }, now).state, "warn");
});

test("backups with BACKUP_EXPECTED follow its days plus the six hours' grace, like the server doctor and the phone alert", () => {
  assert.deepEqual(backupResult({ lastRun: null, lastSuccess: null }, now, 2), { state: "warn", detail: "No backup has run yet", needs: ["The backups: none has run yet, and they're expected"] });
  assert.equal(backupResult({ lastRun: { time: new Date(now.getTime() - 2 * 86_400_000 - 5 * 3_600_000).toISOString(), problem: null }, lastSuccess: null }, now, 2).state, "ok");
  const stale = backupResult({ lastRun: { time: new Date(now.getTime() - 2 * 86_400_000 - 7 * 3_600_000).toISOString(), problem: null }, lastSuccess: null }, now, 2);
  assert.deepEqual([stale.state, stale.needs], ["warn", ["No good backup for more than 2 days"]]);
  assert.equal(backupResult({ lastRun: { time: new Date(now.getTime() - 3 * 86_400_000).toISOString(), problem: null }, lastSuccess: null }, now).state, "ok", "without it, the week's rule stays");
  assert.equal(backupResult({ lastRun: { time: "2026-11-30T03:00:00Z", problem: "restic exited 1" }, lastSuccess: null }, now, 2).state, "problem");
});

test("security: each card needing a look is a need, and wrong tries are counted in the detail, as today's since the count starts again at midnight", () => {
  const page = { kind: "security", quiet: false, wrong: 3, look: 1, rings: [], knocks: 0, cards: [{ id: "ways", title: "Ways in", rows: [], look: false }, { id: "updates", title: "Waiting updates", rows: [], look: true }] } as SecurityPage;
  assert.deepEqual(securityResult(page), { state: "warn", detail: "1 of 2 areas fine, 3 wrong tries today", needs: ["Security: Waiting updates needs a look"] });
  assert.deepEqual(securityResult({ ...page, wrong: 0, cards: [page.cards[0]] }), { state: "ok", detail: "1 of 1 areas fine", needs: [] });
});

function chore(state: ChoreResult["state"]): ChoreResult {
  return { id: "0123456789abcdef", state, job: "run-tests", exit: null, timedOut: null, seconds: null, startedAt: null, endedAt: null, limitSeconds: null, why: null, output: [] };
}

const night = (state: NightlyView["state"], fresh = true, failed: NightlyView["failed"] = []): NightlyView => ({ at: "04:00", day: "2026-11-30", fresh, state, endedAt: null, failed, timedOut: false, missed: null });
const suites = [{ id: "api", name: "The API", tests: 10, pass: 10, fail: 0 }, { id: "mcp", name: "The hub's tools", tests: 5, pass: 5, fail: 0 }];

test("the suites: off without chores; never starting them; running now, none yet, failed, missed, old and passed, with last night's word", () => {
  assert.equal(suitesResult({ chores: false, latest: null, tests: { none: "chores-off" }, nightly: null }, now).state, "off");
  assert.deepEqual(suitesResult({ chores: true, latest: chore("running"), tests: { none: "not-run" }, nightly: null }, now), { state: "warn", detail: "Running now, so there's no result yet", needs: ["The test suites are running now: ask again when they finish"] });
  assert.deepEqual(suitesResult({ chores: true, latest: null, tests: { none: "not-run" }, nightly: null }, now), { state: "warn", detail: "No test run yet", needs: ["The test suites haven't been run yet"] });
  assert.deepEqual(suitesResult({ chores: true, latest: null, tests: { none: "not-run" }, nightly: night("failed", true, ["jarvis"]) }, now), { state: "problem", detail: "No run's counts to read. Last night: failed", needs: ["Last night's tests failed: Jarvis"] });
  const passed = { at: "2026-11-30T04:10:00Z", ok: true, timedOut: false, suites };
  assert.deepEqual(suitesResult({ chores: true, latest: chore("done"), tests: passed, nightly: night("passed") }, now), { state: "ok", detail: "15 of 15 tests passed, last run 30 Nov at 04:10. Last night: passed", needs: [] });
  assert.deepEqual(suitesResult({ chores: true, latest: chore("done"), tests: passed, nightly: night("passed", false) }, now).detail, "15 of 15 tests passed, last run 30 Nov at 04:10", "an old night isn't said");
  assert.deepEqual(suitesResult({ chores: true, latest: chore("done"), tests: passed, nightly: night("missed") }, now), { state: "warn", detail: "15 of 15 tests passed, last run 30 Nov at 04:10. Last night: didn't run", needs: ["Last night's tests didn't run"] });
  const failing = { ...passed, ok: false, suites: [{ ...suites[0], pass: 8, fail: 2 }, suites[1]] };
  assert.deepEqual(suitesResult({ chores: true, latest: chore("done"), tests: failing, nightly: null }, now), { state: "problem", detail: "13 of 15 tests passed, last run 30 Nov at 04:10", needs: ["The API failed in the last run"] });
  assert.deepEqual(suitesResult({ chores: true, latest: chore("done"), tests: { ...passed, ok: false, timedOut: true, suites: [] }, nightly: null }, now).needs, ["The suites ran out of time in the last run"]);
  assert.deepEqual(suitesResult({ chores: true, latest: chore("done"), tests: { ...passed, at: "2026-11-27T04:10:00Z" }, nightly: null }, now), { state: "warn", detail: "15 of 15 tests passed, last run 27 Nov at 04:10 (3 days ago)", needs: ["The suites last ran 3 days ago"] });
});
