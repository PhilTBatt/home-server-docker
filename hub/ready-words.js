// @ts-check

import { talkAsleep, talkReady } from "./shortcuts.js";

export const typeReady = "Type below, or hold the button while you talk.";

/**
 * @param {boolean} asleep
 * @param {boolean} types
 * @returns {string}
 */
export function readyWords(asleep, types) {
  if (asleep) return talkAsleep;
  return types ? typeReady : talkReady;
}
