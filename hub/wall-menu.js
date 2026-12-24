// @ts-check

export const padBubblePad = 3;
export const padKeepMs = 2_000;
export const refusedMostMs = 3_000;
export const refusedMostChars = 200;

/**
 * @typedef {{ said: string, leftMs: number }} Refused
 * @typedef {{ at: string | null, pick: number, more: number, refused?: Refused }} Pad
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {{ kind: "spot", key: string, box: Box }} PadTarget
 */

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/**
 * @param {unknown} value
 * @returns {value is Refused}
 */
function isRefused(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  return Object.keys(one).length === 2 && typeof one.said === "string" && one.said !== "" && one.said.length <= refusedMostChars && isCount(one.leftMs) && one.leftMs <= refusedMostMs;
}

/**
 * @param {unknown} value
 * @returns {value is Pad}
 */
export function isPad(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const pad = /** @type {Record<string, unknown>} */ (value);
  return Object.keys(pad).length === ("refused" in pad ? 4 : 3) && (!("refused" in pad) || isRefused(pad.refused)) && (pad.at === null || (typeof pad.at === "string" && /^[a-z]{1,20}$/.test(pad.at))) && isCount(pad.pick) && isCount(pad.more);
}

/**
 * @param {Pad | null} before
 * @param {Pad | null} now
 * @returns {{ pick: boolean, more: number }}
 */
export function padSteps(before, now) {
  if (before === null || now === null) return { pick: false, more: 0 };
  return { pick: now.pick > before.pick, more: now.more > before.more ? (now.more - before.more) % 2 : 0 };
}

/**
 * @param {Pad | null} pad
 * @param {number} now
 * @returns {{ said: string, until: number } | null}
 */
export function refusedFrom(pad, now) {
  return pad?.refused === undefined ? null : { said: pad.refused.said, until: now + pad.refused.leftMs };
}

/**
 * @param {{ said: string, until: number } | null} refused
 * @param {number} now
 * @param {boolean} locked
 * @returns {string}
 */
export function refusedNow(refused, now, locked) {
  return refused === null || locked || now >= refused.until ? "" : refused.said;
}

/**
 * @param {string} at
 * @returns {string}
 */
export function padKey(at) {
  return `page-${at}`;
}

/**
 * @param {string | null} at
 * @param {import("./wall-look-pen.js").LookSpot[]} spots
 * @param {{ kind: string, key: string }[]} have
 * @param {number} scale
 * @returns {PadTarget[]}
 */
export function menuSpots(at, spots, have, scale) {
  if (at === null) return [];
  const key = padKey(at);
  if (have.some((one) => one.kind === "spot" && one.key === key)) return [];
  const spot = spots.find((one) => one.key === key && one.open === at);
  return spot === undefined ? [] : [{ kind: "spot", key, box: { left: spot.box[0] * scale, top: spot.box[1] * scale, width: (spot.box[2] - spot.box[0]) * scale, height: (spot.box[3] - spot.box[1]) * scale } }];
}

/**
 * @param {string | null} at
 * @param {{ id: string, box: Box, panel: Box | null }[]} tiles
 * @returns {PadTarget[]}
 */
export function menuTiles(at, tiles) {
  if (at === null) return [];
  const own = tiles.find((tile) => tile.id === at);
  if (own !== undefined) return [{ kind: "spot", key: padKey(at), box: own.box }];
  const part = tiles.find((tile) => tile.panel !== null && tile.id.startsWith(at) && /^\d{1,2}$/.test(tile.id.slice(at.length)));
  return part === undefined || part.panel === null ? [] : [{ kind: "spot", key: padKey(at), box: part.panel }];
}

/**
 * @param {string | null} at
 * @param {{ kind: string, key: string, box: Box }[]} targets
 * @returns {{ x: number, y: number } | null}
 */
export function padSpot(at, targets) {
  if (at === null) return null;
  const key = padKey(at);
  const target = targets.find((one) => one.kind === "spot" && one.key === key);
  return target === undefined ? null : { x: Math.round(target.box.left + target.box.width / 2), y: Math.round(target.box.top + target.box.height / 2) };
}

/**
 * @param {{ x: number, y: number } | null} spot
 * @param {{ x: number, y: number }} point
 * @param {number} movedAt
 * @param {number} now
 * @returns {boolean}
 */
export function padAims(spot, point, movedAt, now) {
  return spot !== null && (spot.x !== point.x || spot.y !== point.y || now - movedAt >= padKeepMs);
}

/**
 * @param {string | null} at
 * @param {{ kind: string, key: string, box: Box }[]} targets
 * @returns {boolean}
 */
export function padShown(at, targets) {
  return padSpot(at, targets) !== null;
}

/**
 * @param {boolean} shown
 * @param {string} key
 * @returns {boolean}
 */
export function padHolds(shown, key) {
  return shown && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key);
}

/**
 * @param {boolean} newLook
 * @param {{ kind: string }[]} targets
 * @returns {"yes" | "no" | null}
 */
export function moreWord(newLook, targets) {
  if (!newLook) return null;
  return targets.some((one) => one.kind === "more") ? "yes" : "no";
}

/**
 * @param {"yes" | "no" | null} word
 * @returns {string}
 */
export function moreQuery(word) {
  return word === "yes" ? "&more=yes" : word === "no" ? "&more=no" : "";
}
