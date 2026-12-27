// @ts-check
import { isProjectorView, projectorLine } from "./projector-card.js";

/**
 * @typedef {import("./projector-card.js").ProjectorView & { id: string, name: string, kind?: "lg" }} TvView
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
    return (tv.kind === undefined || tv.kind === "lg") && typeof tv.id === "string" && idPattern.test(tv.id) && typeof tv.name === "string" && tv.name.length <= 24 && namePattern.test(tv.name);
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

/**
 * @param {TvView} tv
 * @param {(at: string) => string} timeOf
 * @returns {string}
 */
export function tvLine(tv, timeOf) {
  const thing = tvThing(tv.name);
  if (tv.kind === "lg") {
    if (tv.busy === "asking") return `Asking ${thing} to let the hub in...`;
    if (tv.busy === "ok") return `Look at ${thing}: it's asking whether to let the hub in. Press OK with its remote, within two minutes.`;
    if (tv.busy === null && !tv.paired && tv.problem === null) return `Not paired with the hub yet. Switch ${thing} on, press Pair, then press OK on the TV.`;
    if (tv.busy === null && !tv.paired && tv.problem !== null) return `${tv.problem}.`;
  }
  return projectorLine(tv, timeOf, thing);
}

/**
 * @param {"lg" | undefined} kind
 * @param {string} thing
 * @param {"on" | "off" | "open"} doing
 * @returns {string | null}
 */
export function waitingWords(kind, thing, doing) {
  if (kind !== "lg") return null;
  return doing === "off" ? `Asking ${thing} to switch off...` : `Trying ${thing}. If it's off, waking it can take ten seconds...`;
}

/**
 * @param {Record<string, unknown>} reply
 * @returns {string}
 */
export function openedWords(reply) {
  if (reply.told === true) return "The TV says it's opening the wall. If it shows a certificate warning or a pairing code, that's once for this address.";
  if (reply.told === false) return "Asked it to open the wall, but it didn't answer. If nothing shows, try again.";
  return openedLine;
}

export const openedLine = "Asked it to open the hub. If nothing shows, it may have no browser for the link.";
