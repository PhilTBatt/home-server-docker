import { starredFirst } from "../wall/favourites.js";
import { wallPages } from "../wall/pages.js";
import type { OpenedRow } from "../opens/opens.js";
import { drivePageId } from "./pages/drive.js";
import type { LookTone } from "./types.js";

export type ListedPage = { id: string; title: string };
export type ListedGroup = { name: string; tone: LookTone; pages: readonly ListedPage[] };

export const homeTitle = "Home";
const groupsOf: readonly { name: string; tone: LookTone; ids: readonly string[] }[] = [
  { name: "Home", tone: "next", ids: [] },
  { name: "Your day", tone: "next", ids: ["daymap", "calendar", "weather"] },
  { name: "Trains", tone: "civic", ids: ["train", "departures"] },
  { name: "Server", tone: "jarvis", ids: ["server", "security"] },
  { name: "Jarvis", tone: "jarvis", ids: ["how", "ask"] },
  { name: "Watch and play", tone: "media", ids: ["library", "games", "music"] },
  { name: "Workshop", tone: "watch", ids: ["bench", "printer", drivePageId] },
  { name: "Extras", tone: "bad", ids: ["sky", "dealwatch"] },
  { name: "Settings", tone: "stone", ids: ["settings"] },
];
export const listedGroups: readonly ListedGroup[] = groupsOf.map(({ name, tone, ids }) => ({ name, tone, pages: wallPages.filter((page) => ids.includes(page.id)).map(({ id, title }) => ({ id, title })) }));
export const listedPages: readonly ListedPage[] = listedGroups.flatMap((group) => group.pages);
export const comesUpItself = ["Good morning", "Leave now", "Jarvis talking", "Where’s my phone?"] as const;

export type ListedView = { groups: { name: string; tone: LookTone; pages: (ListedPage & { star?: true })[] }[]; there: number; off: number };

export function listedNow(there: (id: string) => boolean, hidden: (id: string) => boolean, starred: readonly string[] = []): ListedView {
  const usual = listedGroups.map((group) => ({ name: group.name, tone: group.tone, pages: group.pages.length === 0 ? [{ id: "home", title: homeTitle }] : group.pages.filter((page) => there(page.id) && !hidden(page.id)) })).filter((group) => group.pages.length > 0);
  const mine = starredFirst(usual.flatMap((group) => group.pages), starred).filter((page) => starred.includes(page.id));
  const leads = (group: (typeof usual)[number]) => mine.findIndex((page) => group.pages.includes(page));
  const groups = [...usual.filter((group) => leads(group) >= 0).sort((one, other) => leads(one) - leads(other)), ...usual.filter((group) => leads(group) < 0)].map((group) => ({ ...group, pages: starredFirst(group.pages, starred).map((page) => (mine.includes(page) ? { ...page, star: true as const } : page)) }));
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
