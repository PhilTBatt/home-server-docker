// @ts-check

export const lowPowerClass = "low-power";
export const lowTopEveryMs = 15 * 60_000;

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function isLowPower(picture) {
  return typeof picture === "object" && picture !== null && !Array.isArray(picture) && /** @type {{ lowPower?: unknown }} */ (picture).lowPower === true;
}

/**
 * @param {unknown} picture
 * @param {number} normalMs
 * @returns {number}
 */
export function topEvery(picture, normalMs) {
  return isLowPower(picture) ? Math.max(normalMs, lowTopEveryMs) : normalMs;
}

/**
 * @param {boolean} reduced
 * @param {unknown} picture
 * @returns {boolean}
 */
export function stillNow(reduced, picture) {
  return reduced || isLowPower(picture);
}
