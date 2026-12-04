// @ts-check

export const deliveriesCardKeys = ["count", "shops", "more"];
export const deliveriesShopsMost = 3;
export const deliveriesShopMost = 30;

/**
 * @typedef {{ count: number, shops: string[], more: number }} DeliveriesCard
 * @typedef {{ title: string, shops: string, more: string }} DeliveriesCardView
 */

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 99;
}

/**
 * @param {unknown} value
 * @returns {value is DeliveriesCard}
 */
export function isDeliveriesCard(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const card = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(card).length !== deliveriesCardKeys.length || !deliveriesCardKeys.every((key) => key in card)) return false;
  const { count, shops, more } = card;
  return (
    isCount(count) &&
    /** @type {number} */ (count) > 0 &&
    isCount(more) &&
    Array.isArray(shops) &&
    shops.length <= deliveriesShopsMost &&
    shops.every((shop) => typeof shop === "string" && shop.length > 0 && [...shop].length <= deliveriesShopMost && !/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/.test(shop))
  );
}

/**
 * @param {{ card: unknown, guest: boolean, opened: boolean, resting: boolean, bedtime: boolean, busy: boolean }} input
 * @returns {boolean}
 */
export function deliveriesCardShown(input) {
  return isDeliveriesCard(input.card) && !input.guest && !input.opened && !input.resting && !input.bedtime && !input.busy;
}

/**
 * @param {DeliveriesCard} card
 * @returns {DeliveriesCardView}
 */
export function deliveriesCardView(card) {
  const title = card.count === 1 ? "A delivery today" : `${card.count} deliveries today`;
  const named = card.shops.length;
  const unnamed = card.count - named - card.more;
  const shops = named === 0 ? (card.count === 1 ? "Out for delivery" : "Out for delivery or due today") : card.shops.join(" \u00b7 ");
  const rest = card.more + Math.max(0, unnamed);
  const more = named === 0 || rest === 0 ? "" : `and ${rest} more`;
  return { title, shops, more };
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @param {HTMLElement} node
 * @param {string} text
 */
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * @param {unknown} picture
 * @returns {{ card: unknown, guest: boolean, bedtime: boolean }}
 */
export function deliveriesOf(picture) {
  if (typeof picture !== "object" || picture === null || Array.isArray(picture)) return { card: undefined, guest: false, bedtime: false };
  const fields = /** @type {Record<string, unknown>} */ (picture);
  return { card: fields.deliveries, guest: fields.mode === "guest", bedtime: fields.phase === "bedtime" };
}

/**
 * @param {unknown} picture
 * @param {{ opened: boolean, resting: boolean, busy: boolean }} wall
 * @returns {boolean}
 */
export function showDeliveriesCard(picture, wall) {
  const box = part("dlv-card");
  const { card, guest, bedtime } = deliveriesOf(picture);
  const shown = deliveriesCardShown({ card, guest, bedtime, ...wall });
  if (box.hidden !== !shown) box.hidden = !shown;
  if (!shown || !isDeliveriesCard(card)) return false;
  const view = deliveriesCardView(card);
  setText(part("dlv-title"), view.title);
  setText(part("dlv-shops"), view.shops);
  const more = part("dlv-more");
  setText(more, view.more);
  more.hidden = view.more === "";
  return true;
}
