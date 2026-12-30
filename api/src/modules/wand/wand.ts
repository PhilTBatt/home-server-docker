import { keptIds } from "../wall/built.js";
import { cardOnlyPages, resolvePage, tabNamed, wallFolders, wallPages } from "../wall/pages.js";
import { titleOfPlace } from "../wall/places.js";
import { placesOf } from "../look/listed.js";
import type { WallItem } from "../wall/picture.js";
import { projectPageIds } from "../wall/projects-r9.js";
import { homeTabs } from "../wall/tabs.js";

export const gestureKinds = ["tap", "flick-up", "flick-down", "twist", "hold-start", "hold-end"] as const;
export const touchKinds = ["swipe", "pinch"] as const;
export const handsKinds = ["grab", "let-go", "stretch", "stretch-end", "spin", "rest", "press", "release", "pause", "resume"] as const;
export const endingKinds = ["let-go", "stretch-end", "rest", "release", "resume"] as const;
export const swipeWays = ["next", "back"] as const;
export const mostZoom = 3;
export const mostThrow = 8;
export const leastStretch = 0.2;
export const mostStretch = 5;
export const mostStretchTurn = 2;
export const mostSpin = 4;
export const pointingKinds = ["item", "card", "firefly", "tab", "spot", "more", "place", "page", "mail", "none"] as const;
export const activeMs = 3_000;
export const gestureKeptMs = 10_000;
export const mostGestures = 20;
export const pointingKeptMs = 10_000;
export const mostMovesPerSecond = 60;
export const mostGesturesPerSecond = 10;
export const mostStretchesPerSecond = 10;
export const mostEndingsPerSecond = 10;
export const mostScreens = 4;
export const screenPattern = /^[a-z0-9]{1,16}$/;
export const fireflyPattern = /^(?:[0-9]|1[01])$/;
export const spotTitle = "Something on this page";
export const moreTitle = "The page's own button";
export const stepTitle = "A step";
export const mailTitle = "Your inbox";
export const fireflyTitle = "A note waiting in the brain's inbox";

export const itemTitles: Record<WallItem["key"], string> = {
  server: "Server",
  train: "Next train",
  backup: "Backup",
  deals: "Deals",
  reminder: "Reminder",
  alerts: "Alerts",
  music: "Now playing",
};

export type GestureKind = (typeof gestureKinds)[number] | (typeof touchKinds)[number] | (typeof handsKinds)[number];
export type SwipeWay = (typeof swipeWays)[number];
export type PointingKind = (typeof pointingKinds)[number];
export type Move = { seq: number; x: number; y: number };
export type Gesture = { seq: number; kind: GestureKind; page?: string; turns?: number; way?: SwipeWay; zoom?: number; x?: number; y?: number; turn?: number; vx?: number; vy?: number; speed?: number };
export type Pointing = { kind: Exclude<PointingKind, "none">; key: string } | null;
export type ShownGesture = { seq: number; kind: GestureKind; page?: string; turns?: number; way?: SwipeWay; zoom?: number; x?: number; y?: number; turn?: number; vx?: number; vy?: number; speed?: number };
export type WandView = { seq: number; at: string | null; x: number; y: number; active: boolean; gestures: ShownGesture[] };
export type Taken = { seq: number; kept: boolean };
export type WandTally = { moves: number; stale: number; refused: number; gestures: Partial<Record<GestureKind, number>> };

export const moveWrong = "A move must be exactly { seq, x, y }: seq a whole number from 0, x and y numbers from -1 to 1";
export const gestureWrong = `A gesture must be { seq, kind } with kind ${gestureKinds.join(", ")}; page only with flick-up, turns only with twist`;
export const flickNeedsPage = "A flick-up needs page, one of the wall's pages";
export const twistNeedsTurns = "A twist needs turns, a number from -1 to 1 (of a whole turn)";
export const touchWrong = `A gesture can also be { seq, kind: "swipe", way } with way ${swipeWays.join(" or ")}, or { seq, kind: "pinch", zoom, x, y } with zoom from 1 to ${mostZoom} and x and y from -1 to 1`;
export const handsWrong = `With HANDS on, a gesture can also be { seq, kind } with kind grab, press, release, stretch-end, rest, pause or resume, { seq, kind: "let-go", vx, vy } with vx and vy from -${mostThrow} to ${mostThrow}, { seq, kind: "stretch", zoom, turn, x, y } with zoom from ${leastStretch} to ${mostStretch}, turn from -${mostStretchTurn} to ${mostStretchTurn} and x and y from -1 to 1, or { seq, kind: "spin", speed } with speed from -${mostSpin} to ${mostSpin}`;

function objectOf(body: unknown): Record<string, unknown> | null {
  return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

function isSeq(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isUnit(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= -1 && value <= 1;
}

export function readMove(body: unknown): Move | { refused: string } {
  const given = objectOf(body);
  if (given === null) return { refused: moveWrong };
  const keys = Object.keys(given);
  if (keys.length !== 3 || !isSeq(given.seq) || !isUnit(given.x) || !isUnit(given.y)) return { refused: moveWrong };
  return { seq: given.seq, x: given.x === 0 ? 0 : given.x, y: given.y === 0 ? 0 : given.y };
}

function readTouch(given: Record<string, unknown>, seq: number): Gesture | { refused: string } {
  const keys = Object.keys(given).sort().join(",");
  if (given.kind === "swipe") return keys === "kind,seq,way" && (swipeWays as readonly unknown[]).includes(given.way) ? { seq, kind: "swipe", way: given.way as SwipeWay } : { refused: touchWrong };
  const zoom = given.zoom;
  if (keys !== "kind,seq,x,y,zoom" || typeof zoom !== "number" || !Number.isFinite(zoom) || zoom < 1 || zoom > mostZoom || !isUnit(given.x) || !isUnit(given.y)) return { refused: touchWrong };
  return { seq, kind: "pinch", zoom, x: given.x === 0 ? 0 : given.x, y: given.y === 0 ? 0 : given.y };
}

function isWithin(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && value >= least && value <= most;
}

function plain(value: number): number {
  return value === 0 ? 0 : value;
}

function readHands(given: Record<string, unknown>, seq: number): Gesture | { refused: string } {
  const keys = Object.keys(given).sort().join(",");
  const kind = given.kind;
  if (kind === "grab" || kind === "press" || kind === "release" || kind === "stretch-end" || kind === "rest" || kind === "pause" || kind === "resume") return keys === "kind,seq" ? { seq, kind } : { refused: handsWrong };
  if (kind === "let-go") return keys === "kind,seq,vx,vy" && isWithin(given.vx, -mostThrow, mostThrow) && isWithin(given.vy, -mostThrow, mostThrow) ? { seq, kind, vx: plain(given.vx), vy: plain(given.vy) } : { refused: handsWrong };
  if (kind === "spin") return keys === "kind,seq,speed" && isWithin(given.speed, -mostSpin, mostSpin) ? { seq, kind, speed: plain(given.speed) } : { refused: handsWrong };
  if (keys !== "kind,seq,turn,x,y,zoom" || !isWithin(given.zoom, leastStretch, mostStretch) || !isWithin(given.turn, -mostStretchTurn, mostStretchTurn) || !isUnit(given.x) || !isUnit(given.y)) return { refused: handsWrong };
  return { seq, kind: "stretch", zoom: given.zoom, turn: plain(given.turn), x: plain(given.x), y: plain(given.y) };
}

const sentToo: ReadonlySet<string> = new Set([...keptIds, ...projectPageIds, ...wallFolders.map((folder) => folder.id)]);

function canBeSent(page: unknown): page is string {
  return typeof page === "string" && (sentToo.has(page) || (resolvePage(page) !== null && !cardOnlyPages.includes(page)));
}

export function readGesture(body: unknown, touch = false, hands = false): Gesture | { refused: string } {
  const given = objectOf(body);
  if (hands && given !== null && isSeq(given.seq) && (handsKinds as readonly unknown[]).includes(given.kind)) return readHands(given, given.seq);
  if (touch && given !== null && isSeq(given.seq) && (touchKinds as readonly unknown[]).includes(given.kind)) return readTouch(given, given.seq);
  if (given === null || !isSeq(given.seq) || typeof given.kind !== "string" || !(gestureKinds as readonly string[]).includes(given.kind)) return { refused: gestureWrong };
  const kind = given.kind as GestureKind;
  const allowed = new Set(["seq", "kind", ...(kind === "flick-up" ? ["page"] : []), ...(kind === "twist" ? ["turns"] : [])]);
  if (Object.keys(given).some((key) => !allowed.has(key))) return { refused: gestureWrong };
  if (kind === "flick-up") return canBeSent(given.page) ? { seq: given.seq, kind, page: given.page } : { refused: flickNeedsPage };
  if (kind === "twist") return isUnit(given.turns) ? { seq: given.seq, kind, turns: given.turns === 0 ? 0 : given.turns } : { refused: twistNeedsTurns };
  return { seq: given.seq, kind };
}

export function readPointing(text: string): Pointing | "wrong" {
  if (text === "none" || text === "none:") return null;
  const match = /^(item|card|firefly|tab|place|page):([a-z0-9-]{1,32})$/.exec(text);
  if (text === "spot:spot") return { kind: "spot", key: "spot" };
  if (text === "more:more") return { kind: "more", key: "more" };
  if (text === "mail:mail") return { kind: "mail", key: "mail" };
  if (match === null) return "wrong";
  const [, kind, key] = match;
  if (kind === "tab") return { kind, key };
  if (kind === "item") return Object.hasOwn(itemTitles, key) ? { kind, key } : "wrong";
  if (kind === "place") return placesOf.some((place) => place.id === key) ? { kind, key } : "wrong";
  if (kind === "card" || kind === "page") return resolvePage(key) !== null ? { kind, key } : "wrong";
  return fireflyPattern.test(key) ? { kind: "firefly", key } : "wrong";
}

function tabTitle(key: string, onHome: boolean): string {
  const home = homeTabs.find((tab) => tab.id === key)?.title;
  const named = tabNamed(key)?.title;
  return (onHome ? (home ?? named) : (named ?? home)) ?? stepTitle;
}

export function titleOf(pointing: Exclude<Pointing, null>, onHome = false): string {
  if (pointing.kind === "firefly") return fireflyTitle;
  if (pointing.kind === "spot") return spotTitle;
  if (pointing.kind === "more") return moreTitle;
  if (pointing.kind === "mail") return mailTitle;
  if (pointing.kind === "place") return placesOf.find((place) => place.id === pointing.key)?.name ?? spotTitle;
  if (pointing.kind === "tab") return tabTitle(pointing.key, onHome);
  if (pointing.kind === "item") return itemTitles[pointing.key as WallItem["key"]];
  return titleOfPlace(pointing.key);
}

export function pageOfPointing(pointing: Pointing): string | null {
  if (pointing === null) return null;
  if (pointing.kind === "tab") return tabNamed(pointing.key) === undefined ? null : pointing.key;
  return (pointing.kind === "item" || pointing.kind === "card" || pointing.kind === "page") && resolvePage(pointing.key) !== null ? pointing.key : null;
}

function extrasOf(given: Gesture): Omit<ShownGesture, "seq" | "kind"> {
  return { ...(given.page === undefined ? {} : { page: given.page }), ...(given.turns === undefined ? {} : { turns: given.turns }), ...(given.way === undefined ? {} : { way: given.way }), ...(given.zoom === undefined ? {} : { zoom: given.zoom, ...(given.turn === undefined ? {} : { turn: given.turn }), x: given.x ?? 0, y: given.y ?? 0 }), ...(given.vx === undefined || given.vy === undefined ? {} : { vx: given.vx, vy: given.vy }), ...(given.speed === undefined ? {} : { speed: given.speed }) };
}

export const notSwiped: readonly string[] = ["built"];

export function nextPage(open: string | null, way: SwipeWay, shown: (id: string) => boolean): string | null {
  const ids = wallPages.filter((page) => page.listed !== false || page.id === open).map((page) => page.id).filter(shown);
  if (ids.length === 0) return null;
  const at = open === null ? -1 : ids.indexOf(open);
  if (at === -1) return way === "next" ? ids[0] : ids[ids.length - 1];
  return ids[(at + (way === "next" ? 1 : -1) + ids.length) % ids.length];
}

export type Wand = {
  move(move: Move, at: number): Taken | "busy";
  gesture(gesture: Gesture, at: number, shut?: (gesture: Gesture) => boolean): Taken | "busy" | "shut";
  view(after: number, at: number): WandView;
  seq(): number;
  point(screen: string, pointing: Pointing, at: number): void;
  pointed(at: number): Pointing;
  waitForChange(after: number, ms: number, signal: AbortSignal): Promise<void>;
  tally(): WandTally;
  claimTap(at: number): "yes" | "already" | "no";
  close(): void;
};

export const tapClaimMs = 3_000;

export function createWand(options: { activeMs?: number } = {}): Wand {
  const liveMs = options.activeMs ?? activeMs;
  let seq = 0;
  let last: { phoneSeq: number; x: number; y: number; at: number } | null = null;
  let moveTimes: number[] = [];
  let gestureTimes: number[] = [];
  let stretchTimes: number[] = [];
  let endingTimes: number[] = [];
  let gestures: (ShownGesture & { phoneSeq: number; at: number })[] = [];
  let lastGesture: { phoneSeq: number; at: number } | null = null;
  const pointings = new Map<string, { pointing: Pointing; at: number }>();
  const waiters = new Set<() => void>();
  let tap: { at: number; claimed: boolean } | null = null;
  let idle: ReturnType<typeof setTimeout> | null = null;
  let counts: WandTally = { moves: 0, stale: 0, refused: 0, gestures: {} };

  const stir = () => {
    for (const waiter of [...waiters]) waiter();
  };
  const bump = () => {
    seq++;
    stir();
  };
  const within = (times: number[], at: number) => times.filter((one) => at - one < 1_000 && one <= at);
  const forgetGestures = (at: number) => {
    gestures = gestures.filter((one) => at - one.at < gestureKeptMs);
    while (gestures.length > mostGestures) {
      const spare = gestures.findIndex((one, index) => one.kind === "stretch" && index < gestures.length - 1);
      gestures.splice(spare === -1 ? 0 : spare, 1);
    }
  };
  const roomFor = (kind: GestureKind, at: number): boolean => {
    if (kind === "stretch") {
      stretchTimes = within(stretchTimes, at);
      return stretchTimes.length < mostStretchesPerSecond && stretchTimes.push(at) > 0;
    }
    if ((endingKinds as readonly string[]).includes(kind)) {
      endingTimes = within(endingTimes, at);
      return endingTimes.length < mostEndingsPerSecond && endingTimes.push(at) > 0;
    }
    gestureTimes = within(gestureTimes, at);
    return gestureTimes.length < mostGesturesPerSecond && gestureTimes.push(at) > 0;
  };

  return {
    move(given, at) {
      moveTimes = within(moveTimes, at);
      if (moveTimes.length >= mostMovesPerSecond) {
        counts.refused++;
        return "busy";
      }
      moveTimes.push(at);
      if (last !== null && given.seq <= last.phoneSeq && at - last.at < liveMs) {
        counts.stale++;
        return { seq, kept: false };
      }
      last = { phoneSeq: given.seq, x: given.x, y: given.y, at };
      counts.moves++;
      if (idle !== null) clearTimeout(idle);
      idle = setTimeout(() => {
        idle = null;
        bump();
      }, liveMs);
      idle.unref?.();
      bump();
      return { seq, kept: true };
    },
    gesture(given, at, shut) {
      if (!roomFor(given.kind, at)) {
        counts.refused++;
        return "busy";
      }
      if (shut?.(given) === true) return "shut";
      if (lastGesture !== null && given.seq <= lastGesture.phoneSeq && at - lastGesture.at < gestureKeptMs) return { seq, kept: false };
      lastGesture = { phoneSeq: given.seq, at };
      if (given.kind === "tap") tap = { at, claimed: false };
      bump();
      if (given.kind === "stretch" && gestures.at(-1)?.kind === "stretch") gestures.pop();
      gestures.push({ seq, kind: given.kind, ...extrasOf(given), phoneSeq: given.seq, at });
      forgetGestures(at);
      counts.gestures[given.kind] = (counts.gestures[given.kind] ?? 0) + 1;
      return { seq, kept: true };
    },
    view(after, at) {
      forgetGestures(at);
      return {
        seq,
        at: last === null ? null : new Date(last.at).toISOString(),
        x: last?.x ?? 0,
        y: last?.y ?? 0,
        active: last !== null && at - last.at < liveMs,
        gestures: gestures.filter((one) => one.seq > after || after > seq).map((one) => ({ seq: one.seq, kind: one.kind, ...extrasOf(one) })),
      };
    },
    seq: () => seq,
    claimTap(at) {
      if (tap === null) return "no";
      if (tap.claimed) return "already";
      if (at - tap.at > tapClaimMs) return "no";
      tap.claimed = true;
      return "yes";
    },
    point(screen, pointing, at) {
      pointings.delete(screen);
      pointings.set(screen, { pointing, at });
      while (pointings.size > mostScreens) pointings.delete(pointings.keys().next().value as string);
    },
    pointed(at) {
      let newest: { pointing: Pointing; at: number } | null = null;
      for (const one of pointings.values()) if (at - one.at < pointingKeptMs && (newest === null || one.at >= newest.at)) newest = one;
      return newest?.pointing ?? null;
    },
    waitForChange(after, ms, signal) {
      if (seq !== after || signal.aborted || ms <= 0) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    tally() {
      const was = counts;
      counts = { moves: 0, stale: 0, refused: 0, gestures: {} };
      return was;
    },
    close() {
      if (idle !== null) clearTimeout(idle);
      idle = null;
      stir();
    },
  };
}
