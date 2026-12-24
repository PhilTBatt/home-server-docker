import { createHash } from "node:crypto";
import { titleOfTarget } from "../wall/moves.js";
import type { Gadget } from "./gadgets.js";
import type { TvShown } from "./tv-moves.js";

export const screenStates = ["ok", "muted", "guest", "locked"] as const;
export type ScreenState = (typeof screenStates)[number];
export const screenKind = "controller";
export const mostScreenEntries = 80;
export const mostScreenTitle = 20;
export const mostWallTitle = 27;
export const homeSaid = "Home";
export const noList = "0";
export const havePattern = /^[0-9a-f]{1,8}$/;

export type ScreenMenu = [string, string[]][];
export type ScreenView = { state: ScreenState; title: string; up: boolean; at: number; list: string; menu?: ScreenMenu };
export type ScreenParts = { shown: () => Promise<TvShown>; muted: () => boolean; guest: () => boolean; locked: () => boolean };
export type ScreenOf = (gadget: Pick<Gadget, "kind">, have?: unknown) => Promise<{ screen: ScreenView }> | undefined;

export function plainWords(text: string, most: number): string {
  return text.normalize("NFKD").replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, "-").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").trim().slice(0, most).trim();
}

export function screenMenu(groups: TvShown["menu"]["groups"], at: string | null): { menu: ScreenMenu; at: number; list: string } {
  const menu: ScreenMenu = [];
  let room = mostScreenEntries;
  let index = -1;
  for (const group of groups) {
    const titles: string[] = [];
    for (const entry of group.entries.slice(0, room)) {
      if (entry.id === at) index = mostScreenEntries - room + titles.length;
      titles.push(plainWords(entry.title, mostScreenTitle));
    }
    room -= titles.length;
    if (titles.length > 0) menu.push([plainWords(group.name, mostScreenTitle), titles]);
  }
  return { menu, at: index, list: createHash("sha256").update(JSON.stringify(menu)).digest("hex").slice(0, 8) };
}

export async function screenView(parts: ScreenParts, have?: unknown): Promise<ScreenView> {
  if (parts.locked()) return { state: "locked", title: "", up: false, at: -1, list: noList };
  const state: ScreenState = parts.guest() ? "guest" : parts.muted() ? "muted" : "ok";
  const shown = await parts.shown();
  const title = plainWords(shown.open === null ? homeSaid : titleOfTarget(shown.open), mostWallTitle);
  if (!shown.menu.up) return { state, title, up: false, at: -1, list: noList };
  const { menu, at, list } = screenMenu(shown.menu.groups, shown.menu.at);
  return { state, title, up: true, at, list, ...(typeof have === "string" && have !== list ? { menu } : {}) };
}

export function controllerScreen(parts: ScreenParts): ScreenOf {
  return (gadget, have) => (gadget.kind === screenKind ? screenView(parts, have).then((screen) => ({ screen })) : undefined);
}
