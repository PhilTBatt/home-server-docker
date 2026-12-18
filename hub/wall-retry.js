// @ts-check

export const retryDelaysMs = [2_000, 5_000, 15_000, 30_000];
export const retryNote = "Couldn't load this page. It tries again next time it opens.";
export const gettingAfterMs = 1_000;
export const againEveryMs = 60_000;
export const gettingNote = "Getting this page.";
export const notBuiltNote = "This page couldn't be drawn. If it isn't built yet, run bash host/hub-build.sh on the server and it comes up by itself.";

/**
 * @typedef {{ id: string | null, failures: number, nextAt: number, gaveUp: boolean }} DetailRetry
 */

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

export const tellEveryMs = 60_000;
export const toldMost = 8;

/** @type {Map<string, number>} */
const told = new Map();

/**
 * @param {unknown} error
 * @returns {string}
 */
function reasonOf(error) {
  try {
    return error instanceof Error ? error.message : String(error);
  } catch {
    return "something that can't be put into words";
  }
}

/**
 * @param {() => void} run
 * @param {(...words: unknown[]) => void} [tell]
 * @param {() => number} [now]
 * @returns {boolean}
 */
export function carriedOn(run, tell = console.error, now = Date.now) {
  try {
    run();
    return true;
  } catch (error) {
    const words = reasonOf(error);
    const at = now();
    const last = told.get(words);
    if (last === undefined || at - last >= tellEveryMs) {
      told.delete(words);
      told.set(words, at);
      if (told.size > toldMost) for (const oldest of told.keys()) if (told.size > toldMost) told.delete(oldest);
      try {
        tell("the wall couldn't draw:", error);
      } catch {
        return false;
      }
    }
    return false;
  }
}

/**
 * @param {unknown} sent
 * @returns {boolean}
 */
export function isPicture(sent) {
  if (typeof sent !== "object" || sent === null) return false;
  const picture = /** @type {Record<string, unknown>} */ (sent);
  return typeof picture.at === "string" && typeof picture.clock === "string" && typeof picture.day === "string" && Array.isArray(picture.items) && Array.isArray(picture.timers);
}
