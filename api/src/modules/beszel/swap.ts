import { isObject } from "../network/ask.js";
import type { Swap } from "./types.js";

export const swapStaleMs = 3 * 60_000;
export const mebibyte = 1024 * 1024;
export const gibibyte = 1024 * mebibyte;
export const mostSwapBytes = 2 ** 50;

function createdAt(value: unknown): number | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const at = Date.parse(value.replace(" ", "T"));
  return Number.isNaN(at) || at <= 0 ? null : at;
}

function bytesOf(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= mostSwapBytes ? value : null;
}

function gigabytesOf(value: unknown): number | null {
  if (value === undefined) return 0;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value * gibibyte <= mostSwapBytes ? value * gibibyte : null;
}

function swapFrom(total: number, used: number): Swap | null {
  if (used > total) return null;
  return { totalMB: Math.round(total / mebibyte), usedMB: Math.round(used / mebibyte) };
}

export function swapOf(stats: unknown, at: number): Swap | null {
  if (!isObject(stats) || !isObject(stats.stats)) return null;
  const created = createdAt(stats.created);
  if (created === null || at - created > swapStaleMs || created - at > swapStaleMs) return null;
  const inner = stats.stats;
  if (inner.swap !== undefined) {
    if (!Array.isArray(inner.swap) || inner.swap.length !== 2) return null;
    const total = bytesOf(inner.swap[0]);
    const used = bytesOf(inner.swap[1]);
    return total === null || used === null ? null : swapFrom(total, used);
  }
  const total = gigabytesOf(inner.s);
  const used = gigabytesOf(inner.su);
  return total === null || used === null ? null : swapFrom(total, used);
}
