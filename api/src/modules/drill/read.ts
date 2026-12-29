import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { drillSteps, type Drill, type DrillProblem, type DrillRead, type DrillStep } from "./types.js";

export type DrillFacts = Record<string, number | string>;
export type DrillOptions = { path?: string; now?: () => number; log?: (facts: DrillFacts) => void };

export const defaultDrillPath = "/var/lib/home-hub/backup-drill.json";
export const keptMs = 60_000;
export const staleAfterMs = 35 * 24 * 60 * 60_000;
export const aheadAllowedMs = 5 * 60_000;
export const mostFileBytes = 4096;
export const mostBytes = 1024 ** 4;

const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export const drillWhys = {
  notYet: "The restore drill hasn't run yet: see home-hub-backup-drill.timer",
  notFile: "The restore drill's result isn't a plain file",
  tooBig: "The restore drill's result file is too big",
  notJson: "The restore drill's result file isn't JSON",
  odd: "The restore drill's result file wasn't what the hub expected",
  ahead: "The restore drill's result is timed ahead of the hub's clock",
  unreadable: "The hub couldn't read the restore drill's result file",
} as const;

export const stepWords: Record<DrillStep, string> = {
  started: "it stopped before finishing",
  settings: "the backup's settings were missing",
  repository: "the backup repository wouldn't open",
  list: "the latest backup couldn't be listed",
  pick: "no unchanged file was found to try",
  restore: "restic couldn't restore the file",
  compare: "the restored copy didn't match the original",
};

class DrillFailed extends Error {}

function failed(why: string): DrillRead {
  return { source: { state: "failed", why }, checkedAt: null, result: null, bytes: null, step: null, stale: false };
}

function isStep(value: unknown): value is DrillStep {
  return typeof value === "string" && (drillSteps as readonly string[]).includes(value);
}

function isBytes(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostBytes;
}

async function readSmall(path: string): Promise<string> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new DrillFailed(drillWhys.notYet);
    throw new DrillFailed(drillWhys.unreadable);
  }
  try {
    const facts = await handle.stat();
    if (!facts.isFile()) throw new DrillFailed(drillWhys.notFile);
    if (facts.size > mostFileBytes) throw new DrillFailed(drillWhys.tooBig);
    const buffer = Buffer.alloc(mostFileBytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > mostFileBytes) throw new DrillFailed(drillWhys.tooBig);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } catch (error) {
    if (error instanceof DrillFailed) throw error;
    throw new DrillFailed(drillWhys.unreadable);
  } finally {
    await handle.close().catch(() => undefined);
  }
}

export function readResult(text: string, at: number): DrillRead {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return failed(drillWhys.notJson);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return failed(drillWhys.odd);
  const { checkedAt, result, bytes, step } = body as Record<string, unknown>;
  if (typeof checkedAt !== "string" || !isoPattern.test(checkedAt)) return failed(drillWhys.odd);
  const checked = Date.parse(checkedAt);
  if (!Number.isFinite(checked)) return failed(drillWhys.odd);
  if (result === "pass") {
    if (!isBytes(bytes) || bytes < 1 || step !== null) return failed(drillWhys.odd);
  } else if (result === "fail") {
    if (!(bytes === null || isBytes(bytes)) || !isStep(step)) return failed(drillWhys.odd);
  } else {
    return failed(drillWhys.odd);
  }
  if (checked - at > aheadAllowedMs) return failed(drillWhys.ahead);
  return { source: { state: "ok", why: null }, checkedAt: new Date(checked).toISOString(), result, bytes, step, stale: at - checked > staleAfterMs };
}

export function drillProblems(read: DrillRead | null): DrillProblem[] {
  if (read === null || read.source.state === "off" || read.source.why === drillWhys.notYet) return [];
  if (read.source.state === "failed") return [{ code: "backup-drill-unread", message: `${read.source.why ?? drillWhys.unreadable}, so nothing says whether a backup can be put back.` }];
  if (read.result === "fail" && read.step !== null) return [{ code: "backup-drill-failed", message: `The last backup restore drill failed: ${stepWords[read.step]}.` }];
  return read.stale ? [{ code: "backup-drill-stale", message: `The backup restore drill last ran more than ${Math.round(staleAfterMs / 86_400_000)} days ago, so newer backups haven't been tested.` }] : [];
}

export function createDrill(options: DrillOptions = {}): Drill {
  const path = options.path ?? defaultDrillPath;
  const now = options.now ?? Date.now;
  let kept: { at: number; read: Promise<DrillRead> } | null = null;
  let last: DrillRead | null = null;

  const fresh = async (): Promise<DrillRead> => {
    const started = now();
    let read: DrillRead;
    try {
      read = readResult(await readSmall(path), now());
    } catch (error) {
      read = failed(error instanceof DrillFailed ? error.message : drillWhys.unreadable);
    }
    last = read;
    try {
      const counts: DrillFacts = read.source.state === "ok" ? { pass: read.result === "pass" ? 1 : 0, bytes: read.bytes ?? 0, stale: read.stale ? 1 : 0 } : {};
      options.log?.({ ...counts, ms: Math.max(0, now() - started), state: read.source.state });
    } catch {
      return read;
    }
    return read;
  };

  const read = () => {
    const at = now();
    if (kept === null || at - kept.at >= keptMs || at < kept.at) kept = { at, read: fresh() };
    return kept.read;
  };

  return {
    read,
    problems: () => {
      read().catch(() => undefined);
      return drillProblems(last);
    },
  };
}
