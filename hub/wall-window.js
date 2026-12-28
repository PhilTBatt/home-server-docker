// @ts-check
import { directions, moonPhases, planetNames, starAlpha, starSize, tints } from "./wall-sky.js";

export const windowPageKeys = ["at", "buildings", "clock", "credit", "dark", "day", "kind", "lines", "moon", "planes", "planets", "stars", "sunset", "up", "watched", "weather"];
export const windowWeatherKeys = ["coldest", "credit", "frost", "sky", "temp"];
export const windowStates = ["up", "starting", "problem", "off", "unchecked"];
export const windowDistricts = ["civic", "voice", "media", "watch"];
export const windowSkies = ["clear", "partly", "cloudy", "fog", "drizzle", "rain", "heavy-rain", "showers", "sleet", "hail", "snow", "thunder", "unknown"];
export const windowMost = { stars: 220, lines: 400, buildings: 22, planes: 12, credit: 120, label: 24 };
export const glass = { left: 40, top: 100, width: 1200, height: 424, ground: 388 };
export const view = { from: 90, to: 270, highest: 75 };
export const lowestPlanet = 10;
export const windowNote = "The sky over the server-city now, looking south: east on the left, west on the right. Each building is a container, lit by how hard it's working, worked out on the hub with no outside connection.";

/**
 * @typedef {[number, number, number, number]} WindowStar
 * @typedef {[number, number, number, number]} WindowSegment
 * @typedef {{ az: number, alt: number, lit: number, phase: string, direction: string, up: boolean, rises: string | null, sets: string | null }} WindowMoon
 * @typedef {{ name: string, az: number, alt: number, mag: number, direction: string, up: boolean }} WindowPlanet
 * @typedef {{ id: string, district: string, state: string, cpu: number | null }} WindowBuilding
 * @typedef {{ temp: number | null, sky: string, coldest: number | null, frost: boolean, credit: string }} WindowWeather
 * @typedef {{ az: number, alt: number, label: string }} WindowPlane
 * @typedef {{ kind: "window", at: string, clock: string, day: string, dark: "night" | "twilight" | "day", sunset: string | null, moon: WindowMoon, planets: WindowPlanet[], stars: WindowStar[], lines: WindowSegment[], buildings: WindowBuilding[], up: number, watched: boolean, weather: WindowWeather | null, planes: WindowPlane[] | null, credit: string }} WindowPage
 * @typedef {{ left: number, right: number, top: number, bottom: number }} Box
 * @typedef {{ x: number, y: number, box: Box }} PlacedLabel
 * @typedef {{ x: number, w: number, h: number, shape: "block" | "tower" | "gate" | "dome" | "wide" }} Footprint
 * @typedef {{ x: number, y: number, on: boolean }} PaneLight
 * @typedef {{ id: string, district: string, state: string, shape: Footprint["shape"], x: number, w: number, h: number, top: number, lights: PaneLight[], label: string, sub: string, labelX: number, labelY: number, lead: [number, number, number, number] | null, tone: string }} PlacedBuilding
 * @typedef {{ x: number, y: number, r: number, alpha: number, colour: string }} PlacedStar
 * @typedef {{ x1: number, y1: number, x2: number, y2: number }} PlacedLine
 * @typedef {{ name: string, x: number, y: number, r: number, at: [number, number] | null }} PlacedPlanet
 * @typedef {{ x: number, y: number, r: number, shade: string, label: string, sub: string, at: [number, number] | null }} PlacedMoon
 * @typedef {{ x: number, y: number, label: string, at: [number, number] | null }} PlacedPlane
 * @typedef {{ name: string, count: string, x: number, tone: string }} PlacedDistrict
 * @typedef {{ text: string, tone: string }} TonightPart
 * @typedef {{ dark: string, frost: boolean, frostLine: string, clock: string, sub: string, moonNote: string, stars: PlacedStar[], twinkles: PlacedStar[], lines: PlacedLine[], planets: PlacedPlanet[], moon: PlacedMoon | null, planes: PlacedPlane[], buildings: PlacedBuilding[], flickers: { x: number, y: number }[], beams: { x: number, y: number }[], orb: { x: number, y: number } | null, districts: PlacedDistrict[], tonight: TonightPart[], credit: string, layers: number }} WindowView
 */

/** @type {Readonly<Record<string, Footprint>>} */
export const footprints = {
  caddy: { x: 13, w: 57, h: 67, shape: "gate" },
  adguard: { x: 76, w: 73, h: 40, shape: "dome" },
  api: { x: 156, w: 29, h: 72, shape: "block" },
  mcp: { x: 191, w: 29, h: 64, shape: "block" },
  homepage: { x: 227, w: 37, h: 48, shape: "block" },
  openwakeword: { x: 272, w: 37, h: 69, shape: "block" },
  ears: { x: 316, w: 31, h: 88, shape: "block" },
  whisper: { x: 353, w: 41, h: 197, shape: "block" },
  jarvis: { x: 401, w: 62, h: 216, shape: "block" },
  kokoro: { x: 469, w: 36, h: 142, shape: "block" },
  piper: { x: 511, w: 26, h: 80, shape: "block" },
  speech: { x: 543, w: 28, h: 59, shape: "block" },
  sonarr: { x: 618, w: 32, h: 82, shape: "block" },
  jellyfin: { x: 658, w: 114, h: 128, shape: "wide" },
  seerr: { x: 778, w: 29, h: 67, shape: "block" },
  qbittorrent: { x: 814, w: 57, h: 107, shape: "block" },
  prowlarr: { x: 878, w: 34, h: 64, shape: "block" },
  radarr: { x: 918, w: 32, h: 80, shape: "block" },
  byparr: { x: 957, w: 32, h: 61, shape: "block" },
  "beszel-agent": { x: 1015, w: 37, h: 42, shape: "block" },
  kuma: { x: 1082, w: 21, h: 168, shape: "tower" },
  beszel: { x: 1143, w: 21, h: 144, shape: "tower" },
};

export const districtNames = { civic: "Civic centre", voice: "Voice quarter", media: "Media district", watch: "Watchtowers" };
/** @type {readonly [string, number][]} */
const letterWidths = [["ijl", 0.36], ["frt-", 0.48], [" .,\u00b7", 0.38], ["mwMW%", 1.02]];
/** @type {readonly Box[]} */
const bars = [{ left: 595, right: 605, top: 0, bottom: glass.height }, { left: 0, right: glass.width, top: 132, bottom: 140 }];
const ringBox = { left: 414, right: 450, top: 128, bottom: 164 };
const districtX = { civic: 12, voice: 280, media: 618, watch: 1012 };
const stateWords = { up: "", starting: "starting", problem: "needs a look", off: "off", unchecked: "" };
const skyWords = { clear: "clear", partly: "some cloud", cloudy: "cloudy", fog: "fog", drizzle: "drizzle", rain: "rain", "heavy-rain": "heavy rain", showers: "showers", sleet: "sleet", hail: "hail", snow: "snow", thunder: "thunder", unknown: "" };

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
function inView(value) {
  return Array.isArray(value) && isBetween(value[0], view.from, view.to) && isBetween(value[1], 0, view.highest);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isWords(value, most) {
  return typeof value === "string" && value.length <= most && !/[\u0000-\u001f\u007f-\u009f]/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is string | null}
 */
function isInstantOrNull(value) {
  return value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value)));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isMoon(value) {
  if (!isObject(value)) return false;
  return isBetween(value.az, 0, 359.99) && isBetween(value.alt, -90, 90) && isBetween(value.lit, 0, 1) && typeof value.phase === "string" && moonPhases.includes(value.phase) && typeof value.direction === "string" && directions.includes(value.direction) && typeof value.up === "boolean" && isInstantOrNull(value.rises) && isInstantOrNull(value.sets);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlanet(value) {
  return isObject(value) && typeof value.name === "string" && planetNames.includes(value.name) && inView([value.az, value.alt]) && isBetween(value.mag, -6, 8) && value.up === true;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStar(value) {
  return Array.isArray(value) && value.length === 4 && inView(value) && isBetween(value[2], -2, 5) && Number.isInteger(value[3]) && isBetween(value[3], 0, tints.length - 1);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSegment(value) {
  return Array.isArray(value) && value.length === 4 && inView(value) && inView([value[2], value[3]]);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBuilding(value) {
  if (!isObject(value) || typeof value.id !== "string" || !Object.hasOwn(footprints, value.id)) return false;
  return typeof value.district === "string" && windowDistricts.includes(value.district) && typeof value.state === "string" && windowStates.includes(value.state) && (value.cpu === null || (Number.isInteger(value.cpu) && isBetween(value.cpu, 0, 100)));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWeather(value) {
  if (value === null) return true;
  if (!isObject(value) || Object.keys(value).sort().join() !== windowWeatherKeys.join()) return false;
  const degrees = (/** @type {unknown} */ one) => one === null || (Number.isInteger(one) && isBetween(one, -90, 60));
  return degrees(value.temp) && degrees(value.coldest) && typeof value.sky === "string" && windowSkies.includes(value.sky) && typeof value.frost === "boolean" && isWords(value.credit, windowMost.credit) && value.credit.length > 0;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlane(value) {
  return isObject(value) && inView([value.az, value.alt]) && isWords(value.label, windowMost.label);
}

/**
 * @param {unknown} value
 * @returns {value is WindowPage}
 */
export function isWindowPage(value) {
  if (!isObject(value) || Object.keys(value).sort().join() !== windowPageKeys.join()) return false;
  if (value.kind !== "window" || !isInstantOrNull(value.at) || value.at === null) return false;
  if (typeof value.clock !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.clock) || typeof value.day !== "string" || !/^[A-Z][a-z]{2}$/.test(value.day)) return false;
  if (typeof value.dark !== "string" || !["night", "twilight", "day"].includes(value.dark)) return false;
  if (value.sunset !== null && (typeof value.sunset !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.sunset))) return false;
  if (!isMoon(value.moon)) return false;
  if (!Array.isArray(value.planets) || value.planets.length > planetNames.length || !value.planets.every(isPlanet)) return false;
  if (!Array.isArray(value.stars) || value.stars.length > windowMost.stars || !value.stars.every(isStar)) return false;
  if (!Array.isArray(value.lines) || value.lines.length > windowMost.lines || !value.lines.every(isSegment)) return false;
  if (!Array.isArray(value.buildings) || value.buildings.length > windowMost.buildings || !value.buildings.every(isBuilding)) return false;
  if (new Set(value.buildings.map((one) => one.id)).size !== value.buildings.length) return false;
  if (!Number.isInteger(value.up) || !isBetween(value.up, 0, value.buildings.length) || typeof value.watched !== "boolean") return false;
  if (!isWeather(value.weather)) return false;
  if (value.planes !== null && (!Array.isArray(value.planes) || value.planes.length > windowMost.planes || !value.planes.every(isPlane))) return false;
  return isWords(value.credit, windowMost.credit) && value.credit.length > 0;
}

/**
 * @param {number} value
 * @returns {number}
 */
function tenth(value) {
  return Math.round(value * 10) / 10;
}

/**
 * @param {number} az
 * @param {number} alt
 * @returns {{ x: number, y: number }}
 */
export function placeInSky(az, alt) {
  return { x: tenth(((az - view.from) / (view.to - view.from)) * glass.width), y: tenth(glass.ground - (alt / view.highest) * (glass.ground - 8)) };
}

/**
 * @param {string} text
 * @returns {number}
 */
function seedOf(text) {
  let seed = 7;
  for (const char of text) seed = (seed * 31 + char.charCodeAt(0)) % 100_003;
  return seed;
}

/**
 * @param {number} n
 * @returns {number}
 */
export function noise(n) {
  const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * @param {WindowBuilding} building
 * @returns {number}
 */
export function litShare(building) {
  if (building.state === "off") return 0;
  if (building.state === "unchecked") return 0.2;
  if (building.state === "problem") return 0.1;
  return building.cpu === null ? 0.25 : Math.min(1, building.cpu / 100 + 0.08);
}

/**
 * @param {WindowBuilding} building
 * @param {Footprint} foot
 * @returns {PaneLight[]}
 */
export function lightsOf(building, foot) {
  if (foot.shape === "gate" || foot.shape === "dome") return [];
  const cols = Math.max(1, Math.floor((foot.w - 5) / 8));
  const gridWidth = cols * 8 - 4;
  const left = tenth((foot.w - gridWidth) / 2);
  const startY = foot.shape === "tower" ? 16 : 8;
  const rows = Math.max(0, Math.floor((foot.h - startY - 12) / 10));
  const share = litShare(building);
  const seed = seedOf(building.id);
  /** @type {PaneLight[]} */
  const lights = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) lights.push({ x: tenth(left + col * 8), y: startY + row * 10, on: noise(seed + row * 37 + col) < share });
  }
  return lights;
}

/**
 * @param {WindowMoon} moon
 * @param {number} r
 * @param {number} cx
 * @param {number} cy
 * @returns {string}
 */
export function moonShade(moon, r, cx, cy) {
  if (moon.phase === "full" || moon.lit >= 0.99) return "";
  const top = `${tenth(cx)},${tenth(cy - r)}`;
  const bottom = `${tenth(cx)},${tenth(cy + r)}`;
  if (moon.phase === "new" || moon.lit <= 0.01) return `M${top}A${r},${r} 0 1 0 ${bottom}A${r},${r} 0 1 0 ${top}Z`;
  const waxing = moon.phase.startsWith("waxing") || moon.phase === "first quarter";
  const rx = tenth(r * Math.abs(1 - 2 * moon.lit));
  const crescent = moon.lit < 0.5;
  const outer = waxing ? 0 : 1;
  const inner = waxing ? (crescent ? 0 : 1) : crescent ? 1 : 0;
  return `M${top}A${r},${r} 0 0 ${outer} ${bottom}A${rx},${r} 0 0 ${inner} ${top}Z`;
}

/**
 * @param {number | null} value
 * @returns {string}
 */
function degrees(value) {
  return value === null ? "" : `${value < 0 ? "\u2212" : ""}${Math.abs(value)}\u00b0`;
}

/**
 * @param {WindowPage} page
 * @returns {TonightPart[]}
 */
export function tonightOf(page) {
  /** @type {TonightPart[]} */
  const parts = [];
  const weather = page.weather;
  if (weather !== null) {
    if (weather.temp !== null) parts.push({ text: degrees(weather.temp), tone: "plain" });
    const words = /** @type {Record<string, string>} */ (skyWords)[weather.sky] ?? "";
    if (words !== "") parts.push({ text: words, tone: ["clear", "partly", "cloudy", "fog"].includes(weather.sky) ? "mint" : "blue" });
  }
  const total = page.buildings.length;
  if (!page.watched) parts.push({ text: `${total} containers`, tone: "plain" });
  else parts.push({ text: page.up === total ? `all ${total} up` : `${page.up} of ${total} up`, tone: page.up === total ? "mint" : "warm" });
  return parts;
}

/**
 * @param {WindowPage} page
 * @returns {string}
 */
export function frostLineOf(page) {
  const weather = page.weather;
  if (weather === null || !weather.frost) return "";
  const what = page.clock >= "16:00" || page.clock < "05:00" ? "Frost tonight" : "Cold enough for frost";
  return weather.coldest === null ? what : `${what} \u00b7 down to ${degrees(weather.coldest)}`;
}

/**
 * @param {WindowPage} page
 * @returns {string}
 */
export function moonNoteOf(page) {
  const moon = page.moon;
  if (!moon.up) return moon.rises === null ? "The moon is down" : "The moon is still to rise";
  if (moon.az >= view.from && moon.az <= view.to && moon.alt <= view.highest) return "";
  return moon.alt > view.highest ? "The moon is high overhead" : `The moon is behind you, ${moon.direction}`;
}

/**
 * @param {string} words
 * @returns {number}
 */
export function labelWidth(words) {
  if (words === "") return 0;
  const wide = [...words].reduce((sum, letter) => sum + (letterWidths.find(([letters]) => letters.includes(letter))?.[1] ?? 0.67), 0);
  return Math.round(wide * 14 + 12);
}

/**
 * @param {Box} a
 * @param {Box} b
 * @param {number} [across]
 * @param {number} [down]
 * @returns {boolean}
 */
export function touches(a, b, across = 0, down = 0) {
  return a.left < b.right + across && a.right > b.left - across && a.top < b.bottom + down && a.bottom > b.top - down;
}

/**
 * @param {Box} box
 * @param {readonly Box[]} others
 * @returns {boolean}
 */
function isClear(box, others) {
  return box.left >= 2 && box.right <= glass.width - 2 && box.top >= 2 && box.bottom <= glass.ground - 4 && ![...bars, ...others].some((one) => touches(box, one, 3, 2));
}

/**
 * @param {readonly { id: string, state: string, sub: string }[]} buildings
 * @returns {PlacedLabel[]}
 */
export function placeLabels(buildings) {
  const labels = buildings.map(({ id, state, sub }) => {
    const foot = footprints[id];
    const top = glass.ground - foot.h;
    const tall = sub === "" ? 18 : 36;
    const lift = id === "jarvis" && state === "up" ? 52 : foot.shape === "gate" ? 34 : foot.shape === "tower" ? 22 : 4;
    return { foot, top, tall, centre: foot.x + foot.w / 2, wide: Math.max(labelWidth(id), labelWidth(sub)), start: top - lift - tall };
  });
  const walls = labels.map(({ foot, top }) => ({ left: foot.x, right: foot.x + foot.w, top: top - 5, bottom: glass.ground }));
  const ring = buildings.some((one) => one.id === "jarvis" && one.state === "up") ? [ringBox] : [];
  const choices = labels.map((one, i) => {
    const reach = Math.max(0, Math.floor((one.wide + one.foot.w) / 20) - 1);
    /** @type {(PlacedLabel & { cost: number })[]} */
    const spots = [];
    for (let step = -reach; step <= reach; step++) {
      const x = tenth(Math.min(glass.width - one.wide / 2 - 2, Math.max(one.wide / 2 + 2, one.centre + step * 10)));
      for (let y = one.start - 88; y <= one.start + 40; y += 4) {
        const box = { left: x - one.wide / 2, right: x + one.wide / 2, top: y, bottom: y + one.tall };
        if (!isClear(box, ring)) continue;
        const over = walls.reduce((sum, wall, j) => (j === i || !touches(box, wall) ? sum : sum + (Math.min(box.right, wall.right) - Math.max(box.left, wall.left)) * (Math.min(box.bottom, wall.bottom) - Math.max(box.top, wall.top))), 0);
        spots.push({ x, y, box, cost: Math.abs(y - one.start) + Math.abs(x - one.centre) * 0.4 + over * 0.02 });
      }
    }
    return spots.sort((a, b) => a.cost - b.cost);
  });
  const order = labels.map((_, i) => i).sort((a, b) => labels[a].foot.h - labels[b].foot.h);
  /** @type {(PlacedLabel | undefined)[]} */
  const placed = labels.map(() => undefined);
  for (let round = 0; round < 3; round++) {
    for (const i of order) placed[i] = choices[i].find((spot) => placed.every((other, j) => j === i || other === undefined || !touches(spot.box, other.box, 3, 2)));
  }
  return labels.map((one, i) => {
    const spot = placed[i];
    if (spot !== undefined) return { x: spot.x, y: spot.y, box: spot.box };
    return { x: one.centre, y: one.start, box: { left: one.centre - one.wide / 2, right: one.centre + one.wide / 2, top: one.start, bottom: one.start + one.tall } };
  });
}

/** @type {{ key: string, labels: PlacedLabel[] }} */
const lastLabels = { key: "", labels: [] };

/**
 * @param {readonly { id: string, state: string, sub: string }[]} buildings
 * @returns {PlacedLabel[]}
 */
function labelsFor(buildings) {
  const key = buildings.map((one) => `${one.id} ${one.state}`).join();
  if (lastLabels.key !== key) Object.assign(lastLabels, { key, labels: placeLabels(buildings) });
  return lastLabels.labels;
}

/**
 * @param {{ x: number, y: number }} at
 * @param {number} away
 * @param {number} wide
 * @param {number} tall
 * @param {readonly Box[]} taken
 * @returns {Box | null}
 */
export function nameSpot(at, away, wide, tall, taken) {
  const sides = [at.x + away, at.x - away - wide];
  const spots = [...[-0.5, -1, 0, -1.6, 0.6].flatMap((share) => sides.map((left) => [left, at.y + tall * share])), [at.x - wide / 2, at.y - away - tall], [at.x - wide / 2, at.y + away]];
  for (const [left, top] of spots) {
    const box = { left: tenth(left), right: tenth(left + wide), top: tenth(top), bottom: tenth(top + tall) };
    if (isClear(box, taken)) return box;
  }
  return null;
}

/**
 * @param {WindowPage} page
 * @returns {WindowView}
 */
export function windowView(page) {
  const showsStars = page.dark !== "day";
  const placedStars = page.stars.map(([az, alt, mag, tint]) => ({ ...placeInSky(az, alt), r: tenth(starSize(mag) * 0.6), alpha: starAlpha(mag), colour: tints[tint] }));
  const stars = showsStars ? placedStars : [];
  const twinkles = stars.filter((_, i) => i < 40 && i % 4 === 1).slice(0, 10);
  const lines = showsStars
    ? page.lines.map(([az1, alt1, az2, alt2]) => {
        const from = placeInSky(az1, alt1);
        const to = placeInSky(az2, alt2);
        return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
      })
    : [];
  const order = Object.keys(footprints);
  const standing = page.buildings
    .slice()
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    .map((building) => ({ building, id: building.id, state: building.state, sub: /** @type {Record<string, string>} */ (stateWords)[building.state] ?? "" }));
  const labels = labelsFor(standing);
  const buildings = standing.map(({ building, sub }, i) => {
    const foot = footprints[building.id];
    const top = glass.ground - foot.h;
    const { x, y, box } = labels[i];
    const footed = tenth(Math.min(foot.x + foot.w - 4, Math.max(foot.x + 4, x)));
    /** @type {[number, number, number, number] | null} */
    const lead = top - box.bottom > (foot.shape === "block" || foot.shape === "wide" || foot.shape === "dome" ? 14 : 44) && !(building.id === "jarvis" && building.state === "up") ? [footed, box.bottom, footed, foot.shape === "tower" ? top - 12 : top - 5] : null;
    return { id: building.id, district: building.district, state: building.state, shape: foot.shape, x: foot.x, w: foot.w, h: foot.h, top, lights: lightsOf(building, foot), label: building.id, sub, labelX: x, labelY: y, lead, tone: building.district };
  });
  const taken = labels.map((one) => one.box);
  const isHidden = (/** @type {{ x: number, y: number }} */ at) => buildings.some((one) => at.x >= one.x && at.x <= one.x + one.w && at.y >= one.top);
  /** @type {(at: { x: number, y: number }, away: number, wide: number, tall: number) => [number, number] | null} */
  const nameAt = (at, away, wide, tall) => {
    const spot = isHidden(at) ? null : nameSpot(at, away, wide, tall, taken);
    if (spot === null) return null;
    taken.push(spot);
    return [spot.left, spot.top];
  };
  const moonSeen = page.moon.up && page.moon.az >= view.from && page.moon.az <= view.to && page.moon.alt <= view.highest;
  const moonAt = placeInSky(page.moon.az, Math.max(0, page.moon.alt));
  if (moonSeen) taken.push({ left: moonAt.x - 22, right: moonAt.x + 22, top: moonAt.y - 22, bottom: moonAt.y + 22 });
  const moon = moonSeen ? { ...moonAt, r: 22, shade: moonShade(page.moon, 22, 0, 0), label: "The Moon", sub: `${Math.round(page.moon.lit * 100)}% lit`, at: nameAt(moonAt, 30, 96, 42) } : null;
  const planets = page.planets.filter((planet) => showsStars && planet.alt >= lowestPlanet).map((planet) => {
    const at = placeInSky(planet.az, planet.alt);
    return { name: planet.name, ...at, r: tenth(Math.max(2, 3.6 - 0.4 * planet.mag)), at: nameAt(at, 8, Math.round(labelWidth(planet.name) * 1.15), 20) };
  });
  const planes = (page.planes ?? []).map((plane) => {
    const at = placeInSky(plane.az, plane.alt);
    const spot = nameSpot(at, 9, labelWidth(plane.label), 18, taken);
    if (spot !== null) taken.push(spot);
    return { ...at, label: plane.label, at: spot === null ? null : /** @type {[number, number]} */ ([spot.left, spot.top]) };
  });
  const flickers = buildings
    .filter((one) => one.state === "up")
    .flatMap((one) => one.lights.filter((light, i) => !light.on && i % 9 === 4).map((light) => ({ x: tenth(one.x + light.x), y: one.top + light.y })))
    .slice(0, 8);
  const beams = buildings.filter((one) => one.shape === "tower" && one.state === "up").map((one) => ({ x: tenth(one.x + one.w / 2), y: one.top - 6 }));
  const jarvis = buildings.find((one) => one.id === "jarvis");
  const orb = jarvis === undefined || jarvis.state !== "up" ? null : { x: tenth(jarvis.x + jarvis.w / 2), y: jarvis.top - 26 };
  const districts = windowDistricts.map((district) => ({ name: /** @type {Record<string, string>} */ (districtNames)[district], count: String(page.buildings.filter((one) => one.district === district).length), x: /** @type {Record<string, number>} */ (districtX)[district], tone: district }));
  const light = page.dark === "day" ? "daylight \u00b7 " : page.sunset !== null && page.clock >= page.sunset ? `the sun set at ${page.sunset} \u00b7 ` : "";
  const sub = `${light}looking south over the city`;
  const credit = page.weather === null ? page.credit : `${page.credit} \u00b7 ${page.weather.credit}`;
  const layers = (twinkles.length > 0 ? 1 : 0) + (flickers.length > 0 ? 1 : 0) + beams.length + (orb === null ? 0 : 1) + 1 + planes.length;
  return { dark: page.dark, frost: page.weather?.frost === true, frostLine: frostLineOf(page), clock: `${page.day} \u00b7 ${page.clock}`, sub, moonNote: moonNoteOf(page), stars, twinkles, lines, planets, moon, planes, buildings, flickers, beams, orb, districts, tonight: tonightOf(page), credit, layers };
}
