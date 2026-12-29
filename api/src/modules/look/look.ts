import { failedBody, pageOf, within } from "./parts.js";
import type { LookAsk, LookHome, LookPage, LookReader } from "./types.js";

export const lookMs = 8_000;
export const homeIds = ["home"] as const;

export type LookHides = { page: (id: string) => boolean; tab: (page: string, tab: string) => boolean; homeTab: (id: string) => boolean; note: (what: string) => boolean };
export type LookPages = Partial<Record<string, LookReader>>;
export type HomeReader = (ask: LookAsk) => Promise<LookHome>;

export const hidesNothing: LookHides = { page: () => false, tab: () => false, homeTab: () => false, note: () => false };

export function trimmed(page: LookPage, hides: LookHides): LookPage {
  const tabs = page.tabs.filter((tab) => !hides.tab(page.id, tab.id) && (tab.of === undefined || !hides.tab(page.id, tab.of)));
  return { ...page, tabs, opens: tabs.some((tab) => tab.id === page.opens) ? page.opens : (tabs[0]?.id ?? page.opens) };
}

export type Look = {
  has(id: string): boolean;
  read(id: string, ask: LookAsk, hides: LookHides): Promise<LookPage | null>;
  home(ask: LookAsk, hides: LookHides): Promise<LookHome | null>;
  tabsThere(id: string): string[] | undefined;
  opensAt(id: string): string | undefined;
};

export function createLook(pages: LookPages, home: HomeReader | undefined, warn: (facts: object, line: string) => void = () => undefined, heard: (page: LookPage, ask: LookAsk) => void = () => undefined): Look {
  const there = new Map<string, string[]>();
  const opens = new Map<string, string>();
  return {
    has: (id) => pages[id] !== undefined,
    async read(id, ask, hides) {
      const reader = pages[id];
      if (reader === undefined || hides.page(id)) return null;
      let slow = true;
      const read = reader(ask).then((page) => page, (error: unknown) => {
        slow = false;
        warn({ look: { page: id, why: error instanceof Error ? error.name : "no reason given" } }, "a page of the new look couldn't be put together");
        return null;
      });
      const page = await within(read, lookMs);
      if (page === null) {
        if (slow) warn({ look: { page: id, why: "too slow" } }, "a page of the new look took too long");
        return pageOf({ id, title: "Home Hub", under: "", now: ask.now, guest: ask.guest, tabs: [{ id, name: "Home Hub", body: failedBody("the hub") }] });
      }
      const shown = trimmed(page, hides);
      heard(shown, ask);
      if (!ask.guest) {
        there.set(id, shown.tabs.filter((tab) => tab.of === undefined).map((tab) => tab.id));
        opens.set(id, shown.opens);
      }
      return shown.tabs.length === 0 ? null : shown;
    },
    async home(ask, hides) {
      if (home === undefined) return null;
      const read = await home(ask);
      const page = { ...read.home, tabs: read.home.tabs.filter((tab) => !hides.homeTab(tab.id)) };
      if (!ask.guest) there.set("home", page.tabs.map((tab) => tab.id));
      const opensHome = page.tabs.some((tab) => tab.id === page.opens) ? page.opens : (page.tabs[0]?.id ?? page.opens);
      if (!ask.guest) opens.set("home", opensHome);
      return {
        ...read,
        home: { ...page, opens: opensHome },
        notes: read.notes.filter((note) => !hides.note(note.tab ?? "")),
        morning: ask.guest ? null : read.morning,
        leave: ask.guest ? null : read.leave,
      };
    },
    tabsThere: (id) => there.get(id),
    opensAt: (id) => opens.get(id),
  };
}
