// @ts-check

/**
 * @typedef {"projector" | "tv"} ScreenKind
 * @typedef {"lively" | "calm" | "dim"} Calm
 * @typedef {{ id: string, kind: ScreenKind, inches: number, calm: Calm }} ScreenProfile
 */

export const screenKey = "wall-screen";
export const screenParam = "screen";
export const screenClass = "sp-screen";
export const dimClass = "sp-dim";
export const tvClass = "sp-tv";
export const stageWidth = 1280;
export const stageHeight = 720;
export const smallestZoom = 0.5;
export const biggestZoom = 4;

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+){0,3}$/;
const kinds = ["projector", "tv"];
const calms = ["lively", "calm", "dim"];

/**
 * @param {string} search
 * @param {string | null} saved
 * @returns {{ id: string | null, save: string | null | undefined }}
 */
export function screenIdFrom(search, saved) {
  const asked = new URLSearchParams(search).get(screenParam);
  if (asked === null) return { id: saved !== null && idPattern.test(saved) ? saved : null, save: undefined };
  if (asked === "") return { id: null, save: null };
  if (!idPattern.test(asked)) return { id: saved !== null && idPattern.test(saved) ? saved : null, save: undefined };
  return { id: asked, save: asked };
}

/**
 * @param {unknown} value
 * @returns {value is ScreenProfile}
 */
export function isProfile(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = /** @type {Record<string, unknown>} */ (value);
  return typeof one.id === "string" && idPattern.test(one.id) && typeof one.kind === "string" && kinds.includes(one.kind) && typeof one.inches === "number" && Number.isInteger(one.inches) && one.inches > 0 && typeof one.calm === "string" && calms.includes(one.calm);
}

/**
 * @param {unknown} picture
 * @param {string | null} id
 * @returns {ScreenProfile | null}
 */
export function profileFor(picture, id) {
  if (id === null || typeof picture !== "object" || picture === null) return null;
  const list = /** @type {{ screens?: unknown }} */ (picture).screens;
  if (!Array.isArray(list)) return null;
  const found = list.find((one) => isProfile(one) && one.id === id);
  return found === undefined ? null : /** @type {ScreenProfile} */ (found);
}

/**
 * @param {ScreenProfile | null} profile
 * @returns {boolean}
 */
export function usesCorners(profile) {
  return profile === null || profile.kind === "projector";
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {boolean}
 */
export function byFitButton(x, y, screenWidth, screenHeight) {
  return x > screenWidth * 0.75 && y > screenHeight * 0.7;
}

/**
 * @template {object} T
 * @param {T} picture
 * @param {ScreenProfile | null} profile
 * @returns {T}
 */
export function calmPicture(picture, profile) {
  if (profile === null || profile.calm === "lively") return picture;
  return { ...picture, lowPower: true };
}

/**
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {number}
 */
export function stageScale(screenWidth, screenHeight) {
  if (!(screenWidth > 0) || !(screenHeight > 0)) return 1;
  return Math.min(screenWidth / stageWidth, screenHeight / stageHeight);
}

/**
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {string}
 */
export function flatTransform(screenWidth, screenHeight) {
  const scale = stageScale(screenWidth, screenHeight);
  const left = (screenWidth - stageWidth * scale) / 2;
  const top = (screenHeight - stageHeight * scale) / 2;
  const round = (/** @type {number} */ value) => Number(value.toFixed(4));
  return `translate(${round(left)}px, ${round(top)}px) scale(${round(scale)})`;
}

/**
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {number}
 */
export function overlayZoom(screenWidth, screenHeight) {
  const scale = stageScale(screenWidth, screenHeight);
  return Number(Math.min(biggestZoom, Math.max(smallestZoom, scale)).toFixed(4));
}

/**
 * @param {string | null} id
 * @param {ScreenProfile | null} profile
 * @returns {Record<string, boolean>}
 */
export function screenClasses(id, profile) {
  return { [screenClass]: id !== null, [tvClass]: profile?.kind === "tv", [dimClass]: profile?.calm === "dim" };
}
