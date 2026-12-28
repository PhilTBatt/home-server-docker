import { isPin } from "../nunchuk/sets.js";
import type { Gadget, GadgetKind } from "./gadgets.js";
import { isTagButton } from "./tags.js";

export const moveGroups = ["wall", "tv", "house", "jarvis"] as const;
export type MoveGroup = (typeof moveGroups)[number];
export const moveSuits = ["press", "hold", "dial"] as const;
export type Suits = (typeof moveSuits)[number];
export const moveTakes = ["page", "scene", "minutes", "percent", "playlist", "set"] as const;
export type Takes = (typeof moveTakes)[number];
export type MoveEntry = { id: string; name: string; suits: readonly Suits[]; takes?: Takes; group: MoveGroup; again?: number; holdAfter?: number; notFor?: readonly (GadgetKind | "tag")[] };
export type MoveRef = { move: string; with?: string | number };

export const pageAgainMs = 600;
export const menuAgainMs = 150;
export const holdAfterMs = 400;
export const talkAfterMs = 250;

export const runsNothing: readonly GadgetKind[] = ["test"];
const listed: readonly MoveEntry[] = [
  { id: "next-page", name: "Next page", suits: ["press"], group: "wall", again: pageAgainMs },
  { id: "previous-page", name: "Previous page", suits: ["press"], group: "wall", again: pageAgainMs },
  { id: "next-tab", name: "Next tab, or next page where there are no tabs", suits: ["press"], group: "wall", again: pageAgainMs },
  { id: "previous-tab", name: "Previous tab, or previous page where there are no tabs", suits: ["press"], group: "wall", again: pageAgainMs },
  { id: "up", name: "Up a level", suits: ["press", "hold"], group: "wall" },
  { id: "close", name: "Back", suits: ["press", "hold"], group: "wall" },
  { id: "home", name: "Home", suits: ["press", "hold"], group: "wall" },
  { id: "open-page", name: "Open a page", suits: ["press", "hold"], takes: "page", group: "wall" },
  { id: "menu", name: "The menu", suits: ["press", "hold"], group: "tv" },
  { id: "pick", name: "Choose what's highlighted", suits: ["press"], group: "tv" },
  { id: "tell-me-more", name: "Tell me more", suits: ["press", "hold"], group: "tv" },
  { id: "all-of-it", name: "Everything you can do with it", suits: ["press", "hold"], group: "tv" },
  { id: "what-buttons-do", name: "What every button does here", suits: ["press", "hold"], group: "tv" },
  { id: "menu-up", name: "Move the highlight up", suits: ["press"], group: "tv", again: menuAgainMs },
  { id: "menu-down", name: "Move the highlight down", suits: ["press"], group: "tv", again: menuAgainMs },
  { id: "menu-left", name: "Move the highlight left", suits: ["press"], group: "tv", again: menuAgainMs },
  { id: "menu-right", name: "Move the highlight right", suits: ["press"], group: "tv", again: menuAgainMs },
  { id: "menu-close", name: "Close the menu", suits: ["press"], group: "tv" },
  { id: "scene", name: "Set a room scene", suits: ["press", "hold"], takes: "scene", group: "house" },
  { id: "lights-on", name: "Lights on", suits: ["press", "hold"], group: "house" },
  { id: "lights-off", name: "Lights off", suits: ["press", "hold"], group: "house" },
  { id: "lights-switch", name: "Lights on or off", suits: ["press", "hold"], group: "house" },
  { id: "lights-dim", name: "Dim the lights to", suits: ["press", "hold", "dial"], takes: "percent", group: "house" },
  { id: "music-play-pause", name: "Play or pause", suits: ["press", "hold"], group: "house" },
  { id: "music-next", name: "Next song", suits: ["press"], group: "house" },
  { id: "music-previous", name: "Previous song", suits: ["press"], group: "house" },
  { id: "music-volume", name: "Music volume to", suits: ["press", "hold", "dial"], takes: "percent", group: "house" },
  { id: "music-playlist", name: "Play a playlist", suits: ["press", "hold"], takes: "playlist", group: "house" },
  { id: "timer", name: "Start a timer", suits: ["press", "hold"], takes: "minutes", group: "house" },
  { id: "nunchuk-set", name: "What the Nunchuk works", suits: ["press"], takes: "set", group: "house" },
  { id: "talk", name: "Hold to talk", suits: ["press", "hold"], group: "jarvis", holdAfter: talkAfterMs },
  { id: "stop-talking", name: "Stop him talking", suits: ["press"], group: "jarvis" },
  { id: "mute", name: "Mute Jarvis", suits: ["press", "hold"], group: "jarvis" },
  { id: "louder", name: "Jarvis louder", suits: ["press", "dial"], group: "jarvis", again: pageAgainMs },
  { id: "quieter", name: "Jarvis quieter", suits: ["press", "dial"], group: "jarvis", again: pageAgainMs },
];
export const moves: readonly MoveEntry[] = listed.map((move) => ({ ...move, notFor: move.id === "talk" ? [...runsNothing, "tag"] : runsNothing }));

export const neverWords = ["door", "print", "unmute", "unlock", "undo", "buy", "pay", "order", "spend", "delete", "remove", "forget", "restart", "update"] as const;
const never = new RegExp(`(^|-)(${neverWords.join("|")})(-|$)`);
export const neverSaid = "A button never does that";

export function isNever(id: string): boolean {
  return never.test(id);
}

export function moveOf(id: string): MoveEntry | null {
  return isNever(id) ? null : (moves.find((move) => move.id === id) ?? null);
}

export const benchSaid = "A test board's buttons only show on your phone: code running on it could press them with nobody there, so they do nothing";

export const tagSaid = "A tag can't start hold to talk: only a button under your finger can";

export function barredFor(kind: GadgetKind, id: string, button = ""): boolean {
  const notFor = moveOf(id)?.notFor;
  return notFor?.includes(kind) === true || (isTagButton(button) && notFor?.includes("tag") === true);
}

export function barredSaid(kind: GadgetKind, id: string): string {
  return barredFor(kind, id) ? benchSaid : tagSaid;
}

export function runsAny(kind: GadgetKind): boolean {
  return moves.some((move) => !barredFor(kind, move.id));
}

export const whys = ["guest", "locked", "switched off", "nothing there", "repeat", "late", "never", "failed"] as const;
export type Why = (typeof whys)[number];
export type RunAsk = { move: MoveEntry; how: "press" | "hold" | "again" | "let-go" | "lost" | "turn"; with?: string | number; gadget: Gadget; button: string; ago?: number; pad?: string | null };
export type RunDone = { ok: true; said: string; holding?: true; live?: () => boolean; end?: (how: "let-go" | "lost") => Promise<RunDone> } | { ok: false; said: string; why: Why };
export type Runner = (ask: RunAsk) => Promise<RunDone>;

export const pagePattern = /^[a-z]{1,20}$/;
export const scenePattern = /^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/;
export const playlistPattern = /^spotify:playlist:[A-Za-z0-9]{22}$/;
export const mostMinutes = 180;

export function withFits(takes: Takes | undefined, value: unknown): boolean {
  if (takes === undefined) return value === undefined;
  if (takes === "page") return typeof value === "string" && pagePattern.test(value);
  if (takes === "scene") return typeof value === "string" && value.length <= 26 && scenePattern.test(value);
  if (takes === "playlist") return typeof value === "string" && playlistPattern.test(value);
  if (takes === "set") return isPin(value);
  if (takes === "minutes") return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= mostMinutes;
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100;
}

export function readRef(value: unknown, kind: Suits): MoveRef | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const one = value as Record<string, unknown>;
  if (Object.keys(one).some((key) => key !== "move" && key !== "with") || typeof one.move !== "string") return null;
  const move = moveOf(one.move);
  if (move === null || !move.suits.includes(kind) || !(kind === "dial" ? one.with === undefined : withFits(move.takes, one.with))) return null;
  return one.with === undefined ? { move: move.id } : { move: move.id, with: one.with as string | number };
}

export function notThereYet(group: MoveGroup): Runner {
  return async (ask) => ({ ok: false, why: "nothing there", said: `${ask.move.name} isn't here yet` });
}

export type Runners = { register(group: MoveGroup, runner: Runner): void; of(group: MoveGroup): Runner; there(group: MoveGroup): boolean };

export function createRunners(): Runners {
  const held = new Map<MoveGroup, Runner>();
  return {
    register: (group, runner) => void held.set(group, runner),
    of: (group) => held.get(group) ?? notThereYet(group),
    there: (group) => held.has(group),
  };
}
