import { constants } from "node:fs";
import { open } from "node:fs/promises";
import type { Updates, UpdatesRead } from "./types.js";

export type UpdatesFacts = Record<string, number | string>;
export type UpdatesOptions = { path?: string; now?: () => number; log?: (facts: UpdatesFacts) => void };

export const defaultUpdatesPath = "/var/lib/home-hub/updates.json";
export const keptMs = 30_000;
export const staleAfterMs = 3 * 60 * 60_000;
export const aheadAllowedMs = 5 * 60_000;
export const mostFileBytes = 4096;
export const mostCount = 100_000;

const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export const updatesWhys = {
  notFile: "The update count isn't a plain file",
  tooBig: "The update count file is too big",
  notJson: "The update count file isn't JSON",
  odd: "The update count file wasn't what the hub expected",
  ahead: "The update count file's time is ahead of the hub's clock",
  unreadable: "The hub couldn't read the update count file",
} as const;

class CountFailed extends Error {}
class NoCount extends Error {}

function failed(why: string): UpdatesRead {
  return { source: { state: "failed", why }, checkedAt: null, total: null, security: null, reboot: null, stale: false };
}

const none: UpdatesRead = { source: { state: "off", why: null }, checkedAt: null, total: null, security: null, reboot: null, stale: false };

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostCount;
}

async function readSmall(path: string): Promise<string> {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new NoCount();
    throw new CountFailed(updatesWhys.unreadable);
  }
  try {
    const facts = await handle.stat();
    if (!facts.isFile()) throw new CountFailed(updatesWhys.notFile);
    if (facts.size > mostFileBytes) throw new CountFailed(updatesWhys.tooBig);
    const buffer = Buffer.alloc(mostFileBytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > mostFileBytes) throw new CountFailed(updatesWhys.tooBig);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } catch (error) {
    if (error instanceof CountFailed) throw error;
    throw new CountFailed(updatesWhys.unreadable);
  } finally {
    await handle.close().catch(() => undefined);
  }
}

export function readCount(text: string, at: number): UpdatesRead {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return failed(updatesWhys.notJson);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return failed(updatesWhys.odd);
  const { checkedAt, total, security, reboot } = body as Record<string, unknown>;
  if (typeof checkedAt !== "string" || !isoPattern.test(checkedAt)) return failed(updatesWhys.odd);
  const checked = Date.parse(checkedAt);
  if (!Number.isFinite(checked)) return failed(updatesWhys.odd);
  if (!isCount(total) || !isCount(security) || security > total || typeof reboot !== "boolean") return failed(updatesWhys.odd);
  if (checked - at > aheadAllowedMs) return failed(updatesWhys.ahead);
  return { source: { state: "ok", why: null }, checkedAt: new Date(checked).toISOString(), total, security, reboot, stale: at - checked > staleAfterMs };
}

export function createUpdates(options: UpdatesOptions = {}): Updates {
  const path = options.path ?? defaultUpdatesPath;
  const now = options.now ?? Date.now;
  let kept: { at: number; read: Promise<UpdatesRead> } | null = null;

  const fresh = async (): Promise<UpdatesRead> => {
    const started = now();
    let read: UpdatesRead;
    try {
      read = readCount(await readSmall(path), now());
    } catch (error) {
      read = error instanceof NoCount ? none : failed(error instanceof CountFailed ? error.message : updatesWhys.unreadable);
    }
    try {
      const counts: UpdatesFacts = read.source.state === "ok" ? { total: read.total ?? 0, security: read.security ?? 0, reboot: read.reboot ? 1 : 0, stale: read.stale ? 1 : 0 } : {};
      options.log?.({ ...counts, ms: Math.max(0, now() - started), state: read.source.state });
    } catch {
      return read;
    }
    return read;
  };

  return {
    read: () => {
      const at = now();
      if (kept === null || at - kept.at >= keptMs || at < kept.at) kept = { at, read: fresh() };
      return kept.read;
    },
  };
}
