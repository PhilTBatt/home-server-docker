import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { drillProblems } from "../drill/read.js";
import type { DrillRead } from "../drill/types.js";
import { formatLondonTime, londonTime } from "../notify/daily.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { backupMissing, type BackupState } from "./backup.js";

export const backupSentFile = "/data/backup-watch/sent.json";
export const backupCheckMs = 15 * 60_000;
export const unreadableChecks = 4;
export const backupTimerCommand = "systemctl list-timers home-hub-backup.timer";
const datePattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export type DrillAlert = { at: string; message: string; failed?: boolean };
export type BackupSeen = BackupState | "unreadable" | null;
export type BackupSent = { day: string | null; drill: string | null };
export type BackupWatchLog = (facts: Record<string, number | string>, line: string) => void;
export type BackupWatch = { check(backup: BackupSeen, drill: DrillAlert | null, at: Date): Promise<"sent" | "already sent" | "fine"> };

export function drillAlertOf(read: DrillRead | null, now = new Date()): DrillAlert | null {
  const problem = drillProblems(read)[0];
  return problem === undefined || read === null ? null : { at: read.checkedAt ?? `${londonTime(now).day}T00:00:00Z`, message: problem.message, failed: problem.code === "backup-drill-failed" };
}

export function readSent(text: string): BackupSent | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { day, drill, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  if (day !== undefined && (typeof day !== "string" || !datePattern.test(day))) return null;
  if (drill !== undefined && (typeof drill !== "string" || !isoPattern.test(drill))) return null;
  return { day: day ?? null, drill: drill ?? null };
}

export function backupNotification(backup: BackupSeen, drill: string | null, staleDays: number, at: Date, drillFailed = true): Notification | null {
  const missing = backup === null || backup === "unreadable" ? null : backupMissing(backup, staleDays, at);
  const lines: string[] = [];
  if (backup === "unreadable") lines.push("The hub can't read how the last backup went, so it can't tell whether backups are working.");
  if (missing !== null) {
    const days = `${staleDays} day${staleDays === 1 ? "" : "s"}`;
    lines.push(missing.lastGood === null ? "No backup has worked yet, and backups are expected." : `The last good backup was ${formatLondonTime(missing.lastGood)}, more than ${days} ago.`);
    lines.push(`${backupTimerCommand} says when the nightly backup last ran and runs next.`);
  }
  if (drill !== null) lines.push(drill);
  if (lines.length === 0) return null;
  const drillTitle = drillFailed ? "the restore drill failed" : "the restore drill needs a look";
  const backupTitle = missing !== null ? "backups are missing" : backup === "unreadable" ? "backups can't be checked" : null;
  const title = `Home Hub: ${backupTitle === null ? drillTitle : drill === null ? backupTitle : `${backupTitle}, and ${drillTitle}`}`;
  return { title, message: lines.join("\n"), tags: "floppy_disk", click: appLinks.health };
}

export function createBackupWatch(options: { staleDays: number; send: (notification: Notification) => Promise<void>; file?: string; log?: BackupWatchLog; save?: (file: string, text: string) => Promise<void> }): BackupWatch {
  const file = options.file ?? backupSentFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let sent: BackupSent | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<BackupSent> => {
    if (sent !== undefined) return sent;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") options.log?.({ event: "unreadable" }, "the backup watch's sent file couldn't be read, so a backup alert may go to the phone again");
    }
    const read = text === null ? null : readSent(text);
    if (text !== null && read === null) options.log?.({ event: "bad file" }, "the backup watch's sent file wasn't the right shape, so a backup alert may go to the phone again");
    sent = read ?? { day: null, drill: null };
    return sent;
  };
  return {
    check(backup, drill, at) {
      const work = async (): Promise<"sent" | "already sent" | "fine"> => {
        const missing = backup === "unreadable" || (backup !== null && backupMissing(backup, options.staleDays, at) !== null);
        if (!missing && drill === null) return "fine";
        const today = londonTime(at).day;
        const before = await loaded();
        const backupDue = missing && before.day !== today;
        const drillDue = drill !== null && before.drill !== drill.at;
        const notification = backupNotification(backupDue ? backup : null, drillDue ? drill.message : null, options.staleDays, at, drill?.failed !== false);
        if (notification === null) return "already sent";
        await options.send(notification);
        sent = { day: backupDue ? today : before.day, drill: drillDue ? drill.at : before.drill };
        options.log?.({ event: "sent", missing: backupDue ? 1 : 0, drill: drillDue ? 1 : 0 }, "a backup alert went to the phone");
        try {
          await save(file, `${JSON.stringify({ ...(sent.day === null ? {} : { day: sent.day }), ...(sent.drill === null ? {} : { drill: sent.drill }) })}\n`);
        } catch {
          options.log?.({ event: "not saved" }, "the backup watch's sent file couldn't be saved, so a backup alert may go to the phone again after a restart");
        }
        return "sent";
      };
      const next = queue.then(work, work);
      queue = next.catch(() => undefined);
      return next;
    },
  };
}

export function startBackupWatch(options: { watch: BackupWatch; read: () => Promise<BackupState>; drill: () => Promise<DrillAlert | null>; log: BackupWatchLog; every?: number }): () => void {
  let unread = 0;
  const run = () => {
    const backupNow = options.read().then(
      (read): BackupSeen => {
        unread = 0;
        return read;
      },
      (): BackupSeen => {
        unread += 1;
        if (unread === 1) options.log({ event: "backup unread" }, "the backup's status couldn't be read, so the hub can't tell whether backups are working");
        return unread >= unreadableChecks ? "unreadable" : null;
      },
    );
    Promise.all([backupNow, options.drill().catch(() => null)])
      .then(([backup, drill]) => options.watch.check(backup, drill, new Date()))
      .catch(() => options.log({ event: "not sent" }, "a backup alert couldn't be sent to the phone and will be tried again"));
  };
  run();
  const timer = setInterval(run, options.every ?? backupCheckMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
