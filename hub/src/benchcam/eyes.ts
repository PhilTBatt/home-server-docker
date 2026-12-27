import type { Circuit } from "../circuits/model.js";
import { findBoard, findMarks, followBoard, greyOf, searchBoard, troubleOf, type Found } from "./board-find.js";
import { lookScale, tvScale, type FlatBoard, type Spot } from "./flat.js";
import { flatten, type Flat } from "./flatten.js";
import { spotOf } from "./lattice.js";
import type { FromBenchWorker, Placing, ToBenchWorker, TrackerTrouble, WatchStep } from "./messages.js";
import { hasChanged, isMoving, thumbOf, type Area, type Thumb } from "./movement.js";
import { pointedHole, type Finger } from "./point.js";
import { cornersOf, type By } from "./session.js";
import { checkStep, lookBefore, type Before } from "./step-check.js";
import type { LookPost, Pointed } from "./types.js";
import { edgeOf, outlineOf } from "./view.js";
import { createWatch, isChecked } from "./watch.js";
import { troubles } from "./words.js";

export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
export type SeenFinger = { finger: Finger; sure: number };
export type FingerFinder = { see: (now: number) => SeenFinger | null; close: () => void };
export type EyesDeps = {
  say: (message: FromBenchWorker) => void;
  frame: (picture: Pixels, session: string) => Promise<number>;
  look: (picture: Pixels, post: LookPost) => Promise<{ status: number; words: string }>;
  finger: () => Promise<FingerFinder | TrackerTrouble>;
};

export const compareMs = 250;
export const searchEveryMs = 450;
export const pointWaitMs = 6_000;
export const askedWaitMs = 2_600;
export const fingerPictures = 3;
export const plainLongSide = 640;
export const boardWaitMs = 1_500;
export const plainLookSide = 1_280;
export const surestFinger = 0.5;
export const held: readonly LookPost["ask"][] = ["part", "where"];

export function smaller(pixels: Pixels, longSide: number): Pixels {
  const long = Math.max(pixels.width, pixels.height);
  if (long <= longSide) return pixels;
  const k = long / longSide;
  const width = Math.max(1, Math.floor(pixels.width / k));
  const height = Math.max(1, Math.floor(pixels.height / k));
  const data = new Uint8ClampedArray(width * height * 4);
  const hops = Math.max(1, Math.floor(k));
  for (let y = 0; y < height; y += 1) {
    const top = Math.floor(y * k);
    for (let x = 0; x < width; x += 1) {
      const left = Math.floor(x * k);
      let red = 0;
      let green = 0;
      let blue = 0;
      let count = 0;
      for (let dy = 0; dy < hops && top + dy < pixels.height; dy += 1) {
        for (let dx = 0; dx < hops && left + dx < pixels.width; dx += 1) {
          const from = ((top + dy) * pixels.width + left + dx) * 4;
          red += pixels.data[from] as number;
          green += pixels.data[from + 1] as number;
          blue += pixels.data[from + 2] as number;
          count += 1;
        }
      }
      const to = (y * width + x) * 4;
      data[to] = red / count;
      data[to + 1] = green / count;
      data[to + 2] = blue / count;
      data[to + 3] = 255;
    }
  }
  return { data, width, height };
}

export function areaOf({ found, width, height }: Placing): Area {
  const edge = edgeOf(outlineOf(found.board).map((unit) => spotOf(found.lens, unit.x, unit.y)));
  return { x0: Math.max(0, edge.x0 / width), y0: Math.max(0, edge.y0 / height), x1: Math.min(1, edge.x1 / width), y1: Math.min(1, edge.y1 / height) };
}

export function middleFinger(fingers: readonly Finger[]): Finger {
  const middle = (numbers: number[]): number => numbers.sort((left, right) => left - right)[Math.floor(numbers.length / 2)] as number;
  const spot = (pick: (finger: Finger) => Spot): Spot => ({ x: middle(fingers.map((one) => pick(one).x)), y: middle(fingers.map((one) => pick(one).y)) });
  return { tip: spot((one) => one.tip), joint: spot((one) => one.joint), knuckle: spot((one) => one.knuckle) };
}

export function createEyes(deps: EyesDeps) {
  const watch = createWatch();
  let session = "";
  let board: FlatBoard = "half";
  let last: Placing | null = null;
  let kept: Placing | null = null;
  let taps: Spot[] | null = null;
  let step: WatchStep | null = null;
  let circuit: Circuit | null = null;
  let whole = false;
  let before: Before | null = null;
  let checked: Flat | null = null;
  let thumbs: { at: number; thumb: Thumb }[] = [];
  let settled: Thumb | null = null;
  let searchedAt = -Infinity;
  let tvEveryMs = 0;
  let sentAt = -Infinity;
  let sending = false;
  let grey: Uint8Array | null = null;
  let finder: FingerFinder | null = null;
  let getting = false;
  let pointing: { ask: string | null; since: number | null; fingers: Finger[] } | null = null;
  let looks: { post: LookPost; since: number | null }[] = [];

  const flat = (found: Found, pixels: Pixels, scale: number): Flat => flatten(pixels.data, pixels.width, pixels.height, found, found.board, scale);

  function locate(pixels: Pixels, now: number): { found: Found | null; by: By } {
    const { width, height } = pixels;
    const seen = grey as Uint8Array;
    if (taps !== null) {
      const names = cornersOf(board);
      const found = findBoard(seen, width, height, Object.fromEntries(taps.map((at, index) => [names[index], at])), board);
      taps = null;
      if (found === null) deps.say({ kind: "unfit", trouble: troubleOf({ grey: seen, width, height, found: null, last: null }) });
      return { found, by: "taps" };
    }
    const fits = (one: Placing | null): one is Placing => one !== null && one.width === width && one.height === height && one.found.board === board;
    const from = fits(last) ? last : fits(kept) ? kept : null;
    if (from !== null) {
      const found = followBoard(seen, width, height, from.found);
      if (found !== null) return { found, by: "follow" };
    }
    if (now - searchedAt < searchEveryMs) return { found: null, by: "follow" };
    searchedAt = now;
    const again = fits(kept) ? searchBoard(seen, width, height, kept.found) : null;
    if (again !== null) return { found: again, by: "follow" };
    const marks = findMarks(seen, width, height);
    if (marks === null) return { found: null, by: "marks" };
    const found = findBoard(seen, width, height, marks.taps, marks.board);
    if (found !== null) board = marks.board;
    return { found, by: "marks" };
  }

  function movedSince(thumb: Thumb, now: number, area: Area | null): boolean {
    const old = [...thumbs].reverse().find((one) => now - one.at >= compareMs) ?? thumbs[0] ?? null;
    thumbs = [...thumbs.filter((one) => now - one.at < 4 * compareMs), { at: now, thumb }];
    return isMoving(old?.thumb ?? null, thumb, area);
  }

  function point(now: number): void {
    if (pointing === null || finder === null) return;
    pointing.since ??= now;
    const place = last ?? kept;
    const { ask } = pointing;
    const tell = (pointed: Pointed | null, cannot: "no-finger" | "no-board" | null): void => {
      pointing = null;
      deps.say({ kind: "tip", ask, pointed, cannot, why: null });
    };
    if (place === null) return tell(null, "no-board");
    const seen = finder.see(now);
    if (seen !== null && seen.sure >= surestFinger) pointing.fingers.push(seen.finger);
    if (pointing.fingers.length >= fingerPictures) {
      const pointed = pointedHole(middleFinger(pointing.fingers), place.found, place.found.board);
      return tell(pointed, pointed.holes.length === 0 ? "no-finger" : null);
    }
    if (now - pointing.since >= (ask === null ? pointWaitMs : askedWaitMs)) tell(null, "no-finger");
  }

  async function getFinger(): Promise<void> {
    if (finder !== null || getting) return;
    getting = true;
    deps.say({ kind: "getting" });
    const made = await deps.finger();
    getting = false;
    if (typeof made !== "string") {
      finder = made;
      return;
    }
    const ask = pointing?.ask ?? null;
    if (pointing !== null) deps.say({ kind: "tip", ask, pointed: null, cannot: "tracker", why: made });
    pointing = null;
  }

  function show(now: number, pixels: Pixels): void {
    if (sending || tvEveryMs <= 0 || session === "" || now - sentAt < tvEveryMs) return;
    if (!whole && last === null) return;
    sending = true;
    sentAt = now;
    const shot = whole || last === null ? smaller(pixels, plainLongSide) : flat(last.found, pixels, tvScale[board]);
    void deps.frame(shot, session).finally(() => {
      sending = false;
    });
  }

  function sendLooks(now: number, pixels: Pixels): void {
    const [next, ...rest] = looks;
    if (next === undefined) return;
    const { post } = next;
    next.since ??= now;
    if (!whole && last === null && !held.includes(post.ask) && now - next.since < boardWaitMs) return;
    looks = rest;
    const all = whole || held.includes(post.ask);
    if (!all && last === null) {
      deps.say({ kind: "looked", status: 0, words: troubles["no-board"], cannot: "no-board" });
      return;
    }
    const shot = all || last === null ? smaller(pixels, plainLookSide) : flat(last.found, pixels, lookScale[board]);
    void deps.look(shot, post).then(({ status, words }) => deps.say({ kind: "looked", status, words, cannot: null }));
  }

  function check(now: Flat, hand: boolean): void {
    if (step === null || before === null || circuit === null) return;
    checked = now;
    const verdict = checkStep(before, now, step, circuit, { hand });
    if (verdict.kind === "nothing") before = lookBefore(now);
    deps.say({ kind: "verdict", id: step.id, verdict });
  }

  function look(pixels: Pixels, now: number): void {
    const began = performance.now();
    grey = greyOf(pixels.data, grey ?? undefined);
    const { width, height } = pixels;
    const { found, by } = locate(pixels, now);
    const place: Placing | null = found === null ? null : { found, width, height };
    const thumb = thumbOf(grey, width, height);
    const area = place === null ? null : areaOf(place);
    const moving = movedSince(thumb, now, area);
    const trouble = troubleOf({ grey, width, height, found, last: (last ?? kept)?.found ?? null });
    last = place;
    if (place !== null) kept = place;
    const next = watch.see({ now, found: found !== null, moving, changed: hasChanged(settled, thumb, area), trouble });
    if (next !== null) settled = thumb;
    if (found !== null && next === "before") before = lookBefore(flat(found, pixels, tvScale[board]));
    if (found !== null && next === "check") check(flat(found, pixels, tvScale[board]), trouble === "hand");
    point(now);
    show(now, pixels);
    sendLooks(now, pixels);
    deps.say({ kind: "seen", now, found, by, trouble, moving, ms: performance.now() - began });
  }

  return {
    look,
    hear(message: Exclude<ToBenchWorker, { kind: "picture" }>): void {
      if (message.kind === "begin") {
        session = message.session;
        board = message.board;
        kept = message.last;
        last = null;
      } else if (message.kind === "session") session = message.session;
      else if (message.kind === "fit") {
        board = message.board;
        taps = message.taps;
        last = null;
        kept = null;
      } else if (message.kind === "unfit") {
        board = message.board;
        taps = null;
        last = null;
        kept = null;
        before = null;
        checked = null;
        watch.forget();
      } else if (message.kind === "step") {
        step = message.step;
        circuit = message.circuit;
        whole = message.whole;
        before = message.carried && checked !== null ? lookBefore(checked) : null;
        checked = null;
        watch.begin(isChecked(step), before !== null);
      } else if (message.kind === "circuit") circuit = message.circuit;
      else if (message.kind === "tv") tvEveryMs = message.everyMs;
      else if (message.kind === "point") {
        pointing = { ask: message.ask, since: null, fingers: [] };
        void getFinger();
      } else if (message.kind === "look") {
        looks = [...looks.slice(-1), { post: message.post, since: null }];
      } else {
        finder?.close();
        finder = null;
        pointing = null;
        looks = [];
        session = "";
      }
    },
  };
}
