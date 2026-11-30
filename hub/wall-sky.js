// @ts-check

export const pageKeys = ["at", "credit", "dark", "kind", "lines", "moon", "planets", "stars", "starsUp", "sunAlt"];
export const moonKeys = ["alt", "az", "direction", "lit", "phase", "rises", "sets", "up"];
export const planetKeys = ["alt", "az", "direction", "mag", "name", "up"];
export const planetNames = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"];
export const moonPhases = ["new", "waxing crescent", "first quarter", "waxing gibbous", "full", "waning gibbous", "last quarter", "waning crescent"];
export const directions = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const darks = ["night", "twilight", "day"];
export const most = { stars: 1000, lines: 1000, credit: 120 };
export const tints = ["#ffb08a", "#ffd4a3", "#fff0d4", "#f2f5ff", "#c8d6ff"];
export const pageDome = { cx: 820, cy: 362, r: 305 };
export const backDome = { cx: 640, cy: 360, r: 660 };
export const backEveryMs = 300_000;
export const skyNote = "The stars, moon, planets and constellation lines over home right now, worked out on the hub with no outside connection. North is at the top and east on the left, as if you were lying down looking up.";

/**
 * @typedef {[number, number, number, number]} SkyStar
 * @typedef {[number, number, number, number]} SkySegment
 * @typedef {{ az: number, alt: number, lit: number, phase: string, direction: string, up: boolean, rises: string | null, sets: string | null }} SkyMoon
 * @typedef {{ name: string, az: number, alt: number, mag: number, direction: string, up: boolean }} SkyPlanet
 * @typedef {{ kind: "sky", at: string, dark: "night" | "twilight" | "day", sunAlt: number, starsUp: number, moon: SkyMoon, planets: SkyPlanet[], stars: SkyStar[], lines: SkySegment[], credit: string }} SkyPage
 * @typedef {{ cx: number, cy: number, r: number }} Dome
 * @typedef {{ x: number, y: number, r: number, alpha: number, colour: string }} PlannedStar
 * @typedef {{ x1: number, y1: number, x2: number, y2: number }} PlannedLine
 * @typedef {{ name: string, x: number, y: number, r: number }} PlannedPlanet
 * @typedef {{ x: number, y: number, r: number, lit: number, waxing: boolean } | null} PlannedMoon
 * @typedef {{ dome: Dome, stars: PlannedStar[], lines: PlannedLine[], planets: PlannedPlanet[], moon: PlannedMoon }} SkyPlan
 * @typedef {{ title: string, state: string, moon: string, moonWhen: string, planets: string[], stars: string, credit: string, light: boolean }} SkyView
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
 * @param {number} low
 * @param {number} high
 * @returns {value is number}
 */
function isBetween(value, low, high) {
  return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAz(value) {
  return isBetween(value, 0, 359.99);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isInstant(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isMoon(value) {
  if (!isObject(value) || Object.keys(value).sort().join() !== moonKeys.join()) return false;
  return isAz(value.az) && isBetween(value.alt, -90, 90) && isBetween(value.lit, 0, 1) && typeof value.phase === "string" && moonPhases.includes(value.phase) && typeof value.direction === "string" && directions.includes(value.direction) && value.up === (/** @type {number} */ (value.alt) > 0) && (value.rises === null || isInstant(value.rises)) && (value.sets === null || isInstant(value.sets));
}

/**
 * @param {unknown} value
 * @param {number} i
 * @returns {boolean}
 */
function isPlanet(value, i) {
  if (!isObject(value) || Object.keys(value).sort().join() !== planetKeys.join()) return false;
  return value.name === planetNames[i] && isAz(value.az) && isBetween(value.alt, -90, 90) && isBetween(value.mag, -6, 8) && typeof value.direction === "string" && directions.includes(value.direction) && value.up === (/** @type {number} */ (value.alt) > 0);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStar(value) {
  return Array.isArray(value) && value.length === 4 && isAz(value[0]) && isBetween(value[1], 0, 90) && isBetween(value[2], -2, 5) && Number.isInteger(value[3]) && isBetween(value[3], 0, tints.length - 1);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSegment(value) {
  return Array.isArray(value) && value.length === 4 && isAz(value[0]) && isBetween(value[1], 0, 90) && isAz(value[2]) && isBetween(value[3], 0, 90);
}

/**
 * @param {unknown} value
 * @returns {value is SkyPage}
 */
export function isSkyPage(value) {
  if (!isObject(value) || Object.keys(value).sort().join() !== pageKeys.join()) return false;
  if (value.kind !== "sky" || !isInstant(value.at) || typeof value.dark !== "string" || !darks.includes(value.dark) || !isBetween(value.sunAlt, -90, 90)) return false;
  if (typeof value.credit !== "string" || value.credit.length === 0 || value.credit.length > most.credit) return false;
  if (!Array.isArray(value.stars) || value.stars.length > most.stars || !value.stars.every(isStar)) return false;
  if (!Number.isInteger(value.starsUp) || !isBetween(value.starsUp, value.stars.length, most.stars)) return false;
  if (!Array.isArray(value.lines) || value.lines.length > most.lines || !value.lines.every(isSegment)) return false;
  if (!Array.isArray(value.planets) || value.planets.length !== planetNames.length || !value.planets.every(isPlanet)) return false;
  return isMoon(value.moon);
}

/**
 * @param {number} az
 * @param {number} alt
 * @param {Dome} dome
 * @returns {{ x: number, y: number }}
 */
export function project(az, alt, dome) {
  const out = ((90 - alt) / 90) * dome.r;
  const turn = (az * Math.PI) / 180;
  return { x: Math.round((dome.cx - out * Math.sin(turn)) * 10) / 10, y: Math.round((dome.cy - out * Math.cos(turn)) * 10) / 10 };
}

/**
 * @param {number} mag
 * @returns {number}
 */
export function starSize(mag) {
  return Math.round(Math.max(0.7, 3.4 - 0.6 * mag) * 10) / 10;
}

/**
 * @param {number} mag
 * @returns {number}
 */
export function starAlpha(mag) {
  return Math.round(Math.min(1, Math.max(0.35, 1 - 0.13 * mag)) * 100) / 100;
}

/**
 * @param {SkyPage} page
 * @param {Dome} dome
 * @returns {SkyPlan}
 */
export function skyPlan(page, dome) {
  const scale = dome.r / pageDome.r;
  const stars = page.stars.map(([az, alt, mag, tint]) => ({ ...project(az, alt, dome), r: Math.round(starSize(mag) * Math.min(1.6, scale) * 10) / 10, alpha: starAlpha(mag), colour: tints[tint] }));
  const lines = page.lines.map(([az1, alt1, az2, alt2]) => {
    const from = project(az1, alt1, dome);
    const to = project(az2, alt2, dome);
    return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
  });
  const planets = page.planets.filter((planet) => planet.up).map((planet) => ({ name: planet.name, ...project(planet.az, planet.alt, dome), r: Math.round(Math.max(2.5, 4.5 - 0.5 * planet.mag) * 10) / 10 }));
  const moon = page.moon.up ? { ...project(page.moon.az, page.moon.alt, dome), r: Math.round(14 * Math.min(1.6, scale)), lit: page.moon.lit, waxing: page.moon.phase.startsWith("waxing") || page.moon.phase === "first quarter" } : null;
  return { dome, stars, lines, planets, moon };
}

/**
 * @param {SkyPlan} plan
 * @returns {{ name: string, x: number, y: number }[]}
 */
export function nameSpots(plan) {
  const moon = plan.moon;
  return plan.planets.map(({ name, x, y }) => (moon !== null && Math.hypot(x - moon.x, y - moon.y) < moon.r + 12 ? { name, x, y: Math.round((moon.y + moon.r + 4) * 10) / 10 } : { name, x, y }));
}

/**
 * @param {{ sky: boolean, bedtime: boolean }} before
 * @param {{ sky: boolean, bedtime: boolean }} after
 * @returns {boolean}
 */
export function backWakes(before, after) {
  return after.sky && after.bedtime && !(before.sky && before.bedtime);
}

const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @param {string | null} at
 * @returns {string}
 */
function clock(at) {
  return at === null ? "" : clockWords.format(new Date(Date.parse(at)));
}

/**
 * @param {SkyPage} page
 * @returns {SkyView}
 */
export function skyView(page) {
  const moon = page.moon;
  const lit = `${Math.round(moon.lit * 100)}% lit`;
  const phase = `${moon.phase.charAt(0).toUpperCase()}${moon.phase.slice(1)} moon, ${lit}`;
  const moonWhen = moon.up ? `Up in the ${moon.direction}${moon.sets === null ? "" : `, sets ${clock(moon.sets)}`}` : `Below the horizon${moon.rises === null ? "" : `, rises ${clock(moon.rises)}`}`;
  const up = page.planets.filter((planet) => planet.up);
  const planets = up.length === 0 ? ["No planets up just now"] : up.map((planet) => `${planet.name}, ${planet.alt < 15 ? "low " : ""}in the ${planet.direction}`);
  const state = page.dark === "night" ? `Dark out \u00b7 ${clock(page.at)}` : page.dark === "twilight" ? `Twilight \u00b7 ${clock(page.at)}` : `Still light out \u00b7 ${clock(page.at)}`;
  return { title: "The night sky", state, moon: phase, moonWhen, planets, stars: `${page.starsUp} bright stars above the horizon`, credit: page.credit, light: page.dark === "day" };
}

/**
 * @param {{ sky: boolean, bedtime: boolean, opened: boolean, hidden: boolean, resting: boolean }} state
 * @returns {boolean}
 */
export function backShown(state) {
  return state.sky && state.bedtime && !state.opened && !state.hidden && !state.resting;
}

/**
 * @typedef {{ clearRect(x: number, y: number, w: number, h: number): void, beginPath(): void, arc(x: number, y: number, r: number, a: number, b: number, anticlockwise?: boolean): void, ellipse(x: number, y: number, rx: number, ry: number, rotation: number, a: number, b: number, anticlockwise?: boolean): void, moveTo(x: number, y: number): void, lineTo(x: number, y: number): void, fill(): void, stroke(): void, save(): void, restore(): void, clip(): void, fillStyle: unknown, strokeStyle: unknown, lineWidth: number, globalAlpha: number }} Painter
 */

/**
 * @param {Painter} paint
 * @param {SkyPlan} plan
 * @param {{ width: number, height: number, dim: number, horizon: boolean }} how
 */
export function drawSky(paint, plan, how) {
  const { cx, cy, r } = plan.dome;
  paint.clearRect(0, 0, how.width, how.height);
  paint.save();
  paint.globalAlpha = how.dim;
  if (how.horizon) {
    paint.beginPath();
    paint.arc(cx, cy, r, 0, Math.PI * 2);
    paint.fillStyle = "#03060d";
    paint.fill();
    paint.strokeStyle = "#1c2840";
    paint.lineWidth = 1.5;
    paint.stroke();
  }
  paint.beginPath();
  paint.arc(cx, cy, r, 0, Math.PI * 2);
  paint.clip();
  paint.strokeStyle = "#3a5a8c";
  paint.lineWidth = 1;
  paint.globalAlpha = how.dim * 0.55;
  paint.beginPath();
  for (const line of plan.lines) {
    paint.moveTo(line.x1, line.y1);
    paint.lineTo(line.x2, line.y2);
  }
  paint.stroke();
  for (const star of plan.stars) {
    paint.globalAlpha = how.dim * star.alpha;
    paint.fillStyle = star.colour;
    paint.beginPath();
    paint.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    paint.fill();
  }
  paint.globalAlpha = how.dim;
  for (const planet of plan.planets) {
    paint.fillStyle = "#ffe39a";
    paint.beginPath();
    paint.arc(planet.x, planet.y, planet.r, 0, Math.PI * 2);
    paint.fill();
  }
  if (plan.moon !== null) drawMoon(paint, plan.moon, how.dim);
  paint.restore();
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {SkyPlan} plan
 * @param {boolean} horizon
 */
export function paintCanvas(canvas, plan, horizon) {
  const paint = canvas.getContext("2d");
  if (paint !== null) drawSky(paint, plan, { width: canvas.width, height: canvas.height, dim: 1, horizon });
}

/**
 * @param {Painter} paint
 * @param {NonNullable<PlannedMoon>} moon
 * @param {number} dim
 */
function drawMoon(paint, moon, dim) {
  paint.globalAlpha = dim * 0.35;
  paint.fillStyle = "#2a3040";
  paint.beginPath();
  paint.arc(moon.x, moon.y, moon.r, 0, Math.PI * 2);
  paint.fill();
  if (moon.lit <= 0.02) return;
  paint.globalAlpha = dim;
  paint.fillStyle = "#f4efd8";
  paint.beginPath();
  paint.arc(moon.x, moon.y, moon.r, -Math.PI / 2, Math.PI / 2, !moon.waxing);
  paint.ellipse(moon.x, moon.y, moon.r * Math.abs(1 - 2 * moon.lit), moon.r, 0, Math.PI / 2, -Math.PI / 2, moon.waxing ? moon.lit <= 0.5 : moon.lit > 0.5);
  paint.fill();
}

/**
 * @param {SkyPlan} plan
 * @returns {{ word: string, x: number, y: number }[]}
 */
export function compassMarks(plan) {
  return ["N", "E", "S", "W"].map((word, i) => ({ word, ...project(i * 90, -7, plan.dome) }));
}
