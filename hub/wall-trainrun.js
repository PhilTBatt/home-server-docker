// @ts-check

export const mostRows = 12;
export const rowTop = 150;
export const rowHeight = 32;
export const mostPageStops = 60;
export const whereKinds = ["waiting", "at", "between", "arrived", "unknown"];
export const trainRunNote = "One train's whole run from Realtime Trains: every stop with its booked and expected times and platform, and a dot where it is now.";
export const mostJourneyColumns = 3;
export const mostJourneyLegs = 2;

/**
 * @typedef {{ name: string, arrive: string | null, depart: string | null, expected: string | null, late: number | null, actual: boolean, platform: string | null, confirmed: boolean, changed: boolean, usual: string | null, cancelled: boolean, asked: "from" | "to" | null }} PageStop
 * @typedef {{ kind: string, stop: number | null, next: number | null, fraction: number, reported: boolean, words: string }} PageWhere
 * @typedef {{ headcode: string | null, departs: string, from: string, to: string, destination: string, cancelled: boolean, late: number | null }} PageTrain
 * @typedef {{ headcode: string | null, from: string, to: string, departs: string, arrives: string, expectedDeparts: string | null, expectedArrives: string | null, platform: string | null, destination: string }} WallLeg
 * @typedef {{ at: string, minutes: number, need: number, ok: boolean, tight: boolean }} WallCheck
 * @typedef {{ departs: string, arrives: string, minutes: number, changes: number, legs: WallLeg[], checks: WallCheck[], fastest: boolean, fewest: boolean, tight: boolean, gone: boolean }} WallOption
 * @typedef {{ mode: "after" | "by", time: string, day: string, from: string, to: string, changeMinutes: number, options: WallOption[], more: number, searched: string }} JourneysWall
 * @typedef {{ kind: "stop", time: string, expected: string, name: string, platform: string } | { kind: "train", text: string } | { kind: "change", text: string, tone: "mint" | "yellow" | "warm" }} JourneyRow
 * @typedef {{ title: string, sub: string, tags: { text: string, tone: string }[], gone: boolean, rows: JourneyRow[] }} JourneyColumn
 * @typedef {{ columns: JourneyColumn[], note: string, more: string }} JourneysWallView
 * @typedef {{ kind: "trainrun", state: "none" | "ok" | "failed", why: string | null, standIn: boolean, train: PageTrain | null, stops: PageStop[], where: PageWhere | null, weather: { text: string, note: string, wet: boolean, credit: string } | null, reasons: number, credit: string | null, journeys?: JourneysWall | null }} TrainRunPage
 * @typedef {{ name: string, booked: string, expected: string, platform: string, platformNote: string, tone: "past" | "here" | "later", asked: "from" | "to" | null, cancelled: boolean, late: boolean, y: number }} RunRow
 * @typedef {{ key: string, state: "none" | "ok" | "failed", kicker: string, title: string, chips: { text: string, tone: string }[], hint: string, rows: RunRow[], earlier: number, later: number, line: { top: number, bottom: number } | null, dot: { y: number, kind: string } | null, where: string, whereNote: string, platform: string, platformNote: string, arrive: string, arriveNote: string, weather: string, weatherNote: string, wet: boolean, credits: string[], journeys: JourneysWallView | null }} TrainRunView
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
 * @returns {boolean}
 */
function isWallLeg(value) {
  return isObject(value) && (value.headcode === null || (typeof value.headcode === "string" && /^[A-Z0-9]{1,4}$/.test(value.headcode))) && isText(value.from, 60) && isText(value.to, 60) && isClockOrNull(value.departs) && value.departs !== null && isClockOrNull(value.arrives) && value.arrives !== null && isClockOrNull(value.expectedDeparts) && isClockOrNull(value.expectedArrives) && isPlatformOrNull(value.platform) && isText(value.destination, 130);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWallOption(value) {
  if (!isObject(value) || !isClockOrNull(value.departs) || value.departs === null || !isClockOrNull(value.arrives) || value.arrives === null) return false;
  if (typeof value.minutes !== "number" || !Number.isInteger(value.minutes) || value.minutes < 0 || value.minutes > 1440 || typeof value.changes !== "number" || !Number.isInteger(value.changes)) return false;
  if (!Array.isArray(value.legs) || value.legs.length === 0 || value.legs.length > mostJourneyLegs || !value.legs.every(isWallLeg)) return false;
  if (!Array.isArray(value.checks) || value.checks.length !== value.legs.length - 1) return false;
  const checksGood = value.checks.every((/** @type {unknown} */ one) => isObject(one) && isText(one.at, 60) && Number.isInteger(one.minutes) && Number.isInteger(one.need) && typeof one.ok === "boolean" && typeof one.tight === "boolean");
  return checksGood && typeof value.fastest === "boolean" && typeof value.fewest === "boolean" && typeof value.tight === "boolean" && typeof value.gone === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isJourneysWall(value) {
  if (!isObject(value) || (value.mode !== "after" && value.mode !== "by") || !isClockOrNull(value.time) || value.time === null) return false;
  if (!isText(value.day, 10) || !isText(value.from, 60) || !isText(value.to, 60) || typeof value.changeMinutes !== "number" || !isText(value.searched, 240)) return false;
  if (typeof value.more !== "number" || !Number.isInteger(value.more) || value.more < 0 || value.more > 10) return false;
  return Array.isArray(value.options) && value.options.length <= mostJourneyColumns && value.options.every(isWallOption);
}

/**
 * @param {unknown} value
 * @returns {value is TrainRunPage}
 */
export function isTrainRunPage(value) {
  if (!isObject(value) || value.kind !== "trainrun") return false;
  if (value.journeys !== undefined && value.journeys !== null && !isJourneysWall(value.journeys)) return false;
  if (value.state !== "none" && value.state !== "ok" && value.state !== "failed") return false;
  if (!isTextOrNull(value.why, 120) || typeof value.standIn !== "boolean" || !isTextOrNull(value.credit, 120)) return false;
  if (typeof value.reasons !== "number" || !Number.isInteger(value.reasons) || value.reasons < 0 || value.reasons > 50) return false;
  if (!Array.isArray(value.stops) || value.stops.length > mostPageStops || !value.stops.every(isStop)) return false;
  if (!isWhere(value.where, value.stops.length)) return false;
  const weather = value.weather;
  if (weather !== null && !(isObject(weather) && isText(weather.text, 120) && isText(weather.note, 120) && typeof weather.wet === "boolean" && isText(weather.credit, 80))) return false;
  const train = value.train;
  if (train === null) return value.state !== "ok" || (value.journeys !== undefined && value.journeys !== null);
  return isObject(train) && isTextOrNull(train.headcode, 4) && isClockOrNull(train.departs) && isText(train.from, 60) && isText(train.to, 60) && isText(train.destination, 130) && typeof train.cancelled === "boolean" && isLateOrNull(train.late);
}

/**
 * @param {number | null} late
 * @returns {string}
 */
export function lateWords(late) {
  if (late === null) return "no live time";
  if (late === 0) return "on time";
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
 * @param {WallOption} option
 * @returns {JourneyColumn}
 */
export function journeyColumn(option) {
  /** @type {JourneyRow[]} */
  const rows = [];
  option.legs.forEach((leg, i) => {
    const check = option.checks[i - 1];
    if (check !== undefined) rows.push({ kind: "change", text: `Change at ${check.at}: ${check.minutes} min, need ${check.need}`, tone: !check.ok ? "warm" : check.tight ? "yellow" : "mint" });
    rows.push({ kind: "stop", time: leg.departs, expected: leg.expectedDeparts === null || leg.expectedDeparts === leg.departs ? "" : leg.expectedDeparts, name: leg.from, platform: leg.platform === null ? "" : `Plat ${leg.platform}` });
    rows.push({ kind: "train", text: [leg.headcode ?? "", `to ${leg.destination}`].filter((one) => one !== "").join(" · ") });
    rows.push({ kind: "stop", time: leg.arrives, expected: leg.expectedArrives === null || leg.expectedArrives === leg.arrives ? "" : leg.expectedArrives, name: leg.to, platform: "" });
  });
  /** @type {{ text: string, tone: string }[]} */
  const tags = [];
  if (option.fastest) tags.push({ text: "fastest", tone: "mint" });
  if (option.fewest) tags.push({ text: "fewest changes", tone: "accent" });
  if (option.tight) tags.push({ text: "tight change", tone: "yellow" });
  if (option.gone) tags.push({ text: "already left", tone: "plain" });
  return { title: `${option.departs} → ${option.arrives}`, sub: `${option.minutes} min · ${option.changes === 0 ? "direct" : option.changes === 1 ? "1 change" : `${option.changes} changes`}`, tags, gone: option.gone, rows };
}

/**
 * @param {TrainRunPage} page
 * @param {JourneysWall} journeys
 * @param {string[]} credits
 * @returns {TrainRunView}
 */
export function journeysWallView(page, journeys, credits) {
  /** @type {{ text: string, tone: string }[]} */
  const chips = [{ text: `changes need ${journeys.changeMinutes} min`, tone: "plain" }];
  if (page.standIn) chips.push({ text: "Stand-in trains", tone: "accent" });
  const when = journeys.mode === "by" ? `Arriving by ${journeys.time}` : `Leaving after ${journeys.time}`;
  const columns = journeys.options.map(journeyColumn);
  const view = {
    state: /** @type {"ok"} */ ("ok"),
    kicker: `${journeys.from} to ${journeys.to}`,
    title: `${when} ${journeys.day}`,
    chips,
    hint: columns.length === 0 ? "No journeys found in the three hours searched" : "",
    rows: [],
    earlier: 0,
    later: 0,
    line: null,
    dot: null,
    where: "",
    whereNote: "",
    platform: "",
    platformNote: "",
    arrive: "",
    arriveNote: "",
    weather: "",
    weatherNote: "",
    wet: false,
    credits,
    journeys: { columns, note: journeys.searched, more: journeys.more === 0 ? "" : journeys.more === 1 ? "1 more on the phone" : `${journeys.more} more on the phone` },
  };
  return { key: JSON.stringify(["journeys", view.kicker, view.title, view.chips, view.journeys, view.credits]), ...view };
}

/**
 * @param {TrainRunPage} page
 * @returns {TrainRunView}
 */
export function trainRunView(page) {
  const credits = [page.credit, page.weather?.credit ?? null].filter((/** @type {string | null} */ one) => one !== null);
  if (page.state === "ok" && page.journeys !== undefined && page.journeys !== null) return journeysWallView(page, page.journeys, credits);
  const empty = { rows: [], earlier: 0, later: 0, line: null, dot: null, where: "", whereNote: "", platform: "", platformNote: "", arrive: "", arriveNote: "", weather: "", weatherNote: "", wet: false, credits, journeys: null };
  if (page.state !== "ok" || page.train === null) {
    const hint = page.state === "failed" ? (page.why ?? "Couldn't get the train") : "Ask Jarvis for a train, like “show me the 08:33 from” and the station, or for journeys from one station to another";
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
  chips.push(train.cancelled ? { text: "cancelled", tone: "warm" } : { text: lateWords(train.late), tone: train.late === null ? "plain" : train.late >= 5 ? "warm" : "mint" });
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
    journeys: null,
  };
  const key = JSON.stringify([view.kicker, view.title, view.chips, view.rows, view.dot, view.where, view.whereNote, view.platform, view.platformNote, view.arrive, view.arriveNote, view.weather, view.weatherNote, view.wet, view.credits, view.earlier, view.later]);
  return { key, ...view };
}
