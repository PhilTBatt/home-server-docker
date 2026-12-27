// @ts-check
import { limits, mix, times } from "./drive-shared.js";
import { createBody } from "./drive-pretend-body.js";
import { hear } from "./drive-pretend-ears.js";

/** @typedef {import("./drive-shared.js").Order} Order */
/** @typedef {import("./drive-shared.js").Report} Report */
/** @typedef {import("./drive-shared.js").Echo} Echo */
/** @typedef {import("./drive-pretend-room.js").Place} Place */

export const stepMs = 10;
export const pingMs = 90;
export const sweepReach = 45;
export const sweepStep = 15;
export const slowFrom = 400;
export const stopAt = 150;
export const straightAhead = 15;
export const heardForMs = 1300;
export const slowest = 0.3;
export const volts = Object.freeze({ good: 5.6, flat: 4.1 });
const farthest = 100000;
const within = (/** @type {number} */ mm) => Math.round(Math.min(farthest, Math.max(-farthest, mm))) + 0;
const still = Object.freeze({ drive: 0, slide: 0, spin: 0 });

/** @param {{ boot: string, random?: () => number, place?: Place }} from */
export function createRobot({ boot, random = Math.random, place }) {
  const body = createBody({ random, ...(place === undefined ? {} : { place }) });
  /** @type {Order | null} */
  let order = null;
  let clock = 0;
  let heardAt = -Infinity;
  let owed = 0;
  let sent = 0;
  let pingAt = 0;
  let a = -sweepReach;
  let way = sweepStep;
  /** @type {Echo[]} */
  let sweep = [];
  /** @type {Map<number, { mm: number, at: number }[]>} */
  const ahead = new Map();
  let tipped = false;
  let low = false;

  const nearest = () => {
    let best = Infinity;
    for (const list of ahead.values()) for (const one of list) if (clock - one.at <= heardForMs) best = Math.min(best, one.mm);
    return best;
  };
  const fresh = () => clock - heardAt <= times.robotStopMs;
  const blocked = () => order !== null && order.on && order.go && order.drive > 0 && nearest() <= stopAt;
  /** @returns {Report["stopped"]} */
  const stopped = () => {
    if (tipped) return "tipped";
    if (low) return "low";
    if (order === null || !order.on) return null;
    if (!fresh()) return "quiet";
    return blocked() ? "near" : null;
  };
  const wanted = () => {
    const why = stopped();
    if (order === null || !order.on || !order.go || (why !== null && why !== "near")) return still;
    const gap = nearest();
    const share = gap <= stopAt ? 0 : Math.min(1, slowest + ((1 - slowest) * (gap - stopAt)) / (slowFrom - stopAt));
    return { drive: order.drive > 0 ? order.drive * share : order.drive, slide: order.slide, spin: order.spin };
  };
  const ping = () => {
    const mm = tipped ? null : hear(body.at(), a, random);
    sweep.push({ a, mm });
    if (sweep.length > limits.sweepMost) sweep.shift();
    if (Math.abs(a) <= straightAhead) ahead.set(a, [...(ahead.get(a) ?? []), { mm: mm ?? Infinity, at: clock }].slice(-2));
    if (Math.abs(a + way) > sweepReach) way = -way;
    a += way;
  };

  return {
    boot,
    body,
    stopped,
    /** @param {Order} next */
    obey(next) {
      order = next;
      heardAt = clock;
    },
    /** @param {{ tipped?: boolean, low?: boolean }} faults */
    break(faults) {
      tipped = faults.tipped ?? tipped;
      low = faults.low ?? low;
    },
    tipped: () => tipped,
    ear: () => a,
    /** @param {number} ms */
    run(ms) {
      owed = Math.min(owed + ms, 1000);
      while (owed >= stepMs) {
        owed -= stepMs;
        clock += stepMs;
        const { drive, slide, spin } = wanted();
        const wheels = order?.wheels ?? "two";
        const top = (order?.top ?? 0) / 100;
        body.step(stepMs, { wheels, shares: mix(wheels, drive, slide, spin).map((one) => one * top), trim: order?.on ? order.trim : [0, 0, 0], flip: order?.flip ?? [false, false, false] });
        if (clock < pingAt || order?.on !== true) continue;
        pingAt = clock + pingMs;
        ping();
      }
    },
    /** @returns {Report} */
    report() {
      const { x, y, turn } = body.thinks();
      const said = sweep;
      sweep = [];
      sent += 1;
      return {
        v: 1,
        boot,
        n: sent,
        got: order?.n ?? 0,
        pretend: true,
        wheels: body.wheels().map((one) => Math.round(one * 100) / 100 + 0),
        stopped: stopped(),
        sweep: said,
        at: { x: within(x), y: within(y), turn: (Math.round(turn * 10) / 10) % 360 },
        battery: low ? volts.flat : volts.good,
      };
    },
  };
}
