// @ts-check
import { isConvex, letterbox } from "./wall-fit.js";
import { countdownOf, countdownText, trainState } from "./wall-logic.js";

/**
 * @typedef {import("./wall-fit.js").Corners} Corners
 * @typedef {import("./wall-logic.js").WallPicture} WallPicture
 * @typedef {"clock" | "card"} SurfaceKind
 * @typedef {{ kind: SurfaceKind, corners: Corners }} Surface
 * @typedef {{ kind: SurfaceKind, title: string, big: string, small: string }} SurfaceView
 */

export const surfacesKey = "wall-surfaces";
/** @type {readonly SurfaceKind[]} */
export const surfaceKinds = ["clock", "card"];
export const mostSurfaces = 2;
export const surfaceWidth = 640;
export const surfaceHeight = 360;
export const spotMargin = 24;

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function surfacesOn(picture) {
  return typeof picture === "object" && picture !== null && "surfaces" in picture && picture.surfaces === true;
}

/**
 * @param {unknown} value
 * @returns {value is [number, number]}
 */
function isPoint(value) {
  return Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === "number" && Number.isFinite(part));
}

/**
 * @param {unknown} value
 * @returns {value is Surface}
 */
function isSurface(value) {
  if (typeof value !== "object" || value === null) return false;
  const { kind, corners } = /** @type {{ kind?: unknown, corners?: unknown }} */ (value);
  if (typeof kind !== "string" || !surfaceKinds.includes(/** @type {SurfaceKind} */ (kind))) return false;
  if (!Array.isArray(corners) || corners.length !== 4 || !corners.every(isPoint)) return false;
  return isConvex(/** @type {Corners} */ (corners));
}

/**
 * @param {string | null} text
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {Surface[]}
 */
export function readSurfaces(text, screenWidth, screenHeight) {
  if (text === null) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (typeof parsed !== "object" || parsed === null) return [];
  const { surfaces, screen } = /** @type {{ surfaces?: unknown, screen?: unknown }} */ (parsed);
  if (!Array.isArray(screen) || screen[0] !== screenWidth || screen[1] !== screenHeight) return [];
  if (!Array.isArray(surfaces) || surfaces.length > mostSurfaces || !surfaces.every(isSurface)) return [];
  return surfaces.map((surface) => ({ kind: surface.kind, corners: /** @type {Corners} */ (surface.corners.map(([x, y]) => [x, y])) }));
}

/**
 * @param {Surface[]} surfaces
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {string}
 */
export function writeSurfaces(surfaces, screenWidth, screenHeight) {
  const round = (/** @type {number} */ value) => Math.round(value * 10) / 10;
  return JSON.stringify({ surfaces: surfaces.slice(0, mostSurfaces).map(({ kind, corners }) => ({ kind, corners: corners.map(([x, y]) => [round(x), round(y)]) })), screen: [screenWidth, screenHeight] });
}

/**
 * @param {number} index
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {Corners}
 */
export function spotFor(index, screenWidth, screenHeight) {
  const boxWidth = Math.max(160, Math.round(screenWidth / 4));
  const boxHeight = Math.round((boxWidth * surfaceHeight) / surfaceWidth);
  const left = index === 0 ? spotMargin : screenWidth - spotMargin - boxWidth;
  const top = screenHeight - spotMargin - boxHeight;
  return [[left, top], [left + boxWidth, top], [left + boxWidth, top + boxHeight], [left, top + boxHeight]];
}

/**
 * @param {Surface[]} surfaces
 * @param {number} index
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {Corners}
 */
export function freeSpot(surfaces, index, screenWidth, screenHeight) {
  const taken = surfaces.filter((_, i) => i !== index).map((surface) => boundsOf(surface.corners));
  const spots = [index, 0, 1].map((at) => spotFor(at, screenWidth, screenHeight));
  return spots.find((spot) => {
    const [left, top, right, bottom] = boundsOf(spot);
    return taken.every(([l, t, r, b]) => right <= l || r <= left || bottom <= t || b <= top);
  }) ?? spots[0];
}

/**
 * @param {Surface[]} surfaces
 * @param {SurfaceKind} kind
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @returns {Surface[]}
 */
export function addSurface(surfaces, kind, screenWidth, screenHeight) {
  if (surfaces.length >= mostSurfaces) return surfaces;
  return [...surfaces, { kind, corners: freeSpot(surfaces, surfaces.length, screenWidth, screenHeight) }];
}

/**
 * @param {Corners} a
 * @param {Corners} b
 * @returns {boolean}
 */
function sameCorners(a, b) {
  return a.every(([x, y], i) => Math.abs(x - b[i][0]) < 1 && Math.abs(y - b[i][1]) < 1);
}

/**
 * @param {Corners} corners
 * @returns {[number, number, number, number]}
 */
function boundsOf(corners) {
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * @param {Corners} main
 * @param {Surface[]} surfaces
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @param {number} width
 * @param {number} height
 * @returns {Corners}
 */
export function clearMain(main, surfaces, screenWidth, screenHeight, width, height) {
  if (surfaces.length === 0) return main;
  const full = letterbox(screenWidth, screenHeight, width, height);
  const auto = [full];
  for (let count = 1; count < surfaces.length; count++) auto.push(clearMain(full, surfaces.slice(0, count), screenWidth, screenHeight, width, height));
  if (!auto.some((corners) => sameCorners(corners, main))) return main;
  const boxes = surfaces.map((surface) => boundsOf(surface.corners));
  const clear = (/** @type {Corners} */ corners) => {
    const [left, top, right, bottom] = boundsOf(corners);
    return boxes.every(([l, t, r, b]) => right <= l || r <= left || bottom <= t || b <= top);
  };
  if (clear(full)) return full;
  const top = Math.min(...boxes.map(([, t]) => t)) - spotMargin;
  const leftEdge = Math.max(...boxes.map(([, , r]) => r)) + spotMargin;
  const rightEdge = Math.min(...boxes.map(([l]) => l)) - spotMargin;
  /** @type {[number, number, number, number][]} */
  const regions = [[0, 0, screenWidth, top], [leftEdge, 0, screenWidth, screenHeight], [0, 0, rightEdge, screenHeight]];
  let best = main;
  let bestScale = 0;
  for (const [l, t, r, b] of regions) {
    if (r - l < 40 || b - t < 40) continue;
    const box = letterbox(r - l, b - t, width, height);
    /** @type {Corners} */
    const placed = /** @type {Corners} */ (box.map(([x, y]) => [Math.round((x + l) * 10) / 10, Math.round((y + t) * 10) / 10]));
    const scale = (placed[1][0] - placed[0][0]) / width;
    if (scale > bestScale && clear(placed)) {
      best = placed;
      bestScale = scale;
    }
  }
  return best;
}

/**
 * @param {Surface[]} surfaces
 * @param {number} index
 * @returns {Surface[]}
 */
export function removeSurface(surfaces, index) {
  return surfaces.filter((_, i) => i !== index);
}

/**
 * @param {Surface[]} surfaces
 * @param {number} index
 * @param {Corners} corners
 * @returns {Surface[]}
 */
export function placeSurface(surfaces, index, corners) {
  return surfaces.map((surface, i) => (i === index ? { kind: surface.kind, corners } : surface));
}

/**
 * @param {Surface[]} surfaces
 * @param {number} target
 * @returns {string}
 */
export function surfaceName(surfaces, target) {
  if (target < 0) return "Main wall";
  const surface = surfaces[target];
  return surface === undefined ? "" : `${target + 2}: ${surface.kind === "clock" ? "Clock" : "Card"}`;
}

/**
 * @param {string} clock
 * @param {string} day
 * @returns {SurfaceView}
 */
export function clockView(clock, day) {
  return { kind: "clock", title: "", big: clock, small: day };
}

/**
 * @param {WallPicture} looked
 * @param {number} now
 * @param {string[]} privateNow
 * @returns {SurfaceView}
 */
export function cardView(looked, now, privateNow) {
  const needing = looked.items.find((item) => item.needs);
  if (needing !== undefined) return { kind: "card", title: needing.label, big: needing.value, small: needing.note === "" ? "Needs a look" : needing.note };
  const counting = privateNow.includes("reminder") ? null : countdownOf(looked.timers, now);
  if (counting !== null) return { kind: "card", title: "Timer", big: countdownText(counting.remainingMs), small: counting.timer.text };
  const train = privateNow.includes("train") ? null : looked.train;
  if (train !== null) return { kind: "card", title: `Train to ${train.to}`, big: train.leaves, small: train.platform === null || train.cancelled ? trainState(train) : `${trainState(train)} \u00b7 Platform ${train.platform}` };
  return { kind: "card", title: "Nothing due", big: "All good", small: looked.day };
}

/**
 * @param {SurfaceKind} kind
 * @param {{ phase: string, resting: boolean, fitting: boolean }} now
 * @returns {boolean}
 */
export function surfaceShown(kind, now) {
  if (now.fitting) return true;
  if (kind === "clock") return true;
  return now.phase !== "bedtime" && !now.resting;
}
