// @ts-check

/**
 * @typedef {{ open: boolean, seconds: number, refused: number }} PairOpenView
 */

export const pairOpenTickMs = 1000;

/**
 * @param {unknown} body
 * @returns {PairOpenView | null}
 */
export function readPairOpen(body) {
  if (typeof body !== "object" || body === null) return null;
  const { open, seconds, refused } = /** @type {Record<string, unknown>} */ (body);
  if (typeof open !== "boolean" || typeof seconds !== "number" || typeof refused !== "number") return null;
  if (!Number.isInteger(seconds) || seconds < 0 || !Number.isInteger(refused) || refused < 0) return null;
  return { open: open && seconds > 0, seconds, refused };
}

/**
 * @param {number} seconds
 * @returns {string}
 */
export function pairOpenLine(seconds) {
  if (seconds <= 0) return "Pairing is closed. Tap Pair a screen first, and the screen shows a code within a few seconds.";
  if (seconds <= 60) return "Pairing is open for less than a minute more. Type the code the screen shows.";
  return `Pairing is open for ${Math.ceil(seconds / 60)} more minutes. Type the code the screen shows.`;
}

/**
 * @param {number} refused
 * @returns {string}
 */
export function pairRefusedCount(refused) {
  if (refused <= 0) return "";
  const times = refused === 1 ? "once" : `${refused.toLocaleString("en-GB")} times`;
  return `A screen has asked for a code while pairing was closed ${times} since the hub's API last started. A screen left on its pairing page asks every few seconds.`;
}

/**
 * @param {number} until
 * @param {number} now
 * @returns {number}
 */
export function pairOpenSeconds(until, now) {
  return Math.max(0, Math.ceil((until - now) / 1000));
}
