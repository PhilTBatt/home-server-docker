import { appName, cityApps } from "../look/apps.js";
import { lowFraction, type Status } from "../system/alerts.js";
import { matchesContainer } from "../wall/container-states.js";
import type { DiskUse, MemoryUse } from "./read.js";

export type Inside = { name: string; mb: number };
export type Part = { id: string; name: string; mb: number; atLeast: boolean; inside: Inside[] };
export type Side = { at: string; totalMB: number; freeMB: number; alertMB: number; parts: Part[] };
export type MeasuredApp = { id: string; name: string; mb: number };

export const topApps = 4;
export const topFolders = 5;
export const restName = "System and the rest";
const mbBytes = 1024 ** 2;

function mbOf(bytes: number | null): number {
  return bytes === null ? 0 : Math.round(bytes / mbBytes);
}

function biggest<T extends { name: string; mb: number }>(list: readonly T[]): T[] {
  return list.filter((one) => one.mb > 0).sort((a, b) => b.mb - a.mb || (a.name < b.name ? -1 : 1));
}

function sumOf(list: readonly { mb: number }[]): number {
  return list.reduce((sum, one) => sum + one.mb, 0);
}

function sideOf(at: string, totalMB: number, freeMB: number, parts: Part[]): Side {
  const rest = Math.max(0, totalMB - freeMB - sumOf(parts));
  return { at, totalMB, freeMB, alertMB: Math.round(totalMB * lowFraction), parts: [...parts, { id: "rest", name: restName, mb: rest, atLeast: false, inside: [] }] };
}

export function measuredApps(use: MemoryUse): MeasuredApp[] {
  const bytes = new Map<string, number>();
  for (const app of use.apps) {
    const id = cityApps.find((node) => matchesContainer(node.id, app.name))?.id ?? app.name;
    bytes.set(id, (bytes.get(id) ?? 0) + app.bytes);
  }
  return biggest([...bytes].map(([id, size]) => ({ id, name: appName(id), mb: mbOf(size) })));
}

export function memorySide(use: MemoryUse, status: Status): Side {
  const apps = measuredApps(use);
  const parts: Part[] = apps.slice(0, topApps).map((app) => ({ ...app, atLeast: false, inside: [] }));
  const others = apps.slice(topApps).map(({ name, mb }) => ({ name, mb }));
  if (others.length > 0) parts.push({ id: "others", name: `${others.length} more`, mb: sumOf(others), atLeast: false, inside: others });
  return sideOf(use.at, status.memoryTotalMB, status.memoryAvailableMB, parts);
}

const mediaFolders: Readonly<Record<string, string>> = { films: "Films", shows: "Shows" };

export function diskSide(use: DiskUse, status: Status): Side {
  const folder = (id: string) => use.folders.filter((one) => one.id === id);
  const part = (id: string, name: string, inside: Inside[], whole: boolean, open = true): Part => ({ id, name, mb: sumOf(inside), atLeast: !whole, inside: open ? biggest(inside) : [] });
  const seen = (...ids: string[]) => !ids.some((id) => use.missed.includes(id));
  const media = [...folder("films"), ...folder("shows")];
  const downloads = folder("downloads");
  const data = use.folders.filter((one) => one.id.startsWith("app-"));
  const kept = biggest([...data.map((one) => ({ name: one.id === "app-hub" ? "The hub" : appName(one.id.slice(4)), mb: mbOf(one.bytes) })), { name: "Docker’s own storage", mb: mbOf(use.volumes) }]);
  const small = kept.slice(topFolders);
  const appData = small.length < 2 ? kept : [...kept.slice(0, topFolders), { name: "The rest", mb: sumOf(small) }];
  const parts = [
    part("builds", "Old builds and images", [{ name: "Build leftovers", mb: mbOf(use.buildLeftovers) }, { name: "Old images", mb: mbOf(use.oldImages) }], seen("buildLeftovers", "oldImages")),
    part("films", "Films and shows", media.map((one) => ({ name: mediaFolders[one.id], mb: mbOf(one.bytes) })), seen("films", "shows") && media.every((one) => one.whole)),
    part("apps", "Apps in use", [{ name: "Images", mb: mbOf(use.images) }], seen("images"), false),
    part("downloads", "Downloads", downloads.map((one) => ({ name: "Downloads", mb: mbOf(one.bytes) })), seen("downloads") && downloads.every((one) => one.whole), false),
    { ...part("data", "App data", appData, seen("volumes") && !use.missed.some((id) => id.startsWith("app-")) && data.every((one) => one.whole)), inside: appData },
  ];
  return sideOf(use.at, status.diskTotalGB * 1024, status.diskAvailableGB * 1024, biggest(parts));
}

export function countedTooMuch(side: Side | null): boolean {
  return side !== null && sumOf(side.parts) > side.totalMB - side.freeMB;
}
