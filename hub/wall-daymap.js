// @ts-check

export const dayMapBox = { width: 1000, height: 560 };
export const dayMapCaps = { drawing: 800, stops: 40, bands: 120, modes: 60, name: 40, length: 1500 };
export const playSpeeds = [1, 8, 60];
export const introMs = 12_000;
export const legKinds = ["walk", "ride", "gap"];
export const bandKinds = ["home", "place", "walk", "ride", "gaming"];
export const tickKinds = ["jarvis", "songs", "commits", "pages"];
export const hoursKept = 25;
export const labelLeast = 70;
export const labelRoom = 70;
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const kindWords = { home: "Home", place: "At a place", walk: "On foot", ride: "On a train or in a car", gaming: "Gaming" };

/**
 * @typedef {{ m: number, x: number, y: number, k: "walk" | "ride" | "gap" }} DrawnPoint
 * @typedef {{ name: string, home: boolean, from: number, to: number | null, x: number | null, y: number | null }} DayStop
 * @typedef {{ row: "where" | "doing", kind: "home" | "place" | "walk" | "ride" | "gaming", from: number, to: number, label: string | null }} StripBand
 * @typedef {{ jarvis: number[], pages: number[], songs: number[], commits: number[] }} DayHours
 * @typedef {{ kind: "daymap", guest: false, day: string, today: boolean, length: number, now: number | null, drawing: DrawnPoint[], stops: DayStop[], strip: StripBand[], hours: DayHours, modes: { m: number, to: string }[], totals: { rideMinutes: number, walkMetres: number, away: { name: string, minutes: number } | null, points: number }, sources: { music: string, games: string, commits: string, modes: string } }} DayMapPage
 * @typedef {{ kind: "daymap", guest: true, day: string }} DayMapGuest
 * @typedef {{ x: number, y: number }} Spot
 * @typedef {{ walk: Spot[][], ride: Spot[][], ghost: Spot[][] }} TrailSplit
 * @typedef {{ row: "where" | "doing", kind: string, x: number, w: number, lit: boolean, label: string }} BandView
 * @typedef {{ kind: string, x: number, size: number, count: number }} TickView
 * @typedef {{ t: number, speed: number, playing: boolean, at: number }} Play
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
 * @param {number} least
 * @param {number} most
 * @returns {value is number}
 */
function isNumber(value, least, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isName(value) {
  return typeof value === "string" && value.length > 0 && [...value].length <= dayMapCaps.name && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPoint(value) {
  return isObject(value) && isNumber(value.m, 0, dayMapCaps.length) && Number.isInteger(value.x) && Number.isInteger(value.y) && isNumber(value.x, 0, dayMapBox.width) && isNumber(value.y, 0, dayMapBox.height) && typeof value.k === "string" && legKinds.includes(value.k);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStop(value) {
  if (!isObject(value) || !isName(value.name) || typeof value.home !== "boolean" || !isNumber(value.from, 0, dayMapCaps.length)) return false;
  if (value.to !== null && !isNumber(value.to, 0, dayMapCaps.length)) return false;
  const spotted = value.x === null && value.y === null;
  return spotted || (isNumber(value.x, 0, dayMapBox.width) && isNumber(value.y, 0, dayMapBox.height));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBand(value) {
  return isObject(value) && (value.row === "where" || value.row === "doing") && typeof value.kind === "string" && bandKinds.includes(value.kind) && isNumber(value.from, 0, dayMapCaps.length) && isNumber(value.to, 0, dayMapCaps.length) && value.to > value.from && (value.label === null || isName(value.label));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isHours(value) {
  return Array.isArray(value) && value.length === hoursKept && value.every((one) => Number.isInteger(one) && one >= 0 && one <= 10_000);
}

/**
 * @param {unknown} value
 * @returns {value is DayMapPage | DayMapGuest}
 */
export function isDayMapPage(value) {
  if (!isObject(value) || value.kind !== "daymap" || typeof value.day !== "string" || !(dayPattern.test(value.day) || value.day === "today" || value.day === "yesterday")) return false;
  if (value.guest === true) return Object.keys(value).length === 3;
  if (value.guest !== false || typeof value.today !== "boolean" || !dayPattern.test(value.day) || !isNumber(value.length, 1380, 1500)) return false;
  if (value.today ? !isNumber(value.now, 0, value.length) : value.now !== null) return false;
  if (!Array.isArray(value.drawing) || value.drawing.length > dayMapCaps.drawing || !value.drawing.every(isPoint)) return false;
  if (!Array.isArray(value.stops) || value.stops.length > dayMapCaps.stops || !value.stops.every(isStop)) return false;
  if (!Array.isArray(value.strip) || value.strip.length > dayMapCaps.bands || !value.strip.every(isBand)) return false;
  const hours = value.hours;
  if (!isObject(hours) || !tickKinds.every((kind) => isHours(hours[kind]))) return false;
  if (!Array.isArray(value.modes) || value.modes.length > dayMapCaps.modes || !value.modes.every((one) => isObject(one) && isNumber(one.m, 0, dayMapCaps.length) && typeof one.to === "string" && /^[a-z]{1,20}$/.test(one.to))) return false;
  const totals = value.totals;
  if (!isObject(totals) || !isNumber(totals.rideMinutes, 0, 1500) || !isNumber(totals.walkMetres, 0, 1_000_000) || !isNumber(totals.points, 0, 1_000_000)) return false;
  if (totals.away !== null && !(isObject(totals.away) && isName(totals.away.name) && isNumber(totals.away.minutes, 0, 1500))) return false;
  return isObject(value.sources);
}

/**
 * @param {unknown} value
 * @returns {DayMapPage | DayMapGuest | null}
 */
export function readDayMap(value) {
  return isDayMapPage(value) ? value : null;
}

/**
 * @param {number} value
 * @returns {number}
 */
function tenth(value) {
  return Math.round(value * 10) / 10;
}

/**
 * @param {Spot[]} spots
 * @returns {string}
 */
export function smoothPath(spots) {
  if (spots.length === 0) return "";
  if (spots.length === 1) return `M${tenth(spots[0].x)} ${tenth(spots[0].y)}`;
  let path = `M${tenth(spots[0].x)} ${tenth(spots[0].y)}`;
  for (let i = 1; i < spots.length - 1; i++) {
    const mid = { x: (spots[i].x + spots[i + 1].x) / 2, y: (spots[i].y + spots[i + 1].y) / 2 };
    path += ` Q${tenth(spots[i].x)} ${tenth(spots[i].y)} ${tenth(mid.x)} ${tenth(mid.y)}`;
  }
  const last = spots[spots.length - 1];
  return `${path} L${tenth(last.x)} ${tenth(last.y)}`;
}

/**
 * @param {DrawnPoint} a
 * @param {DrawnPoint} b
 * @param {number} t
 * @returns {Spot}
 */
function between(a, b, t) {
  const span = b.m - a.m;
  const part = span <= 0 ? 1 : Math.min(1, Math.max(0, (t - a.m) / span));
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

/**
 * @param {DrawnPoint[]} drawing
 * @param {number} t
 * @returns {TrailSplit}
 */
export function splitTrail(drawing, t) {
  /** @type {TrailSplit} */
  const split = { walk: [], ride: [], ghost: [] };
  /** @type {{ kind: "walk" | "ride" | "ghost", spots: Spot[] } | null} */
  let run = null;
  /**
   * @param {"walk" | "ride" | "ghost"} kind
   * @param {Spot} from
   * @param {Spot} to
   */
  const add = (kind, from, to) => {
    if (run !== null && run.kind === kind) run.spots.push(to);
    else {
      run = { kind, spots: [from, to] };
      split[kind].push(run.spots);
    }
  };
  for (let i = 1; i < drawing.length; i++) {
    const a = drawing[i - 1];
    const b = drawing[i];
    if (b.k === "gap") {
      run = null;
      continue;
    }
    if (b.m <= t) add(b.k, a, b);
    else if (a.m >= t) add("ghost", a, b);
    else {
      const cut = between(a, b, t);
      add(b.k, a, cut);
      run = null;
      add("ghost", cut, b);
    }
  }
  return split;
}

/**
 * @param {DrawnPoint[]} drawing
 * @param {number} t
 * @returns {Spot | null}
 */
export function positionAt(drawing, t) {
  if (drawing.length === 0) return null;
  if (t <= drawing[0].m) return { x: drawing[0].x, y: drawing[0].y };
  for (let i = 1; i < drawing.length; i++) if (drawing[i].m >= t) return between(drawing[i - 1], drawing[i], t);
  const last = drawing[drawing.length - 1];
  return { x: last.x, y: last.y };
}

/**
 * @param {number} minute
 * @param {number} length
 * @param {number} x0
 * @param {number} x1
 * @returns {number}
 */
export function xOf(minute, length, x0, x1) {
  return tenth(x0 + (Math.min(length, Math.max(0, minute)) / length) * (x1 - x0));
}

/**
 * @param {DayMapPage} page
 * @param {number} t
 * @param {number} x0
 * @param {number} x1
 * @returns {BandView[]}
 */
export function bandsView(page, t, x0, x1) {
  return page.strip.map((band) => {
    const x = xOf(band.from, page.length, x0, x1);
    const w = Math.max(1, tenth(xOf(band.to, page.length, x0, x1) - x));
    const words = band.label ?? (band.kind === "home" || band.kind === "place" ? "" : kindWords[band.kind]);
    return { row: band.row, kind: band.kind, x, w, lit: band.from <= t, label: w >= labelLeast ? words : "" };
  });
}

/**
 * @param {DayMapPage} page
 * @param {number} x0
 * @param {number} x1
 * @returns {TickView[]}
 */
export function ticksView(page, x0, x1) {
  /** @type {TickView[]} */
  const ticks = [];
  const hourWidth = (x1 - x0) / (page.length / 60);
  tickKinds.forEach((kind, row) => {
    const counts = page.hours[/** @type {keyof DayHours} */ (kind)];
    counts.forEach((count, hour) => {
      if (count === 0 || hour * 60 >= page.length) return;
      ticks.push({ kind, x: tenth(x0 + hourWidth * (hour + 0.5) + (row - 1.5) * Math.min(6, hourWidth / 6)), size: count >= 10 ? 4 : count >= 4 ? 3 : count >= 2 ? 2 : 1, count });
    });
  });
  return ticks;
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function durationText(minutes) {
  const whole = Math.max(0, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  return hours === 0 ? `${whole} m` : `${hours} h ${String(whole % 60).padStart(2, "0")} m`;
}

/**
 * @param {number} minute
 * @param {number} [length]
 * @returns {string}
 */
export function clockText(minute, length = 1440) {
  const moved = length !== 1440 && minute >= (length < 1440 ? 60 : 120) ? 1440 - length : 0;
  const whole = Math.max(0, Math.floor(minute + moved)) % 1440;
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * @param {DayMapPage} page
 * @returns {string[]}
 */
export function statsOf(page) {
  const stats = [];
  if (page.totals.rideMinutes > 0) stats.push(`${durationText(page.totals.rideMinutes)} riding`);
  if (page.totals.walkMetres >= 100) stats.push(`${(page.totals.walkMetres / 1000).toFixed(1)} km on foot`);
  if (page.totals.away !== null && page.totals.away.minutes > 0) stats.push(`${durationText(page.totals.away.minutes)} at ${page.totals.away.name}`);
  return stats;
}

/**
 * @param {DayMapPage} page
 * @returns {string}
 */
export function dayLine(page) {
  const date = new Date(`${page.day}T12:00:00Z`);
  const named = `${weekdays[date.getUTCDay()]} ${date.getUTCDate()} ${months[date.getUTCMonth()]}`;
  return page.today && page.now !== null ? `${named} · now ${clockText(page.now, page.length)}` : `Yesterday, ${named}`;
}

/**
 * @param {DayMapPage} page
 * @returns {number}
 */
export function endOf(page) {
  return page.today && page.now !== null ? page.now : page.length;
}

/**
 * @param {DayMapPage} page
 * @returns {number}
 */
export function rewindPoint(page) {
  const moved = page.strip.filter((band) => band.kind === "walk" || band.kind === "ride").map((band) => band.from);
  const first = moved.length > 0 ? Math.min(...moved) : page.drawing.length > 0 ? page.drawing[0].m : 0;
  return Math.max(0, Math.min(endOf(page), first - 15));
}

/**
 * @param {DayMapPage} page
 * @param {number} elapsedMs
 * @param {boolean} still
 * @returns {number}
 */
export function introAt(page, elapsedMs, still) {
  const end = endOf(page);
  if (still || elapsedMs >= introMs) return end;
  const from = rewindPoint(page);
  const part = Math.max(0, elapsedMs) / introMs;
  return tenth(from + (end - from) * (1 - (1 - part) * (1 - part)));
}

/**
 * @param {DayMapPage} page
 * @param {number} now
 * @returns {Play}
 */
export function livePlay(page, now) {
  return { t: endOf(page), speed: 1, playing: page.today, at: now };
}

/**
 * @param {Play} play
 * @param {DayMapPage} page
 * @param {number} now
 * @returns {Play}
 */
export function stepPlay(play, page, now) {
  if (!play.playing) return { ...play, at: now };
  const end = endOf(page);
  const t = play.t + ((now - play.at) / 60_000) * play.speed;
  if (t < end) return { ...play, t, at: now };
  return { t: end, speed: 1, playing: page.today && play.speed === 1, at: now };
}

/**
 * @param {Play} play
 * @param {DayMapPage} page
 * @param {number} speed
 * @param {number} now
 * @returns {Play}
 */
export function setSpeed(play, page, speed, now) {
  const chosen = playSpeeds.includes(speed) ? speed : 1;
  const end = endOf(page);
  const t = play.t >= end && chosen !== 1 ? rewindPoint(page) : play.t;
  return { t, speed: chosen, playing: true, at: now };
}

/**
 * @param {DayMapPage} page
 * @param {number} now
 * @returns {Play}
 */
export function rewound(page, now) {
  return { t: rewindPoint(page), speed: 8, playing: true, at: now };
}

/**
 * @param {DayMapPage} page
 * @param {number} minute
 * @param {number} now
 * @returns {Play}
 */
export function scrubbedTo(page, minute, now) {
  return { t: Math.max(0, Math.min(endOf(page), minute)), speed: 1, playing: false, at: now };
}

/**
 * @param {DayMapPage} page
 * @param {number} t
 * @returns {{ text: string, kind: string }}
 */
export function doingAt(page, t) {
  const doing = page.strip.filter((band) => band.from <= t && band.to >= t);
  const game = doing.find((band) => band.row === "doing");
  const where = doing.find((band) => band.row === "where");
  if (where === undefined && game === undefined) return { text: "", kind: "" };
  const words = where === undefined ? "" : where.kind === "home" || where.kind === "place" ? `At ${where.label ?? "a place"}` : kindWords[where.kind];
  const played = game === undefined ? "" : `${game.label === null ? "Gaming" : `Playing ${game.label}`}`;
  return { text: [words, played].filter((one) => one !== "").join(", "), kind: where?.kind ?? game?.kind ?? "" };
}

/**
 * @param {DayMapPage} page
 * @param {number} x0
 * @param {number} x1
 * @returns {{ label: string, x: number }[]}
 */
export function hoursView(page, x0, x1) {
  return Array.from({ length: 9 }, (_, i) => {
    const minute = i === 0 ? 0 : i * 180 - (1440 - page.length);
    return { label: i === 8 ? "24:00" : clockText(minute, page.length), x: xOf(minute, page.length, x0, x1) };
  });
}

/**
 * @param {DayStop[]} stops
 * @returns {("above" | "below")[]}
 */
export function labelSides(stops) {
  /** @type {{ x: number, y: number }[]} */
  const placed = [];
  return stops.map((stop) => {
    if (stop.x === null || stop.y === null) return "above";
    const { x, y } = stop;
    const near = placed.some((one) => Math.abs(one.x - x) < 260 && Math.abs(one.y - (y - 30)) < 84);
    const side = near || y < labelRoom ? "below" : "above";
    placed.push({ x, y: side === "above" ? y - 30 : y + 40 });
    return side;
  });
}

/**
 * @param {number} x
 * @returns {"start" | "middle" | "end"}
 */
export function anchorOf(x) {
  return x < 180 ? "start" : x > dayMapBox.width - 180 ? "end" : "middle";
}
