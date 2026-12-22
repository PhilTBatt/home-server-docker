// @ts-check
import { isLapseFrames, lapseFpsLeast, lapseFpsMost } from "./lapse.js";

export const lapseEveryMs = 60_000;
export const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
export const guestWords = "Hidden while guests are here";
export const noneWords = "No timelapse yet";
export const noneSub = "The next print with the camera on leaves one";
export const lapseWords = ["Finished", "Failed", "Stopped", "Ended", "Printing"];
const keys = "endedClock,fps,frames,guest,id,kind,name,word";

/**
 * @typedef {{ kind: "timelapse", guest: boolean, id: string | null, frames: number[], fps: number, name: string | null, word: string, endedClock: string | null }} LapsePage
 * @typedef {{ title: string, sub: string, play: { id: string, frames: number[], fps: number } | null }} LapseWallView
 */

/**
 * @param {unknown} value
 * @returns {value is LapsePage}
 */
export function isLapsePage(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const page = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(page).sort().join(",") !== keys || page.kind !== "timelapse" || typeof page.guest !== "boolean") return false;
  if (typeof page.fps !== "number" || !Number.isInteger(page.fps) || page.fps < lapseFpsLeast || page.fps > lapseFpsMost || !isLapseFrames(page.frames)) return false;
  if (!(page.name === null || (typeof page.name === "string" && page.name !== "" && [...page.name].length <= 80 && !hidden.test(page.name)))) return false;
  if (!(page.endedClock === null || (typeof page.endedClock === "string" && /^\d{2}:\d{2}$/.test(page.endedClock)))) return false;
  if (page.id === null) return page.frames.length === 0 && page.name === null && page.word === "" && page.endedClock === null;
  return !page.guest && typeof page.id === "string" && /^[0-9a-f]{12}$/.test(page.id) && page.frames.length >= 2 && typeof page.word === "string" && lapseWords.includes(page.word);
}

/**
 * @param {LapsePage} page
 * @returns {LapseWallView}
 */
export function lapseWallView(page) {
  if (page.guest) return { title: "Timelapse", sub: guestWords, play: null };
  if (page.id === null) return { title: noneWords, sub: noneSub, play: null };
  return { title: page.name ?? "The last print", sub: [page.endedClock === null ? page.word : `${page.word} ${page.endedClock}`, `${page.frames.length} pictures`].join(" · "), play: { id: page.id, frames: page.frames, fps: page.fps } };
}
