import { isObject } from "../network/ask.js";
import { gibibyte, mebibyte, mostSwapBytes } from "./swap.js";
import { dateOf } from "./read.js";
import type { MemoryHistory } from "./types.js";

export const historyKeptMs = 10 * 60_000;
export const longType = "120m";
export const shortType = "20m";
export const longMs = 120 * 60_000;
export const shortMs = 20 * 60_000;
export const leastLong = 6;
export const mostRecords = 100;

export const unverifiedShapes: readonly { what: string; why: string }[] = [
  { what: "record types", why: "read from Beszel 0.21.2's own source: 20-minute records are kept a day and 120-minute ones a week; no live list of them has been seen by the hub's tests" },
  { what: "stats.mem", why: "read from Beszel 0.21.2's own source as [total, used, buffers and cache, ZFS] in bytes; an older record has only mu, used gigabytes, which is read when mem isn't there" },
  { what: "created", why: "a record is taken to cover the time up to when it was made, since that's when Beszel's job averages the shorter ones" },
];

export type MemoryRecord = { at: number; usedMB: number };

export function usedMBOf(stats: unknown): number | null {
  if (!isObject(stats)) return null;
  if (stats.mem !== undefined) {
    if (!Array.isArray(stats.mem) || stats.mem.length !== 4) return null;
    const [total, used] = stats.mem as unknown[];
    if (typeof total !== "number" || typeof used !== "number" || !Number.isFinite(total) || !Number.isFinite(used) || used <= 0 || total < used || total > mostSwapBytes) return null;
    return Math.round(used / mebibyte);
  }
  return typeof stats.mu === "number" && Number.isFinite(stats.mu) && stats.mu > 0 && stats.mu * gibibyte <= mostSwapBytes ? Math.round((stats.mu * gibibyte) / mebibyte) : null;
}

export function memoryRecords(body: unknown): MemoryRecord[] | null {
  if (!isObject(body) || !Array.isArray(body.items)) return null;
  return body.items.slice(0, mostRecords).flatMap((item: unknown): MemoryRecord[] => {
    if (!isObject(item)) return [];
    const created = dateOf(item.created);
    const usedMB = usedMBOf(item.stats);
    return created === null || usedMB === null ? [] : [{ at: Date.parse(created), usedMB }];
  });
}

export function memoryHistory(long: readonly MemoryRecord[], short: readonly MemoryRecord[], yesterday: number, midnight: number, now: number): MemoryHistory {
  const before = long.filter((one) => one.at - longMs / 2 >= yesterday && one.at - longMs / 2 < midnight);
  const today = short.filter((one) => one.at - shortMs / 2 >= midnight && one.at <= now);
  const top = today.reduce<MemoryRecord | null>((most, one) => (most === null || one.usedMB > most.usedMB || (one.usedMB === most.usedMB && one.at < most.at) ? one : most), null);
  return {
    yesterdayMB: before.length < leastLong ? null : Math.round(before.reduce((sum, one) => sum + one.usedMB, 0) / before.length),
    busiest: top === null ? null : { usedMB: top.usedMB, at: new Date(top.at - shortMs / 2).toISOString() },
  };
}
