// @ts-check

/**
 * @typedef {"talk" | "note" | "find"} Shortcut
 */

/** @type {Readonly<Record<string, Shortcut>>} */
const asked = { "#talk": "talk", "#note": "note", "#find": "find" };

export const talkReady = "Hold the button while you talk, then let go.";
export const typeReady = "Type below, or hold the button while you talk.";
export const talkAsleep = "Jarvis isn't running on the server right now, so there's no one to hear it.";

/**
 * @param {boolean} asleep
 * @param {boolean} types
 * @returns {string}
 */
export function readyWords(asleep, types) {
  if (asleep) return talkAsleep;
  return types ? typeReady : talkReady;
}

/**
 * @param {string} hash
 * @returns {Shortcut | null}
 */
export function shortcutIn(hash) {
  return asked[hash] ?? null;
}
