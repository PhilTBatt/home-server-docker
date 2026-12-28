import { hiddenNow, isPrivateTab, openOnlyPages, resolvePage, tabNamed, tabsOf, wallPages, type PagePlace } from "./pages.js";
import { retiredPages, wallTabs } from "./tabs.js";

export type PageParts = Partial<Record<string, () => Promise<unknown>>>;
export type OpenPlace = { id: string; tab?: string; what?: string };
export type PlaceHidden = { page(id: string): boolean; tab(page: string, tab: string): boolean };

export const homePage = "home";

export function placeOf(id: string, tab?: string): PagePlace {
  const whole = resolvePage(id) ?? { page: id, tab: null };
  const named = tab === undefined ? null : resolvePage(tab);
  return named !== null && named.page === whole.page ? named : whole;
}

export function pageOf(name: string): string {
  return resolvePage(name)?.page ?? name;
}

export function nameOf(open: OpenPlace): string {
  return open.what ?? open.tab ?? open.id;
}

export function isUp(open: OpenPlace | null, name: string): boolean {
  if (open === null) return false;
  const place = placeOf(name);
  if (open.id !== place.page) return false;
  if (wallPages.some((page) => page.id === name)) return true;
  return (place.tab === null || open.tab === place.tab) && (place.what === undefined || open.what === place.what);
}

export function barTabOf(tab: string): string {
  return tabNamed(tab)?.of ?? tab;
}

function partThere(id: string, parts: PageParts | undefined): boolean {
  return !openOnlyPages.includes(id) || parts?.[id] !== undefined;
}

export function oldPagesOf(name: string): readonly string[] {
  if (retiredPages.some((one) => one.id === name) || tabNamed(name) === undefined) return [name];
  return tabNamed(name)?.was ?? [];
}

export function readsHidden(name: string, hidden: (id: string) => boolean): boolean {
  return hidden(name) || oldPagesOf(name).some(hidden);
}

export function tabThere(name: string, parts: PageParts | undefined): boolean {
  const tab = tabNamed(name);
  if (tab === undefined) return partThere(name, parts);
  const from = tab.was ?? tabsOf(tab.page)[0]?.was ?? [];
  return from.length === 0 || from.some((id) => partThere(id, parts));
}

export function nameThere(name: string, parts: PageParts | undefined): boolean {
  const place = resolvePage(name);
  if (place === null) return false;
  if (place.what !== undefined) return partThere(place.what, parts);
  if (place.page !== name) return place.tab === null || tabThere(place.tab, parts);
  const tabs = tabsOf(name);
  return tabs.length === 0 ? partThere(name, parts) : tabs.some((tab) => tabThere(tab.id, parts));
}

export function fullPages(parts: PageParts): string[] {
  const read = (id: string) => parts[id] !== undefined;
  return wallPages.filter((page) => read(page.id) || wallTabs.some((tab) => tab.page === page.id && tab.was?.some(read) === true)).map((page) => page.id);
}

export function openingTab(place: PagePlace, asked: string, parts: PageParts | undefined, hidden: PlaceHidden, picksItself = false): string | undefined {
  const usable = (tab: string) => tabThere(tab, parts) && !hidden.tab(place.page, tab);
  if (asked !== place.page) return place.what ?? place.tab ?? undefined;
  const tabs = tabsOf(place.page);
  const first = place.tab ?? tabs[0]?.id;
  if (first === undefined || usable(first) || (picksItself && place.tab === null)) return place.tab ?? undefined;
  return tabs.find((tab) => usable(tab.id))?.id ?? place.tab ?? undefined;
}

export function nothingLeft(page: string, parts: PageParts | undefined, hidden: PlaceHidden): boolean {
  const tabs = tabsOf(page);
  return tabs.some((tab) => hidden.tab(page, tab.id)) && !tabs.some((tab) => tabThere(tab.id, parts) && !hidden.tab(page, tab.id));
}

export function placeHidden(privatePages: readonly string[], mode: string | null, also: (id: string) => boolean = () => false): PlaceHidden & { name(id: string): boolean; open(open: OpenPlace): boolean } {
  const named = hiddenNow(privatePages, mode);
  const page = (id: string) => named(id) || also(id);
  const tab = (of: string, id: string) => page(of) || (mode === "guest" && isPrivateTab(privatePages, of, id));
  return {
    page,
    tab,
    name(id) {
      const place = resolvePage(id);
      return page(id) || (place !== null && (page(place.page) || (id !== place.page && place.tab !== null && tab(place.page, place.tab))));
    },
    open: (open) => page(open.id) || (open.tab !== undefined && tab(open.id, open.tab)) || (open.what !== undefined && page(open.what)),
  };
}

export function titleOfPlace(name: string): string {
  const page = wallPages.find((one) => one.id === name);
  if (page !== undefined) return page.title;
  const old = retiredPages.find((one) => one.id === name);
  return old?.title ?? tabNamed(name)?.title ?? (old?.tab === undefined ? name : (tabNamed(old.tab)?.title ?? name));
}

export function titleOfTab(tab: string): string {
  return tabNamed(tab)?.title ?? tab;
}

export type ListedTab = { id: string; title: string; say: readonly string[]; private: boolean; of?: string; bare?: readonly string[] };

export function listedTabs(page: string, parts: PageParts | undefined, isShut: (page: string, tab: string, name: string) => boolean): ListedTab[] {
  const own = wallTabs.filter((tab) => tab.page === page && tabThere(tab.id, parts)).map((tab) => ({ id: tab.id, title: tab.title, say: tab.say, private: isShut(page, tab.id, tab.id), ...(tab.of === undefined ? {} : { of: tab.of }), ...(tab.bare === undefined ? {} : { bare: tab.bare }) }));
  const things = retiredPages
    .filter((one) => one.page === page && one.say !== undefined && partThere(one.id, parts))
    .map((one) => ({ id: one.id, title: one.title ?? one.id, say: one.say ?? [], private: isShut(page, one.tab ?? page, one.id), of: one.tab ?? page }));
  return [...own, ...things];
}
