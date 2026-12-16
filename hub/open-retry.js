// @ts-check
export const openRetryMs = [1_000, 3_000, 8_000, 15_000];
export const openRetrying = "Couldn't reach the hub. Trying again...";
export const openGaveUp = "Couldn't reach the hub. Reload the page to try again.";

/**
 * @param {number} tries
 * @returns {{ wait: number | null, says: string }}
 */
export function openRetry(tries) {
  const wait = Number.isInteger(tries) && tries >= 0 ? (openRetryMs[tries] ?? null) : null;
  return { wait, says: wait === null ? openGaveUp : openRetrying };
}

export const featuresRetryMs = [3_000, 10_000, 30_000];

/**
 * @param {number} tries
 * @returns {number}
 */
export function featuresRetry(tries) {
  return featuresRetryMs[Math.min(Math.max(tries, 0), featuresRetryMs.length - 1)];
}
