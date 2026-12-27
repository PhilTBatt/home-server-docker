import type { WallDoes } from "../wall/routes.js";
import type { RunDone, Runner } from "./moves.js";
import type { RefusedView } from "./refused-words.js";
import { doneOf, wallBy, wallNotUp } from "./wall-moves.js";

export const menuPage = "pages";
export const homeEntry = "home";
export const mostMenuEntries = 200;
export const menuEmpty = "Nothing is in the menu just now";
export const pickedSaid = "Picked what's highlighted";
export const moreSaid = "Tell me more, where the page up has that button";
export const moreOldLook = "Tell me more is the new wall look's button. In the old look, say what am I looking at";
export const menuClosed = "Menu closed";
export const screenOld = "The wall's page on that screen is from before this: open it again, or restart the TV's browser";

export type MenuEntry = { id: string; title: string };
export type MenuGroup = { name: string; entries: MenuEntry[] };
export type MenuWay = "up" | "down" | "left" | "right";
export type PadView = { at: string | null; pick: number; more: number } & RefusedView;
export type TvShown = { open: string | null; tab: string | null; folder: string | null; menu: { up: boolean; at: string | null; groups: MenuGroup[] } };
export type TvParts = { wall: () => WallDoes | undefined; list: () => Promise<MenuGroup[]>; stir: () => void; newLook: () => boolean; guest: () => boolean; looking?: Runner; refused?: () => RefusedView; drawn?: () => Promise<{ at: string | null; groups: MenuGroup[] } | null> };
export type Tv = { runner: Runner; up(): boolean; view(): PadView; shown(): Promise<TvShown>; looking(ask: Runner): void };

const idPattern = /^[a-z]{1,20}$/;
const ways: Readonly<Record<string, MenuWay>> = { "menu-up": "up", "menu-down": "down", "menu-left": "left", "menu-right": "right" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function entryOf(id: unknown, title: unknown): MenuEntry[] {
  return typeof id === "string" && idPattern.test(id) && typeof title === "string" && title !== "" ? [{ id, title: title.slice(0, 60) }] : [];
}

export function menuList(map: unknown): MenuGroup[] {
  if (!isObject(map)) return [];
  const groups: MenuGroup[] = [];
  if (Array.isArray(map.groups)) {
    for (const group of map.groups) if (isObject(group) && typeof group.name === "string" && Array.isArray(group.pages)) groups.push({ name: group.name, entries: group.pages.flatMap((page) => (isObject(page) ? entryOf(page.id, page.title) : [])) });
  } else if (Array.isArray(map.folders) && map.open === null) {
    if (Array.isArray(map.favourites)) groups.push({ name: "Favourites", entries: map.favourites.flatMap((page) => (isObject(page) ? entryOf(page.id, page.title) : [])) });
    groups.push({ name: "Folders", entries: map.folders.flatMap((folder) => (isObject(folder) && typeof folder.count === "number" && folder.count > 0 ? entryOf(folder.id, folder.title) : [])) });
  } else if (Array.isArray(map.pages)) {
    const pages = map.pages.filter(isObject);
    const open = Array.isArray(map.folders) ? map.folders.filter(isObject).find((folder) => folder.id === map.open) : undefined;
    const sections = open !== undefined && Array.isArray(open.sections) ? open.sections.flatMap((section) => (isObject(section) && typeof section.name === "string" ? [section.name] : [])) : [];
    for (const name of sections) groups.push({ name, entries: pages.filter((page) => page.section === name).flatMap((page) => entryOf(page.id, page.title)) });
    const loose = pages.filter((page) => typeof page.section !== "string" || !sections.includes(page.section));
    if (loose.length > 0) groups.push({ name: "Pages", entries: loose.flatMap((page) => entryOf(page.id, page.title)) });
  }
  let room = mostMenuEntries;
  const kept: MenuGroup[] = [];
  for (const group of groups) {
    const entries = group.entries.slice(0, room);
    room -= entries.length;
    if (entries.length > 0) kept.push({ name: group.name, entries });
  }
  return kept;
}

export function menuStep(groups: readonly MenuGroup[], at: string | null, way: MenuWay): MenuEntry | null {
  const flat = groups.flatMap((group) => group.entries);
  if (flat.length === 0) return null;
  const index = at === null ? -1 : flat.findIndex((entry) => entry.id === at);
  if (index === -1) return flat[0];
  const side = way === "left" || way === "right";
  if (!side || groups.length < 2) return flat[(index + (way === "down" || way === "right" ? 1 : -1) + flat.length) % flat.length];
  const g = groups.findIndex((group) => group.entries.some((entry) => entry.id === at));
  const row = groups[g].entries.findIndex((entry) => entry.id === at);
  const beside = groups[(g + (way === "right" ? 1 : -1) + groups.length) % groups.length];
  return beside.entries[Math.min(row, beside.entries.length - 1)];
}

export function createTv(parts: TvParts): Tv {
  let at: string | null = null;
  let pick = 0;
  let more = 0;
  let looking = parts.looking;
  let since: number | null = null;
  const up = () => {
    const now = parts.wall()?.at();
    const there = now?.open === menuPage;
    if (!there || (now.since ?? null) !== since) at = null;
    return there;
  };
  const point = (to: string | null) => {
    since = parts.wall()?.at().since ?? null;
    if (to === at) return;
    at = to;
    parts.stir();
  };
  const first = async (): Promise<MenuEntry | null> => {
    const entry = menuStep(await parts.list(), null, "down");
    point(entry?.id ?? null);
    return entry;
  };
  const opened = async (does: WallDoes, name: string): Promise<RunDone> => {
    const done = doneOf(name, await does.open({ page: menuPage, by: wallBy }), parts.guest());
    if (!done.ok) return done;
    const entry = await first();
    return { ok: true, said: entry === null ? name : `${name}: ${entry.title}` };
  };

  const runner: Runner = async (ask) => {
    const does = parts.wall();
    if (does === undefined) return { ok: false, why: "switched off", said: wallNotUp };
    const id = ask.move.id;
    const guest = parts.guest();
    up();
    if (id === "menu") {
      if (!up()) return opened(does, "The menu");
      return doneOf(menuClosed, await does.move("close", wallBy), guest);
    }
    if (id === "menu-close") {
      if (!up()) return doneOf("Back", await does.move("close", wallBy), guest);
      const folder = does.at().folder;
      if (folder === null) return doneOf(menuClosed, await does.move("close", wallBy), guest);
      const back = doneOf("Up a level", await does.move("up", wallBy), guest);
      if (back.ok) point(folder);
      return back;
    }
    if (id === "all-of-it" || id === "what-buttons-do") return { ok: false, why: "nothing there", said: screenOld };
    if (id in ways) {
      if (!up() && (ways[id] === "left" || ways[id] === "right")) return doneOf(ways[id] === "right" ? "Next page" : "Previous page", await does.move(ways[id] === "right" ? "next" : "previous", wallBy), guest);
      if (!up()) return opened(does, "The menu");
      const groups = await parts.list();
      const next = menuStep(groups, at, ways[id]);
      if (next === null) return { ok: false, why: "nothing there", said: menuEmpty };
      point(next.id);
      return { ok: true, said: next.title };
    }
    if (id === "pick") {
      if (!up()) {
        pick++;
        parts.stir();
        return { ok: true, said: pickedSaid };
      }
      const groups = await parts.list();
      const entry = groups.flatMap((group) => group.entries).find((one) => one.id === at);
      if (entry === undefined) {
        const start = await first();
        return start === null ? { ok: false, why: "nothing there", said: menuEmpty } : { ok: true, said: start.title };
      }
      const done = doneOf(`Opened ${entry.title}`, entry.id === homeEntry ? await does.home(wallBy) : await does.open({ page: entry.id, by: wallBy }), guest);
      if (!done.ok) return done;
      if (up()) await first();
      return { ok: true, said: `Opened ${entry.title}` };
    }
    if (id === "tell-me-more") {
      if (parts.newLook() && (looking === undefined || does.at().more !== false)) {
        more++;
        parts.stir();
        return { ok: true, said: moreSaid };
      }
      return looking === undefined ? { ok: false, why: "nothing there", said: moreOldLook } : looking(ask);
    }
    return { ok: false, why: "nothing there", said: `${ask.move.name} isn't here yet` };
  };

  return {
    runner,
    up,
    view: () => ({ at: up() ? at : null, pick, more, ...parts.refused?.() }),
    async shown() {
      const { open, tab, folder } = parts.wall()?.at() ?? { open: null, tab: null, folder: null };
      const drawn = (await parts.drawn?.()) ?? null;
      if (drawn !== null) return { open, tab, folder, menu: { up: true, at: drawn.at, groups: drawn.groups } };
      const menuUp = up();
      return { open, tab, folder, menu: { up: menuUp, at, groups: menuUp ? await parts.list() : [] } };
    },
    looking: (ask) => void (looking = ask),
  };
}
