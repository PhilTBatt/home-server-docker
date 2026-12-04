// @ts-check

export const mostRows = 12;
export const rowTop = 150;
export const rowHeight = 32;
export const mostPageStops = 60;
export const whereKinds = ["waiting", "at", "between", "arrived", "unknown"];
export const trainRunNote = "One train's whole run from Realtime Trains: every stop with its booked and expected times and platform, and a dot where it is now.";

/**
 * @typedef {{ name: string, arrive: string | null, depart: string | null, expected: string | null, late: number | null, actual: boolean, platform: string | null, confirmed: boolean, changed: boolean, usual: string | null, cancelled: boolean, asked: "from" | "to" | null }} PageStop
 * @typedef {{ kind: string, stop: number | null, next: number | null, fraction: number, reported: boolean, words: string }} PageWhere
 * @typedef {{ headcode: string | null, departs: string, from: string, to: string, destination: string, cancelled: boolean, late: number | null }} PageTrain
 * @typedef {{ kind: "trainrun", state: "none" | "ok" | "failed", why: string | null, standIn: boolean, train: PageTrain | null, stops: PageStop[], where: PageWhere | null, weather: { text: string, note: string, wet: boolean, credit: string } | null, reasons: number, credit: string | null }} TrainRunPage
 * @typedef {{ name: string, booked: string, expected: string, platform: string, platformNote: string, tone: "past" | "here" | "later", asked: "from" | "to" | null, cancelled: boolean, late: boolean, y: number }} RunRow
 * @typedef {{ key: string, state: "none" | "ok" | "failed", kicker: string, title: string, chips: { text: string, tone: string }[], hint: string, rows: RunRow[], earlier: number, later: number, line: { top: number, bottom: number } | null, dot: { y: number, kind: string } | null, where: string, whereNote: string, platform: string, platformNote: string, arrive: string, arriveNote: string, weather: string, weatherNote: string, wet: boolean, credits: string[] }} TrainRunView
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
 * @returns {boolean}
 */
function isText(value, most) {
  return typeof value === "string" && value.length <= most;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isTextOrNull(value, most) {
  return value === null || isText(value, most);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClockOrNull(value) {
  return value === null || (typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isLateOrNull(value) {
  return value === null || (typeof value === "number" && Number.isInteger(value) && Math.abs(value) <= 1440);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlatformOrNull(value) {
  return value === null || (typeof value === "string" && /^[A-Z0-9]{1,5}$/.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStop(value) {
  if (!isObject(value)) return false;
  return isText(value.name, 60) && value.name !== "" && isClockOrNull(value.arrive) && isClockOrNull(value.depart) && isClockOrNull(value.expected) && isLateOrNull(value.late) && typeof value.actual === "boolean" && isPlatformOrNull(value.platform) && typeof value.confirmed === "boolean" && typeof value.changed === "boolean" && isPlatformOrNull(value.usual) && typeof value.cancelled === "boolean" && (value.asked === null || value.asked === "from" || value.asked === "to");
}

/**
 * @param {unknown} value
 * @param {number} stops
 * @returns {boolean}
 */
function isWhere(value, stops) {
  if (value === null) return true;
  if (!isObject(value) || typeof value.kind !== "string" || !whereKinds.includes(value.kind)) return false;
  const index = (/** @type {unknown} */ one) => one === null || (typeof one === "number" && Number.isInteger(one) && one >= 0 && one < stops);
  return index(value.stop) && index(value.next) && typeof value.fraction === "number" && value.fraction >= 0 && value.fraction <= 1 && typeof value.reported === "boolean" && isText(value.words, 160);
}

/**
 * @param {unknown} value
 * @returns {value is TrainRunPage}
 */
export function isTrainRunPage(value) {
  if (!isObject(value) || value.kind !== "trainrun") return false;
  if (value.state !== "none" && value.state !== "ok" && value.state !== "failed") return false;
  if (!isTextOrNull(value.why, 120) || typeof value.standIn !== "boolean" || !isTextOrNull(value.credit, 120)) return false;
  if (typeof value.reasons !== "number" || !Number.isInteger(value.reasons) || value.reasons < 0 || value.reasons > 50) return false;
  if (!Array.isArray(value.stops) || value.stops.length > mostPageStops || !value.stops.every(isStop)) return false;
  if (!isWhere(value.where, value.stops.length)) return false;
  const weather = value.weather;
  if (weather !== null && !(isObject(weather) && isText(weather.text, 120) && isText(weather.note, 120) && typeof weather.wet === "boolean" && isText(weather.credit, 80))) return false;
  const train = value.train;
  if (train === null) return value.state !== "ok";
  return isObject(train) && isTextOrNull(train.headcode, 4) && isClockOrNull(train.departs) && isText(train.from, 60) && isText(train.to, 60) && isText(train.destination, 130) && typeof train.cancelled === "boolean" && isLateOrNull(train.late);
}

/**
 * @param {number | null} late
 * @returns {string}
 */
export function lateWords(late) {
  if (late === null || late === 0) return "on time";
  if (late < 0) return `${-late} min early`;
  return `${late} min late`;
}

/**
 * @param {PageStop} stop
 * @returns {{ platform: string, note: string }}
 */
export function platformOf(stop) {
  if (stop.platform === null) return { platform: stop.usual === null ? "–" : stop.usual, note: stop.usual === null ? "" : "usually" };
  if (stop.confirmed) return { platform: stop.platform, note: stop.changed ? "changed" : "" };
  return { platform: stop.platform, note: stop.usual !== null && stop.usual !== stop.platform ? `usually ${stop.usual}` : "not yet confirmed" };
}

/**
 * @param {number} count
 * @param {PageWhere | null} where
 * @param {number} fromIndex
 * @returns {number}
 */
export function firstShown(count, where, fromIndex) {
  if (count <= mostRows) return 0;
  const focus = where?.stop ?? fromIndex;
  return Math.max(0, Math.min(count - mostRows, focus - 3));
}

/**
 * @param {TrainRunPage} page
 * @returns {TrainRunView}
 */
export function trainRunView(page) {
  const credits = [page.credit, page.weather?.credit ?? null].filter((/** @type {string | null} */ one) => one !== null);
  const empty = { rows: [], earlier: 0, later: 0, line: null, dot: null, where: "", whereNote: "", platform: "", platformNote: "", arrive: "", arriveNote: "", weather: "", weatherNote: "", wet: false, credits };
  if (page.state !== "ok" || page.train === null) {
    const hint = page.state === "failed" ? (page.why ?? "Couldn't get the train") : "Ask Jarvis for a train, like “show me the 08:33 from” and the station";
    return { key: `${page.state}|${hint}`, state: page.state === "failed" ? "failed" : "none", kicker: "A train's journey", title: page.state === "failed" ? "Couldn't show that train" : "No train asked for yet", chips: page.standIn ? [{ text: "Stand-in trains", tone: "accent" }] : [], hint, ...empty };
  }
  const train = page.train;
  const stops = page.stops;
  const fromIndex = Math.max(0, stops.findIndex((one) => one.asked === "from"));
  const toFound = stops.findIndex((one) => one.asked === "to");
  const toIndex = toFound < 0 ? stops.length - 1 : toFound;
  const where = page.where;
  const start = firstShown(stops.length, where, fromIndex);
  const shown = stops.slice(start, start + mostRows);
  const passed = where === null ? -1 : where.kind === "arrived" ? stops.length : where.kind === "between" ? (where.stop ?? -1) : where.kind === "at" ? (where.stop ?? 0) - 1 : -1;
  const rows = shown.map((stop, k) => {
    const i = start + k;
    const place = platformOf(stop);
    const booked = stop.asked === "to" ? (stop.arrive ?? stop.depart) : (stop.depart ?? stop.arrive);
    /** @type {RunRow} */
    const row = { name: stop.name, booked: booked ?? "", expected: stop.cancelled ? "cancelled" : stop.expected === null ? "" : stop.expected === booked ? "on time" : stop.expected, platform: place.platform, platformNote: place.note, tone: i <= passed ? "past" : where !== null && where.stop === i && where.kind === "at" ? "here" : "later", asked: stop.asked, cancelled: stop.cancelled, late: stop.late !== null && stop.late >= 5, y: rowTop + k * rowHeight };
    return row;
  });
  const rowY = (/** @type {number} */ i) => rowTop + (i - start) * rowHeight + rowHeight / 2;
  const visible = (/** @type {number} */ i) => i >= start && i < start + shown.length;
  /** @type {{ y: number, kind: string } | null} */
  let dot = null;
  if (where !== null && where.stop !== null && where.kind !== "unknown") {
    const from = Math.min(Math.max(where.stop, start), start + shown.length - 1);
    const next = where.next === null ? from : Math.min(Math.max(where.next, start), start + shown.length - 1);
    const y = where.kind === "between" ? rowY(from) + (rowY(next) - rowY(from)) * where.fraction : rowY(from);
    dot = visible(where.stop) || visible(where.next ?? -1) ? { y: Math.round(y), kind: where.kind } : null;
  }
  const fromStop = stops[fromIndex];
  const toStop = stops[toIndex];
  const fromPlace = fromStop === undefined ? { platform: "–", note: "" } : platformOf(fromStop);
  const arriveBooked = toStop?.arrive ?? toStop?.depart ?? "";
  const arriveExpected = toStop === undefined ? null : toStop.expected;
  /** @type {{ text: string, tone: string }[]} */
  const chips = [];
  if (train.headcode !== null) chips.push({ text: train.headcode, tone: "plain" });
  chips.push(train.cancelled ? { text: "cancelled", tone: "warm" } : { text: lateWords(train.late), tone: train.late !== null && train.late >= 5 ? "warm" : "mint" });
  if (page.reasons > 0) chips.push({ text: page.reasons === 1 ? "1 reason given" : `${page.reasons} reasons given`, tone: "yellow" });
  if (page.standIn) chips.push({ text: "Stand-in trains", tone: "accent" });
  const view = {
    state: /** @type {"ok"} */ ("ok"),
    kicker: `The ${train.departs} from ${train.from}`,
    title: `to ${train.destination}`,
    chips,
    hint: "",
    rows,
    earlier: start,
    later: Math.max(0, stops.length - start - shown.length),
    line: rows.length < 2 ? null : { top: rowY(start), bottom: rowY(start + shown.length - 1) },
    dot,
    where: where === null ? "" : where.words,
    whereNote: where === null ? "" : where.reported ? "From the railway's reports" : "Worked out from the timetable",
    platform: fromPlace.platform,
    platformNote: fromStop === undefined ? "" : `at ${fromStop.name}${fromPlace.note === "" ? "" : `, ${fromPlace.note}`}`,
    arrive: toStop === undefined || toStop.cancelled ? "cancelled" : arriveExpected ?? arriveBooked,
    arriveNote: toStop === undefined ? "" : `at ${toStop.name}${arriveExpected !== null && arriveExpected !== arriveBooked && arriveBooked !== "" ? `, booked ${arriveBooked}` : ""}`,
    weather: page.weather?.text ?? "",
    weatherNote: page.weather?.note ?? "",
    wet: page.weather?.wet ?? false,
    credits,
  };
  const key = JSON.stringify([view.kicker, view.title, view.chips, view.rows, view.dot, view.where, view.platform, view.platformNote, view.arrive, view.arriveNote, view.weather, view.credits, view.earlier, view.later]);
  return { key, ...view };
}
