// @ts-check

/**
 * @typedef {{ minCutoff: number, beta: number, dCutoff: number }} OneEuroOptions
 * @typedef {{ filter: (value: number, t: number, unit?: number, calm?: number) => number, value: () => number, speed: () => number, reset: () => void }} OneEuro
 * @typedef {{ filter: (x: number, y: number, t: number, unit?: number, calm?: number) => void, x: () => number, y: () => number, vx: () => number, vy: () => number, reset: () => void }} OneEuroPoint
 */

export const oneEuroDefaults = Object.freeze({ minCutoff: 1, beta: 0.01, dCutoff: 1 });
export const gapLeastMs = 0.5;

/**
 * @param {number} cutoff
 * @param {number} seconds
 * @returns {number}
 */
export function smoothingShare(cutoff, seconds) {
  if (!(cutoff > 0) || !(seconds > 0)) return 1;
  const r = 2 * Math.PI * cutoff * seconds;
  return r / (r + 1);
}

/**
 * @param {Partial<OneEuroOptions>} [options]
 * @returns {OneEuro}
 */
export function createOneEuro(options = {}) {
  const minCutoff = options.minCutoff ?? oneEuroDefaults.minCutoff;
  const beta = options.beta ?? oneEuroDefaults.beta;
  const dCutoff = options.dCutoff ?? oneEuroDefaults.dCutoff;
  let started = false;
  let last = 0;
  let held = 0;
  let rate = 0;
  return {
    filter(value, t, unit = 1, calm = 1) {
      if (!started) {
        started = true;
        last = t;
        held = value;
        rate = 0;
        return held;
      }
      const gap = t - last;
      if (!(gap >= gapLeastMs)) return held;
      const seconds = gap / 1000;
      last = t;
      const scale = unit > 0 ? unit : 1;
      const raw = (value - held) / seconds / scale;
      rate += smoothingShare(dCutoff, seconds) * (raw - rate);
      const share = smoothingShare(minCutoff * calm + beta * Math.abs(rate), seconds);
      held += share * (value - held);
      return held;
    },
    value: () => held,
    speed: () => rate,
    reset() {
      started = false;
      held = 0;
      rate = 0;
    },
  };
}

/**
 * @param {Partial<OneEuroOptions>} [options]
 * @returns {OneEuroPoint}
 */
export function createOneEuroPoint(options = {}) {
  const minCutoff = options.minCutoff ?? oneEuroDefaults.minCutoff;
  const beta = options.beta ?? oneEuroDefaults.beta;
  const dCutoff = options.dCutoff ?? oneEuroDefaults.dCutoff;
  let started = false;
  let last = 0;
  let hx = 0;
  let hy = 0;
  let rx = 0;
  let ry = 0;
  return {
    filter(x, y, t, unit = 1, calm = 1) {
      if (!started) {
        started = true;
        last = t;
        hx = x;
        hy = y;
        rx = 0;
        ry = 0;
        return;
      }
      const gap = t - last;
      if (!(gap >= gapLeastMs)) return;
      const seconds = gap / 1000;
      last = t;
      const scale = unit > 0 ? unit : 1;
      const d = smoothingShare(dCutoff, seconds);
      rx += d * ((x - hx) / seconds / scale - rx);
      ry += d * ((y - hy) / seconds / scale - ry);
      const share = smoothingShare(minCutoff * calm + beta * Math.hypot(rx, ry), seconds);
      hx += share * (x - hx);
      hy += share * (y - hy);
    },
    x: () => hx,
    y: () => hy,
    vx: () => rx,
    vy: () => ry,
    reset() {
      started = false;
      hx = 0;
      hy = 0;
      rx = 0;
      ry = 0;
    },
  };
}
