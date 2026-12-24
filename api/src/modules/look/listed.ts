import type { OpenedRow } from "../opens/opens.js";
import type { LookTone } from "./types.js";

export type ListedPage = { id: string; title: string };
export type ListedGroup = { name: string; tone: LookTone; pages: readonly ListedPage[] };

export const homeTitle = "Home";
export const listedGroups: readonly ListedGroup[] = [
  { name: "Home", tone: "next", pages: [] },
  { name: "Your day", tone: "next", pages: [{ id: "daymap", title: "Your day" }, { id: "calendar", title: "Calendar" }, { id: "weather", title: "Weather" }] },
  { name: "Trains", tone: "civic", pages: [{ id: "train", title: "Your trains" }, { id: "departures", title: "Departures" }] },
  { name: "Server", tone: "jarvis", pages: [{ id: "server", title: "The server" }, { id: "security", title: "Security" }] },
  { name: "Jarvis", tone: "jarvis", pages: [{ id: "how", title: "How Jarvis works" }, { id: "ask", title: "Ask Jarvis" }] },
  { name: "Watch and play", tone: "media", pages: [{ id: "library", title: "Library" }, { id: "games", title: "Games" }, { id: "music", title: "Now playing" }] },
  { name: "Workshop", tone: "watch", pages: [{ id: "bench", title: "The workbench" }, { id: "printer", title: "The printer" }] },
  { name: "Extras", tone: "bad", pages: [{ id: "sky", title: "Night sky" }, { id: "dealwatch", title: "Deals" }] },
  { name: "Settings", tone: "stone", pages: [{ id: "settings", title: "Settings" }] },
];
export const listedPages: readonly ListedPage[] = listedGroups.flatMap((group) => group.pages);
export const comesUpItself = ["Good morning", "Leave now", "Jarvis talking", "Where’s my phone?"] as const;

export type ListedView = { groups: { name: string; tone: LookTone; pages: ListedPage[] }[]; there: number; off: number };

export function listedNow(there: (id: string) => boolean, hidden: (id: string) => boolean): ListedView {
  const groups = listedGroups.map((group) => ({ name: group.name, tone: group.tone, pages: group.pages.length === 0 ? [{ id: "home", title: homeTitle }] : group.pages.filter((page) => there(page.id) && !hidden(page.id)) })).filter((group) => group.pages.length > 0);
  return { groups, there: groups.reduce((sum, group) => sum + group.pages.length, 0), off: listedPages.filter((page) => !there(page.id)).length };
}

export function mostOpened(rows: readonly Pick<OpenedRow, "id" | "last30">[], pageOf: (id: string) => string | null, there: (id: string) => boolean): string | null {
  const sums = new Map<string, number>();
  for (const row of rows) {
    const page = row.id.startsWith("wall:") ? pageOf(row.id.slice(5)) : null;
    if (page !== null && row.last30 > 0 && there(page)) sums.set(page, (sums.get(page) ?? 0) + row.last30);
  }
  const [top] = [...sums].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return top === undefined ? null : (listedPages.find((page) => page.id === top[0])?.title ?? null);
}
