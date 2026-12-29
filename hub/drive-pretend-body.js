// @ts-check
import { times } from "./drive-shared.js";
import { keptOut, onRug } from "./drive-pretend-room.js";

/** @typedef {import("./drive-shared.js").Wheels} Wheels */
/** @typedef {import("./drive-pretend-room.js").Place} Place */
/** @typedef {{ wheels: Wheels, shares: readonly number[], trim: readonly number[], flip: readonly boolean[], cut?: number | null }} Told */

export const flatOut = 345;
export const arm = 76;
export const size = 95;
export const deadBand = 45;
export const pulseReach = 455;
export const stopPoints = Object.freeze([0.15, -0.1, 0.1]);
export const onCarpet = Object.freeze({ speed: 0.95, lagMs: 150, stick: 0.09, wander: 0.007 });
export const onWood = Object.freeze({ speed: 0.965, lagMs: 80, stick: 0.03, wander: 0.004 });
const wanderMs = 1500;
const angles = [-60, 60, 180].map((one) => (one * Math.PI) / 180);

/**
 * @param {number} share
 * @param {number} trim
 * @param {number} stopPoint
 * @returns {number}
 */
export function motor(share, trim, stopPoint) {
  if (share === 0) return 0;
  const pulse = Math.sign(share) * (deadBand + Math.abs(share) * pulseReach) + trim + stopPoint;
  return Math.abs(pulse) <= deadBand ? 0 : Math.sign(pulse) * Math.min(1.05, (Math.abs(pulse) - deadBand) / pulseReach);
}

/**
 * @param {readonly number[]} wheels
 * @returns {{ drive: number, slide: number, spin: number }}
 */
export function moved(wheels) {
  if (wheels.length === 2) {
    const [left = 0, right = 0] = wheels;
    return { drive: (left + right) / 2, slide: 0, spin: (left - right) / 2 };
  }
  const sum = (/** @type {(one: number, angle: number) => number} */ part) => wheels.reduce((all, one, i) => all + part(one, angles[i] ?? 0), 0);
  return { drive: (-2 / 3) * sum((one, angle) => one * Math.sin(angle)), slide: (2 / 3) * sum((one, angle) => one * Math.cos(angle)), spin: sum((one) => one) / 3 };
}

/**
 * @param {Place} at
 * @param {{ drive: number, slide: number, spin: number }} by
 * @param {number} ms
 * @returns {Place}
 */
export function stepped(at, by, ms) {
  const turned = ((by.spin * flatOut) / arm) * (ms / 1000) * (180 / Math.PI);
  const angle = ((at.turn + turned / 2) * Math.PI) / 180;
  const far = (flatOut * ms) / 1000;
  return {
    x: at.x + (by.drive * Math.sin(angle) + by.slide * Math.cos(angle)) * far,
    y: at.y + (by.drive * Math.cos(angle) - by.slide * Math.sin(angle)) * far,
    turn: (((at.turn + turned) % 360) + 360) % 360,
  };
}

/**
 * @param {number} was
 * @param {number} want
 * @param {number} lagMs
 * @param {number} ms
 * @returns {number}
 */
function eased(was, want, lagMs, ms) {
  return was + (want - was) * (1 - Math.exp(-ms / (Math.abs(want) > Math.abs(was) ? lagMs : 50)));
}

/** @param {{ random?: () => number, place?: Place }} [from] */
export function createBody({ random = Math.random, place = { x: 0, y: 0, turn: 0 } } = {}) {
  let at = { ...place };
  let thinks = { x: 0, y: 0, turn: 0 };
  /** @type {Wheels} */
  let wheels = "two";
  /** @type {number[]} */
  let shares = [0, 0];
  let speeds = [0, 0, 0];
  let guessed = [0, 0, 0];
  let slips = [0, 0, 0];
  let nod = 0;
  let wasDrive = 0;
  let gone = 0;
  let bumps = 0;
  /** @type {string | null} */
  let touching = null;

  return {
    at: () => at,
    thinks: () => thinks,
    wheels: () => shares,
    nod: () => nod,
    gone: () => gone,
    bumps: () => bumps,
    touching: () => touching,
    moving: () => speeds.some((one) => Math.abs(one) > 0.01),
    /**
     * @param {number} ms
     * @param {Told} told
     */
    step(ms, told) {
      const swapping = told.wheels !== wheels;
      const to = swapping ? shares.map(() => 0) : told.shares;
      shares = shares.map((was, i) => {
        const want = to[i] ?? 0;
        const slower = Math.abs(want) < Math.abs(was) || was * want < 0;
        const most = ms / (slower ? times.rampDownMs : times.rampUpMs);
        return want > was ? Math.min(want, was + most) : Math.max(want, was - most);
      });
      if (swapping && shares.every((one) => one === 0)) {
        wheels = told.wheels;
        shares = wheels === "two" ? [0, 0] : [0, 0, 0];
        speeds = [0, 0, 0];
        guessed = [0, 0, 0];
      }
      const floor = onRug(at.x, at.y) ? onCarpet : onWood;
      const still = !speeds.some((one) => Math.abs(one) > 0.01);
      const wants = shares.map((share, i) => told.cut === i ? 0 : motor(told.flip[i] === true ? -share : share, told.trim[i] ?? 0, stopPoints[i] ?? 0));
      const stuck = still && !wants.some((one) => Math.abs(one) > floor.stick);
      slips = slips.map((was) => was + (-was * ms) / wanderMs + floor.wander * Math.sqrt((2 * ms) / wanderMs) * (random() + random() + random() - 1.5) * 2);
      speeds = speeds.map((was, i) => {
        const want = stuck ? 0 : (wants[i] ?? 0) * floor.speed;
        const next = eased(was, want, floor.lagMs, ms);
        return want === 0 && Math.abs(next) < 0.01 ? 0 : next;
      });
      guessed = guessed.map((was, i) => eased(was, (shares[i] ?? 0) * onCarpet.speed, onCarpet.lagMs, ms));
      const by = moved(shares.map((_, i) => (speeds[i] ?? 0) * (1 + (slips[i] ?? 0))));
      const next = stepped(at, by, ms);
      const { x, y, touched } = keptOut(next.x, next.y, size);
      gone += Math.hypot(x - at.x, y - at.y);
      if (touched !== null && touched !== touching) bumps += 1;
      touching = touched;
      at = { x, y, turn: next.turn };
      thinks = stepped(thinks, moved(shares.map((_, i) => guessed[i] ?? 0)), ms);
      const push = ((by.drive - wasDrive) / ms) * 1000;
      wasDrive = by.drive;
      nod += (Math.min(4, Math.max(-4, push * 1.1)) - nod) * Math.min(1, ms / 90);
    },
  };
}
