import { createHash } from "node:crypto";
import { sectionTitles } from "../controls/order.js";
import { titleOfTarget } from "../wall/moves.js";
import type { Gadget } from "./gadgets.js";
import type { TvShown } from "./tv-moves.js";

export const screenStates = ["ok", "muted", "guest", "locked"] as const;
export type ScreenState = (typeof screenStates)[number];
export const screenKind = "controller";
export const mostScreenEntries = 80;
export const mostScreenTitle = 19;
export const mostWallTitle = 27;
export const homeSaid = "Home";
export const wallMenuSaid = "Menu";
export const drivePage = "drive";
export const noList = "0";
export const havePattern = /^[0-9a-f]{1,8}$/;

export type ScreenMenu = [string, string[]][];
export type ScreenView = { state: ScreenState; title: string; up: boolean; at: number; list: string; menu?: ScreenMenu; late?: true; drive?: string };
export type ScreenParts = { shown: () => Promise<TvShown>; muted: () => boolean; guest: () => boolean; locked: () => boolean };
export type ScreenOf = (gadget: Pick<Gadget, "kind">, have?: unknown) => Promise<{ screen: ScreenView }> | undefined;

export function plainWords(text: string, most: number): string {
  return text.normalize("NFKD").replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, "-").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").trim().slice(0, most).trim();
}

export function wholeWords(text: string, most: number): string {
  const plain = plainWords(text, 200);
  if (plain.length <= most) return plain;
  const short = plain.replace(/ \([^)]*\)$/, "");
  if (short.length <= most) return short;
  const cut = short.slice(0, most + 1);
  return (cut.includes(" ") ? cut.slice(0, cut.lastIndexOf(" ")) : short.slice(0, most)).trim();
}

export function onTheWall(groups: TvShown["menu"]["groups"], at: string | null): { groups: TvShown["menu"]["groups"]; at: string | null; own: boolean } {
  const own = groups.length > 0 && groups.every((group) => group.entries.every((entry) => entry.id.includes("-")));
  if (!own) return { groups, at, own };
  const inside = groups.find((group) => group.name !== sectionTitles.favourites && group.entries.some((entry) => entry.id === at));
  if (inside !== undefined) return { groups: [inside], at, own };
  const rows: TvShown["menu"]["groups"] = [];
  for (const group of groups) {
    if (group.name === sectionTitles.favourites) {
      rows.push(group);
      continue;
    }
    if (rows.at(-1)?.name !== wallMenuSaid) rows.push({ name: wallMenuSaid, entries: [] });
    rows.at(-1)?.entries.push({ id: Object.entries(sectionTitles).find(([, title]) => title === group.name)?.[0] ?? group.name, title: group.name });
  }
  return { groups: rows, at, own };
}

export function screenMenu(groups: TvShown["menu"]["groups"], at: string | null): { menu: ScreenMenu; at: number; list: string } {
  const menu: ScreenMenu = [];
  let room = mostScreenEntries;
  let index = -1;
  for (const group of groups) {
    const titles: string[] = [];
    for (const entry of group.entries.slice(0, room)) {
      if (entry.id === at) index = mostScreenEntries - room + titles.length;
      titles.push(wholeWords(entry.title, mostScreenTitle));
    }
    room -= titles.length;
    if (titles.length > 0) menu.push([wholeWords(group.name, mostScreenTitle), titles]);
  }
  return { menu, at: index, list: createHash("sha256").update(JSON.stringify(menu)).digest("hex").slice(0, 8) };
}

export async function screenView(parts: ScreenParts, have?: unknown): Promise<ScreenView> {
  if (parts.locked()) return { state: "locked", title: "", up: false, at: -1, list: noList };
  const state: ScreenState = parts.guest() ? "guest" : parts.muted() ? "muted" : "ok";
  const shown = await parts.shown();
  const title = plainWords(shown.open === null ? homeSaid : titleOfTarget(shown.open), mostWallTitle);
  const drive = shown.open === drivePage ? { drive: wholeWords(titleOfTarget(drivePage), mostScreenTitle) } : {};
  if (!shown.menu.up) return { state, title, up: false, at: -1, list: noList, ...drive };
  const drawn = onTheWall(shown.menu.groups, shown.menu.at);
  const { menu, at, list } = screenMenu(drawn.groups, drawn.at);
  return { state, title, up: true, at, list, ...(typeof have === "string" && have !== list ? { menu } : {}), ...(drawn.own ? { late: true as const } : {}), ...drive };
}

export function controllerScreen(parts: ScreenParts): ScreenOf {
  return (gadget, have) => (gadget.kind === screenKind ? screenView(parts, have).then((screen) => ({ screen })) : undefined);
}
