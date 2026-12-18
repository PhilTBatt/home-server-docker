// @ts-check

export const lockdownTitle = "Locked down";
export const lockdownHint = "Only the phone can undo it";

/**
 * @param {{ lockdown?: unknown } | null | undefined} picture
 * @param {{ lockdown?: unknown } | null} [jarvis]
 * @returns {boolean}
 */
export function lockedDown(picture, jarvis = null) {
  return picture?.lockdown === true || jarvis?.lockdown === true;
}

/**
 * @param {boolean} resting
 * @param {{ lockdown?: unknown } | null | undefined} picture
 * @param {{ lockdown?: unknown } | null} [jarvis]
 * @returns {boolean}
 */
export function restsLocked(resting, picture, jarvis = null) {
  return resting || lockedDown(picture, jarvis);
}

/**
 * @template T
 * @param {T[]} list
 * @param {{ lockdown?: unknown } | null | undefined} picture
 * @param {{ lockdown?: unknown } | null} [jarvis]
 * @returns {T[]}
 */
export function lockedTargets(list, picture, jarvis = null) {
  return lockedDown(picture, jarvis) ? [] : list;
}
