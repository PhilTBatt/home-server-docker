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
