// @ts-check

export const refusedMostMs = 3_000;
export const refusedMostChars = 200;

/** @typedef {{ said: string, leftMs: number }} Refused */

/**
 * @param {unknown} value
 * @returns {value is Refused}
 */
function isRefused(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  return Object.keys(one).length === 2 && typeof one.said === "string" && one.said !== "" && one.said.length <= refusedMostChars && typeof one.leftMs === "number" && Number.isSafeInteger(one.leftMs) && one.leftMs >= 0 && one.leftMs <= refusedMostMs;
}

/**
 * @param {unknown} pad
 * @returns {Refused | null}
 */
export function refusedFrom(pad) {
  const refused = typeof pad === "object" && pad !== null ? /** @type {{ refused?: unknown }} */ (pad).refused : undefined;
  return isRefused(refused) ? refused : null;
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
