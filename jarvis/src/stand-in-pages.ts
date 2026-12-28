import type { WallPageWords } from "./code-words.js";
import { standInPages } from "./stand-in-house.js";
import { hubSource } from "./stand-in-source.js";

type Named = { id: string; title: string; say: string[]; listed?: boolean };
type Tabs = { listedTabs(page: string, parts: unknown, isShut: () => boolean): unknown[] };

export async function hubsPages(): Promise<WallPageWords[]> {
  const { wallPages } = await hubSource<{ wallPages: Named[] }>("modules/wall/pages.ts");
  const { listedTabs } = await hubSource<Tabs>("modules/wall/places.ts");
  const { folderPages } = await hubSource<{ folderPages(): Named[] }>("modules/wall/folders.ts");
  const everything = new Proxy({}, { get: () => async () => null });
  const pages = [
    ...wallPages.map((page) => ({ id: page.id, title: page.title, say: page.say, private: false, listed: page.listed !== false, tabs: listedTabs(page.id, everything, () => false) })),
    { id: "phone", title: "Where's my phone?", say: ["show me the phone"], private: false, listed: false, tabs: [] },
    ...folderPages().map((page) => ({ id: page.id, title: page.title, say: page.say, private: false, listed: false })),
  ];
  return standInPages(JSON.parse(JSON.stringify(pages)) as unknown[]);
}
