// @ts-check
import { openIds } from "./sections.js";

export const sendEveryMs = 60_000;
export const mostInBatch = 40;
export const mostEach = 200;

/**
 * @param {{ guest: () => boolean | null, send: (opens: Record<string, number>) => Promise<number | null> }} deps
 */
export function createOpens(deps) {
  /** @type {Map<string, number>} */
  const waiting = new Map();
  let sending = false;
  let forgotten = 0;

  /**
   * @param {string} id
   * @param {number} [times]
   */
  const add = (id, times = 1) => {
    if (openIds.includes(id)) waiting.set(id, Math.min(mostEach, (waiting.get(id) ?? 0) + times));
  };

  return {
    waiting: () => waiting.size > 0,
    /** @param {string} id */
    count(id) {
      if (deps.guest() !== true) add(id);
    },
    forget() {
      waiting.clear();
      forgotten += 1;
    },
    async flush() {
      const guest = deps.guest();
      if (guest === true) waiting.clear();
      if (guest !== false || sending || waiting.size === 0) return;
      const batch = Object.fromEntries([...waiting].slice(0, mostInBatch));
      for (const id of Object.keys(batch)) waiting.delete(id);
      sending = true;
      const run = forgotten;
      const status = await deps.send(batch);
      sending = false;
      if (run !== forgotten) return;
      if (status === null || status >= 500 || status === 401) for (const [id, times] of Object.entries(batch)) add(id, times);
    },
  };
}
