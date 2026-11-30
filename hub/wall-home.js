// @ts-check

export const mostArrivals = 1e9;

/**
 * @param {unknown} picture
 * @returns {number | null}
 */
export function arrivedOf(picture) {
  if (typeof picture !== "object" || picture === null || !("arrived" in picture)) return null;
  const arrived = picture.arrived;
  return typeof arrived === "number" && Number.isSafeInteger(arrived) && arrived >= 0 && arrived <= mostArrivals ? arrived : null;
}

export const arrivalWakeMs = 60_000;

/**
 * @param {number | null} seen
 * @param {number | null} arrived
 * @returns {boolean}
 */
export function arrivedNow(seen, arrived) {
  return seen !== null && arrived !== null && arrived > seen;
}

/**
 * @template {{ rest: boolean }} L
 * @param {L} look
 * @param {number} arrivedAt
 * @param {number} now
 * @returns {L}
 */
export function wakeLook(look, arrivedAt, now) {
  return look.rest && now - arrivedAt < arrivalWakeMs ? { ...look, rest: false } : look;
}
