// @ts-check

/** @type {Map<string, { read: unknown } | null>} */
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
 */
export function tileRead(card, read) {
  seen.set(card, { read });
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
 * @returns {{ read: unknown } | null | undefined}
 */
export function tileSeen(card) {
  return seen.get(card);
}

export function forgetTiles() {
  seen.clear();
}
