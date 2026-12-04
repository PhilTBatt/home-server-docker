// @ts-check

export const disruptionKeys = ["title", "kind", "summary", "way", "more"];
export const disruptionCaps = { title: 30, kind: 40, summary: 120, way: 200, more: 8 };
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;

/**
 * @typedef {{ title: string, kind: string, summary: string, way: string, more: number }} DisruptionCard
 * @typedef {{ title: string, kind: string, summary: string, way: string, more: string }} DisruptionView
 */

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function shortText(value, most) {
  return typeof value === "string" && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is DisruptionCard}
 */
export function isDisruptionCard(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const card = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(card).length !== disruptionKeys.length || !disruptionKeys.every((key) => key in card)) return false;
  return shortText(card.title, disruptionCaps.title) && card.title !== "" && shortText(card.kind, disruptionCaps.kind) && shortText(card.summary, disruptionCaps.summary) && shortText(card.way, disruptionCaps.way) && typeof card.more === "number" && Number.isInteger(card.more) && card.more >= 0 && card.more <= disruptionCaps.more;
}

/**
 * @param {{ card: unknown, morningOn: boolean, opened: boolean, resting: boolean, mode: string | null }} input
 * @returns {boolean}
 */
export function disruptionShown(input) {
  return isDisruptionCard(input.card) && input.morningOn && !input.opened && !input.resting && input.mode !== "guest";
}

/**
 * @param {DisruptionCard} card
 * @returns {DisruptionView}
 */
export function disruptionView(card) {
  return { title: card.title, kind: card.kind, summary: card.summary, way: card.way, more: card.more === 0 ? "" : `${card.more} more on your phone` };
}

/**
 * @param {{ disruption?: unknown, mode?: string | null } | null} picture
 * @param {{ opened: boolean, resting: boolean, morningOn: boolean }} state
 */
export function showDisruption(picture, state) {
  const box = document.getElementById("dsr-card");
  if (box === null) return;
  const on = disruptionShown({ card: picture?.disruption, morningOn: state.morningOn, opened: state.opened, resting: state.resting, mode: picture?.mode ?? null });
  if (box.hidden !== !on) box.hidden = !on;
  if (!on) return;
  const view = disruptionView(/** @type {DisruptionCard} */ (picture?.disruption));
  for (const [id, words] of [["dsr-title", view.title], ["dsr-kind", view.kind], ["dsr-summary", view.summary], ["dsr-way", view.way], ["dsr-more", view.more]]) {
    const part = document.getElementById(id);
    if (part !== null && part.textContent !== words) part.textContent = words;
    if (part !== null) part.hidden = words === "";
  }
  document.getElementById("dsr-way")?.classList.toggle("dsr-way-found", view.way.startsWith("Way round:"));
}
