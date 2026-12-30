// @ts-check
import { makeMaze } from "./maze-make.js";
import { rollOn, setOff, stepSeconds, wallsOf } from "./maze-roll.js";

/** @typedef {{ slot: number, x: number, y: number, heardMs: number, keys?: true }} Hold */
/** @typedef {{ seq: number, round: { n: number, seed: number, ageMs: number, slots: number[] } | null, holds: Hold[], won: { slot: number, ms: number, best: boolean } | null, best: number | null }} MazeView */
/** @typedef {import("./maze-roll.js").Marble & { slot: number, turned: number }} Rolling */

export const quietMs = 1_500;
export const lostMs = 3_000;
export const aloneWaitMs = 700;
export const raceWaitMs = 3_000;
export const mostFrameMs = 100;
export const lateRoundMs = 2_000;
const smoothMs = 45;

/** @param {unknown} value @returns {value is number} */
const number = (value) => typeof value === "number" && Number.isFinite(value);
/** @param {unknown} value @returns {value is number} */
const slotted = (value) => value === 1 || value === 2;

/** @param {unknown} body @returns {body is MazeView} */
export function isMazeView(body) {
  const view = /** @type {MazeView | null} */ (body);
  if (typeof view !== "object" || view === null || !number(view.seq) || !Array.isArray(view.holds) || !(view.best === null || number(view.best))) return false;
  if (!view.holds.every((one) => slotted(one?.slot) && number(one.x) && number(one.y) && number(one.heardMs))) return false;
  if (view.won !== null && !(slotted(view.won?.slot) && number(view.won.ms))) return false;
  return view.round === null || (number(view.round?.n) && number(view.round.seed) && number(view.round.ageMs) && Array.isArray(view.round.slots) && view.round.slots.every(slotted));
}

/** @param {number} ms @returns {string} */
export function clockWords(ms) {
  const tenths = Math.floor(ms / 100 + 1e-6);
  const seconds = Math.floor(tenths / 10);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}.${tenths % 10}`;
}

/** @param {{ now: () => number, home?: (n: number, slot: number, ms: number) => void }} parts */
export function createPlay({ now, home = () => undefined }) {
  /** @type {MazeView | null} */
  let view = null;
  let heardAt = -Infinity;
  let maze = makeMaze(1);
  let walls = wallsOf(maze);
  let n = 0;
  /** @type {Rolling[]} */
  let marbles = [];
  let waitMs = 0;
  let steps = 0;
  let owed = 0;
  let over = false;
  let paused = false;
  let held = false;
  let lastAt = now();
  /** @type {Map<number, { x: number, y: number }>} */
  const tilts = new Map();
  const own = { x: 0, y: 0 };

  /** @param {number} slot @param {number} at @returns {{ x: number, y: number } | null} */
  const holdOf = (slot, at) => {
    const one = view?.holds.find((each) => each.slot === slot);
    if (one === undefined) return null;
    if (one.keys) return own;
    return at - heardAt > lostMs || one.heardMs >= quietMs ? null : one;
  };

  /** @param {{ slot: number, home: boolean, x: number, y: number }} one */
  const putHome = (one) => Object.assign(one, { home: true, x: maze.goal[0] + 0.5, y: maze.goal[1] + 0.5, vx: 0, vy: 0 });

  return {
    /** @param {MazeView} next */
    take(next) {
      view = next;
      heardAt = now();
      const { round, won } = next;
      if (round === null) {
        n = 0;
        marbles = [];
        over = false;
        return;
      }
      if (round.n !== n) {
        n = round.n;
        maze = makeMaze(round.seed);
        walls = wallsOf(maze);
        marbles = setOff(maze, Math.max(1, round.slots.length)).slice(0, won === null && round.ageMs > lateRoundMs ? 0 : round.slots.length).map((one, at) => ({ ...one, slot: round.slots[at], turned: 0 }));
        waitMs = round.slots.length > 1 ? raceWaitMs : aloneWaitMs;
        steps = 0;
        owed = 0;
        over = false;
        tilts.clear();
      }
      marbles = marbles.filter((one) => round.slots.includes(one.slot));
      if (won === null) return;
      over = true;
      for (const one of marbles) if (one.slot === won.slot && !one.home) putHome(one);
    },
    /** @param {boolean} [stopped] @returns {boolean} */
    step(stopped = false) {
      const at = now();
      const gone = Math.min(mostFrameMs, Math.max(0, at - lastAt));
      lastAt = at;
      held = stopped;
      if (n === 0 || over || marbles.length === 0) {
        paused = false;
        return false;
      }
      if (held) {
        paused = true;
        return false;
      }
      const holds = marbles.map((one) => holdOf(one.slot, at));
      paused = holds.every((one) => one === null);
      if (paused) return false;
      if (waitMs > 0) {
        waitMs = Math.max(0, waitMs - gone);
        return true;
      }
      const share = 1 - Math.exp(-gone / smoothMs);
      marbles.forEach((one, i) => {
        const was = tilts.get(one.slot) ?? { x: 0, y: 0 };
        const to = holds[i] ?? { x: 0, y: 0 };
        tilts.set(one.slot, { x: was.x + (to.x - was.x) * share, y: was.y + (to.y - was.y) * share });
      });
      owed += gone / 1000;
      while (owed >= stepSeconds && !over) {
        owed -= stepSeconds;
        steps++;
        for (const one of steps % 2 === 0 ? marbles : [...marbles].reverse()) {
          const got = rollOn(one, tilts.get(one.slot) ?? own, walls, maze);
          one.turned += Math.hypot(one.vx, one.vy) * stepSeconds;
          if (!got) continue;
          over = true;
          home(n, one.slot, Math.round(steps * stepSeconds * 1000));
          break;
        }
      }
      return true;
    },
    /** @param {{ x: number, y: number }} to */
    keys: (to) => void Object.assign(own, to),
    /** @returns {{ n: number, maze: import("./maze-make.js").Maze, marbles: readonly Rolling[], ms: number, waitMs: number, over: boolean, paused: boolean, held: boolean, race: boolean, won: MazeView["won"], best: number | null, tilt: { x: number, y: number }, keyed: boolean, heard: boolean }} */
    look() {
      const live = marbles.map((one) => tilts.get(one.slot)).filter((one) => one !== undefined);
      const mean = (/** @type {"x" | "y"} */ way) => (over || live.length === 0 ? 0 : live.reduce((sum, one) => sum + one[way], 0) / live.length);
      return { n, maze, marbles, ms: steps * stepSeconds * 1000, waitMs, over, paused, held: held && paused, race: marbles.length > 1, won: view?.won ?? null, best: view?.best ?? null, tilt: { x: mean("x"), y: mean("y") }, keyed: view?.holds.some((one) => one.keys) === true, heard: now() - heardAt <= lostMs };
    },
  };
}
