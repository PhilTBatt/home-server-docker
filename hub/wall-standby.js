// @ts-check
import { emptyRestMs } from "./wall-presence.js";

export const wakingMs = 2500;
const idle = ["waiting", "done"];

/**
 * @typedef {{ jarvisSeq: number | null, activity: string | null, opened: string | null, movedAt: number, mode: string | null, playing: string | null, morningOn: boolean, timerSoon: boolean, fitting: boolean, arrived?: number | null, moved?: number, empty?: boolean }} Signs
 * @typedef {{ minutes: number | null, lastSignAt: number, now: number, signs: Signs }} RestAsk
 */

/**
 * @param {Signs} signs
 * @returns {string}
 */
export function signKey(signs) {
  return JSON.stringify([signs.jarvisSeq, signs.activity, signs.opened, signs.movedAt, signs.mode, signs.playing, signs.morningOn, signs.fitting, signs.timerSoon, signs.arrived ?? null, ...(signs.moved === undefined ? [] : [signs.moved])]);
}

/**
 * @param {string | null} activity
 * @returns {boolean}
 */
export function busy(activity) {
  return activity !== null && !idle.includes(activity);
}

/**
 * @param {RestAsk} ask
 * @returns {boolean}
 */
export function restingNow(ask) {
  const { minutes, signs } = ask;
  if (signs.morningOn || signs.opened !== null || signs.playing !== null || signs.timerSoon || signs.fitting || busy(signs.activity)) return false;
  if (signs.empty === true && ask.now - ask.lastSignAt >= emptyRestMs) return true;
  return minutes !== null && ask.now - ask.lastSignAt >= minutes * 60_000;
}

/**
 * @param {{ items: { needs: boolean }[] } | null} picture
 * @returns {string}
 */
export function restingLine(picture) {
  return picture !== null && picture.items.some((item) => item.needs) ? "Something needs a look" : "";
}
