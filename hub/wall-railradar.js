// @ts-check

export const radarTitle = "Rail radar";
export const radarStates = ["ok", "waiting", "held", "failed"];
export const radarMostStations = 80;
export const radarMostTrains = 120;
export const radarMostText = 400;
export const lateTone = 5;
export const tickMs = 1_000;
export const stillTickMs = 10_000;
export const fadeLeastHere = 0.25;
export const dwellMsHere = 2 * 60_000;
export const longestLegMsHere = 45 * 60_000;
export const radarWaiting = "Opening the rail radar. If it never comes, the Preact pages need building: bash host/hub-build.sh";

/**
 * @typedef {import("./wall-geo.js").MapShape} MapShape
 * @typedef {import("./wall-geo.js").LngLat} LngLat
 * @typedef {{ code: string, name: string, lon: number, lat: number, radar: boolean }} RadarStation
 * @typedef {[number, number | null, number | null]} RadarVisit
 * @typedef {{ late: number | null, v: RadarVisit[] }} RadarTrain
 * @typedef {{ kind: "railradar", state: "ok" | "waiting" | "held" | "failed", why: string | null, standIn: boolean, at: number, askedAt: number | null, everyMs: number, box: [number, number, number, number] | null, stations: RadarStation[], pairs: [number, number][], trains: RadarTrain[], note: string, credit: string }} RadarPage
 * @typedef {{ at: LngLat, late: boolean, moving: boolean }} RadarDot
 * @typedef {{ frame: MapShape[], lines: MapShape[], stations: MapShape[], trains: MapShape[] }} RadarShapes
 * @typedef {{ title: string, note: string, status: string, credit: string, standIn: boolean, empty: string | null }} RadarView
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
 * @returns {value is number}
 */
function isTime(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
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
 * @returns {value is RadarStation}
 */
function isStation(value) {
  return isObject(value) && Object.keys(value).length === 5 && typeof value.code === "string" && /^[A-Z]{3}$/.test(value.code) && isText(value.name, 60) && typeof value.lon === "number" && Number.isFinite(value.lon) && Math.abs(value.lon) <= 180 && typeof value.lat === "number" && Number.isFinite(value.lat) && Math.abs(value.lat) <= 85 && typeof value.radar === "boolean";
}

/**
 * @param {unknown} value
 * @param {number} stations
 * @returns {value is RadarTrain}
 */
function isTrain(value, stations) {
  if (!isObject(value) || Object.keys(value).length !== 2 || !(value.late === null || (typeof value.late === "number" && Number.isInteger(value.late) && Math.abs(value.late) < 1440))) return false;
  return Array.isArray(value.v) && value.v.length > 0 && value.v.length <= 6 && value.v.every((visit) => Array.isArray(visit) && visit.length === 3 && Number.isInteger(visit[0]) && visit[0] >= 0 && visit[0] < stations && (visit[1] === null || isTime(visit[1])) && (visit[2] === null || isTime(visit[2])) && (visit[1] !== null || visit[2] !== null));
}

/**
 * @param {unknown} value
 * @returns {RadarPage | null}
 */
export function readRadarPage(value) {
  if (!isObject(value) || value.kind !== "railradar" || !radarStates.includes(/** @type {string} */ (value.state))) return null;
  if (!(value.why === null || isText(value.why, radarMostText)) || typeof value.standIn !== "boolean" || !isTime(value.at) || !(value.askedAt === null || isTime(value.askedAt)) || !isTime(value.everyMs)) return null;
  if (!isText(value.note, radarMostText) || !isText(value.credit, radarMostText)) return null;
  const box = value.box;
  if (!(box === null || (Array.isArray(box) && box.length === 4 && box.every((one) => typeof one === "number" && Number.isFinite(one)) && box[0] < box[2] && box[1] < box[3]))) return null;
  if (!Array.isArray(value.stations) || value.stations.length > radarMostStations || !value.stations.every(isStation)) return null;
  const count = value.stations.length;
  if (!Array.isArray(value.pairs) || value.pairs.length > 60 || !value.pairs.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((one) => Number.isInteger(one) && one >= 0 && one < count))) return null;
  if (!Array.isArray(value.trains) || value.trains.length > radarMostTrains || !value.trains.every((train) => isTrain(train, count))) return null;
  return /** @type {RadarPage} */ (value);
}

/**
 * @param {RadarVisit} visit
 * @returns {number}
 */
function startOf(visit) {
  return visit[1] ?? /** @type {number} */ (visit[2]) - dwellMsHere;
}

/**
 * @param {RadarVisit} visit
 * @returns {number}
 */
function endOf(visit) {
  return visit[2] ?? /** @type {number} */ (visit[1]) + dwellMsHere;
}

/**
 * @param {RadarTrain} train
 * @param {RadarStation[]} stations
 * @param {number} at
 * @returns {RadarDot | null}
 */
export function dotAt(train, stations, at) {
  const visits = train.v;
  const late = (train.late ?? 0) >= lateTone;
  for (let i = 0; i < visits.length; i += 1) {
    const visit = visits[i];
    const here = stations[visit[0]];
    if (at >= startOf(visit) && at <= endOf(visit)) return { at: [here.lon, here.lat], late, moving: false };
    const next = visits[i + 1];
    if (next === undefined) continue;
    const left = endOf(visit);
    const reaches = startOf(next);
    if (at > left && at < reaches && reaches - left <= longestLegMsHere) {
      const there = stations[next[0]];
      const part = (at - left) / (reaches - left);
      return { at: [here.lon + (there.lon - here.lon) * part, here.lat + (there.lat - here.lat) * part], late, moving: true };
    }
  }
  return null;
}

/**
 * @param {RadarPage} page
 * @param {number} at
 * @returns {number}
 */
export function fadeAt(page, at) {
  if (page.askedAt === null) return 1;
  const age = at - page.askedAt;
  const from = page.everyMs * 1.5;
  const to = page.everyMs * 4;
  if (age <= from) return 1;
  if (age >= to) return fadeLeastHere;
  return 1 - ((age - from) / (to - from)) * (1 - fadeLeastHere);
}

/**
 * @param {RadarStation} station
 * @param {number} half
 * @returns {LngLat[]}
 */
function square(station, half) {
  const wide = half / Math.max(0.2, Math.cos((station.lat * Math.PI) / 180));
  return [
    [station.lon - wide, station.lat - half],
    [station.lon + wide, station.lat - half],
    [station.lon + wide, station.lat + half],
    [station.lon - wide, station.lat + half],
  ];
}

/**
 * @param {RadarPage} page
 * @returns {Omit<RadarShapes, "trains">}
 */
export function radarStill(page) {
  const box = page.box;
  const half = box === null ? 0.003 : (box[3] - box[1]) / 140;
  /** @type {MapShape[]} */
  const frame = box === null ? [] : [{ kind: "line", path: [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]], [box[0], box[1]]], tone: "soft", fade: 0.2 }];
  /** @type {MapShape[]} */
  const lines = page.pairs.map(([from, to]) => ({ kind: "line", path: [[page.stations[from].lon, page.stations[from].lat], [page.stations[to].lon, page.stations[to].lat]], tone: "mint", fade: 0.45 }));
  /** @type {MapShape[]} */
  const stations = page.stations.map((station) => (station.radar ? { kind: "area", ring: square(station, half), label: station.name, tone: "soft" } : { kind: "area", ring: square(station, half * 0.6), tone: "soft", fade: 0.35 }));
  return { frame, lines, stations };
}

/**
 * @param {RadarPage} page
 * @param {number} at
 * @returns {MapShape[]}
 */
export function radarDots(page, at) {
  const fade = fadeAt(page, at);
  return page.trains.flatMap((train) => {
    const dot = dotAt(train, page.stations, at);
    return dot === null ? [] : [/** @type {MapShape} */ ({ kind: "pin", at: dot.at, tone: dot.late ? "warm" : "accent", ...(fade < 1 ? { fade } : {}) })];
  });
}

/**
 * @param {RadarPage} page
 * @param {number} at
 * @returns {{ moving: number, still: number }}
 */
export function radarCounts(page, at) {
  const dots = page.trains.map((train) => dotAt(train, page.stations, at)).filter((dot) => dot !== null);
  return { moving: dots.filter((dot) => dot?.moving).length, still: dots.filter((dot) => !dot?.moving).length };
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function londonClock(ms) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
}

/**
 * @param {RadarPage} page
 * @returns {RadarView}
 */
export function radarView(page) {
  const asked = page.askedAt === null ? null : londonClock(page.askedAt);
  const counts = radarCounts(page, page.at);
  const trains = `${counts.moving} moving, ${counts.still} at a station`;
  const status = page.state === "ok" ? `${trains}. Asked at ${asked ?? "?"}, again at ${page.askedAt === null ? "?" : londonClock(page.askedAt + page.everyMs)} while this is open` : page.state === "held" ? `${page.why ?? ""}${asked === null ? "" : `. Last asked at ${asked}`}` : (page.why ?? "Waiting for the first read");
  const empty = page.state !== "ok" && page.trains.length === 0 ? (page.why ?? "Nothing to show yet") : null;
  return { title: radarTitle, note: page.note, status, credit: page.credit, standIn: page.standIn, empty };
}

/**
 * @param {boolean} still
 * @returns {number}
 */
export function tickFor(still) {
  return still ? stillTickMs : tickMs;
}
