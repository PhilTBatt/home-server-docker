// @ts-check

import { cleanLabel, isLngLat, pointsMost, shapesMost } from "./wall-geo.js";

export const tramTickMs = 1000;
export const tramsMost = 120;
export const trackMost = 40;
export const trackSecondsMost = 900;
export const tramLinesOverlay = "tram-lines";
export const tramDotsOverlay = "trams";
export const tramsTitle = "Trams on the map";
export const tramsEstimated = "Estimated";

/**
 * @typedef {import("./wall-geo.js").LngLat} LngLat
 * @typedef {import("./wall-geo.js").MapShape} MapShape
 * @typedef {[number, number, number]} TrackPoint
 * @typedef {{ to: string, track: TrackPoint[] }} RadarTram
 * @typedef {{ kind: "trams", at: number, from: "live" | "timetable", fellBack: boolean, count: number, trams: RadarTram[], lines: LngLat[][], linesKey: string, updated: string | null, credit: string, note: string }} TramRadarPage
 * @typedef {{ title: string, badge: string, count: string, source: string, note: string, credit: string, at: number, trams: RadarTram[], lines: LngLat[][], linesKey: string }} TramRadarView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {string} value
 * @param {number} most
 * @returns {string}
 */
function plainText(value, most) {
  return [...value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, "").trim()].slice(0, most).join("");
}

/**
 * @param {unknown} value
 * @returns {TrackPoint[] | null}
 */
function readTrack(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > trackMost) return null;
  /** @type {TrackPoint[]} */
  const track = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length !== 3 || !isLngLat([point[0], point[1]])) return null;
    const seconds = point[2];
    if (typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 0 || seconds > trackSecondsMost) return null;
    if (track.length > 0 && seconds < track[track.length - 1][2]) return null;
    track.push([point[0], point[1], seconds]);
  }
  return track[0][2] === 0 ? track : null;
}

/**
 * @param {unknown} value
 * @returns {LngLat[] | null}
 */
function readLine(value) {
  if (!Array.isArray(value) || value.length < 2 || value.length > pointsMost || !value.every((point) => isLngLat(point))) return null;
  return value.map((point) => /** @type {LngLat} */ ([point[0], point[1]]));
}

/**
 * @param {unknown} value
 * @returns {TramRadarPage | null}
 */
export function readTramRadarPage(value) {
  if (!isObject(value) || value.kind !== "trams" || value.estimated !== true) return null;
  const at = typeof value.at === "string" ? Date.parse(value.at) : NaN;
  if (!Number.isFinite(at) || (value.from !== "live" && value.from !== "timetable") || typeof value.fellBack !== "boolean") return null;
  if (typeof value.count !== "number" || !Number.isInteger(value.count) || value.count < 0 || !Array.isArray(value.trams) || value.trams.length > tramsMost || !Array.isArray(value.lines) || value.lines.length > shapesMost) return null;
  if (typeof value.linesKey !== "string" || value.linesKey.length > 80 || typeof value.credit !== "string" || typeof value.note !== "string") return null;
  if (value.updated !== null && typeof value.updated !== "string") return null;
  /** @type {RadarTram[]} */
  const trams = [];
  for (const one of value.trams) {
    if (!isObject(one)) return null;
    const track = readTrack(one.track);
    if (track === null) return null;
    trams.push({ to: cleanLabel(one.to), track });
  }
  /** @type {LngLat[][]} */
  const lines = [];
  for (const one of value.lines) {
    const line = readLine(one);
    if (line === null) return null;
    lines.push(line);
  }
  return { kind: "trams", at, from: value.from, fellBack: value.fellBack, count: value.count, trams, lines, linesKey: value.linesKey, updated: typeof value.updated === "string" ? value.updated : null, credit: plainText(value.credit, 120), note: plainText(value.note, 240) };
}

/**
 * @param {number} count
 * @returns {string}
 */
export function countWords(count) {
  return count === 0 ? "No trams running" : count === 1 ? "1 tram" : `${count} trams`;
}

/**
 * @param {TramRadarPage} page
 * @returns {TramRadarView}
 */
export function tramRadarView(page) {
  const source = page.fellBack ? "From the timetable: TfGM's live boards didn't answer" : page.from === "live" ? "From TfGM's live boards" : "From TfGM's timetable";
  return { title: tramsTitle, badge: tramsEstimated, count: countWords(page.count), source, note: page.note, credit: page.credit, at: page.at, trams: page.trams, lines: page.lines, linesKey: page.linesKey };
}

/**
 * @param {TrackPoint[]} track
 * @param {number} seconds
 * @returns {LngLat}
 */
export function alongTrack(track, seconds) {
  if (seconds <= track[0][2] || track.length === 1) return [track[0][0], track[0][1]];
  for (let index = 1; index < track.length; index++) {
    const before = track[index - 1];
    const after = track[index];
    if (seconds <= after[2]) {
      const span = after[2] - before[2];
      const share = span <= 0 ? 1 : (seconds - before[2]) / span;
      return [before[0] + (after[0] - before[0]) * share, before[1] + (after[1] - before[1]) * share];
    }
  }
  const last = track[track.length - 1];
  return [last[0], last[1]];
}

/**
 * @param {TramRadarView} view
 * @param {number} now
 * @param {boolean} moving
 * @returns {MapShape[]}
 */
export function tramDots(view, now, moving) {
  const seconds = moving ? Math.max(0, (now - view.at) / 1000) : 0;
  return view.trams.map((tram) => ({ kind: "pin", at: alongTrack(tram.track, seconds), tone: "yellow" }));
}

/**
 * @param {TramRadarView} view
 * @returns {MapShape[]}
 */
export function tramLines(view) {
  return view.lines.map((path) => ({ kind: "line", path, tone: "blue" }));
}
