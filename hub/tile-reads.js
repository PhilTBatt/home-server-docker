// @ts-check

/** @type {Map<string, { read: unknown, at?: string | null } | null>} */
const seen = new Map();
let heard = () => {};

/**
 * @param {() => void} run
 */
export function onTileRead(run) {
  heard = run;
}

/**
 * @param {string} card
 * @param {unknown} read
 * @param {string | null} [at]
 */
export function tileRead(card, read, at = null) {
  seen.set(card, at === null ? { read } : { read, at });
  heard();
}

/**
 * @param {string} card
 */
export function tileFailed(card) {
  seen.set(card, null);
  heard();
}

/**
 * @param {string} card
 */
export function forgetTile(card) {
  if (seen.delete(card)) heard();
}

/**
 * @param {string} card
 * @returns {{ read: unknown, at?: string | null } | null | undefined}
 */
export function tileSeen(card) {
  return seen.get(card);
}

export function forgetTiles() {
  seen.clear();
}
