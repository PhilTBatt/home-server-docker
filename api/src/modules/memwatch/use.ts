import type { BeszelRead } from "../beszel/types.js";
import { appLinks } from "../notify/app-links.js";

export const swapWarnPct = 75;
export const mostTop = 8;
export const mostWhy = 80;

export type MemorySwap = { totalMB: number; usedMB: number; pct: number };
export type MemoryUser = { name: string; memoryMB: number; pct: number };
export type MemoryUse = {
  source: { state: "ok" | "failed"; why: string | null };
  memoryPct: number | null;
  swap: MemorySwap | null;
  swapState: "ok" | "high" | "none" | "unknown";
  top: MemoryUser[];
  containers: number;
  containersMB: number;
  seenAt: string | null;
};

function whole(value: number): number {
  return Math.round(value * 10) / 10;
}

export function swapPct(totalMB: number, usedMB: number): number {
  return totalMB <= 0 ? 0 : Math.min(100, whole((usedMB / totalMB) * 100));
}

export function memoryUse(read: BeszelRead | null): MemoryUse {
  if (read === null || read.source.state !== "ok" || read.host === null) {
    const why = read?.source.why ?? null;
    return { source: { state: "failed", why: why === null ? null : why.slice(0, mostWhy) }, memoryPct: null, swap: null, swapState: "unknown", top: [], containers: 0, containersMB: 0, seenAt: null };
  }
  const raw = read.host.swap ?? null;
  const swap = raw === null || raw.totalMB <= 0 ? null : { totalMB: raw.totalMB, usedMB: raw.usedMB, pct: swapPct(raw.totalMB, raw.usedMB) };
  const swapState = raw === null ? "unknown" : swap === null ? "none" : swap.usedMB * 100 > swap.totalMB * swapWarnPct ? "high" : "ok";
  const counted = read.containers.filter((one) => one.memoryMB !== null && Number.isFinite(one.memoryMB) && one.memoryMB >= 0);
  const containersMB = counted.reduce((sum, one) => sum + (one.memoryMB ?? 0), 0);
  const top = [...counted]
    .sort((a, b) => (b.memoryMB ?? 0) - (a.memoryMB ?? 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, mostTop)
    .map((one) => ({ name: one.name, memoryMB: whole(one.memoryMB ?? 0), pct: containersMB <= 0 ? 0 : Math.min(100, whole(((one.memoryMB ?? 0) / containersMB) * 100)) }));
  const memoryPct = read.host.memoryPct === null ? null : whole(read.host.memoryPct);
  return { source: { state: "ok", why: null }, memoryPct, swap, swapState, top, containers: read.containers.length, containersMB: whole(containersMB), seenAt: read.host.seenAt };
}

function gigabytes(mb: number): string {
  return `${(mb / 1024).toFixed(1)} GB`;
}

export function sizeWords(mb: number): string {
  return mb >= 1024 ? gigabytes(mb) : `${Math.round(mb)} MB`;
}

export function swapNotification(use: MemoryUse): { title: string; message: string; tags: string; click: string } | null {
  if (use.swap === null || use.swapState !== "high") return null;
  const biggest = use.top[0];
  const most = biggest === undefined ? "" : ` Using the most memory: ${biggest.name}, ${sizeWords(biggest.memoryMB)}.`;
  return {
    title: `Home Hub: swap is ${Math.round(use.swap.pct)}% full`,
    message: `The server is using ${gigabytes(use.swap.usedMB)} of ${gigabytes(use.swap.totalMB)} of swap, so it's short of memory and may slow down.${most}`,
    tags: "warning",
    click: appLinks.health,
  };
}
