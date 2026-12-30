import { starredFirst } from "../wall/favourites.js";
import { wallPages } from "../wall/pages.js";
import type { OpenedRow } from "../opens/opens.js";
import { drivePageId } from "./pages/drive.js";
import type { LookTone } from "./types.js";

export type ListedPage = { id: string; title: string };
export type ListedGroup = { id: PlaceId; name: string; tone: LookTone; pages: readonly ListedPage[] };

export const homeTitle = "Home";
export const placeIds = ["home", "day", "travel", "house", "play", "workshop", "server", "jarvis", "settings"] as const;
export type PlaceId = (typeof placeIds)[number];
export const placesOf: readonly { id: PlaceId; name: string; tone: LookTone; ids: readonly string[] }[] = [
  { id: "home", name: "Home", tone: "soft", ids: [] },
  { id: "day", name: "Your day", tone: "next", ids: ["daymap", "calendar", "weather", "sky"] },
  { id: "travel", name: "Travel", tone: "watch", ids: ["train", "departures"] },
  { id: "house", name: "House", tone: "field", ids: ["myroom", "inbox", "dealwatch"] },
  { id: "play", name: "Watch and play", tone: "pink", ids: ["music", "library", "games", "maze"] },
  { id: "workshop", name: "Workshop", tone: "media", ids: ["printer", "bench", "robots", drivePageId] },
  { id: "server", name: "Server", tone: "civic", ids: ["server", "security"] },
  { id: "jarvis", name: "Jarvis", tone: "jarvis", ids: ["ask", "how"] },
  { id: "settings", name: "Settings", tone: "stone", ids: ["settings"] },
];
export const listedGroups: readonly ListedGroup[] = placesOf.map(({ id, name, tone, ids }) => ({ id, name, tone, pages: wallPages.filter((page) => ids.includes(page.id)).map(({ id: page, title }) => ({ id: page, title })) }));
export const listedPages: readonly ListedPage[] = listedGroups.flatMap((group) => group.pages);
export const alongside: Readonly<Record<string, string>> = { overnight: "sky" };
export const placeIdOf = (page: string): PlaceId | null => (page === "home" ? "home" : (placesOf.find((place) => place.ids.includes(alongside[page] ?? page))?.id ?? null));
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
