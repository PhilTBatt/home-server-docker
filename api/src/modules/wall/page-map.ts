import type { WallPage } from "./pages.js";

export type MapTile = { id: string; title: string; say: string | null; full: boolean; private: boolean };
export type PageMap = { kind: "pages"; pages: MapTile[]; guest: boolean; hidden: number };

export function pageMap(pages: readonly WallPage[], full: readonly string[], privatePages: readonly string[], guest: boolean): PageMap {
  const shown = pages.filter((page) => !(guest && privatePages.includes(page.id)));
  return {
    kind: "pages",
    pages: shown.map((page) => ({ id: page.id, title: page.title, say: page.say[0] ?? null, full: full.includes(page.id), private: privatePages.includes(page.id) })),
    guest,
    hidden: pages.length - shown.length,
  };
}
