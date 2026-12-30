import { clockMinutes, londonNow } from "../trains/alerts.js";
import type { JarvisDesk } from "./jarvis.js";
import { pageShownMs, resolvePage } from "./pages.js";
import { placeOf, type OpenPlace } from "./places.js";
import { deskBy, leastGapSeconds, mostGapSeconds, type ShowBy, type ShowView, type SlideShow } from "./sets.js";

export const pinHows = ["keep", "for", "leave"] as const;
export const pinBys = ["words", "jarvis", "claude"] as const;
export const pinLongestMinutes = 720;
export const pinLongestMs = pinLongestMinutes * 60_000;
export const leaveFallbackMinutes = 30;
export const leavePage = "train";
export const letGoModes: readonly string[] = ["bedtime", "guest"];
export const leaveWaiting: readonly string[] = ["waiting", "sent"];

export type PinHow = (typeof pinHows)[number];
export type PinBy = ShowBy;
export type PinAsk = { page: string | null; how: PinHow; minutes: number | null; by: PinBy };
export type PaceAsk = { gapSeconds: number | null; loop: boolean | null; by: PinBy };
export type PinEnd = "time" | "let go" | "back" | "taken over" | "bedtime" | "guest" | "left" | "binned";
export type LeaveSource = "nudge" | "fallback";
export type PinView = { id: string; how: PinHow; by: PinBy; ageMs: number; leftMs: number | null; leave?: LeaveSource; tab?: string };
export type LeaveNow = { state: string; expected: string | null };
export type HoldOpen = (open: OpenPlace, at: number) => ((at: number) => void) | null;
export type PinDeps = { desk: JarvisDesk; hold?: HoldOpen; mode?: () => string | null; leave?: (at: Date) => LeaveNow; show?: SlideShow; hidden?: (open: OpenPlace) => boolean; hiddenInShow?: (id: string) => boolean; log?: (facts: object, line: string) => void };

type Held = { id: string; tab?: string; what?: string; how: PinHow; by: PinBy; at: number; forMs: number; opens: number; backs: number; mode: string | null; leave: LeaveSource | null; again: ((at: number) => void) | null };

export type Pins = {
  pin(ask: PinAsk, at: number): { pinned: PinView } | { refused: "nothing open" };
  letGo(by: PinBy, at: number): PinView | null;
  pace(ask: PaceAsk, at: number): ShowView | "no show" | "no sets";
  tick(at: number): void;
  view(at: number): PinView | null;
  lastEnd(): PinEnd | null;
};

const askFields = ["page", "how", "minutes", "by"];
const paceFields = ["gapSeconds", "loop", "by"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWhole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

export function readPinAsk(body: unknown): PinAsk | { refused: string } {
  if (!isRecord(body)) return { refused: "Send a JSON object with how and by, and page or minutes when they're needed" };
  if (Object.keys(body).some((key) => !askFields.includes(key))) return { refused: `Only ${askFields.join(", ")} are allowed` };
  const by = pinBys.find((one) => one === body.by);
  if (by === undefined) return { refused: `by must be ${pinBys.join(", ")}` };
  const how = pinHows.find((one) => one === body.how);
  if (how === undefined) return { refused: `how must be ${pinHows.join(", ")}` };
  if (body.page !== undefined && resolvePage(body.page) === null) return { refused: "page must be one of the wall's pages by its short name, or left out for the page that's open" };
  const page = body.page === undefined ? null : (body.page as string);
  if (how === "leave" && page !== null && resolvePage(page)?.page !== leavePage) return { refused: `till you leave is only for the ${leavePage} page` };
  if (how === "for" && !isWhole(body.minutes, 1, pinLongestMinutes)) return { refused: `minutes must be a whole number from 1 to ${pinLongestMinutes}` };
  if (how !== "for" && body.minutes !== undefined) return { refused: "minutes is only for how: for" };
  return { page: how === "leave" ? leavePage : page, how, minutes: how === "for" ? (body.minutes as number) : null, by };
}

export function readPinBy(body: unknown): PinBy | null {
  if (!isRecord(body) || Object.keys(body).some((key) => key !== "by")) return null;
  return pinBys.find((one) => one === body.by) ?? null;
}

export function readPaceAsk(body: unknown): PaceAsk | { refused: string } {
  if (!isRecord(body)) return { refused: "Send a JSON object with gapSeconds or loop, and by" };
  if (Object.keys(body).some((key) => !paceFields.includes(key))) return { refused: `Only ${paceFields.join(", ")} are allowed` };
  const by = pinBys.find((one) => one === body.by);
  if (by === undefined) return { refused: `by must be ${pinBys.join(", ")}` };
  if (body.gapSeconds === undefined && body.loop === undefined) return { refused: "Give gapSeconds, loop or both" };
  if (body.gapSeconds !== undefined && !isWhole(body.gapSeconds, leastGapSeconds, mostGapSeconds)) return { refused: `gapSeconds must be a whole number from ${leastGapSeconds} to ${mostGapSeconds}` };
  if (body.loop !== undefined && typeof body.loop !== "boolean") return { refused: "loop must be true or false" };
  return { gapSeconds: body.gapSeconds === undefined ? null : (body.gapSeconds as number), loop: body.loop === undefined ? null : (body.loop as boolean), by };
}

export function leaveLength(leave: LeaveNow | undefined, at: Date): { forMs: number; leave: LeaveSource } {
  const fallback = { forMs: leaveFallbackMinutes * 60_000, leave: "fallback" as const };
  if (leave === undefined || !leaveWaiting.includes(leave.state) || leave.expected === null) return fallback;
  const departs = clockMinutes(leave.expected);
  if (departs === null) return fallback;
  const left = departs - londonNow(at).minutes;
  if (left < 0 || left * 60_000 > pinLongestMs) return fallback;
  return { forMs: Math.max(60_000, (left + 1) * 60_000 - (at.getTime() % 60_000)), leave: "nudge" };
}

export function createPins(deps: PinDeps): Pins {
  const { desk } = deps;
  const log = deps.log ?? (() => {});
  let held: Held | null = null;
  let ended: PinEnd | null = null;
  let looping: { mode: string | null } | null = null;

  const modeNow = () => deps.mode?.() ?? null;
  const inShow = (id: string) => deps.hiddenInShow?.(id) === true;

  const end = (why: PinEnd, at: number, close: boolean) => {
    const was = held;
    if (was === null) return;
    held = null;
    ended = why;
    if (close) {
      const open = desk.view(at).page;
      if (open !== null && open.id === was.id) desk.closePage(at);
    }
    log({ pin: { ended: why, page: was.id, how: was.how, heldMs: Math.max(0, at - was.at), ...(was.leave === null ? {} : { leave: was.leave }) } }, "a kept page was let go");
  };

  const viewOf = (one: Held, at: number): PinView => ({
    id: one.id,
    ...(one.tab === undefined ? {} : { tab: one.tab }),
    how: one.how,
    by: one.by,
    ageMs: Math.max(0, at - one.at),
    leftMs: one.how === "keep" ? null : Math.max(0, one.forMs - (at - one.at)),
    ...(one.leave === null ? {} : { leave: one.leave }),
  });

  const tickLoop = (at: number) => {
    if (looping === null || deps.show === undefined) return;
    const show = deps.show.view(inShow, at);
    if (show === null || show.loop !== true) {
      looping = null;
      return;
    }
    const mode = modeNow();
    if (mode !== looping.mode && mode !== null && letGoModes.includes(mode)) {
      looping = null;
      deps.show.control("stop", inShow, at);
      log({ pin: { loopEnded: mode } }, "a looping slideshow was let go");
    } else if (mode !== null) looping.mode = mode;
  };

  const tick = (at: number) => {
    tickLoop(at);
    const one = held;
    if (one === null) return;
    const seen = desk.view(at);
    if (seen.opens !== one.opens || seen.backs !== one.backs || seen.page === null || seen.page.id !== one.id) {
      const why: PinEnd = seen.backs !== one.backs ? "back" : seen.page === null && seen.opens === one.opens ? "time" : "taken over";
      return end(why, at, false);
    }
    one.tab = seen.page.tab;
    one.what = seen.page.what;
    const mode = modeNow();
    if (mode !== one.mode && mode !== null && letGoModes.includes(mode)) return end(mode === "guest" ? "guest" : "bedtime", at, true);
    if (mode !== null) one.mode = mode;
    if (deps.hidden?.(one) === true) return end("binned", at, true);
    if (one.how === "leave" && one.leave === "nudge") {
      const leave = deps.leave?.(new Date(at));
      if (leave === undefined || !leaveWaiting.includes(leave.state)) return end("left", at, true);
      const length = leaveLength(leave, new Date(at));
      const until = at + length.forMs;
      if (length.leave === "nudge" && until > one.at + one.forMs && desk.keepPage?.(one.id, at, until) === true) one.forMs = until - one.at;
    }
    one.again?.(at);
  };

  return {
    pin(ask, at) {
      tick(at);
      const open = desk.view(at).page;
      const named = ask.page === null ? null : placeOf(ask.page);
      const place: OpenPlace | null = named !== null ? { id: named.page, ...(named.tab === null ? {} : { tab: named.tab }), ...(named.what === undefined ? {} : { what: named.what }) } : open === null || deps.hidden?.(open) === true ? null : open;
      if (place === null) return { refused: "nothing open" };
      const id = place.id;
      const length = ask.how === "keep" ? { forMs: pinLongestMs, leave: null } : ask.how === "for" ? { forMs: (ask.minutes ?? 1) * 60_000, leave: null } : leaveLength(deps.leave?.(new Date(at)), new Date(at));
      if (held !== null) end("taken over", at, false);
      deps.show?.takenOver(at);
      const again = deps.hold?.(place, at) ?? null;
      desk.openPage(id, deskBy(ask.by), at, length.forMs, place.what ?? place.tab);
      again?.(at);
      const seen = desk.view(at);
      held = { id, tab: seen.page?.tab, what: seen.page?.what, how: ask.how, by: ask.by, at, forMs: length.forMs, opens: seen.opens, backs: seen.backs, mode: modeNow(), leave: length.leave, again };
      ended = null;
      log({ pin: { pinned: id, how: ask.how, by: ask.by, minutes: Math.round(length.forMs / 60_000), named: ask.page !== null, ...(length.leave === null ? {} : { leave: length.leave }) } }, "a page was kept up on the wall");
      return { pinned: viewOf(held, at) };
    },
    letGo(by, at) {
      tick(at);
      const one = held;
      if (one === null) return null;
      const view = viewOf(one, at);
      held = null;
      ended = "let go";
      desk.openPage(one.id, deskBy(by), at, pageShownMs, one.what ?? one.tab);
      one.again?.(at);
      log({ pin: { ended: "let go", page: one.id, how: one.how, by, heldMs: Math.max(0, at - one.at) } }, "a kept page was let go and gets the usual two minutes");
      return view;
    },
    pace(ask, at) {
      tick(at);
      if (deps.show === undefined) return "no sets";
      const show = deps.show.pace({ gapSeconds: ask.gapSeconds, loop: ask.loop }, inShow, at);
      if (show === null) return "no show";
      desk.openPage(show.page.id, deskBy(show.by), at);
      looping = show.loop === true ? { mode: looping?.mode ?? modeNow() } : null;
      log({ pin: { paced: true, gapSeconds: show.gapSeconds, loop: show.loop === true, by: ask.by } }, "a slideshow's speed or loop was changed");
      return show;
    },
    tick,
    view(at) {
      tick(at);
      return held === null ? null : viewOf(held, at);
    },
    lastEnd() {
      return held === null ? ended : null;
    },
  };
}
