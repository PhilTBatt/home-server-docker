import { createHash } from "node:crypto";
import { sectionTitles } from "../controls/order.js";
import { titleOfTarget } from "../wall/moves.js";
import type { Controls, Lit } from "../controls/steps.js";
import { whyOf } from "../spotify/now-playing.js";
import type { Playing } from "../spotify/client.js";
import type { Activity, JarvisView } from "../wall/jarvis.js";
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

export const followPart = "follow";
export const followParts: readonly string[] = [followPart, "page"];
export const mostFollowTitle = 40;
export const mostFollowUnder = 60;
export const mostFollowUsed = 999;
export const musicWaitMs = 150;
export const followSaid = { locked: "Locked down", guest: "Guest mode", menu: "Menu", music: "Spotify", asking: "Asking", musicOff: "Switched off on the hub", quiet: "Nothing playing", paused: "Paused", away: "Jarvis is off", muted: "Muted" } as const;
export const doingSaid: Readonly<Record<Activity, string>> = { waiting: "Waiting", heard: "Heard you", listening: "Listening", thinking: "Thinking", looking: "Looking it up", speaking: "Speaking", done: "Done", needs: "Needs you" };
export const restingDoes: readonly Activity[] = ["waiting", "done"];

export type FollowShown = { title: string; under: string; used: number | null };
export type FollowPicks = Readonly<Record<string, boolean>>;
export type Doing = Pick<JarvisView, "running" | "activity" | "muted" | "using">;
export type FollowParts = Omit<ScreenParts, "muted"> & { lit: () => string | null; usedMs: () => number | null; music?: () => Promise<Pick<FollowShown, "title" | "under">>; jarvis?: () => Doing };
export type FollowOf = (gadget: Pick<Gadget, "id" | "kind">, picks: FollowPicks) => Promise<FollowShown>;
export type FollowWiring = Omit<ScreenParts, "muted"> & Pick<FollowParts, "jarvis"> & { playing?: () => Promise<Pick<Playing, "playing" | "item">>; controls: Pick<Controls, "lit" | "usedAt">; pressedAt: () => number | null; wallNow?: () => number; now?: () => Date };

export function followUnder(shown: TvShown, lit: string | null, title: string): string {
  if (shown.menu.up) {
    const drawn = onTheWall(shown.menu.groups, shown.menu.at);
    const entry = drawn.groups.flatMap((group) => group.entries).find((one) => one.id === drawn.at);
    return entry === undefined ? followSaid.menu : wholeWords(`${followSaid.menu}: ${entry.title}`, mostFollowUnder);
  }
  const words = lit === null ? "" : wholeWords(lit, mostFollowUnder);
  return words === title ? "" : words;
}

export async function playingWords(read?: FollowWiring["playing"]): Promise<Pick<FollowShown, "title" | "under">> {
  if (read === undefined) return { title: followSaid.music, under: followSaid.musicOff };
  try {
    const { playing, item } = await read();
    if (item === null) return { title: followSaid.quiet, under: "" };
    const by = plainWords(item.by.join(", "), 200);
    return { title: wholeWords(item.name, mostFollowTitle) || followSaid.music, under: wholeWords(playing ? by : [followSaid.paused, by].filter((one) => one !== "").join(": "), mostFollowUnder) };
  } catch (error) {
    return { title: followSaid.music, under: wholeWords(whyOf(error), mostFollowUnder) };
  }
}

export function doingWords(doing: Doing): Pick<FollowShown, "title" | "under"> {
  if (!doing.running) return { title: followSaid.away, under: "" };
  const looking = doing.using?.filter((one) => one.state === "looking").at(-1)?.name;
  return { title: doingSaid[doing.activity], under: wholeWords(doing.muted === true ? followSaid.muted : (looking ?? ""), mostFollowUnder) };
}

export async function followView(parts: FollowParts, picks: FollowPicks = {}): Promise<FollowShown> {
  if (parts.locked()) return { title: followSaid.locked, under: "", used: null };
  const ms = parts.usedMs();
  const used = ms === null ? null : Math.min(mostFollowUsed, Math.max(0, Math.floor(ms / 1000)));
  const shown = await parts.shown();
  const title = wholeWords(shown.open === null ? homeSaid : titleOfTarget(shown.open), mostFollowTitle);
  if (parts.guest()) return { title, under: followSaid.guest, used };
  const doing = picks.jarvis === true ? parts.jarvis?.() : undefined;
  if (doing !== undefined && (picks.playing !== true || (doing.running && !restingDoes.includes(doing.activity)))) return { ...doingWords(doing), used };
  if (picks.playing === true) return { ...(await (parts.music ?? playingWords)()), used };
  return { title, under: followUnder(shown, parts.lit(), title), used };
}

export function litWords(lit: Lit | null): string | null {
  return lit === null ? null : "page" in lit ? titleOfTarget(lit.page) : lit.words;
}

export function musicSoon(read: FollowWiring["playing"], waitMs = musicWaitMs): () => Promise<Pick<FollowShown, "title" | "under">> {
  let last: Pick<FollowShown, "title" | "under"> = { title: followSaid.music, under: followSaid.asking };
  let asking: Promise<Pick<FollowShown, "title" | "under">> | null = null;
  return async () => {
    asking ??= playingWords(read).then((words) => {
      asking = null;
      return (last = words);
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((resolve) => void (timer = setTimeout(resolve, waitMs)));
    const soon = await Promise.race([asking, late]);
    clearTimeout(timer);
    return soon ?? last;
  };
}

export function followScreen(wiring: FollowWiring): FollowOf {
  const music = musicSoon(wiring.playing);
  const wallNow = wiring.wallNow ?? (() => Date.now());
  const now = wiring.now ?? (() => new Date());
  const usedMs = (): number | null => {
    const at = wallNow();
    const onWall = wiring.controls.usedAt(at);
    const pressed = wiring.pressedAt();
    const all = [...(onWall === null ? [] : [at - onWall]), ...(pressed === null ? [] : [now().getTime() - pressed])];
    return all.length === 0 ? null : Math.min(...all);
  };
  return (_gadget, picks) => followView({ shown: wiring.shown, guest: wiring.guest, locked: wiring.locked, lit: () => litWords(wiring.controls.lit(wallNow())), usedMs, music, jarvis: wiring.jarvis }, picks);
}
