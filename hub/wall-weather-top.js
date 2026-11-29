// @ts-check

import { isSky } from "./wall-weather.js";

export const topAddress = "/api/wall/weather";
export const topEveryMs = 5 * 60_000;
export const strip = { width: 1280, height: 90 };
export const most = { drops: 40, flakes: 40, streaks: 4, stars: 7, ripples: 2 };
export const dropCounts = [0, 14, 26, 40];
export const flakeCounts = [0, 12, 22, 32];
export const ripple = { ms: 1400, every: 3200, rx: 56, ry: 14, margin: 10 };
export const frameMs = { moving: 33, slow: 200 };
export const windy = [15, 25, 35];
const snowySkies = ["snow", "sleet"];

/**
 * @typedef {import("./wall-weather.js").Sky} Sky
 * @typedef {{ sky: Sky, intensity: 0 | 1 | 2 | 3, windMph: number | null, day: boolean | null, ripples: boolean }} WeatherTop
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {{ drops: number, flakes: number, streaks: number, slant: number, glow: number, stars: number, ripples: boolean, moving: boolean, everyMs: number, words: string }} Look
 * @typedef {{ x: number, y: number, dx: number, dy: number, alpha: number }} Stroke
 * @typedef {{ x: number, y: number, r: number, alpha: number }} Dot
 * @typedef {{ x: number, y: number, rx: number, ry: number, alpha: number }} Ring
 * @typedef {{ x1: number, y1: number, x2: number, y2: number, alpha: number }} Ray
 * @typedef {{ x: number, y: number, r: number, squash: number, alpha: number, rays: Ray[] }} Glow
 * @typedef {{ drops: Stroke[], flakes: Dot[], streaks: Stroke[], glow: Glow | null, stars: Dot[], ripples: Ring[] }} Plan
 */

/**
 * @param {unknown} value
 * @returns {WeatherTop | null}
 */
export function readWeatherTop(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const top = /** @type {Record<string, unknown>} */ (value);
  if (!isSky(top.sky) || ![0, 1, 2, 3].includes(/** @type {number} */ (top.intensity))) return null;
  if (!(top.windMph === null || (typeof top.windMph === "number" && Number.isFinite(top.windMph) && Number.isInteger(top.windMph) && top.windMph >= 0 && top.windMph <= 300))) return null;
  if (!(top.day === null || typeof top.day === "boolean") || typeof top.ripples !== "boolean") return null;
  return { sky: /** @type {Sky} */ (top.sky), intensity: /** @type {0 | 1 | 2 | 3} */ (top.intensity), windMph: top.windMph, day: top.day, ripples: top.ripples };
}

/**
 * @param {WeatherTop | null} top
 * @param {{ still: boolean }} options
 * @returns {Look}
 */
export function topLook(top, options) {
  const none = { drops: 0, flakes: 0, streaks: 0, slant: 0, glow: 0, stars: 0, ripples: false, moving: false, everyMs: frameMs.slow, words: "nothing" };
  if (top === null) return none;
  const wind = top.windMph ?? 0;
  const streaks = wind >= windy[2] ? 4 : wind >= windy[1] ? 3 : wind >= windy[0] ? 2 : 0;
  const snowy = snowySkies.includes(top.sky);
  const level = top.intensity;
  const drops = level === 0 ? 0 : top.sky === "sleet" ? Math.round(dropCounts[level] / 2) : snowy ? 0 : dropCounts[level];
  const flakes = level === 0 || !snowy ? 0 : top.sky === "sleet" ? Math.round(flakeCounts[level] / 2) : flakeCounts[level];
  const dry = level === 0;
  const clearish = top.sky === "clear" || top.sky === "partly";
  const glow = dry && clearish && top.day === true ? (top.sky === "clear" ? 1 : 0.6) : 0;
  const stars = dry && clearish && top.day === false ? (top.sky === "clear" ? most.stars : 3) : 0;
  const ripples = top.ripples && drops > 0 && !options.still;
  const moving = !options.still && (drops > 0 || flakes > 0 || streaks > 0);
  const words = [drops > 0 ? "rain" : "", flakes > 0 ? "snow" : "", streaks > 0 ? "wind" : "", glow > 0 ? "sun" : "", stars > 0 ? "stars" : "", ripples ? "ripples" : ""].filter((word) => word !== "").join(" ") || "nothing";
  return { drops, flakes, streaks, slant: Math.min(wind, 40) / 40 * 0.35, glow, stars, ripples, moving, everyMs: moving ? frameMs.moving : frameMs.slow, words };
}

/**
 * @param {number} n
 * @returns {number}
 */
export function spread(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * @param {Box} a
 * @param {Box} b
 * @returns {boolean}
 */
function overlaps(a, b) {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {Box[]} keepOut
 * @returns {boolean}
 */
export function rippleFits(x, y, keepOut) {
  const room = { left: x - ripple.rx - ripple.margin, top: y - ripple.ry - ripple.margin, width: (ripple.rx + ripple.margin) * 2, height: (ripple.ry + ripple.margin) * 2 };
  if (room.left < 0 || room.left + room.width > strip.width || room.top < 0 || room.top + room.height > strip.height) return false;
  return !keepOut.some((box) => overlaps(room, box));
}

/**
 * @param {number} slot
 * @param {Box[]} keepOut
 * @returns {{ x: number, y: number } | null}
 */
export function rippleSpot(slot, keepOut) {
  for (let tryNo = 0; tryNo < 10; tryNo++) {
    const x = Math.round(ripple.rx + ripple.margin + spread(slot * 13 + tryNo) * (strip.width - 2 * (ripple.rx + ripple.margin)));
    const y = Math.round(ripple.ry + ripple.margin + spread(slot * 29 + tryNo + 0.5) * (strip.height - 2 * (ripple.ry + ripple.margin)));
    if (rippleFits(x, y, keepOut)) return { x, y };
  }
  return null;
}

/**
 * @param {number} strength
 * @param {number} t
 * @returns {Glow}
 */
export function glowAt(strength, t) {
  const x = strip.width - 60;
  const y = -20;
  const r = 260;
  const squash = (strip.height + 10 - 20) / r;
  const alpha = Math.round(strength * (0.32 + 0.1 * Math.sin((t / 6000) * Math.PI * 2)) * 100) / 100;
  const sway = Math.sin((t / 60000) * Math.PI * 2) * 0.05;
  const rays = [[0.74, 40, 130], [0.84, 50, 170], [0.93, 60, 220]].map(([turn, from, to]) => {
    const angle = Math.PI * (turn + sway);
    return { x1: Math.round(x + Math.cos(angle) * from), y1: Math.round(y + Math.sin(angle) * from), x2: Math.round(x + Math.cos(angle) * to), y2: Math.round(y + Math.sin(angle) * to), alpha: Math.round(alpha * 0.9 * 100) / 100 };
  });
  return { x, y, r, squash, alpha, rays };
}

/**
 * @param {Look} look
 * @param {number} t
 * @param {Box[]} keepOut
 * @returns {Plan}
 */
export function topPlan(look, t, keepOut) {
  const tall = strip.height;
  const drops = Array.from({ length: Math.min(look.drops, most.drops) }, (_, i) => {
    const period = 1200 + (i % 5) * 180;
    const phase = ((t + spread(i) * period) % period) / period;
    const length = 10 + (i % 3) * 3;
    const y = -length + phase * (tall + length);
    const alpha = phase < 0.15 ? (phase / 0.15) * 0.7 : 0.7 * (1 - (phase - 0.15) / 0.85);
    const x = Math.round(spread(i + 0.25) * strip.width) + y * look.slant;
    return { x, y, dx: length * look.slant, dy: length, alpha: Math.round(alpha * 100) / 100 };
  });
  const flakes = Array.from({ length: Math.min(look.flakes, most.flakes) }, (_, i) => {
    const period = 5000 + (i % 3) * 1000;
    const phase = ((t + spread(i + 7) * period) % period) / period;
    const y = -6 + phase * (tall + 6);
    const alpha = phase < 0.2 ? (phase / 0.2) * 0.8 : 0.8 * (1 - (phase - 0.2) / 0.8);
    const x = Math.round(spread(i + 0.75) * strip.width) + Math.sin(phase * Math.PI * 2) * 7 + y * look.slant;
    return { x, y, r: 1.5 + (i % 3) * 0.3, alpha: Math.round(alpha * 100) / 100 };
  });
  const streaks = Array.from({ length: Math.min(look.streaks, most.streaks) }, (_, i) => {
    const period = 4000 + i * 700;
    const phase = ((t + i * 1500) % period) / period;
    const length = 80 + (i % 3) * 20;
    const alpha = phase < 0.2 ? (phase / 0.2) * 0.5 : phase > 0.8 ? ((1 - phase) / 0.2) * 0.5 : 0.5;
    return { x: -140 + phase * (strip.width + 280), y: 18 + i * 14, dx: length, dy: 0, alpha: Math.round(alpha * 100) / 100 };
  });
  const glow = look.glow > 0 ? glowAt(look.glow, t) : null;
  const stars = [];
  for (let i = 0; stars.length < Math.min(look.stars, most.stars) && i < 40; i++) {
    const star = { x: Math.round(40 + spread(i + 101) * (strip.width - 80)), y: Math.round(10 + spread(i + 202) * (tall - 30)), r: 1, alpha: Math.round((0.2 + 0.12 * Math.sin(t / 2400 + i)) * 100) / 100 };
    if (!keepOut.some((box) => overlaps({ left: star.x - 6, top: star.y - 6, width: 12, height: 12 }, box))) stars.push(star);
  }
  /** @type {Ring[]} */
  const ripples = [];
  if (look.ripples) {
    for (let lane = 0; lane < most.ripples; lane++) {
      const shifted = t - lane * (ripple.every / 2);
      if (shifted < 0) continue;
      const slot = Math.floor(shifted / ripple.every);
      const age = shifted - slot * ripple.every;
      if (age >= ripple.ms) continue;
      const spot = rippleSpot(slot * most.ripples + lane, keepOut);
      if (spot === null) continue;
      const grown = age / ripple.ms;
      const alpha = grown < 0.06 ? (grown / 0.06) * 0.45 : 0.45 * Math.pow(1 - (grown - 0.06) / 0.94, 1.5);
      ripples.push({ x: spot.x, y: spot.y, rx: Math.max(1, ripple.rx * (0.1 + 0.9 * grown)), ry: Math.max(1, ripple.ry * (0.1 + 0.9 * grown)), alpha: Math.round(alpha * 100) / 100 });
    }
  }
  return { drops, flakes, streaks, glow, stars, ripples };
}

/**
 * @param {{ hidden: boolean, resting: boolean, fullPage: boolean, paired: boolean }} wall
 * @returns {boolean}
 */
export function topAwake(wall) {
  return !wall.hidden && !wall.resting && !wall.fullPage && wall.paired;
}

export const layoutSettleMs = 1_000;
const topSwitches = ["off", "calm", "on"];

/**
 * @param {unknown} picture
 * @returns {"off" | "calm" | "on"}
 */
export function topSwitch(picture) {
  if (typeof picture !== "object" || picture === null || Array.isArray(picture)) return "off";
  const value = /** @type {Record<string, unknown>} */ (picture).weatherTop;
  return typeof value === "string" && topSwitches.includes(value) ? /** @type {"off" | "calm" | "on"} */ (value) : "off";
}

/**
 * @param {{ hidden: boolean, resting: boolean, fullPage: boolean, paired: boolean }} wall
 * @param {WeatherTop | null} top
 * @param {Look} look
 * @returns {boolean}
 */
export function topShows(wall, top, look) {
  return topAwake(wall) && top !== null && look.words !== "nothing";
}

/**
 * @param {Look} look
 * @param {number} at
 * @param {number} layoutAt
 * @returns {Look}
 */
export function settledLook(look, at, layoutAt) {
  return look.ripples && at - layoutAt < layoutSettleMs ? { ...look, ripples: false } : look;
}

/**
 * @typedef {{ checkVisibility?: unknown, parentElement: ShownNode | null }} ShownNode
 * @param {ShownNode} one
 * @param {ShownNode | null} stop
 * @param {(node: ShownNode) => { opacity: string, visibility: string }} styleOf
 * @returns {boolean}
 */
export function shownBy(one, stop, styleOf) {
  if (typeof one.checkVisibility === "function") return one.checkVisibility.call(one, { opacityProperty: true, visibilityProperty: true }) === true;
  if (styleOf(one).visibility !== "visible") return false;
  for (let at = /** @type {ShownNode | null} */ (one); at !== null && at !== stop; at = at.parentElement) if (Number(styleOf(at).opacity) === 0) return false;
  return true;
}
