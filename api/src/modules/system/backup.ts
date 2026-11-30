import { readFile } from "node:fs/promises";
import { join } from "node:path";

const backupDir = "/var/lib/home-hub";

export type BackupRun = {
  time: string;
  problem: string | null;
};

export type BackupState = {
  lastRun: BackupRun | null;
  lastSuccess: string | null;
};

export function parseLastRun(text: string): BackupRun | null {
  const line = text.trim();
  if (line === "") return null;
  const space = line.indexOf(" ");
  if (space === -1) return { time: line, problem: "no result recorded" };
  const result = line.slice(space + 1);
  return { time: line.slice(0, space), problem: result === "ok" ? null : result };
}

async function readIfThere(path: string): Promise<string> {
  return readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
}

export async function readBackupState(dir = backupDir): Promise<BackupState> {
  const lastRun = parseLastRun(await readIfThere(join(dir, "backup-last-run")));
  const lastSuccess = (await readIfThere(join(dir, "backup-last-success"))).trim();
  return { lastRun, lastSuccess: lastSuccess === "" ? null : lastSuccess };
}

export const defaultBackupStaleDays = 2;
export const mostBackupStaleDays = 30;
const dayMs = 24 * 60 * 60 * 1000;
export const backupGraceMs = 6 * 60 * 60 * 1000;

export type BackupView = BackupState & { expected?: { staleDays: number; missing: boolean } };

export function readStaleDays(text: string): number | null {
  if (text === "") return defaultBackupStaleDays;
  if (!/^[1-9]\d?$/.test(text)) return null;
  const days = Number(text);
  return days <= mostBackupStaleDays ? days : null;
}

export function lastGoodTime(state: BackupState): string | null {
  if (state.lastRun !== null && state.lastRun.problem === null) return state.lastRun.time;
  return state.lastSuccess;
}

export function backupMissing(state: BackupState, staleDays: number, now: Date): { lastGood: string | null } | null {
  const good = lastGoodTime(state);
  if (good === null) return { lastGood: null };
  return now.getTime() - Date.parse(good) <= staleDays * dayMs + backupGraceMs ? null : { lastGood: good };
}

export function backupView(state: BackupState, staleDays: number | undefined, now: Date): BackupView {
  if (staleDays === undefined) return state;
  return { ...state, expected: { staleDays, missing: backupMissing(state, staleDays, now) !== null } };
}
