import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { folderMap, type FolderMap, type Home } from "./folders.js";
import type { MapTile, PageMap } from "./page-map.js";
import { cardOnlyPages, isPageId, wallFolders } from "./pages.js";

export type PageFavourites = {
  load(): Promise<void>;
  list(): readonly string[];
  set(id: string, on: boolean): Promise<FavouriteSet>;
};
export type FavouriteSet = "starred" | "already" | "taken off" | "wasn't" | "full";
export type FavouritesNote = (facts: Record<string, string | number | boolean>, line: string) => void;
export type PagesInOrder<T> = { favourites: T[]; folders: { id: string; title: string; pages: T[] }[] };
export type StarredTile = MapTile & { favourite?: true };
export type StarredMap = (Omit<PageMap, "pages"> & { pages: StarredTile[] }) | (Omit<FolderMap, "pages"> & { pages: (StarredTile & { section: string })[]; favourites?: MapTile[] });

export const pageFavouritesFile = "/data/wall-favourites.json";
export const mostPageFavourites = 12;
export const pageFavouritesMostBytes = 2 * 1024;

const idPattern = /^[a-z]{1,20}$/;

export class PageFavouritesBad extends Error {
  constructor() {
    super("the favourite pages' file is bad");
  }
}

export function canBeFavourite(id: unknown): id is string {
  return isPageId(id) && !cardOnlyPages.includes(id);
}

export function readPageFavouritesFile(words: string): string[] | null {
  if (Buffer.byteLength(words) > pageFavouritesMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(words);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).join(",") !== "pages") return null;
  const pages = (value as { pages: unknown }).pages;
  if (!Array.isArray(pages) || pages.length > mostPageFavourites || !pages.every((one): one is string => typeof one === "string" && idPattern.test(one))) return null;
  return new Set(pages).size === pages.length ? pages : null;
}

export function starredFirst<T extends { id: string }>(pages: readonly T[], starred: readonly string[]): T[] {
  return [...starred.flatMap((id) => pages.filter((page) => page.id === id)), ...pages.filter((page) => !starred.includes(page.id))];
}

export function favouritesFirst<T extends { id: string }>(pages: readonly T[], starred: readonly string[], homes: Readonly<Record<string, Home>> = {}): PagesInOrder<T> {
  const tiles = pages.map((page) => ({ id: page.id, title: page.id, say: null, full: true, private: false }));
  const whole = { kind: "pages" as const, pages: tiles, guest: false, hidden: 0 };
  const found = (id: string) => pages.filter((page) => page.id === id).slice(0, 1);
  return {
    favourites: starred.flatMap(found),
    folders: wallFolders.map((folder) => ({ id: folder.id, title: folder.title, pages: folderMap(whole, folder.id, homes).pages.flatMap((tile) => found(tile.id)) })).filter((folder) => folder.pages.length > 0),
  };
}

export function starredMap(map: PageMap, starred: readonly string[], shown: (id: string) => boolean, inFolders?: (map: PageMap) => FolderMap): StarredMap {
  const mine = starred.filter((id) => shown(id) && map.pages.some((page) => page.id === id));
  const marked = <T extends MapTile>(pages: readonly T[]): (T & { favourite?: true })[] => starredFirst(pages, mine).map((page) => (mine.includes(page.id) ? { ...page, favourite: true as const } : page));
  if (inFolders === undefined) return { ...map, pages: marked(map.pages) };
  const folders = inFolders(map);
  const first = starredFirst(map.pages, mine).slice(0, mine.length);
  return { ...folders, pages: marked(folders.pages), ...(folders.open === null && first.length > 0 ? { favourites: first } : {}) };
}

export function createPageFavourites(options: { file?: string; note?: FavouritesNote; save?: (file: string, text: string) => Promise<void>; still?: (id: string) => boolean } = {}): PageFavourites {
  const file = options.file ?? pageFavouritesFile;
  const still = options.still ?? (() => true);
  const save =
    options.save ??
    (async (path: string, words: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, words);
    });
  let kept: string[] | null = null;
  let told = false;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<string[]> => {
    if (kept !== null) return kept;
    let words: string | null = null;
    try {
      words = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return (kept = []);
    }
    const read = words === null ? null : readPageFavouritesFile(words);
    if (read === null) {
      if (!told) options.note?.({ event: "bad file" }, "the favourite pages' file couldn't be read, so no page comes first and none can be starred until it's fixed or removed");
      told = true;
      throw new PageFavouritesBad();
    }
    told = false;
    return (kept = read);
  };
  return {
    load: () => inTurn(async () => void (await loaded())),
    list: () => kept ?? [],
    set: (id, on) =>
      inTurn(async () => {
        const before = await loaded();
        const has = before.includes(id);
        if (has === on) return on ? "already" : "wasn't";
        const live = before.filter(still);
        if (on && live.length >= mostPageFavourites) return "full";
        const next = on ? [...live, id] : live.filter((one) => one !== id);
        await save(file, `${JSON.stringify({ pages: next })}\n`);
        kept = next;
        options.note?.({ event: on ? "starred" : "taken off", page: id, favourites: next.length }, "the favourite pages were saved");
        return on ? "starred" : "taken off";
      }),
  };
}
