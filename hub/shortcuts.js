// @ts-check

/**
 * @typedef {"talk" | "note" | "find"} Shortcut
 */

/** @type {Readonly<Record<string, Shortcut>>} */
const asked = { "#talk": "talk", "#note": "note", "#find": "find" };

export const talkReady = "Hold the microphone below while you talk, then let go.";
export const talkAsleep = "Jarvis isn't running on the server right now, so there's no one to hear it.";

/**
 * @param {string} hash
 * @returns {Shortcut | null}
 */
export function shortcutIn(hash) {
  return asked[hash] ?? null;
}
