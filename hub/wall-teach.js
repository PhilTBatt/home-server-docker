// @ts-check

export const teachKeys = ["patch", "at", "what"];
export const teachWhatMost = 60;
export const teachSay = "Say \u201cteach me the last patch\u201d";

/**
 * @typedef {{ patch: string, at: string, what: string }} TeachCard
 * @typedef {{ title: string, what: string, say: string }} TeachView
 */

/**
 * @param {unknown} value
 * @returns {value is TeachCard}
 */
export function isTeachCard(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const card = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(card).length !== teachKeys.length || !teachKeys.every((key) => key in card)) return false;
  const { patch, at, what } = card;
  return (
    typeof patch === "string" &&
    /^\d{1,4}$/.test(patch) &&
    typeof at === "string" &&
    at.length <= 40 &&
    Number.isFinite(Date.parse(at)) &&
    typeof what === "string" &&
    [...what].length <= teachWhatMost &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(what)
  );
}

/**
 * @param {{ teach: unknown, opened: boolean, resting: boolean, bedtime: boolean, busy: boolean }} input
 * @returns {boolean}
 */
export function teachShown(input) {
  return isTeachCard(input.teach) && !input.opened && !input.resting && !input.bedtime && !input.busy;
}

/**
 * @param {TeachCard} card
 * @returns {TeachView}
 */
export function teachView(card) {
  return { title: `Patch ${card.patch} is in`, what: card.what, say: teachSay };
}
