import type { ConnectionsView } from "../connections/view.js";
import type { ChoreResult } from "../chores/chores.js";
import { suiteNames, type NightlyView } from "../chores/nightly.js";
import { formatLondonTime } from "../notify/daily.js";
import { backupMissing, type BackupState } from "../system/backup.js";
import { backupStaleDays, type DoctorReport } from "../system/doctor.js";
import type { Tests } from "../wall/code.js";
import type { SecurityPage } from "../wall/security.js";

export const diagnosticIds = ["doctor", "connections", "backup", "security", "suites"] as const;
export const mostNeedChars = 90;
export const suitesOldDays = 2;

export type DiagnosticId = (typeof diagnosticIds)[number];
export type DiagnosticState = "ok" | "warn" | "problem" | "off" | "failed";
export type DiagnosticResult = { state: DiagnosticState; detail: string; needs: string[] };

const dayMs = 24 * 60 * 60 * 1000;

export const diagnosticNames: Record<DiagnosticId, { name: string; doing: string }> = {
  doctor: { name: "Server doctor", doing: "Asking the server doctor" },
  connections: { name: "Connections", doing: "Checking every outside connection" },
  backup: { name: "Backups", doing: "Reading the last backup" },
  security: { name: "Security", doing: "Going through the security checks" },
  suites: { name: "Test suites", doing: "Reading the last test run" },
};

export function cutNeed(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  return [...one].length <= mostNeedChars ? one : `${[...one].slice(0, mostNeedChars - 1).join("").trimEnd()}…`;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function doctorResult(report: DoctorReport): DiagnosticResult {
  const counted = report.checks.filter((check) => check.state !== "off");
  const fine = counted.filter((check) => check.state === "ok").length;
  const looking = counted.filter((check) => check.state === "problem" || check.state === "warn").sort((a, b) => Number(b.state === "problem") - Number(a.state === "problem"));
  const needs = looking.map((check) => cutNeed(`${check.name}: ${check.detail}`));
  return { state: report.state, detail: `${fine} of ${plural(counted.length, "check")} fine`, needs };
}

export function connectionsResult(view: ConnectionsView | null): DiagnosticResult {
  if (view === null) return { state: "off", detail: "Switched off (CONNECTIONS)", needs: [] };
  const { counts } = view;
  if (counts.on === 0) return { state: "ok", detail: "None switched on", needs: [] };
  if (counts.ok === 0 && counts.failing === 0 && counts.needsLook === 0) return { state: "warn", detail: `None of ${counts.on} asked since the API started`, needs: ["Connections: none has been used since the API started, so there's nothing to check yet"] };
  const failing = view.connections.filter((row) => row.state === "failing");
  const looking = view.connections.filter((row) => row.state !== "failing" && row.state !== "off" && row.needsLook);
  const needs = [...failing.map((row) => cutNeed(`${row.name} isn't working`)), ...looking.map((row) => cutNeed(`${row.name} needs a look: a limit nearly used or a key near expiry`))];
  const state = failing.length > 0 ? "problem" : looking.length > 0 ? "warn" : "ok";
  const waiting = counts.waiting > 0 ? `, ${counts.waiting} not asked yet` : "";
  return { state, detail: `${counts.ok} of ${counts.on} working${waiting}`, needs };
}

export function backupResult(backup: BackupState, now: Date, expectedDays?: number): DiagnosticResult {
  const last = backup.lastRun;
  if (last === null) return expectedDays === undefined ? { state: "off", detail: "BACKUP_EXPECTED is off, and no backup has run yet", needs: [] } : { state: "warn", detail: "No backup has run yet", needs: ["The backups: none has run yet, and they're expected"] };
  if (last.problem !== null) return { state: "problem", detail: "The last backup failed", needs: [cutNeed(`The last backup failed: ${last.problem}`)] };
  const at = Date.parse(last.time);
  if (!Number.isFinite(at)) return { state: "warn", detail: "Couldn't read the last backup's time", needs: ["The backups: the last one's time couldn't be read"] };
  const days = Math.floor((now.getTime() - at) / dayMs);
  const when = `${formatLondonTime(last.time)}${days >= 1 ? `, ${plural(days, "day")} ago` : ""}`;
  if (expectedDays !== undefined) {
    const missing = backupMissing(backup, expectedDays, now);
    if (missing !== null) return { state: "warn", detail: `Last backup ${when}`, needs: [missing.lastGood === null ? "No backup has worked yet, and they're expected" : `No good backup for more than ${plural(expectedDays, "day")}`] };
    return { state: "ok", detail: `Last backup ${when}`, needs: [] };
  }
  if (days >= backupStaleDays) return { state: "warn", detail: `Last backup ${when}`, needs: [`The last backup was ${plural(days, "day")} ago`] };
  return { state: "ok", detail: `Last backup ${when}`, needs: [] };
}

export function securityResult(page: SecurityPage): DiagnosticResult {
  const looking = page.cards.filter((card) => card.look);
  const fine = page.cards.length - looking.length;
  const tries = page.wrong > 0 ? `, ${plural(page.wrong, "wrong token")} since the API started` : "";
  return { state: looking.length > 0 ? "warn" : "ok", detail: `${fine} of ${page.cards.length} areas fine${tries}`, needs: looking.map((card) => cutNeed(`Security: ${card.title} needs a look`)) };
}

export type SuitesSeen = { chores: boolean; latest: ChoreResult | null; tests: Tests; nightly: NightlyView | null };

export function suitesResult(seen: SuitesSeen, now: Date): DiagnosticResult {
  if (!seen.chores) return { state: "off", detail: "Chores are off (CHORES), so the suites can't run from here", needs: [] };
  const running = seen.latest !== null && (seen.latest.state === "waiting" || seen.latest.state === "running");
  if (running) return { state: "warn", detail: "Running now, so there's no result yet", needs: ["The test suites are running now: ask again when they finish"] };
  const nightly = seen.nightly;
  const night = nightly === null || nightly.state === "none" || !nightly.fresh ? "" : nightly.state === "passed" ? ". Last night: passed" : nightly.state === "failed" ? ". Last night: failed" : nightly.state === "missed" ? ". Last night: didn't run" : ". Last night: still going";
  if ("none" in seen.tests) {
    if (nightly !== null && nightly.fresh && nightly.state === "failed") return { state: "problem", detail: `No run's counts to read${night}`, needs: [cutNeed(`Last night's tests failed${nightly.failed.length > 0 ? `: ${suiteNames(nightly.failed)}` : ""}`)] };
    return { state: "warn", detail: `No test run yet${night}`, needs: ["The test suites haven't been run yet"] };
  }
  const tests = seen.tests;
  const total = tests.suites.reduce((sum, suite) => sum + suite.tests, 0);
  const passed = tests.suites.reduce((sum, suite) => sum + suite.pass, 0);
  const failing = tests.suites.filter((suite) => suite.fail > 0);
  const counts = tests.suites.length === 0 ? "" : `${passed} of ${plural(total, "test")} passed, `;
  const when = formatLondonTime(tests.at);
  const ageDays = Math.floor((now.getTime() - Date.parse(tests.at)) / dayMs);
  const age = ageDays >= 1 ? ` (${plural(ageDays, "day")} ago)` : "";
  if (!tests.ok || failing.length > 0) {
    const what = failing.length > 0 ? `${suiteNames(failing.map((suite) => suite.id))} failed` : tests.timedOut ? "The suites ran out of time" : "The suites didn't pass";
    return { state: "problem", detail: `${counts}last run ${when}${age}${night}`, needs: [cutNeed(`${what} in the last run`)] };
  }
  if (nightly !== null && nightly.fresh && nightly.state === "missed") return { state: "warn", detail: `${counts}last run ${when}${age}${night}`, needs: ["Last night's tests didn't run"] };
  if (ageDays >= suitesOldDays) return { state: "warn", detail: `${counts}last run ${when}${age}${night}`, needs: [`The suites last ran ${plural(ageDays, "day")} ago`] };
  return { state: "ok", detail: `${counts}last run ${when}${age}${night}`, needs: [] };
}
