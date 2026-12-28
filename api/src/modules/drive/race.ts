import { randomInt } from "node:crypto";
import type { RaceKept, RaceStore, Step } from "./race-store.js";
import type { Tallies } from "./session.js";
import type { Look, Place, Wanted } from "./shared.js";

export const lineAheadMm = 120;
export const lineHalfMm = 350;
export const ringMm = 300;
export const ringEveryMm = 700;
export const ringsMost = 20;
export const stepEveryMs = 200;
export const lapMostMs = 300_000;
export const loopLeastMm = 1200;
export const loopAwayMm = 500;
export const finishLeastMm = 600;
export const stillMm = 2;
export const jumpMm = 300;

export type Spot = { x: number; y: number };
export type RaceDo = "start" | "finish" | "again" | "here" | "stop";
export const raceDoes: readonly RaceDo[] = ["start", "finish", "again", "here", "stop"];
export type LapEnd = "first" | "best" | "slower" | "missed";
export type RaceLast = { i: number; kind: LapEnd; ms: number; offMs: number };
export type RaceSeen = {
  v: 1;
  n: number;
  racing: boolean;
  lined: boolean;
  start: Place | null;
  finish: Place | null;
  rings: Spot[];
  next: number;
  lapMs: number | null;
  best: { ms: number; top: number; path: Step[] } | null;
  last: RaceLast | null;
  laps: number;
};
export type RaceNo = "no robot" | "no place" | "no lap" | "too short" | "nothing kept" | "not lined up";
export type Race = {
  tick(look: Look, tallies: Pick<Tallies, "boot" | "reports">): void;
  act(what: RaceDo): RaceNo | null;
  off(): void;
  count(): number;
  seen(): RaceSeen;
};

const whole = (degrees: number): number => ((degrees % 360) + 360) % 360;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const along = (t: number, { x, y, turn }: Place): Step => [t, x, y, turn];
const start: Place = { x: 0, y: lineAheadMm, turn: 0 };

export function onCourse(from: Place, at: Place): Place {
  const angle = radians(from.turn);
  const [across, ahead] = [at.x - from.x, at.y - from.y];
  return { x: across * Math.cos(angle) - ahead * Math.sin(angle), y: across * Math.sin(angle) + ahead * Math.cos(angle), turn: whole(at.turn - from.turn) };
}

export function offCourse(from: Place, at: Place): Place {
  const angle = radians(from.turn);
  return { x: Math.round(from.x + at.x * Math.cos(angle) + at.y * Math.sin(angle)), y: Math.round(from.y - at.x * Math.sin(angle) + at.y * Math.cos(angle)), turn: Math.round(whole(at.turn + from.turn)) % 360 };
}

export function crossed(line: Place, was: Spot, is: Spot): { share: number; forwards: boolean } | null {
  const before = onCourse(line, { ...was, turn: 0 });
  const after = onCourse(line, { ...is, turn: 0 });
  if (before.y < 0 === after.y < 0) return null;
  const share = before.y / (before.y - after.y);
  return Math.abs(before.x + share * (after.x - before.x)) > lineHalfMm ? null : { share, forwards: before.y < 0 };
}

export function passed(ring: Spot, was: Spot, is: Spot): boolean {
  const [x, y] = [is.x - was.x, is.y - was.y];
  const long = x * x + y * y;
  const share = long === 0 ? 0 : Math.min(1, Math.max(0, ((ring.x - was.x) * x + (ring.y - was.y) * y) / long));
  return Math.hypot(was.x + share * x - ring.x, was.y + share * y - ring.y) <= ringMm;
}

export function ringsAlong(path: readonly Step[]): Spot[] {
  const far = [0];
  for (let i = 1; i < path.length; i += 1) far.push((far[i - 1] as number) + Math.hypot((path[i] as Step)[1] - (path[i - 1] as Step)[1], (path[i] as Step)[2] - (path[i - 1] as Step)[2]));
  const all = far.at(-1) ?? 0;
  const count = Math.min(ringsMost, Math.max(1, Math.round(all / ringEveryMm) - 1));
  return Array.from({ length: count }, (_, i) => {
    const want = (all * (i + 1)) / (count + 1);
    const [, x, y] = path[far.findIndex((one) => one >= want)] as Step;
    return { x, y };
  });
}

type Lap = { at: number; path: Step[]; next: number; far: number; away: number; top: number; movedAt: number };

export function createRace(options: { now: () => number; store: Pick<RaceStore, "read" | "keep"> }): Race {
  const { now, store } = options;
  let count = randomInt(1, 1_000_000);
  let which: Wanted = "real";
  let boot: string | null = null;
  let reports = -1;
  let place: Place | null = null;
  let racing = false;
  let fresh: { anchor: Place; boot: string } | null = null;
  let lined: { anchor: Place; boot: string } | null = null;
  let held = false;
  let was: { spot: Place; at: number } | null = null;
  let lap: Lap | null = null;
  let last: RaceLast | null = null;
  let ends = 0;
  let laps = 0;
  let top = 0;

  const kept = (): RaceKept | null => (fresh === null ? store.read(which) : null);
  const anchor = (): Place | null => {
    const one = fresh ?? kept();
    if (one === null || which === "real") return one?.boot === boot ? one.anchor : null;
    return fresh === null && lined?.boot === boot ? lined.anchor : one.anchor;
  };
  const changed = (): void => void (count += 1);
  const drop = (): void => {
    was = null;
    if (lap === null) return;
    lap = null;
    changed();
  };
  const stop = (): void => {
    if (racing) changed();
    racing = false;
    fresh = null;
    lap = null;
    was = null;
    last = null;
    laps = 0;
  };
  const go = (): void => {
    racing = true;
    lap = null;
    was = null;
    last = null;
    laps = 0;
    changed();
  };
  const begin = (at: number, spot: Place): void => {
    lap = { at, path: [[0, Math.round(spot.x), Math.round(spot.y), Math.round(spot.turn)]], next: 0, far: 0, away: 0, top, movedAt: at };
    changed();
  };
  const ended = (kind: LapEnd, ms: number, offMs = 0): void => {
    ends += 1;
    last = { i: ends, kind, ms, offMs };
    lap = null;
    changed();
  };
  const step = (one: Lap, at: number, spot: Place): void => void one.path.push([Math.round(at - one.at), Math.round(spot.x), Math.round(spot.y), Math.round(spot.turn)]);
  const finish = (one: Lap, ms: number, line: Place | null): void => {
    laps += 1;
    const from = anchor();
    const course = kept();
    const best = { ms, top: one.top, path: one.path };
    if (from === null || boot === null) return drop();
    if (course === null) {
      fresh = null;
      lined = null;
      store.keep(which, { anchor: from, boot, finish: line, rings: ringsAlong(one.path), best });
      return ended("first", ms);
    }
    const offMs = ms - course.best.ms;
    if (offMs < 0) store.keep(which, { ...course, best });
    ended(offMs < 0 ? "best" : "slower", ms, Math.abs(offMs));
  };

  const move = (at: number, spot: Place): void => {
    const before = was;
    was = { spot, at };
    if (before === null) return;
    const went = Math.hypot(spot.x - before.spot.x, spot.y - before.spot.y);
    if (went > Math.max(jumpMm, at - before.at)) return drop();
    const between = (share: number): { at: number; spot: Place } => ({ at: before.at + share * (at - before.at), spot: { x: before.spot.x + share * (spot.x - before.spot.x), y: before.spot.y + share * (spot.y - before.spot.y), turn: spot.turn } });
    const course = kept();
    const line = course?.finish ?? null;
    const overStart = crossed(start, before.spot, spot);
    if (lap !== null) {
      const one = lap;
      one.top = Math.max(one.top, top);
      one.far += went;
      one.away = Math.max(one.away, Math.hypot(spot.x - start.x, spot.y - start.y));
      if (went > stillMm) one.movedAt = at;
      const rings = course?.rings ?? [];
      while (one.next < rings.length && passed(rings[one.next] as Spot, before.spot, spot)) {
        one.next += 1;
        changed();
      }
      const round = course === null ? one.far >= loopLeastMm && one.away >= loopAwayMm : one.next === rings.length;
      const late = at - one.at > lapMostMs;
      const over = !round || late ? null : line === null ? overStart : crossed(line, before.spot, spot);
      if (over !== null) {
        const end = between(over.share);
        step(one, end.at, end.spot);
        finish(one, Math.round(end.at - one.at), null);
      } else if (overStart !== null) {
        if (one.next < rings.length && one.far >= loopLeastMm) ended("missed", Math.round(at - one.at));
        else drop();
        was = { spot, at };
      } else if (late) {
        drop();
        was = { spot, at };
      } else if (at - one.at - (one.path.at(-1)?.[0] ?? 0) >= stepEveryMs) step(one, at, spot);
    }
    if (overStart?.forwards === true && lap === null) {
      const from = between(overStart.share);
      begin(from.at, from.spot);
    }
  };

  return {
    tick(look, tallies) {
      if (look.want !== which) {
        stop();
        which = look.want;
        reports = -1;
        changed();
      }
      top = look.setup.top;
      const there = look.on && look.robot?.there === true;
      place = there ? look.at : null;
      if (boot !== tallies.boot) {
        boot = tallies.boot;
        drop();
        changed();
      }
      const holds = store.read(which) !== null;
      if (held && !holds) changed();
      held = holds;
      if (racing && fresh === null && !holds) stop();
      const from = anchor();
      if (!racing || from === null || place === null) return void (was = null);
      if (tallies.reports === reports) return;
      reports = tallies.reports;
      move(now() - (look.robot?.ageMs ?? 0), onCourse(from, place));
    },
    act(what) {
      if (what === "stop") {
        stop();
        return null;
      }
      if (what === "again") {
        if (racing && fresh === null) return null;
        if (store.read(which) === null) return "nothing kept";
        const old = fresh;
        fresh = null;
        if (anchor() === null) {
          fresh = old;
          return "not lined up";
        }
        go();
        return null;
      }
      if (boot === null) return "no robot";
      if (place === null) return "no place";
      if (what === "start") {
        fresh = { anchor: place, boot };
        go();
        return null;
      }
      if (what === "here") {
        const one = store.read(which);
        if (one === null) return "nothing kept";
        fresh = null;
        if (which === "pretend") lined = { anchor: place, boot };
        else store.keep(which, { ...one, anchor: place, boot });
        go();
        return null;
      }
      if (fresh === null) return kept()?.finish == null ? "no lap" : null;
      if (lap === null || was === null) return "no lap";
      if (lap.far < finishLeastMm) return "too short";
      const { spot } = was;
      const ms = Math.round(lap.movedAt - lap.at);
      lap.path = [...lap.path.filter(([t]) => t < ms), [ms, Math.round(spot.x), Math.round(spot.y), Math.round(spot.turn)]];
      finish(lap, ms, spot);
      return null;
    },
    off() {
      stop();
      boot = null;
      place = null;
      reports = -1;
    },
    count: () => count,
    seen() {
      const from = anchor();
      const course = kept();
      const put = (at: Place): Place => offCourse(from as Place, at);
      return {
        v: 1,
        n: count,
        racing,
        lined: from !== null,
        start: from === null ? null : put(start),
        finish: from === null || course?.finish == null ? null : put(course.finish),
        rings: from === null ? [] : (course?.rings ?? []).map((ring) => put({ ...ring, turn: 0 })).map(({ x, y }) => ({ x, y })),
        next: lap?.next ?? 0,
        lapMs: lap === null ? null : Math.round(now() - lap.at),
        best: course === null ? null : { ms: course.best.ms, top: course.best.top, path: from === null ? [] : course.best.path.map(([t, x, y, turn]) => along(t, put({ x, y, turn }))) },
        last,
        laps,
      };
    },
  };
}
