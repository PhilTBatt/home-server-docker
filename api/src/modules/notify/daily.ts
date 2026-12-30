import { readFile, rename, writeFile } from "node:fs/promises";
import { londonWall } from "../../london.js";
import { switchedOff, type Features } from "../../config.js";
import type { Problem, Status } from "../system/alerts.js";
import { backupMissing, type BackupState } from "../system/backup.js";
import { appLinks } from "./app-links.js";
import { sendOrHold, type Notification } from "./notifier.js";

const londonHours = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});
const londonMoments = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function londonTime(now: Date): { day: string; hour: number } {
  const wall = londonWall(now.getTime());
  if (wall !== null) return { day: wall.toISOString().slice(0, 10), hour: wall.getUTCHours() };
  const parts = londonHours.formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

export function formatLondonTime(iso: string): string {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) return iso;
  const parts = londonMoments.formatToParts(time);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")} ${part("month")} at ${part("hour")}:${part("minute")}`;
}

function backupLine(backup: BackupState | null, staleDays?: number, now = new Date()): string {
  if (backup === null) return "Backups: couldn't read the backup status.";
  if (backup.lastRun === null) return staleDays === undefined ? "Backups: never run, off on purpose (BACKUP_EXPECTED is off)." : "Backups: never run, though they're expected.";
  const ran = formatLondonTime(backup.lastRun.time);
  if (backup.lastRun.problem === null) return staleDays !== undefined && backupMissing(backup, staleDays, now) !== null ? `Backups: last ran ${ran}, more than ${staleDays} day${staleDays === 1 ? "" : "s"} ago.` : `Backups: last ran ${ran}.`;
  const lastGood = backup.lastSuccess === null ? "No good backup yet." : `Last good backup: ${formatLondonTime(backup.lastSuccess)}.`;
  return `Backups: the last run (${ran}) failed: ${backup.lastRun.problem}. ${lastGood}`;
}

export type DealCount = {
  on: number;
  off: number;
};

function dealsLine(deals: DealCount): string {
  if (deals.on === 0) return deals.off === 0 ? "Deals: no searches yet." : `Deals: no searches switched on (${deals.off} off).`;
  const watching = `Deals: watching ${deals.on} search${deals.on === 1 ? "" : "es"}`;
  return deals.off === 0 ? `${watching}.` : `${watching}, ${deals.off} switched off.`;
}

function brainLine(waiting: number | null): string {
  if (waiting === null) return "Brain: couldn't read the inbox.";
  if (waiting === 0) return "Brain: no notes waiting.";
  return `Brain: ${waiting} note${waiting === 1 ? "" : "s"} waiting.`;
}

export const unreadExpiryLine = "Expiring: couldn't read the list.";

export function summaryFor(status: Status, problems: Problem[], features: Features, waiting: number | null, backup: BackupState | null, deals?: DealCount, expiring?: string | null, backupStaleDays?: number, now = new Date()): Notification {
  const memoryFree = (status.memoryAvailableMB / 1024).toFixed(1);
  const memoryTotal = (status.memoryTotalMB / 1024).toFixed(1);
  const off = switchedOff(features);
  const lines = [
    `Up ${formatUptime(status.uptimeSeconds)}.`,
    `Memory: ${memoryFree} of ${memoryTotal} GB available.`,
    `Disk: ${status.diskAvailableGB} of ${status.diskTotalGB} GB free.`,
    problems.length === 0 ? "No problems." : `Problems:\n${problems.map((p) => p.message).join("\n")}`,
  ];
  if (features.memoryInbox) lines.push(brainLine(waiting));
  lines.push(backupLine(backup, backupStaleDays, now));
  if (deals !== undefined) lines.push(dealsLine(deals));
  if (expiring !== undefined && expiring !== null) lines.push(expiring);
  if (off.length > 0) lines.push(`Switched off: ${off.join(", ")}.`);
  return { title: "Home Hub: daily summary", message: lines.join("\n"), tags: "memo", click: appLinks.health };
}

export type DayStore = { load(): Promise<string | null>; save(day: string): Promise<void> };

export function createDayStore(path: string): DayStore {
  return {
    async load() {
      const value: unknown = await readFile(path, "utf8").then(JSON.parse).catch(() => null);
      const day = typeof value === "object" && value !== null ? (value as Record<string, unknown>).day : null;
      return typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day) ? day : null;
    },
    async save(day) {
      const temporary = `${path}.tmp`;
      await writeFile(temporary, JSON.stringify({ day }), { mode: 0o600 });
      await rename(temporary, path);
    },
  };
}

export function createDailySummary(
  topic: string,
  getStatus: () => Promise<Status>,
  getProblems: () => Promise<Problem[]>,
  hour: number,
  features: Features,
  getWaiting: () => Promise<number>,
  getBackup: () => Promise<BackupState>,
  getDeals?: () => DealCount,
  getExpiring?: (now: Date) => Promise<string | null>,
  backupStaleDays?: number,
  kept: { store?: DayStore; warn?: (message: string) => void } = {},
) {
  let lastSentDay: string | null = null;
  return async function sendIfDue(now: Date): Promise<boolean> {
    const time = londonTime(now);
    if (time.hour !== hour) {
      return false;
    }
    lastSentDay ??= (await kept.store?.load()) ?? "";
    if (time.day === lastSentDay) {
      return false;
    }
    const status = await getStatus();
    const problems = await getProblems();
    const waiting = features.memoryInbox ? await getWaiting().catch(() => null) : null;
    const backup = await getBackup().catch(() => null);
    const expiring = getExpiring === undefined ? undefined : await getExpiring(now).catch(() => unreadExpiryLine);
    const went = await sendOrHold(topic, { ...summaryFor(status, problems, features, waiting, backup, getDeals?.(), expiring, backupStaleDays, now), unbatched: true });
    lastSentDay = time.day;
    if (went === "sent") await kept.store?.save(time.day).catch(() => kept.warn?.("the daily summary's day couldn't be saved, so a restart this hour may send it again"));
    return true;
  };
}