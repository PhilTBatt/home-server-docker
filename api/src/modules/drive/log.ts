import { randomBytes } from "node:crypto";
import { selfId } from "./himself-shared.js";
import type { OffWhy, Tallies } from "./session.js";
import type { Look, Stopped, Wheels } from "./shared.js";

export const rowEveryMs = 100;
export const rowsMost = 6000;
export const echoesMost = 6000;
export const eventsMost = 500;
export const pauseAfterMs = 2000;
export const leastMovingMs = 1000;
export const slowFromMs = 250;
export const speedOverMs = 500;
export const aheadDegrees = 20;
export const packOffVolts = 2;
export const wallRun = { leastMm: 600, leastEchoes: 5, turnMost: 3, least: 0.3, most: 1.7, offMostMm: 25, apartMost: 0.08, leastRuns: 2 } as const;

export type LogWhy = OffWhy | "robot changed" | "robot restarted";
export type EventKind = "go" | "stop" | "top" | "wheels" | "view" | "driver" | "pause" | "late" | "clear";
export type LogEvent = { t: number; kind: EventKind; value: string | number | null };
export type Row = [t: number, x: number | null, y: number | null, turn: number | null, speed: number | null, drive: number, slide: number, spin: number, stopped: Stopped | null, backMs: number | null, sightMs: number | null];
export type EchoRow = [t: number, x: number, y: number, turn: number, a: number, mm: number | null];
export type Spread = { usual: number; worst: number; count: number };
export type Measured = {
  heldMs: number;
  movingMs: number;
  himselfMs?: number;
  reportsASecond: number | null;
  back: Spread | null;
  gapMs: number;
  lost: number;
  picturesASecond: number | null;
  sight: Spread | null;
  lateMs: number;
  nearestMm: number | null;
  nearStops: number;
  echoesHeard: number | null;
  starting: Spread | null;
  stopping: Spread | null;
  batteryLeast: number | null;
};
export type Guessed = { distanceMm: number; topMmS: number | null; meanMmS: number | null; turned: number };
export type WallCheck = { share: number; runs: number };
export type LogHead = { v: 1; id: string; started: string; lengthMs: number; robot: string; pretend: boolean; wheels: Wheels; top: number; why: LogWhy; measured: Measured; guessed: Guessed; wall: WallCheck | null };
export type LogBody = { everyMs: number; rows: Row[]; echoes: EchoRow[]; events: LogEvent[]; eventsLeftOut: number };
export type DriveLog = { head: LogHead; body: LogBody };

export function createSpread(): { add(value: number): void; read(): Spread | null } {
  const counts = new Map<number, number>();
  let all = 0;
  return {
    add(value) {
      const near = Math.round(Math.min(value, 60_000));
      counts.set(near, (counts.get(near) ?? 0) + 1);
      all += 1;
    },
    read() {
      if (all === 0) return null;
      const sorted = [...counts].sort((a, b) => a[0] - b[0]);
      const at = (share: number): number => {
        let left = Math.ceil(all * share);
        for (const [value, count] of sorted) if ((left -= count) <= 0) return value;
        return sorted.at(-1)?.[0] ?? 0;
      };
      return { usual: at(0.5), worst: at(0.95), count: all };
    },
  };
}

export function slopeOf(points: readonly (readonly [number, number])[]): { slope: number; fit: number } | null {
  const n = points.length;
  if (n < 2) return null;
  const middleX = points.reduce((sum, [x]) => sum + x, 0) / n;
  const middleY = points.reduce((sum, [, y]) => sum + y, 0) / n;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const [x, y] of points) {
    xx += (x - middleX) ** 2;
    xy += (x - middleX) * (y - middleY);
    yy += (y - middleY) ** 2;
  }
  return xx === 0 || yy === 0 ? null : { slope: xy / xx, fit: xy ** 2 / (xx * yy) };
}

const isLost = (stopped: Look["stopped"]): boolean => stopped === "quiet" || stopped === "no-robot";
const turnBetween = (from: number, to: number): number => ((to - from + 540) % 360) - 180;

const middleOf = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

export function createWallCheck(): { straight(at: { x: number; y: number; turn: number }, going: boolean): void; heard(at: { x: number; y: number }, a: number, mm: number | null): void; read(): WallCheck | null } {
  let from: { x: number; y: number; turn: number } | null = null;
  let points: [number, number][] = [];
  const shares: { share: number; mm: number }[] = [];
  const end = (): void => {
    const went = points.length < wallRun.leastEchoes ? 0 : (points.at(-1)?.[0] ?? 0) - (points[0]?.[0] ?? 0);
    const line = went >= wallRun.leastMm ? slopeOf(points) : null;
    const middleX = points.reduce((sum, [x]) => sum + x, 0) / points.length;
    const middleY = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
    const onLine = line !== null && points.every(([x, y]) => Math.abs(y - middleY - line.slope * (x - middleX)) <= wallRun.offMostMm);
    if (line !== null && onLine && -line.slope >= wallRun.least && -line.slope <= wallRun.most) shares.push({ share: -line.slope, mm: went });
    points = [];
    from = null;
  };
  return {
    straight(at, going) {
      if (from !== null && (!going || Math.abs(turnBetween(from.turn, at.turn)) > wallRun.turnMost)) end();
      if (from === null && going) from = at;
    },
    heard(at, a, mm) {
      if (from === null || a !== 0 || mm === null) return;
      const way = (from.turn * Math.PI) / 180;
      points.push([(at.x - from.x) * Math.sin(way) + (at.y - from.y) * Math.cos(way), mm]);
    },
    read() {
      end();
      const middle = middleOf(shares.map((one) => one.share));
      const alike = shares.filter((one) => Math.abs(one.share - middle) <= wallRun.apartMost);
      if (alike.length < wallRun.leastRuns || alike.length * 2 <= shares.length) return null;
      const all = alike.reduce((sum, one) => sum + one.mm, 0);
      return { share: Math.round((alike.reduce((sum, one) => sum + one.share * one.mm, 0) / all) * 1000) / 1000, runs: alike.length };
    },
  };
}

type Open = {
  id: string;
  started: string;
  robot: { id: string; name: string; pretend: boolean; boot: string };
  setup: { wheels: Wheels; top: number };
  t: number;
  at: number;
  stillMs: number;
  paused: number;
  rowAt: number;
  everyMs: number;
  rows: Row[];
  echoes: EchoRow[];
  events: LogEvent[];
  leftOut: number;
  heard: number;
  place: { x: number; y: number; turn: number } | null;
  trail: { t: number; far: number }[];
  far: number;
  turned: number;
  topMmS: number | null;
  speed: number | null;
  driver: string | null;
  himselfMs: number;
  parked: boolean;
  look: Look;
  tallies: Tallies;
  reports: number;
  pictures: number;
  seenMs: number;
  late: boolean;
  going: boolean;
  goAt: number | null;
  stopAt: number | null;
  measured: Pick<Measured, "heldMs" | "movingMs" | "gapMs" | "lost" | "lateMs" | "nearestMm" | "nearStops" | "batteryLeast">;
  pings: number;
  answered: number;
  back: ReturnType<typeof createSpread>;
  sight: ReturnType<typeof createSpread>;
  starting: ReturnType<typeof createSpread>;
  stopping: ReturnType<typeof createSpread>;
  wall: ReturnType<typeof createWallCheck>;
};

export type DriveRecorder = { tick(look: Look, tallies: Tallies, sightMs: number | null): void; end(why: LogWhy): void; drop(): void; current(): { id: string; t: number; resting: boolean } | null };

export function createRecorder(options: { now: () => number; date?: () => Date; newId?: () => string; done: (log: DriveLog) => void }): DriveRecorder {
  const { now } = options;
  const date = options.date ?? (() => new Date());
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  let open: Open | null = null;

  const say = (one: Open, kind: EventKind, value: LogEvent["value"]): void => {
    if (one.events.length >= eventsMost) one.leftOut += 1;
    else one.events.push({ t: one.t, kind, value });
  };
  const thin = <T>(list: T[]): T[] => list.filter((_, index) => index % 2 === 0);

  const begin = (look: Look, tallies: Tallies): Open => ({
    id: newId(),
    started: date().toISOString(),
    robot: { id: look.robot?.id ?? "", name: look.robot?.name ?? "", pretend: look.robot?.pretend === true, boot: tallies.boot ?? "" },
    setup: { wheels: look.setup.wheels, top: look.setup.top },
    t: 0,
    at: now(),
    stillMs: 0,
    paused: 0,
    rowAt: -Infinity,
    everyMs: rowEveryMs,
    rows: [],
    echoes: [],
    events: [],
    leftOut: 0,
    heard: look.echoes.at(-1)?.i ?? 0,
    place: look.at,
    trail: [{ t: 0, far: 0 }],
    far: 0,
    turned: 0,
    topMmS: null,
    speed: null,
    driver: look.driver?.id ?? null,
    himselfMs: 0,
    parked: false,
    look,
    tallies,
    reports: 0,
    pictures: 0,
    seenMs: 0,
    late: false,
    going: false,
    goAt: null,
    stopAt: null,
    measured: { heldMs: 0, movingMs: 0, gapMs: 0, lost: 0, lateMs: 0, nearestMm: null, nearStops: 0, batteryLeast: null },
    pings: 0,
    answered: 0,
    back: createSpread(),
    sight: createSpread(),
    starting: createSpread(),
    stopping: createSpread(),
    wall: createWallCheck(),
  });

  const end = (why: LogWhy): void => {
    const one = open;
    open = null;
    if (one === null || one.measured.movingMs < leastMovingMs) return;
    const seconds = (ms: number): number => ms / 1000;
    const perSecond = (count: number, ms: number): number | null => (ms < leastMovingMs ? null : Math.round((count / seconds(ms)) * 10) / 10);
    const { measured } = one;
    options.done({
      head: {
        v: 1,
        id: one.id,
        started: one.started,
        lengthMs: Math.round(one.t),
        robot: one.robot.name,
        pretend: one.robot.pretend,
        wheels: one.setup.wheels,
        top: one.setup.top,
        why,
        measured: {
          ...measured,
          ...(one.himselfMs > 0 ? { himselfMs: one.himselfMs } : {}),
          reportsASecond: perSecond(one.reports, one.t),
          back: one.back.read(),
          picturesASecond: perSecond(one.pictures, one.seenMs),
          sight: one.sight.read(),
          echoesHeard: one.pings === 0 ? null : Math.round((one.answered / one.pings) * 100) / 100,
          starting: one.starting.read(),
          stopping: one.stopping.read(),
        },
        guessed: { distanceMm: Math.round(one.far), topMmS: one.topMmS === null ? null : Math.round(one.topMmS), meanMmS: Math.round(one.far / seconds(measured.movingMs)), turned: Math.round(one.turned) },
        wall: one.wall.read(),
      },
      body: { everyMs: one.everyMs, rows: one.rows, echoes: one.echoes, events: one.events, eventsLeftOut: one.leftOut },
    });
  };

  const move = (one: Open, look: Look): number | null => {
    const { at } = look;
    if (at === null) return null;
    if (one.place !== null) {
      one.far += Math.hypot(at.x - one.place.x, at.y - one.place.y);
      one.turned += Math.abs(turnBetween(one.place.turn, at.turn));
    }
    one.place = at;
    one.trail.push({ t: one.t, far: one.far });
    while (one.trail.length > 2 && one.t - (one.trail[1]?.t ?? 0) >= speedOverMs) one.trail.shift();
    const first = one.trail[0];
    const over = one.t - (first?.t ?? 0);
    if (first === undefined || over < speedOverMs) return one.speed;
    const speed = ((one.far - first.far) / over) * 1000;
    one.topMmS = Math.max(one.topMmS ?? 0, speed);
    return Math.round(speed);
  };

  const notice = (one: Open, look: Look): void => {
    const was = one.look;
    if (was.stopped !== look.stopped) {
      if (look.stopped !== null) {
        if (!one.parked || look.stopped !== "let-go") say(one, "stop", look.stopped);
        one.parked = true;
        if (look.stopped === "near") one.measured.nearStops += 1;
        if (isLost(look.stopped) && !isLost(was.stopped)) one.measured.lost += 1;
      }
    }
    if (was.setup.top !== look.setup.top) say(one, "top", look.setup.top);
    if (was.setup.wheels !== look.setup.wheels) say(one, "wheels", look.setup.wheels);
    if (was.view !== look.view) say(one, "view", look.cameras.find((eye) => eye.id === look.view)?.name ?? null);
    if (look.driver !== null && look.driver.id !== one.driver) {
      one.driver = look.driver.id;
      say(one, "driver", look.driver.name);
    }
  };

  return {
    tick(look, tallies, sightMs) {
      const robot = look.robot;
      if (open !== null && open.robot.pretend !== (look.want === "pretend")) end("robot changed");
      if (!look.on || robot === null) return;
      if (open !== null && open.robot.id !== robot.id) end("robot changed");
      if (open !== null && open.robot.boot !== tallies.boot) end("robot restarted");
      const moving = look.stopped === null && look.driver !== null && (look.driver.drive !== 0 || look.driver.slide !== 0 || look.driver.spin !== 0);
      if (open === null) {
        if (!moving) return;
        open = begin(look, tallies);
        say(open, "driver", look.driver?.name ?? null);
        say(open, "go", null);
      }
      const one = open;
      const passed = now() - one.at;
      one.at = now();
      const turning = look.wheels.some((wheel) => wheel !== 0);
      const held = look.driver?.go === true && !look.menu;
      if (held || turning) one.stillMs = 0;
      else one.stillMs += passed;
      if (one.stillMs > pauseAfterMs) {
        one.paused += passed;
        one.look = { ...look, setup: one.look.setup, view: one.look.view };
        one.tallies = tallies;
        one.heard = look.echoes.at(-1)?.i ?? one.heard;
        one.late = false;
        return;
      }
      if (one.paused > 0) {
        say(one, "pause", Math.round(one.paused + pauseAfterMs));
        one.paused = 0;
      }
      one.t += passed;
      notice(one, look);
      if (moving && one.parked) {
        one.parked = false;
        say(one, "go", null);
      }

      const { measured } = one;
      const himself = look.driver?.id === selfId;
      if (held) {
        if (!himself) measured.heldMs += passed;
        measured.gapMs = Math.max(measured.gapMs, robot.ageMs);
      }
      if (moving) measured.movingMs += passed;
      if (moving && himself) one.himselfMs += passed;
      if (look.battery !== null && look.battery >= packOffVolts) measured.batteryLeast = Math.min(measured.batteryLeast ?? Infinity, look.battery);
      const fresh = tallies.reports > one.tallies.reports;
      one.reports += Math.max(0, tallies.reports - one.tallies.reports);
      if (fresh && robot.backMs !== null) one.back.add(robot.backMs);
      if (tallies.view !== null && tallies.view === one.tallies.view && sightMs !== null) {
        one.pictures += Math.max(0, tallies.pictures - one.tallies.pictures);
        one.seenMs += passed;
      }
      if (sightMs !== null && moving) {
        one.sight.add(sightMs);
        if (sightMs > slowFromMs) measured.lateMs += passed;
      }
      const late = sightMs !== null && sightMs > slowFromMs;
      if (late !== one.late && sightMs !== null) say(one, late ? "late" : "clear", late ? Math.round(sightMs) : null);
      one.late = late;

      if (moving !== one.going) {
        one.goAt = moving && !turning ? one.t : null;
        one.stopAt = !moving && turning && (look.stopped === null || look.stopped === "let-go" || look.stopped === "menu") ? one.t : null;
        one.going = moving;
      }
      if (one.goAt !== null && turning) {
        one.starting.add(one.t - one.goAt);
        one.goAt = null;
      }
      if (one.stopAt !== null && !turning) {
        one.stopping.add(one.t - one.stopAt);
        one.stopAt = null;
      }

      if (fresh) one.speed = move(one, look);
      else if (robot.ageMs > speedOverMs) one.speed = null;
      const straight = moving && look.wheels.length > 0 && (look.driver?.drive ?? 0) > 0;
      if (look.at !== null) one.wall.straight(look.at, straight);
      for (const echo of look.echoes) {
        if (echo.i <= one.heard) continue;
        one.heard = echo.i;
        one.pings += 1;
        if (echo.mm !== null) one.answered += 1;
        if (echo.mm !== null && Math.abs(echo.a) <= aheadDegrees) measured.nearestMm = Math.min(measured.nearestMm ?? Infinity, echo.mm);
        if (echo.at === null) continue;
        one.wall.heard(echo.at, echo.a, echo.mm);
        one.echoes.push([Math.round(one.t), echo.at.x, echo.at.y, echo.at.turn, echo.a, echo.mm]);
        if (one.echoes.length > echoesMost) one.echoes = thin(one.echoes);
      }

      if (one.t - one.rowAt >= one.everyMs) {
        one.rowAt = one.t;
        const { drive = 0, slide = 0, spin = 0 } = held ? (look.driver ?? {}) : {};
        one.rows.push([Math.round(one.t), look.at?.x ?? null, look.at?.y ?? null, look.at?.turn ?? null, one.speed, drive, slide, spin, look.stopped, robot.backMs, sightMs === null ? null : Math.round(sightMs)]);
        if (one.rows.length > rowsMost) {
          one.rows = thin(one.rows);
          one.everyMs *= 2;
        }
      }
      one.look = look;
      one.tallies = tallies;
    },
    end,
    drop: () => void (open = null),
    current: () => (open === null ? null : { id: open.id, t: Math.round(open.t), resting: open.paused > 0 }),
  };
}

