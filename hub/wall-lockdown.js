// @ts-check

export const lockdownTitle = "Locked down";
export const lockdownHint = "Only the phone can undo it";

/**
 * @param {{ lockdown?: unknown } | null | undefined} picture
 * @returns {boolean}
 */
export function lockedDown(picture) {
  return picture?.lockdown === true;
}

/**
 * @param {boolean} resting
 * @param {{ lockdown?: unknown } | null | undefined} picture
 * @returns {boolean}
 */
export function restsLocked(resting, picture) {
  return resting || lockedDown(picture);
}

/**
 * @template T
 * @param {T[]} list
 * @param {{ lockdown?: unknown } | null | undefined} picture
 * @returns {T[]}
 */
export function lockedTargets(list, picture) {
  return lockedDown(picture) ? [] : list;
}
