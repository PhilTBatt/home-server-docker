import { nextPage } from "../wand/wand.js";
import { folderIds, guessedHome, homeOf } from "./folders.js";
import { isPageBy, wallFolders, type PageBy } from "./pages.js";
import { homePage, pageOf, titleOfPlace } from "./places.js";

export const moves = ["next", "previous", "up", "close", "nexttab", "previoustab"] as const;
export type Move = (typeof moves)[number];

export const movePhrases: Readonly<Record<Move, string>> = { next: "show-next", previous: "show-back", up: "up-a-level", close: "back", nexttab: "next-tab", previoustab: "previous-tab" };
export const tabMoves: readonly Move[] = ["nexttab", "previoustab"];

export const trackpadOff = { error: "The trackpad is switched off: set WALL_TRACKPAD to on in api/.env" };
export const moveCallers = { error: "The wall's pages are moved from the phone or with the hub's or Jarvis's token, never the wall's own" };
export const moveShape = { error: `Send exactly { move, by }: move is one of ${moves.join(", ")}, and by is words, jarvis or wand` };
export const nothingOpen = { error: "Nothing is open on the wall, so there's nothing to go up from" };
export const atTheTop = { error: "That's the top: the map of every page is already up" };
export const noOtherTab = { error: "There's no other tab here to move to" };
export const nothingBeside = { error: "There's nothing beside this to move to" };
export const besideInFolder = { error: `${nothingBeside.error}: it's the only page in its folder just now` };
export const besideTheMap = { error: `${nothingBeside.error}: every page is on this one` };

export type Level = { open: string | null; folder: string | null };

export function nothingBesideAt(level: Level): { error: string } {
  if (level.open === null) return nothingBeside;
  if (level.open === "pages") return level.folder === null ? besideTheMap : nothingBeside;
  return besideInFolder;
}

export function readMove(body: unknown): { move: Move; by: PageBy } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).length !== 2 || !isPageBy(fields.by)) return null;
  const move = moves.find((one) => one === fields.move);
  return move === undefined ? null : { move, by: fields.by };
}

export function beside<T>(list: readonly T[], now: T | null, way: "next" | "previous"): T | null {
  if (list.length === 0) return null;
  const at = now === null ? -1 : list.indexOf(now);
  if (at === -1) return way === "next" ? list[0] : list[list.length - 1];
  if (list.length === 1) return null;
  return list[(at + (way === "next" ? 1 : -1) + list.length) % list.length];
}

export function folderOrder(folder: string): string[] {
  return (wallFolders.find((one) => one.id === folder)?.sections ?? []).flatMap((section) => section.ids);
}

export function sideTarget(level: Level, way: "next" | "previous", canShow: (id: string) => boolean): string | null {
  if (level.open === null) return nextPage(null, way === "next" ? "next" : "back", canShow);
  if (level.open === "pages") return level.folder === null ? null : beside(folderIds, level.folder, way);
  const home = homeOf(level.open) ?? guessedHome;
  return beside(folderOrder(home.folder).filter((id) => id !== "pages" && (id === level.open || canShow(id))), level.open, way);
}

export function menuTarget(menu: readonly string[], open: string | null, way: "next" | "previous", canShow: (id: string) => boolean): string | null {
  const page = open === null ? homePage : pageOf(open);
  const here = menu.includes(page) ? page : homePage;
  return beside(menu.filter((id) => id === here || id === homePage || canShow(id)), here, way);
}

export function upTarget(level: Level): string | "nothing" | "top" {
  if (level.open === null) return "nothing";
  if (level.open === "pages") return level.folder === null ? "top" : "pages";
  return (homeOf(level.open) ?? guessedHome).folder;
}

export function titleOfTarget(target: string): string {
  return target === homePage ? "Home" : (wallFolders.find((folder) => folder.id === target)?.title ?? titleOfPlace(target));
}
