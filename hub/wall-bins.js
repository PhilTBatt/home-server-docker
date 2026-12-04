// @ts-check

export const binsKeys = ["key", "title", "bins", "line", "note"];
export const binsMost = 4;
export const binsNoteMost = 80;

/**
 * @typedef {{ key: string, title: string, bins: string[], line: string, note: string | null }} BinsCard
 * @typedef {{ title: string, bins: string[], note: string }} BinsCardView
 */

const hidden = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;

/**
 * @param {unknown} text
 * @param {number} most
 * @returns {boolean}
 */
function plain(text, most) {
  return typeof text === "string" && [...text].length <= most && !hidden.test(text);
}

/**
 * @param {unknown} value
 * @returns {value is BinsCard}
 */
export function isBinsCard(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const card = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(card).length !== binsKeys.length || !binsKeys.every((key) => key in card)) return false;
  const { key, title, bins, line, note } = card;
  return typeof key === "string" && /^\d{4}-\d\d-\d\d$/.test(key) && plain(title, 40) && Array.isArray(bins) && bins.length >= 1 && bins.length <= binsMost && bins.every((one) => plain(one, 24)) && plain(line, 200) && (note === null || plain(note, binsNoteMost));
}

/**
 * @param {{ bins: unknown, opened: boolean, resting: boolean, bedtime: boolean, busy: boolean }} input
 * @returns {boolean}
 */
export function binsShown(input) {
  return isBinsCard(input.bins) && !input.opened && !input.resting && !input.bedtime && !input.busy;
}

/**
 * @param {BinsCard} card
 * @returns {BinsCardView}
 */
export function binsView(card) {
  return { title: card.title, bins: card.bins, note: card.note ?? "" };
}

/**
 * @param {string} name
 * @returns {string}
 */
export function binColour(name) {
  const colour = name.toLowerCase().split(" ")[0];
  return ["black", "green", "brown", "food"].includes(colour) ? colour : "other";
}
