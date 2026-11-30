// @ts-check

export const barsEveryMs = 250;
export const barsLimitMs = 2_000;
export const barsRetryMs = 5_000;
export const quietestScale = 0.35;
export const loudestScale = 1.6;

/**
 * @typedef {{ level: number | null }} WallLoudness
 * @typedef {{ on: boolean, musicOn: boolean, muted: boolean | null, still: boolean, hidden: boolean }} BarsState
 */

/**
 * @param {unknown} value
 * @returns {value is WallLoudness}
 */
export function isLoudness(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== "level") return false;
  const level = /** @type {{ level: unknown }} */ (value).level;
  return level === null || (typeof level === "number" && Number.isInteger(level) && level >= 0 && level <= 100);
}

/**
 * @param {BarsState} state
 * @returns {boolean}
 */
export function barsLive(state) {
  return state.on && state.musicOn && state.muted === false && !state.still && !state.hidden;
}

/**
 * @param {number} index
 * @returns {number}
 */
export function barShare(index) {
  return 0.55 + (((index * 29) % 16) / 15) * 0.45;
}

/**
 * @param {number} level
 * @returns {number}
 */
export function barsLoud(level) {
  return Math.round(Math.min(1, Math.max(0, level / 100)) * 100) / 100;
}

/**
 * @param {number} loud
 * @param {number} share
 * @returns {number}
 */
export function barScale(loud, share) {
  return quietestScale + (loudestScale - quietestScale) * loud * share;
}

/**
 * @param {{ read: (signal: AbortSignal) => Promise<unknown>, apply: (loud: number | null) => void, pause: (ms: number, signal: AbortSignal) => Promise<void>, everyMs?: number, retryMs?: number }} deps
 * @returns {{ set: (on: boolean) => void, running: () => boolean }}
 */
export function createBars(deps) {
  /** @type {AbortController | null} */
  let run = null;
  /** @param {AbortSignal} signal */
  const loop = async (signal) => {
    while (!signal.aborted) {
      let gap = deps.everyMs ?? barsEveryMs;
      try {
        const answer = await deps.read(signal);
        if (signal.aborted) return;
        if (answer === "off") {
          deps.apply(null);
          gap = deps.retryMs ?? barsRetryMs;
        } else deps.apply(isLoudness(answer) && answer.level !== null ? barsLoud(answer.level) : null);
      } catch {
        if (signal.aborted) return;
        deps.apply(null);
        gap = deps.retryMs ?? barsRetryMs;
      }
      await deps.pause(gap, signal);
    }
  };
  return {
    set(on) {
      if (on && run === null) {
        run = new AbortController();
        void loop(run.signal);
      } else if (!on && run !== null) {
        run.abort();
        run = null;
        deps.apply(null);
      }
    },
    running: () => run !== null,
  };
}
