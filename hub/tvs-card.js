// @ts-check
import { isProjectorView } from "./projector-card.js";

/**
 * @typedef {import("./projector-card.js").ProjectorView & { id: string, name: string }} TvView
 * @typedef {object} TvsView
 * @property {TvView[]} tvs
 * @property {boolean} openHub
 */

export const mostTvsShown = 5;
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+){0,3}$/;
const namePattern = /^[a-z0-9]+(?: [a-z0-9]+){0,3}$/;

/**
 * @param {unknown} reply
 * @returns {reply is TvsView}
 */
export function isTvsView(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return false;
  const view = /** @type {Record<string, unknown>} */ (reply);
  if (typeof view.openHub !== "boolean" || !Array.isArray(view.tvs) || view.tvs.length === 0 || view.tvs.length > mostTvsShown) return false;
  return view.tvs.every((/** @type {unknown} */ one) => {
    if (!isProjectorView(one)) return false;
    const tv = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (one));
    return typeof tv.id === "string" && idPattern.test(tv.id) && typeof tv.name === "string" && tv.name.length <= 24 && namePattern.test(tv.name);
  });
}

/**
 * @param {TvsView} view
 * @returns {TvView[]}
 */
export function otherTvs(view) {
  return view.tvs.filter((tv) => tv.id !== "projector");
}

/**
 * @param {string} name
 * @returns {string}
 */
export function tvTitle(name) {
  return `${name.slice(0, 1).toUpperCase()}${name.slice(1)} TV`;
}

/**
 * @param {string} name
 * @returns {string}
 */
export function tvThing(name) {
  return `the ${name} TV`;
}

export const openedLine = "Asked it to open the hub. If nothing shows, it may have no browser for the link.";
