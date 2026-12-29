import type { RunDone } from "../gadgets/moves.js";

export const mostPlayers = 2;
export const leastRoundMs = 1_500;
export const mostRoundMs = 3_600_000;
export const lateMs = 1_000;
export const againLeastMs = 1_000;
export const unheardMs = 20_000;
export const unusedMs = 60_000;
export const leastMoved = 0.12;
export const playingShownMs = 180_000;
export const keepEveryMs = 5_000;
export const keysWho = "the wall's own keys";
export const mazeNotUp = "The marble maze isn't on the TV";
export const bothTaken = "Two are playing already";
export const startedSaid = "A new maze";

export type MazeHold = { slot: number; x: number; y: number; heardMs: number; keys?: true };
export type MazeRound = { n: number; seed: number; ageMs: number; slots: number[] };
export type MazeWon = { slot: number; ms: number; best: boolean };
export type MazeView = { seq: number; round: MazeRound | null; holds: MazeHold[]; won: MazeWon | null; best: number | null };
export type MazeSay = { start: number } | { done: number; slot: number; ms: number };
export type MazeParts = { open: (at: number) => number | null; keep?: (at: number, until: number) => void; best: { now: () => number | null; beat: (ms: number) => boolean }; guest?: () => boolean; seed?: () => number; now?: () => number };
export type Maze = {
  hold(who: string, x: number, y: number): void;
  tap(who: string): RunDone;
  say(what: MazeSay): boolean;
  keys(): void;
  up(): boolean;
  view(): MazeView;
  waitForChange(after: number, ms: number, signal: AbortSignal): Promise<void>;
};

type Player = { slot: number; x: number; y: number; heardAt: number; usedAt: number; noted: { x: number; y: number } };

export function isBest(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= leastRoundMs && value <= mostRoundMs;
}

export function readSay(text: string): MazeSay | null {
  const start = /^start:(\d{1,9})$/.exec(text);
  if (start !== null) return { start: Number(start[1]) };
  const done = /^done:(\d{1,9}):([12]):(\d{1,7})$/.exec(text);
  return done === null ? null : { done: Number(done[1]), slot: Number(done[2]), ms: Number(done[3]) };
}

const share = (value: number) => (Number.isFinite(value) ? Math.round(Math.max(-1, Math.min(1, value)) * 1000) / 1000 + 0 : 0);

export function createMaze(parts: MazeParts): Maze {
  const now = parts.now ?? (() => Date.now());
  const seed = parts.seed ?? (() => Math.floor(Math.random() * 0xffffffff));
  const players = new Map<string, Player>();
  const waiters = new Set<() => void>();
  let openedAt: number | null = null;
  let keptAt = -Infinity;
  let seq = 1;
  let rounds = 0;
  let round: { n: number; seed: number; at: number; slots: number[] } | null = null;
  let won: MazeWon | null = null;

  const stir = () => {
    seq++;
    for (const wake of [...waiters]) wake();
  };
  const there = (at: number): boolean => {
    const open = parts.open(at);
    if (open === openedAt) return open !== null;
    openedAt = open;
    players.clear();
    round = won = null;
    keptAt = -Infinity;
    stir();
    return open !== null;
  };
  const used = (at: number) => {
    if (at - keptAt < keepEveryMs) return;
    keptAt = at;
    parts.keep?.(at, at + playingShownMs);
  };
  const tidy = (at: number) => {
    for (const [who, one] of players) {
      if (players.size < 2 || (at - one.heardAt < unheardMs && at - one.usedAt < unusedMs)) continue;
      players.delete(who);
      if (round !== null) round.slots = round.slots.filter((slot) => slot !== one.slot);
      stir();
    }
  };
  const join = (who: string, at: number): Player | null => {
    const had = players.get(who);
    if (had !== undefined) return Object.assign(had, { heardAt: at, usedAt: at });
    if (players.size >= mostPlayers) return null;
    const slot = [...players.values()].some((one) => one.slot === 1) ? 2 : 1;
    const one: Player = { slot, x: 0, y: 0, heardAt: at, usedAt: at, noted: { x: 0, y: 0 } };
    players.set(who, one);
    return one;
  };
  const start = (at: number) => {
    round = { n: ++rounds, seed: seed(), at, slots: [...players.values()].map((one) => one.slot).sort() };
    won = null;
    used(at);
    stir();
  };
  const tap = (who: string, at: number): RunDone => {
    tidy(at);
    const one = join(who, at);
    if (one === null) return { ok: false, why: "nothing there", said: bothTaken };
    if (round === null || won !== null || at - round.at >= againLeastMs || !round.slots.includes(one.slot)) start(at);
    return { ok: true, said: startedSaid };
  };

  return {
    hold(who, x, y) {
      const at = now();
      if (!there(at)) return;
      const one = players.get(who);
      if (one === undefined) return;
      const next = { x: share(x), y: share(y) };
      if (Math.hypot(next.x - one.noted.x, next.y - one.noted.y) >= leastMoved) {
        one.noted = next;
        one.usedAt = at;
        used(at);
      }
      one.heardAt = at;
      if (next.x === one.x && next.y === one.y) return;
      Object.assign(one, next);
      stir();
    },
    tap(who) {
      const at = now();
      return there(at) ? tap(who, at) : { ok: false, why: "nothing there", said: mazeNotUp };
    },
    say(what) {
      const at = now();
      if (!there(at)) return false;
      if ("start" in what) return what.start === (round?.n ?? 0) && tap(keysWho, at).ok;
      if (round === null || won !== null || what.done !== round.n || !round.slots.includes(what.slot)) return false;
      if (!isBest(what.ms) || what.ms > at - round.at + lateMs) return false;
      won = { slot: what.slot, ms: what.ms, best: parts.guest?.() !== true && parts.best.beat(what.ms) };
      used(at);
      stir();
      return true;
    },
    keys() {
      const at = now();
      const one = players.get(keysWho);
      if (!there(at) || one === undefined) return;
      one.heardAt = one.usedAt = at;
      used(at);
    },
    up: () => there(now()),
    view() {
      const at = now();
      there(at);
      tidy(at);
      return {
        seq,
        round: round === null ? null : { n: round.n, seed: round.seed, ageMs: Math.max(0, at - round.at), slots: [...round.slots] },
        holds: [...players].map(([who, one]) => ({ slot: one.slot, x: one.x, y: one.y, heardMs: Math.max(0, at - one.heardAt), ...(who === keysWho ? { keys: true as const } : {}) })),
        won: won === null ? null : { ...won },
        best: parts.best.now(),
      };
    },
    waitForChange(after, ms, signal) {
      if (seq !== after || signal.aborted) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          waiters.delete(done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
  };
}
