import { randomBytes } from "node:crypto";
import { cantDrive, controlsFor, noSticks, walkersOf, type Controls, type Sticks } from "./controls.js";
import type { EvolverTask } from "./evolver.js";
import { readGait, type Gait } from "./gait.js";
import type { Robot } from "./model.js";

export const sticksEveryMs = 25;
export const askWaitMs = 25_000;
export const heardMs = 1_500;
export const quietMs = 180_000;
export const drivePageMs = 43_200_000;
export const tickMs = 1_000;
export const beatEvery = 10;
export const mostScreens = 4;
export const mostGaits = 30;
export const learnAgainEvery = 10;
export const restingBelow = 0.12;
export const mostHeld = 31;

export type Ended = "left" | "quiet" | "stopped" | "shut" | "again";
export type PadSeen = "there" | "none" | "old";
export type Drivable = { id: string; name: string; rev: number; robot: Robot };
export type Driving = { key: string; robot: Drivable; controls: Controls; gait: Gait | null; since: string };
export type ToScreen = { drive: string } | { pad: PadSeen } | { s: Sticks; a: number } | { gait: Gait | null } | { controls: Controls } | { end: Ended };
export type Told = { on: boolean; every: number; rev: number; real?: true };
export type RealDrive = { on: () => boolean; stop: () => void; sticks: (sticks: Sticks, held: number) => void };
export type Screen = { send: (message: ToScreen) => void; beat: () => void; close: () => void };
export type DriveParts = {
  up: () => boolean;
  shut: () => boolean;
  held?: () => boolean;
  task: (task: EvolverTask) => Promise<Record<string, unknown> | null>;
  ended?: (why: Ended, robot: Drivable) => void;
  now?: () => number;
  every?: (ms: number, work: () => void) => () => void;
  key?: () => string;
};
export type Drive = {
  start(robot: Drivable, kept: Controls | null): Driving;
  current(): Driving | null;
  stop(why: Ended): boolean;
  controls(id: string, kept: Controls | null): void;
  sticks(sticks: Sticks, again: number, held?: number | null): Told;
  ask(after: number, gone: (leave: () => void) => void, waitMs?: number): Promise<Told>;
  pressed(): void;
  moving(): void;
  look(): void;
  pad(): PadSeen;
  join(real: RealDrive): void;
  screen(screen: Screen): () => void;
  close(): void;
};

export function createDrive(parts: DriveParts): Drive {
  const now = parts.now ?? (() => Date.now());
  const key = parts.key ?? (() => randomBytes(4).toString("hex"));
  const every =
    parts.every ??
    ((ms: number, work: () => void) => {
      const timer = setInterval(work, ms);
      timer.unref();
      return () => clearInterval(timer);
    });
  let going: Driving | null = null;
  let rev = 0;
  let movedAt = 0;
  let heardAt = -Infinity;
  let askedAt = -Infinity;
  let pressedAt = -Infinity;
  let known = false;
  let held = false;
  let joined: RealDrive | null = null;
  let real = false;
  let learning = "";
  let unlearnt: Driving | null = null;
  let asking = 0;
  let again = 0;
  let ticks = 0;
  let padWas: PadSeen = "none";
  let untick: (() => void) | null = null;
  let waiting: (() => void)[] = [];
  const screens: Screen[] = [];
  const gaits = new Map<string, Gait>();

  const told = (): Told => ({ on: (going !== null || real) && !held, every: sticksEveryMs, rev, ...(real && !held ? { real: true as const } : {}) });
  const tellAll = (message: ToScreen): void => {
    for (const screen of [...screens]) screen.send(message);
  };
  const changed = (): void => {
    rev += 1;
    for (const wake of waiting.splice(0)) wake();
  };
  const look = (): void => {
    const driven = joined?.on() === true;
    const next = (going !== null || driven) && parts.held?.() === true;
    if (next === held && driven === real) return;
    real = driven;
    held = next;
    if (held) tellAll({ s: noSticks, a: again });
    changed();
  };
  const pad = (): PadSeen => {
    const at = now();
    if (asking > 0 || at - heardAt < heardMs || at - askedAt < heardMs) return "there";
    return !known && at - pressedAt < quietMs ? "old" : "none";
  };
  const end = (why: Ended): void => {
    if (going === null) return;
    const was = going;
    going = null;
    untick?.();
    untick = null;
    tellAll({ end: why });
    for (const screen of screens.splice(0)) screen.close();
    changed();
    parts.ended?.(why, was.robot);
  };
  const current = (): Driving | null => {
    if (going === null) return null;
    if (parts.shut()) end("shut");
    else if (!parts.up()) end("left");
    else if (now() - movedAt >= quietMs) end("quiet");
    return going;
  };
  const tick = (): void => {
    if (current() === null) return;
    look();
    const seen = pad();
    if (seen !== padWas) tellAll({ pad: (padWas = seen) });
    ticks += 1;
    if (ticks % beatEvery === 0) for (const screen of [...screens]) screen.beat();
    if (ticks % learnAgainEvery === 0 && going !== null && unlearnt === going) learn(going);
  };
  const notYet = (driving: Driving, asked: string): void => {
    if (going !== driving || markOf(driving) !== asked) return;
    unlearnt = driving;
    tellAll({ gait: null });
  };
  const markOf = (driving: Driving): string => `${driving.key} ${driving.robot.id} ${driving.robot.rev} ${walkersOf(driving.robot.robot, driving.controls).map(Number).join("")}`;
  const learn = (driving: Driving): void => {
    const walkers = walkersOf(driving.robot.robot, driving.controls);
    if (!walkers.includes(true)) return;
    const asked = markOf(driving);
    const mark = asked.slice(driving.key.length + 1);
    const kept = gaits.get(mark);
    if (kept !== undefined) {
      driving.gait = kept;
      tellAll({ gait: kept });
      return;
    }
    if (learning === asked) return;
    learning = asked;
    void parts
      .task({ kind: "gait", robot: driving.robot.robot, walkers })
      .then((got) => {
        const gait = got === null ? null : readGait(got.gait);
        if (gait === null) return notYet(driving, asked);
        gaits.set(mark, gait);
        for (const oldest of [...gaits.keys()].slice(0, -mostGaits)) gaits.delete(oldest);
        if (going !== driving || markOf(driving) !== asked) return;
        driving.gait = gait;
        unlearnt = null;
        tellAll({ gait });
      })
      .catch(() => notYet(driving, asked))
      .finally(() => {
        if (learning === asked) learning = "";
      });
  };

  return {
    start(robot, kept) {
      end("again");
      joined?.stop();
      const driving: Driving = { key: key(), robot, controls: controlsFor(robot.robot, kept), gait: null, since: new Date(now()).toISOString() };
      going = driving;
      movedAt = now();
      again = 0;
      ticks = 0;
      padWas = pad();
      untick = every(tickMs, tick);
      held = false;
      changed();
      look();
      learn(driving);
      return driving;
    },
    current,
    stop(why) {
      if (going === null) return false;
      end(why);
      return true;
    },
    controls(id, kept) {
      if (going === null || going.robot.id !== id) return;
      const next = controlsFor(going.robot.robot, kept);
      if (cantDrive(going.robot.robot, next) !== null) return;
      const before = markOf(going);
      going.controls = next;
      if (markOf(going) !== before) going.gait = unlearnt = null;
      tellAll({ controls: next });
      learn(going);
    },
    sticks(sticks, count, buttons = null) {
      heardAt = now();
      known = true;
      if (current() === null) {
        look();
        if (real && !held && buttons !== null) joined?.sticks(sticks, buttons);
        return told();
      }
      look();
      if (held) {
        if (count !== again) tellAll({ s: noSticks, a: (again = count) });
        return told();
      }
      if (count !== again || sticks.some((value) => Math.abs(value) > restingBelow)) movedAt = heardAt;
      again = count;
      if (padWas !== "there") tellAll({ pad: (padWas = "there") });
      tellAll({ s: sticks, a: count });
      return told();
    },
    ask(after, gone, waitMs = askWaitMs) {
      current();
      askedAt = now();
      known = true;
      if (rev !== after || waitMs <= 0) return Promise.resolve(told());
      asking += 1;
      return new Promise((resolve) => {
        let done = false;
        const finish = (): void => {
          if (done) return;
          done = true;
          asking -= 1;
          askedAt = now();
          stopTimer();
          waiting = waiting.filter((one) => one !== finish);
          resolve(told());
        };
        const timer = setTimeout(finish, waitMs);
        timer.unref();
        const stopTimer = (): void => clearTimeout(timer);
        waiting.push(finish);
        gone(() => {
          if (done) return;
          finish();
          if (asking === 0) askedAt = heardAt = -Infinity;
        });
      });
    },
    pressed() {
      if (pad() !== "there") pressedAt = now();
    },
    moving() {
      movedAt = now();
    },
    look,
    pad,
    join(next) {
      joined = next;
      look();
    },
    screen(screen) {
      const driving = current();
      if (driving === null) {
        screen.send({ end: "left" });
        screen.close();
        return () => undefined;
      }
      while (screens.length >= mostScreens) screens.shift()?.close();
      screens.push(screen);
      screen.send({ drive: driving.key });
      screen.send({ pad: pad() });
      screen.send({ controls: driving.controls });
      if (driving.gait !== null || unlearnt === driving) screen.send({ gait: driving.gait });
      return () => {
        const at = screens.indexOf(screen);
        if (at !== -1) screens.splice(at, 1);
      };
    },
    close() {
      end("shut");
      changed();
    },
  };
}

export function readSticks(value: unknown): { sticks: Sticks; again: number; held: number | null } | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !["a,s", "a,b,s"].includes(Object.keys(value).sort().join(","))) return null;
  const { a, s, b } = value as { a: unknown; s: unknown; b?: unknown };
  if ("b" in value && (typeof b !== "number" || !Number.isInteger(b) || b < 0 || b > mostHeld)) return null;
  if (typeof a !== "number" || !Number.isInteger(a) || a < 0 || a > 1_000_000) return null;
  if (!Array.isArray(s) || s.length !== noSticks.length) return null;
  if (!s.every((one, at) => typeof one === "number" && Number.isFinite(one) && one <= 1 && one >= (at < 4 ? -1 : 0))) return null;
  return { sticks: s as unknown as Sticks, again: a, held: typeof b === "number" ? b : null };
}
