// @ts-check

export const reachTitle = "How far in an hour";
export const reachStates = ["ready", "working", "waiting", "failed"];
export const reachMostPoints = 300;
export const reachMostText = 600;
export const reachRingPoints = 24;
export const reachHaloFade = 0.5;
export const reachBandTones = /** @type {const} */ (["mint", "accent", "yellow", "warm"]);
export const reachWaiting = "Opening the hour map. If it never comes, the Preact pages need building: bash host/hub-build.sh";

/**
 * @typedef {import("./wall-geo.js").MapShape} MapShape
 * @typedef {import("./wall-geo.js").LngLat} LngLat
 * @typedef {import("./wall-geo.js").MapTone} MapTone
 * @typedef {[number, number, number, 0 | 1, string | null]} ReachPoint
 * @typedef {{ kind: "reach", guest: true }} ReachGuest
 * @typedef {{ kind: "reach", guest: false, state: "ready" | "working" | "waiting" | "failed", why: string | null, standIn: boolean, from: "home" | "work", day: string, leaves: string, at: number, origin: LngLat | null, points: ReachPoint[], unplaced: number, bands: number[], endMetresAMinute: number, endMinutes: number, counts: number[], reads: number | null, note: string, credit: string }} ReachShown
 * @typedef {ReachGuest | ReachShown} ReachPage
 * @typedef {{ origin: MapShape[], halos: MapShape[], stops: MapShape[] }} ReachShapes
 * @typedef {{ band: number, tone: MapTone, count: number }} ReachKey
 * @typedef {{ title: string, heading: string, note: string, status: string, credit: string, keys: ReachKey[], empty: string | null }} ReachView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isText(value, most) {
  return typeof value === "string" && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is LngLat}
 */
function isPlace(value) {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === "number" && Number.isFinite(value[0]) && Math.abs(value[0]) <= 180 && typeof value[1] === "number" && Number.isFinite(value[1]) && Math.abs(value[1]) <= 85;
}

/**
 * @param {unknown} value
 * @returns {value is ReachPoint}
 */
function isPoint(value) {
  return Array.isArray(value) && value.length === 5 && isPlace([value[0], value[1]]) && Number.isInteger(value[2]) && value[2] >= 0 && value[2] <= 60 && (value[3] === 0 || value[3] === 1) && (value[4] === null || isText(value[4], 40));
}

const shownKeys = ["kind", "guest", "state", "why", "standIn", "from", "day", "leaves", "at", "origin", "points", "unplaced", "bands", "endMetresAMinute", "endMinutes", "counts", "reads", "note", "credit"];

/**
 * @param {unknown} value
 * @returns {ReachPage | null}
 */
export function readReachPage(value) {
  if (!isObject(value) || value.kind !== "reach") return null;
  if (value.guest === true) return Object.keys(value).length === 2 ? { kind: "reach", guest: true } : null;
  if (value.guest !== false || Object.keys(value).length !== shownKeys.length || !shownKeys.every((key) => key in value)) return null;
  if (!reachStates.includes(/** @type {string} */ (value.state)) || !(value.why === null || isText(value.why, reachMostText)) || typeof value.standIn !== "boolean") return null;
  if ((value.from !== "home" && value.from !== "work") || typeof value.day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value.day) || typeof value.leaves !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.leaves)) return null;
  if (typeof value.at !== "number" || !Number.isFinite(value.at) || value.at <= 0 || !(value.origin === null || isPlace(value.origin))) return null;
  if (!Array.isArray(value.points) || value.points.length > reachMostPoints || !value.points.every(isPoint)) return null;
  if (!Number.isInteger(value.unplaced) || /** @type {number} */ (value.unplaced) < 0) return null;
  if (!Array.isArray(value.bands) || value.bands.length !== 4 || !value.bands.every((one, i) => Number.isInteger(one) && one > 0 && one <= 60 && (i === 0 || one > /** @type {number[]} */ (value.bands)[i - 1]))) return null;
  if (!Array.isArray(value.counts) || value.counts.length !== 4 || !value.counts.every((one) => Number.isInteger(one) && one >= 0)) return null;
  if (typeof value.endMetresAMinute !== "number" || !(value.endMetresAMinute > 0 && value.endMetresAMinute <= 200) || !Number.isInteger(value.endMinutes) || /** @type {number} */ (value.endMinutes) < 0 || /** @type {number} */ (value.endMinutes) > 30) return null;
  if (!(value.reads === null || (Number.isInteger(value.reads) && /** @type {number} */ (value.reads) >= 0)) || !isText(value.note, reachMostText) || !isText(value.credit, reachMostText)) return null;
  return /** @type {ReachShown} */ (value);
}

/**
 * @param {unknown} details
 * @returns {boolean}
 */
export function reachWorking(details) {
  return isObject(details) && details.kind === "reach" && details.state === "working";
}

/**
 * @param {ReachShown} page
 * @param {number} minutes
 * @returns {MapTone}
 */
export function toneFor(page, minutes) {
  const at = page.bands.findIndex((band) => minutes <= band);
  return reachBandTones[at < 0 ? reachBandTones.length - 1 : at];
}

/**
 * @param {LngLat} centre
 * @param {number} metres
 * @returns {LngLat[]}
 */
export function ringAround(centre, metres) {
  const up = metres / 110_540;
  const across = metres / (111_320 * Math.max(0.2, Math.cos((centre[1] * Math.PI) / 180)));
  /** @type {LngLat[]} */
  const ring = [];
  for (let i = 0; i < reachRingPoints; i += 1) {
    const turn = (i / reachRingPoints) * 2 * Math.PI;
    ring.push([Number((centre[0] + across * Math.cos(turn)).toFixed(6)), Number((centre[1] + up * Math.sin(turn)).toFixed(6))]);
  }
  return ring;
}

/**
 * @param {ReachShown} page
 * @param {number} minutes
 * @returns {number}
 */
export function haloMetres(page, minutes) {
  return Math.min(Math.max(0, 60 - minutes), page.endMinutes) * page.endMetresAMinute;
}

/**
 * @param {ReachShown} page
 * @returns {ReachShapes}
 */
export function reachShapes(page) {
  const ordered = [...page.points].sort((a, b) => b[2] - a[2]);
  /** @type {MapShape[]} */
  const halos = ordered.flatMap((point) => {
    const metres = haloMetres(page, point[2]);
    return metres < 50 ? [] : [/** @type {MapShape} */ ({ kind: "area", ring: ringAround([point[0], point[1]], metres), tone: toneFor(page, point[2]), fade: reachHaloFade })];
  });
  /** @type {MapShape[]} */
  const stops = ordered.map((point) => /** @type {MapShape} */ ({ kind: "pin", at: [point[0], point[1]], tone: toneFor(page, point[2]), ...(point[4] === null ? {} : { label: point[4] }), ...(point[3] === 1 ? { fade: 0.75 } : {}) }));
  /** @type {MapShape[]} */
  const origin = page.origin === null ? [] : [{ kind: "label", at: page.origin, label: page.from === "home" ? "HOME" : "WORK", tone: "soft" }];
  return { origin, halos, stops };
}

/**
 * @param {ReachShown} page
 * @returns {ReachView}
 */
export function reachView(page) {
  const keys = page.bands.map((band, i) => ({ band, tone: reachBandTones[i], count: page.counts[i] }));
  const total = page.counts.reduce((sum, one) => sum + one, 0);
  const placed = `${total} stop${total === 1 ? "" : "s"} within the hour${page.unplaced > 0 ? `, ${page.unplaced} more beyond the map's stations` : ""}`;
  const status = page.state === "ready" ? `${placed}. Each halo is how far you'd walk from that stop in the time left, up to ${page.endMinutes} minutes` : page.state === "working" ? `${page.why ?? "Working it out"} (${page.reads ?? 0} read${page.reads === 1 ? "" : "s"} so far)` : (page.why ?? "Waiting");
  const empty = page.state !== "ready" ? (page.why ?? "Nothing to show yet") : total === 0 ? "Nothing is within the hour from here" : null;
  return { title: reachTitle, heading: `From ${page.from}, leaving ${page.leaves}`, note: page.note, status, credit: page.credit, keys, empty };
}

/**
 * @param {ReachPage} page
 * @returns {string}
 */
export function reachKeyOf(page) {
  return page.guest ? "guest" : `${page.from} ${page.day} ${page.leaves} ${page.state} ${page.points.length} ${page.reads ?? ""}`;
}
