// @ts-check

import { departuresView } from "./wall-departures.js";
import { cityDrawing, growthDistricts, mostBuildings } from "./wall-growth.js";
import { isSeconds, isWords, stopAt } from "./wall-mum.js";
import { isSkyPage, nameSpots, skyPlan } from "./wall-sky.js";
import { noise } from "./wall-window.js";

export const offStops = ["hello", "galaxy", "sky", "city", "built", "month", "live"];
export const offParts = [
  { id: "looks", title: "What I am" },
  { id: "built", title: "How I was built" },
  { id: "use", title: "What I'm for" },
];
export const frameSeconds = 4;
export const leavingSeconds = 1.5;
export const countMs = 1800;
export const cityWidth = 700;
export const builtWidth = 700;
export const mostOffSay = 4;
export const mostOffTiles = 6;
export const mostOffRows = 5;
export const mostOffFrames = 12;
export const mostNotesDrawn = 900;
export const overLine = "Over to you. Ask me anything, or say one of these.";
export const offNote = "A two-minute show-off of the hub, safe for guests: shapes, counts and fixed words, with nothing private.";
export const galaxyTones = ["#5fd4f4", "#b794f6", "#ffc874", "#5ee3b0", "#ff8fa3", "#8fa8ff", "#ff9f5a"];
export const skyDome = { cx: 640, cy: 40, r: 720 };
export const galaxySize = 1100;

/**
 * @typedef {import("./wall-growth.js").CityBuilding} CityBuilding
 * @typedef {{ count: number, recent: number }} Cluster
 * @typedef {{ day: string, title: string, buildings: CityBuilding[], added: string[], days: number, commits: number | null, patches: number | null, tests: number | null, records: number | null }} Frame
 * @typedef {{ id: string, value: number, label: string, when: string }} Tile
 * @typedef {{ name: string, at: string, rows: { due: string, destination: string, platform: string | null, expected: string, cancelled: boolean }[] }} Board
 * @typedef {{ id: string, from: number, to: number, part: string, title: string, line: string, big: string | null, small: string | null, clusters?: Cluster[], sky?: import("./wall-sky.js").SkyPage, buildings?: CityBuilding[], frames?: Frame[], tiles?: Tile[], board?: Board }} OffStop
 * @typedef {{ kind: "showoff", stops: OffStop[], seconds: number, say: string[], credit: string | null }} OffPage
 * @typedef {{ x: number, y: number, r: number, alpha: number, tone: string, bright: boolean }} Star
 * @typedef {{ x: number, y: number, r: number, tone: string }} Haze
 * @typedef {{ size: number, stars: Star[], haze: Haze[] }} Galaxy
 * @typedef {{ id: string, district: string, fresh: boolean, top: string, left: string, right: string, lit: string, dark: string }} OffBuilding
 * @typedef {{ w: number, h: number, land: string, plates: { district: string, points: string }[], buildings: OffBuilding[], orb: { cx: number, cy: number, r: number } | null }} OffCity
 * @typedef {{ label: string, value: number, known: boolean }} Counter
 * @typedef {{ id: string, title: string, line: string, big: { value: number | null, text: string, small: string } | null, galaxy: Galaxy | null, sky: { plan: import("./wall-sky.js").SkyPlan, names: { name: string, x: number, y: number }[], light: boolean } | null, city: OffCity | null, built: { date: string, title: string, step: number, steps: number, city: OffCity, counters: Counter[] } | null, tiles: Tile[], board: { name: string, lines: import("./wall-departures.js").BoardLine[] } | null }} OffScene
 * @typedef {{ tour: "showoff", index: number, done: boolean, scene: OffScene | null, leaving: OffScene | null, parts: { id: string, title: string, state: "past" | "now" | "next" }[], headline: string, say: string[], credit: string | null, key: string }} OffView
 */

const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 10_000_000;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDay(value) {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isId(value) {
  return typeof value === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length <= 40;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBuildings(value) {
  return Array.isArray(value) && value.length > 0 && value.length <= mostBuildings && value.every((one) => isObject(one) && isId(one.id) && growthDistricts.includes(String(one.district)));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFrame(value) {
  return isObject(value) && isDay(value.day) && isWords(value.title, 40) && isBuildings(value.buildings) && Array.isArray(value.added) && value.added.every(isId) && isCount(value.days) && [value.commits, value.patches, value.tests, value.records].every((one) => one === null || isCount(one));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBoard(value) {
  return isObject(value) && isWords(value.name, 60) && typeof value.at === "string" && Array.isArray(value.rows) && value.rows.length > 0 && value.rows.length <= mostOffRows && value.rows.every((row) => isObject(row) && /^\d{2}:\d{2}$/.test(String(row.due)) && isWords(row.destination, 80) && (row.platform === null || isWords(row.platform, 4)) && isWords(row.expected, 20) && typeof row.cancelled === "boolean");
}

/**
 * @param {unknown} value
 * @returns {value is OffStop}
 */
function isOffStop(value) {
  if (!isObject(value) || typeof value.id !== "string" || !offStops.includes(value.id) || !offParts.some((part) => part.id === value.part)) return false;
  if (!isSeconds(value.from) || !isSeconds(value.to) || value.to <= value.from || !isWords(value.title, 60) || !isWords(value.line, 160)) return false;
  if (!(value.big === null || isWords(value.big, 12)) || !(value.small === null || isWords(value.small, 60))) return false;
  if (value.id === "galaxy") return Array.isArray(value.clusters) && value.clusters.length > 0 && value.clusters.length <= 12 && value.clusters.every((one) => isObject(one) && isCount(one.count) && isCount(one.recent) && one.recent <= one.count);
  if (value.id === "sky") return isSkyPage(value.sky);
  if (value.id === "city") return isBuildings(value.buildings);
  if (value.id === "built") return Array.isArray(value.frames) && value.frames.length > 0 && value.frames.length <= mostOffFrames && value.frames.every(isFrame);
  if (value.id === "month") return Array.isArray(value.tiles) && value.tiles.length > 1 && value.tiles.length <= mostOffTiles && value.tiles.every((one) => isObject(one) && isId(one.id) && isCount(one.value) && isWords(one.label, 40) && isWords(one.when, 40));
  if (value.id === "live") return isBoard(value.board);
  return true;
}

/**
 * @param {unknown} value
 * @returns {value is OffPage}
 */
export function isOffPage(value) {
  if (!isObject(value) || value.kind !== "showoff" || !Array.isArray(value.stops) || value.stops.length === 0 || value.stops.length > offStops.length || !value.stops.every(isOffStop) || !isSeconds(value.seconds)) return false;
  if (!Array.isArray(value.say) || value.say.length > mostOffSay || !value.say.every((one) => isWords(one, 60)) || !(value.credit === null || isWords(value.credit, 120))) return false;
  const stops = /** @type {OffStop[]} */ (value.stops);
  return stops.every((stop, i) => stop.from === (i === 0 ? 0 : stops[i - 1].to)) && value.seconds === stops[stops.length - 1].to;
}

/**
 * @param {OffPage} page
 * @param {string | null} said
 * @returns {boolean}
 */
export function ownLine(page, said) {
  return said !== null && (said === overLine || page.stops.some((stop) => stop.line === said));
}

/**
 * @param {string} day
 * @returns {string}
 */
export function longDay(day) {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${months[month - 1]} ${year}`;
}

/**
 * @param {number} n
 * @returns {number}
 */
function r1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * @param {Cluster[]} clusters
 * @returns {Galaxy}
 */
export function galaxyOf(clusters) {
  const middle = galaxySize / 2;
  const total = clusters.reduce((sum, one) => sum + one.count, 0);
  const share = total > mostNotesDrawn ? mostNotesDrawn / total : 1;
  const most = Math.max(1, ...clusters.map((one) => one.count));
  const arms = clusters.length < 3 ? 3 : clusters.length;
  /** @type {Star[]} */
  const stars = [];
  /** @type {Haze[]} */
  const haze = [];
  /**
   * @param {number} arm
   * @param {number} t
   */
  const along = (arm, t) => {
    const reach = 40 + t * (middle - 130);
    const angle = (arm / arms) * Math.PI * 2 + 5 * Math.sqrt(t);
    return { reach, angle };
  };
  for (let arm = 0; arm < arms; arm++) {
    const cluster = clusters[arm % clusters.length];
    const tone = galaxyTones[(arm % clusters.length) % galaxyTones.length];
    const long = 0.55 + 0.45 * Math.sqrt(cluster.count / most);
    for (let i = 0; i < 22; i++) {
      const { reach, angle } = along(arm, ((i + 0.5) / 22) * long);
      haze.push({ x: r1(middle + Math.cos(angle) * reach), y: r1(middle + Math.sin(angle) * reach), r: r1(46 + i * 2.6), tone });
    }
  }
  clusters.forEach((cluster, c) => {
    const tone = galaxyTones[c % galaxyTones.length];
    const long = 0.55 + 0.45 * Math.sqrt(cluster.count / most);
    const mine = clusters.length < 3 ? Array.from({ length: arms }, (_, i) => i).filter((i) => i % clusters.length === c) : [c];
    const drawn = Math.max(1, Math.round(cluster.count * share));
    const bright = cluster.recent === 0 ? 0 : Math.max(1, Math.round(cluster.recent * share));
    for (let i = 0; i < Math.min(drawn, cluster.count); i++) {
      const seed = c * 1000 + i;
      const { reach, angle } = along(mine[i % mine.length], Math.sqrt((i + 0.5) / drawn) * long);
      const wide = 0.1 + 26 / reach;
      const at = angle + (noise(seed + 0.31) + noise(seed + 0.77) - 1) * wide * 1.5;
      const out = reach + (noise(seed + 0.53) - 0.5) * 60;
      const isBright = i % Math.max(1, Math.floor(drawn / Math.max(1, bright))) === 0 && i / Math.max(1, Math.floor(drawn / Math.max(1, bright))) < bright;
      stars.push({ x: r1(middle + Math.cos(at) * out), y: r1(middle + Math.sin(at) * out), r: isBright ? 4.4 : r1(1.9 + noise(seed + 0.13) * 1.8), alpha: isBright ? 1 : r1(0.7 + noise(seed + 0.91) * 0.3), tone, bright: isBright });
    }
  });
  return { size: galaxySize, stars, haze };
}

/**
 * @param {string} points
 * @returns {[number, number][]}
 */
function corners(points) {
  return points.split(" ").map((one) => /** @type {[number, number]} */ (one.split(",").map(Number)));
}

/**
 * @param {string} face
 * @param {number} seed
 * @param {number} pane
 * @returns {{ lit: string, dark: string }}
 */
export function panesOf(face, seed, pane) {
  const [a, b, , d] = corners(face);
  const across = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const up = Math.abs(a[1] - d[1]);
  const cols = Math.max(1, Math.floor(across / (pane * 2)));
  const rows = Math.floor((up - pane * 1.6) / (pane * 2.2));
  let lit = "";
  let dark = "";
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const u0 = (col + 0.28) / cols;
      const u1 = (col + 0.74) / cols;
      const high = pane * 1.2 + row * pane * 2.2;
      /** @param {number} u @param {number} v */
      const at = (u, v) => `${r1(a[0] + (b[0] - a[0]) * u)},${r1(a[1] + (b[1] - a[1]) * u - v)}`;
      const path = `M${at(u0, high)}L${at(u1, high)}L${at(u1, high + pane)}L${at(u0, high + pane)}Z`;
      if (noise(seed + row * 37 + col * 5) < 0.42) lit += path;
      else dark += path;
    }
  }
  return { lit, dark };
}

/**
 * @param {string} id
 * @returns {number}
 */
function seedOf(id) {
  return [...id].reduce((sum, letter, i) => sum + letter.charCodeAt(0) * (i + 3), 0);
}

/**
 * @param {number} width
 * @param {CityBuilding[]} buildings
 * @param {string[]} added
 * @returns {OffCity}
 */
export function offCity(width, buildings, added) {
  const drawing = cityDrawing(width, buildings, added, true);
  const pane = width / 170;
  return {
    w: width,
    h: drawing.h,
    land: drawing.land,
    plates: drawing.plates,
    buildings: drawing.buildings.map((one) => {
      const left = panesOf(one.left, seedOf(one.id), pane);
      const right = panesOf(one.right, seedOf(one.id) + 500, pane);
      return { ...one, lit: left.lit + right.lit, dark: left.dark + right.dark };
    }),
    orb: drawing.orb,
  };
}

/**
 * @param {Frame[]} frames
 * @param {number} into
 * @returns {number}
 */
export function stepAt(frames, into) {
  return Math.max(0, Math.min(frames.length - 1, Math.floor(into / frameSeconds)));
}

/**
 * @param {Frame[]} frames
 * @param {number} step
 * @returns {Counter[]}
 */
export function countersOf(frames, step) {
  const last = frames[frames.length - 1];
  const now = frames[step];
  /** @type {[string, string, "days" | "commits" | "patches" | "tests" | "records"][]} */
  const rows = [["day", "days", "days"], ["commit", "commits", "commits"], ["patch", "patches", "patches"], ["test", "tests", "tests"], ["decision written down", "decisions written down", "records"]];
  return rows.flatMap(([one, many, field]) => {
    const end = last[field];
    if (end === null || end === 0) return [];
    const value = now[field];
    return [{ label: value === 1 ? one : many, value: value ?? 0, known: value !== null }];
  });
}

/**
 * @param {import("./wall-sky.js").SkyPlan} plan
 * @returns {import("./wall-sky.js").SkyPlan}
 */
function nearer(plan) {
  return { ...plan, stars: plan.stars.map((star) => ({ ...star, r: r1(star.r * 1.35), alpha: Math.min(1, star.alpha * 1.3) })), planets: plan.planets.map((planet) => ({ ...planet, r: r1(planet.r * 1.6) })), moon: plan.moon === null ? null : { ...plan.moon, r: 34 } };
}

/**
 * @param {OffStop} stop
 * @param {number} into
 * @param {number} now
 * @returns {OffScene}
 */
export function offScene(stop, into, now) {
  const value = stop.big === null ? null : Number(stop.big.replace(/,/g, ""));
  const frames = stop.frames ?? [];
  const step = stepAt(frames, into);
  const plan = stop.sky === undefined ? null : nearer(skyPlan(stop.sky, skyDome));
  const inside = (/** @type {{ x: number, y: number }} */ one) => one.x > 40 && one.x < 1140 && one.y > 200 && one.y < 600;
  return {
    id: stop.id,
    title: stop.title,
    line: stop.line,
    big: stop.big === null ? null : { value: value !== null && Number.isSafeInteger(value) ? value : null, text: stop.big, small: stop.small ?? "" },
    galaxy: stop.clusters === undefined ? null : galaxyOf(stop.clusters),
    sky: plan === null || stop.sky === undefined ? null : { plan, names: nameSpots(plan).filter(inside), light: stop.sky.dark === "day" },
    city: stop.buildings === undefined ? null : offCity(cityWidth, stop.buildings, []),
    built: frames.length === 0 ? null : { date: longDay(frames[step].day), title: frames[step].title, step, steps: frames.length, city: offCity(builtWidth, frames[step].buildings, step === 0 ? frames[0].buildings.map((one) => one.id) : frames[step].added), counters: countersOf(frames, step) },
    tiles: stop.tiles ?? [],
    board: stop.board === undefined ? null : { name: stop.board.name, lines: departuresView({ kind: "departures", state: "ok", station: null, name: stop.board.name, at: stop.board.at, rows: stop.board.rows.map((row) => ({ ...row, via: null })), buses: 0, messages: 0 }, now).lines },
  };
}

/**
 * @param {OffPage} page
 * @param {number} elapsedMs
 * @returns {string}
 */
export function offKey(page, elapsedMs) {
  const { index, done, into } = stopAt(page, elapsedMs);
  const stop = done ? null : page.stops[index];
  const leaving = index > 0 && into < leavingSeconds;
  return JSON.stringify([index, leaving, stop?.frames === undefined ? 0 : stepAt(stop.frames, into), stop?.board ?? null]);
}

/**
 * @param {OffPage} page
 * @param {number} elapsedMs
 * @param {number} now
 * @returns {OffView}
 */
export function offView(page, elapsedMs, now) {
  const { index, done, into } = stopAt(page, elapsedMs);
  const stop = done ? null : page.stops[index];
  const before = index === 0 || into >= leavingSeconds ? null : page.stops[index - 1];
  const here = offParts.findIndex((part) => part.id === stop?.part);
  const parts = offParts.filter((part) => page.stops.some((one) => one.part === part.id)).map((part) => {
    const at = offParts.indexOf(part);
    return { ...part, state: /** @type {"past" | "now" | "next"} */ (done || at < here ? "past" : at === here ? "now" : "next") };
  });
  const scene = stop === null ? null : offScene(stop, into, now);
  return {
    tour: "showoff",
    index,
    done,
    scene,
    leaving: before === null ? null : offScene(before, before.to - before.from, now),
    parts,
    headline: scene?.line ?? overLine,
    say: page.say.slice(0, mostOffSay),
    credit: scene?.sky === null || scene === null ? null : page.credit,
    key: offKey(page, elapsedMs),
  };
}
