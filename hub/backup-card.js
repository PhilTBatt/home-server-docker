// @ts-check
import { icon } from "./icons.js";
import { londonWhen } from "./london.js";

/**
 * @typedef {{ lastRun: { time: string, problem: string | null } | null, lastSuccess: string | null, expected?: { staleDays: number, missing: boolean } }} BackupState
 * @typedef {{ words: string, ring: "ok" | "problem" | "off" | "unknown", old: boolean, at: string | null, icon: string, tone: string }} BackupLook
 */

export const oldAfterDays = 7;
const dayMs = 24 * 60 * 60 * 1000;
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
const dayName = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
const quiet = { icon: "clock", tone: "muted" };
const wrong = { icon: "warning", tone: "warm" };

/** @type {BackupLook} */
export const backupUnread = { words: "", ring: "unknown", old: false, at: null, ...quiet };

/**
 * @param {BackupState} backup
 * @param {number} now
 * @returns {BackupLook}
 */
export function backupLook(backup, now) {
  const run = backup.lastRun;
  if (run === null) return backup.expected?.missing === true ? { words: "No backup has run yet, and one should have.", ring: "problem", old: true, at: null, ...wrong } : { words: "Never run", ring: "off", old: false, at: null, icon: "clock", tone: "yellow" };
  const at = Date.parse(run.time);
  if (Number.isNaN(at)) return { ...backupUnread, words: "Couldn't read when the last backup ran." };
  const ran = londonWhen(at, now);
  const when = dayKey.format(at) === dayKey.format(now) ? clock.format(at) : dayName.format(at);
  if (run.problem !== null) {
    const lastGood = backup.lastSuccess === null ? "No good backup yet." : `Last good backup: ${londonWhen(Date.parse(backup.lastSuccess), now)}.`;
    return { words: `The last run (${ran}) failed: ${run.problem}. ${lastGood}`, ring: "problem", old: false, at: when, ...wrong };
  }
  const days = Math.floor((now - at) / dayMs);
  if (backup.expected === undefined ? now - at > oldAfterDays * dayMs : backup.expected.missing) return { words: `Last ran ${ran}, ${days} ${days === 1 ? "day" : "days"} ago. That's too old to count on.`, ring: "problem", old: true, at: when, ...wrong };
  return { words: `Last ran ${ran}.`, ring: "ok", old: false, at: when, icon: "tick", tone: "mint" };
}

/**
 * @param {HTMLElement} box
 * @param {BackupLook} look
 */
export function drawBackupIcon(box, look) {
  box.className = `door-icon tone-${look.tone}`;
  box.replaceChildren(icon(look.icon));
}
