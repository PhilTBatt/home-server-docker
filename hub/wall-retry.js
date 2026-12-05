// @ts-check

export const retryDelaysMs = [2_000, 5_000, 15_000, 30_000];
export const retryNote = "Couldn't load this page. It tries again next time it opens.";

/**
 * @typedef {{ id: string | null, failures: number, nextAt: number, gaveUp: boolean }} DetailRetry
 */

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function isRetryWall(picture) {
  return typeof picture === "object" && picture !== null && !Array.isArray(picture) && /** @type {{ retry?: unknown }} */ (picture).retry === true;
}

/**
 * @param {number} failures
 * @returns {number | null}
 */
export function retryDelay(failures) {
  if (!Number.isInteger(failures) || failures < 1) return null;
  return retryDelaysMs[failures - 1] ?? null;
}

/**
 * @param {string} url
 * @param {number} tries
 * @returns {string}
 */
export function retryUrl(url, tries) {
  return tries < 1 ? url : `${url}?r=${tries}`;
}

/** @type {DetailRetry} */
export const noDetailRetry = { id: null, failures: 0, nextAt: Infinity, gaveUp: false };

/**
 * @param {DetailRetry} held
 * @param {string} id
 * @param {"ok" | "failed" | "refused"} outcome
 * @param {number} now
 * @returns {DetailRetry}
 */
export function afterDetail(held, id, outcome, now) {
  if (outcome !== "failed") return { ...noDetailRetry, id };
  const failures = (held.id === id ? held.failures : 0) + 1;
  const delay = retryDelay(failures);
  return delay === null ? { id, failures, nextAt: Infinity, gaveUp: true } : { id, failures, nextAt: now + delay, gaveUp: false };
}

/**
 * @param {DetailRetry} held
 * @param {string} id
 * @param {number} now
 * @returns {boolean}
 */
export function detailRetryDue(held, id, now) {
  return held.id === id && !held.gaveUp && now >= held.nextAt;
}

/**
 * @param {DetailRetry} held
 * @param {number} now
 * @returns {DetailRetry}
 */
export function detailReopened(held, now) {
  return held.gaveUp ? { id: held.id, failures: 0, nextAt: now, gaveUp: false } : held;
}

/**
 * @param {DetailRetry} held
 * @param {string} id
 * @returns {boolean}
 */
export function detailGaveUp(held, id) {
  return held.id === id && held.gaveUp;
}
