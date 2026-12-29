// @ts-check
import { limits, mix, times } from "./drive-shared.js";
import { createBody, deadBand, pulseReach } from "./drive-pretend-body.js";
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
export const volts = Object.freeze({ good: 5.6, flat: 4.1, starting: 0.3, turning: 0.1 });
export const startingMs = 200;
export const pulse = Object.freeze({ still: 1500, everyMs: 20, restMs: 1000 });
const faces = Object.freeze({ two: [1, -1, 1], three: [1, 1, 1] });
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
  /** @type {number | null} */
  let cut = null;
  let restMs = Infinity;
  let least = Infinity;
  let lookedMs = 0;
  let pulsed = [false, false, false];
  let started = [0, 0, 0];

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

  const supply = () => (low ? volts.flat : volts.good) - body.wheels().reduce((all, one, i) => (one === 0 || i === cut ? all : all + (clock - (started[i] ?? 0) < startingMs ? volts.starting : volts.turning)), 0);
  const told = () => {
    const shares = body.wheels();
    return shares.map((one, i) => {
      if (restMs >= pulse.restMs) return 0;
      const speed = one * (faces[shares.length === 2 ? "two" : "three"][i] ?? 1) * (order?.flip[i] === true ? -1 : 1);
      return Math.round(pulse.still + (order?.trim[i] ?? 0) + (speed === 0 ? 0 : Math.sign(speed) * deadBand + speed * pulseReach));
    });
  };
  /** @param {readonly number[]} was */
  const watch = (was) => {
    const shares = body.wheels();
    started = started.map((at, i) => ((was[i] ?? 0) === 0 && (shares[i] ?? 0) !== 0 ? clock : at));
    restMs = (order?.on === true && fresh()) || shares.some((one) => one !== 0) ? 0 : restMs + stepMs;
    least = Math.min(least, supply());
    lookedMs += stepMs;
    told().forEach((width, i) => {
      if (width > 0 && i !== cut) pulsed[i] = true;
    });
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
    /** @param {{ tipped?: boolean, low?: boolean, signal?: number | null }} faults */
    break(faults) {
      tipped = faults.tipped ?? tipped;
      low = faults.low ?? low;
      cut = faults.signal === undefined ? cut : faults.signal;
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
        const was = body.wheels();
        body.step(stepMs, { wheels, shares: mix(wheels, drive, slide, spin).map((one) => one * top), trim: order?.on ? order.trim : [0, 0, 0], flip: order?.flip ?? [false, false, false], cut });
        watch(was);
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
      const felt = body.wheels().map((_, i) => (lookedMs < pulse.everyMs ? null : pulsed[i] === true));
      const battery = Math.round(Math.min(least, supply()) * 10) / 10;
      least = Infinity;
      lookedMs = 0;
      pulsed = [false, false, false];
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
        battery,
        live: { told: told(), felt },
      };
    },
  };
}
