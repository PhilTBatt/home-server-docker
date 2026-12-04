// @ts-check
import { pageLeftMs } from "./wall-cards.js";

/**
 * @typedef {{ id: string, how: "keep" | "for" | "leave", by: "words" | "jarvis" | "claude", ageMs: number, leftMs: number | null, leave?: "nudge" | "fallback" }} WallPin
 * @typedef {import("./wall-cards.js").Opened} Opened
 * @typedef {{ text: string, how: WallPin["how"] | "loop" }} PinLine
 */

export const pinHows = ["keep", "for", "leave"];
export const pinBys = ["words", "jarvis", "claude"];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSpan(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * @param {unknown} view
 * @returns {WallPin | null}
 */
export function pinOf(view) {
  if (!isObject(view) || !isObject(view.pin)) return null;
  const pin = view.pin;
  if (typeof pin.id !== "string" || !/^[a-z]{1,20}$/.test(pin.id)) return null;
  if (typeof pin.how !== "string" || !pinHows.includes(pin.how)) return null;
  if (typeof pin.by !== "string" || !pinBys.includes(pin.by)) return null;
  if (!isSpan(pin.ageMs) || !(pin.leftMs === null || isSpan(pin.leftMs))) return null;
  if (pin.leave !== undefined && pin.leave !== "nudge" && pin.leave !== "fallback") return null;
  return /** @type {WallPin} */ (pin);
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function minutesLeftText(ms) {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes <= 1) return "a minute left";
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h left` : `${hours} h ${rest} min left`;
}

/**
 * @param {WallPin | null} pin
 * @param {Opened | null} opened
 * @param {number} now
 * @returns {PinLine | null}
 */
export function pinLine(pin, opened, now) {
  if (pin === null || opened === null || opened.here || opened.page.id !== pin.id) return null;
  if (pin.how === "keep") return { text: "Kept up", how: "keep" };
  const left = minutesLeftText(pageLeftMs(opened, now));
  if (pin.how === "leave") return { text: pin.leave === "nudge" ? "Up till you leave" : `Up till you leave · ${left}`, how: "leave" };
  return { text: `Kept up · ${left}`, how: "for" };
}

/**
 * @param {unknown} view
 * @returns {PinLine | null}
 */
export function loopLine(view) {
  if (!isObject(view) || !isObject(view.show) || view.show.loop !== true) return null;
  const gap = view.show.gapSeconds;
  if (typeof gap !== "number" || !Number.isInteger(gap) || gap < 1) return { text: "On a loop", how: "loop" };
  return { text: `On a loop · every ${gap % 60 === 0 ? `${gap / 60} min` : `${gap} s`}`, how: "loop" };
}
