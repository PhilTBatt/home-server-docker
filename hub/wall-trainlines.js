// @ts-check

export const diagramTitle = "Train diagram";
export const mapTitle = "Train on the map";
export const linesStates = ["none", "ok", "failed"];
export const linesMostText = 400;
export const linesMostName = 60;
export const diagramMostRows = 14;
export const diagramMostLines = 12;
export const diagramMostPoints = 240;
export const diagramMostTicks = 12;
export const mapMostTrains = 4;
export const mapMostStops = 80;
export const optionTones = ["accent", "mint", "warm"];
export const watchTones = ["accent", "mint", "blue", "warm"];
export const plot = { left: 300, right: 1236, top: 158, bottom: 516, namesRight: 282, ticksY: 140 };
export const diagramNote = "Stations down the side, time along the top: each line is a train, steeper is quicker. A change is where two lines meet at one station; the minutes are the time to change.";
export const mapEdge = 48;
export const mapSideMost = 244;
export const staleTimesMs = 5 * 60_000;
export const askHint = "Ask Jarvis to show journeys or a train first, like “show me the 08:33 from” a station, then “show me the train diagram”";

/**
 * @typedef {[number, number]} DiagramPoint
 * @typedef {{ name: string, kind: "end" | "change" | "stop" }} DiagramStation
 * @typedef {{ option: number, headcode: string | null, ride: DiagramPoint[], before: DiagramPoint[], after: DiagramPoint[], full: boolean, late: number | null, cancelled: boolean }} DiagramLine
 * @typedef {{ option: number, row: number, arrives: number, departs: number, minutes: number, need: number, ok: boolean, tight: boolean }} DiagramMeet
 * @typedef {{ departs: string, arrives: string, minutes: number, changes: number, tight: boolean, gone: boolean, fastest: boolean, fewest: boolean }} DiagramOption
 * @typedef {{ kind: "traindiagram", state: "none" | "ok" | "failed", why: string | null, standIn: boolean, what: "journeys" | "train" | null, from: string, to: string, mode: "after" | "by" | "train", time: string, day: string, at: number, startMs: number, endMs: number, ticks: { ms: number, label: string }[], stations: DiagramStation[], lines: DiagramLine[], meets: DiagramMeet[], options: DiagramOption[], hidden: number, endsOnly: number, credit: string | null, bus?: boolean }} DiagramPage
 * @typedef {{ y: number, name: string, kind: DiagramStation["kind"], size: "big" | "small" }} DiagramRow
 * @typedef {{ tone: string, ride: string, rest: string[], cancelled: boolean, start: { x: number, y: number } | null }} DiagramPath
 * @typedef {{ x1: number, x2: number, y: number, label: string, labelY: number, tone: string }} DiagramJoin
 * @typedef {{ key: string, state: "none" | "ok" | "failed", title: string, sub: string, chips: string[], legend: { tone: string, text: string }[], rows: DiagramRow[], ticks: { x: number, label: string }[], now: number | null, paths: DiagramPath[], joins: DiagramJoin[], notes: string[], credit: string, empty: string | null }} DiagramView
 * @typedef {import("./wall-geo.js").LngLat} LngLat
 * @typedef {import("./wall-geo.js").MapShape} MapShape
 * @typedef {{ at: LngLat, kind: string, reported: boolean, asOf: string }} MapDot
 * @typedef {{ source: "shown" | "watch", label: string, tone: string, path: LngLat[][], gaps: LngLat[][], stops: { at: LngLat, name: string, end: boolean }[], dot: MapDot | null, known: number, total: number }} MapTrain
 * @typedef {{ kind: "trainmap", state: "none" | "ok" | "failed", why: string | null, standIn: boolean, at: number, trains: MapTrain[], places: number, credit: string }} TrainMapPage
 * @typedef {{ lines: MapShape[], stops: MapShape[], dots: MapShape[] }} TrainMapShapes
 * @typedef {{ key: string, title: string, legend: { tone: string, text: string, sub: string }[], note: string, credit: string, standIn: boolean, empty: string | null }} TrainMapView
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
 * @returns {value is number}
 */
function isTime(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is number}
 */
function isIndex(value, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < most;
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isMinutes(value) {
  return typeof value === "number" && Number.isInteger(value) && Math.abs(value) < 1440;
}

/**
 * @param {unknown} value
 * @param {number} rows
 * @returns {boolean}
 */
function isPoints(value, rows) {
  return Array.isArray(value) && value.length <= diagramMostPoints && value.every((point) => Array.isArray(point) && point.length === 2 && isIndex(point[0], rows) && isTime(point[1]));
}

/**
 * @param {unknown} value
 * @param {number} rows
 * @returns {boolean}
 */
function isLine(value, rows) {
  if (!isObject(value) || Object.keys(value).length !== 8) return false;
  return isIndex(value.option, optionTones.length) && (value.headcode === null || isText(value.headcode, 8)) && isPoints(value.ride, rows) && isPoints(value.before, rows) && isPoints(value.after, rows) && typeof value.full === "boolean" && (value.late === null || isMinutes(value.late)) && typeof value.cancelled === "boolean";
}

/**
 * @param {unknown} value
 * @param {number} rows
 * @returns {boolean}
 */
function isMeet(value, rows) {
  return isObject(value) && Object.keys(value).length === 8 && isIndex(value.option, optionTones.length) && isIndex(value.row, rows) && isTime(value.arrives) && isTime(value.departs) && isMinutes(value.minutes) && isMinutes(value.need) && typeof value.ok === "boolean" && typeof value.tight === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isOption(value) {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  return isObject(value) && Object.keys(value).length === 8 && typeof value.departs === "string" && clock.test(value.departs) && typeof value.arrives === "string" && clock.test(value.arrives) && isMinutes(value.minutes) && isIndex(value.changes, 4) && ["tight", "gone", "fastest", "fewest"].every((key) => typeof value[key] === "boolean");
}

/**
 * @param {unknown} value
 * @returns {DiagramPage | null}
 */
export function readDiagramPage(value) {
  if (!isObject(value) || value.kind !== "traindiagram" || !linesStates.includes(/** @type {string} */ (value.state))) return null;
  if (!(value.why === null || isText(value.why, linesMostText)) || typeof value.standIn !== "boolean" || !(value.what === null || value.what === "journeys" || value.what === "train")) return null;
  if (!isText(value.from, linesMostName) || !isText(value.to, linesMostName) || !["after", "by", "train"].includes(/** @type {string} */ (value.mode)) || !isText(value.time, 5) || !isText(value.day, 12)) return null;
  if (!isTime(value.at) || !isTime(value.startMs) || !isTime(value.endMs) || value.endMs < value.startMs || value.endMs - value.startMs > 2 * 86_400_000) return null;
  if (!Array.isArray(value.ticks) || value.ticks.length > diagramMostTicks || !value.ticks.every((tick) => isObject(tick) && Object.keys(tick).length === 2 && isTime(tick.ms) && isText(tick.label, 5))) return null;
  if (!Array.isArray(value.stations) || value.stations.length > diagramMostRows || !value.stations.every((one) => isObject(one) && Object.keys(one).length === 2 && isText(one.name, linesMostName) && ["end", "change", "stop"].includes(/** @type {string} */ (one.kind)))) return null;
  const rows = value.stations.length;
  if (!Array.isArray(value.lines) || value.lines.length > diagramMostLines || !value.lines.every((line) => isLine(line, rows))) return null;
  if (!Array.isArray(value.meets) || value.meets.length > diagramMostLines || !value.meets.every((meet) => isMeet(meet, rows))) return null;
  if (!Array.isArray(value.options) || value.options.length > optionTones.length || !value.options.every(isOption)) return null;
  if (!isIndex(value.hidden, 1000) || !isIndex(value.endsOnly, 1000) || !(value.credit === null || isText(value.credit, linesMostText))) return null;
  return /** @type {DiagramPage} */ (value);
}

/**
 * @param {DiagramPage} page
 * @param {number} ms
 * @returns {number}
 */
export function xOf(page, ms) {
  const span = Math.max(60_000, page.endMs - page.startMs);
  return Math.round((plot.left + ((ms - page.startMs) / span) * (plot.right - plot.left)) * 10) / 10;
}

/**
 * @param {number} rows
 * @param {number} row
 * @returns {number}
 */
export function yOf(rows, row) {
  if (rows <= 1) return Math.round((plot.top + plot.bottom) / 2);
  return Math.round(plot.top + (row / (rows - 1)) * (plot.bottom - plot.top));
}

/**
 * @param {DiagramPage} page
 * @param {DiagramPoint[]} points
 * @returns {string}
 */
function pathOf(page, points) {
  return points.map(([row, ms]) => `${xOf(page, ms)},${yOf(page.stations.length, row)}`).join(" ");
}

/**
 * @param {number} minutes
 * @returns {string}
 */
function minutesText(minutes) {
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * @param {DiagramOption} option
 * @returns {string}
 */
export function optionText(option) {
  const changes = option.changes === 0 ? "direct" : option.changes === 1 ? "1 change" : `${option.changes} changes`;
  const marks = [option.fastest ? "fastest" : "", option.tight ? "tight change" : "", option.gone ? "gone" : ""].filter((one) => one !== "");
  return [`${option.departs} to ${option.arrives}`, minutesText(option.minutes), changes, ...marks].join(" · ");
}

/**
 * @param {DiagramPage} page
 * @returns {string}
 */
function subOf(page) {
  if (page.what === "train") return `The ${page.time}${page.bus === true ? " replacement bus" : ""} from ${page.from} to ${page.to}, ${page.day}${page.lines[0]?.cancelled === true ? ", cancelled" : ""}`;
  return `${page.from} to ${page.to}, ${page.mode === "by" ? "arriving by" : "leaving after"} ${page.time} ${page.day}`;
}

/**
 * @param {DiagramMeet} meet
 * @param {string} tone
 * @returns {string}
 */
function meetTone(meet, tone) {
  if (!meet.ok) return "warm";
  return meet.tight ? "yellow" : tone;
}

/**
 * @param {number} ms
 * @returns {string}
 */
function clockAt(ms) {
  return new Date(ms).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
}

/**
 * @param {DiagramPage} page
 * @param {number} [at]
 * @returns {DiagramView}
 */
export function diagramView(page, at = page.at) {
  const credit = page.credit ?? "";
  const chips = page.standIn ? ["Stand-in trains"] : [];
  const base = { title: diagramTitle, chips, credit, legend: [], rows: [], ticks: [], now: null, paths: [], joins: [], notes: [] };
  if (page.state !== "ok" || page.lines.length === 0) {
    const empty = page.state === "failed" ? (page.why ?? "Couldn't draw the diagram") : askHint;
    return { ...base, key: `${page.state}|${empty}`, state: page.state === "failed" ? "failed" : "none", sub: page.state === "failed" ? "Couldn't draw that" : "Nothing put up yet", empty };
  }
  const count = page.stations.length;
  const size = count > 10 ? "small" : "big";
  const rows = page.stations.map((one, i) => ({ y: yOf(count, i), name: one.name, kind: one.kind, size: /** @type {"big" | "small"} */ (size) }));
  const ticks = page.ticks.map((tick) => ({ x: xOf(page, tick.ms), label: tick.label }));
  const now = at >= page.startMs && at <= page.endMs ? xOf(page, at) : null;
  const toneOf = (/** @type {number} */ option) => (page.what === "train" ? "accent" : optionTones[option] ?? "accent");
  const paths = page.lines.map((line) => {
    const first = line.ride[0];
    return { tone: toneOf(line.option), ride: pathOf(page, line.ride), rest: [line.before, line.after].filter((one) => one.length > 1).map((one) => pathOf(page, one)), cancelled: line.cancelled, start: first === undefined ? null : { x: xOf(page, first[1]), y: yOf(count, first[0]) } };
  });
  const joins = page.meets.map((meet) => {
    const y = yOf(count, meet.row);
    return { x1: xOf(page, meet.arrives), x2: xOf(page, meet.departs), y, label: `${meet.minutes} min${meet.ok ? "" : " (too short)"}`, labelY: meet.option % 2 === 0 ? y - 12 : y + 26, tone: meetTone(meet, toneOf(meet.option)) };
  });
  const legend = page.what === "train" ? [{ tone: "accent", text: page.lines[0]?.headcode === null || page.lines[0]?.headcode === undefined ? `This ${page.bus === true ? "bus" : "train"}` : `This ${page.bus === true ? "bus" : "train"} (${page.lines[0].headcode})` }] : page.options.map((option, i) => ({ tone: optionTones[i] ?? "accent", text: optionText(option) }));
  const notes = [page.hidden > 0 ? `${page.hidden} stop${page.hidden === 1 ? "" : "s"} between not named, to keep it readable` : "", page.endsOnly > 0 ? `${page.endsOnly} train${page.endsOnly === 1 ? "" : "s"} drawn from where you get on and off only, to save Realtime Trains reads: the rest fill in shortly` : "", at - page.at > staleTimesMs ? `Times as expected at ${clockAt(page.at)}` : "Times as expected now"].filter((one) => one !== "");
  const key = ["ok", page.at, page.startMs, page.endMs, count, page.lines.length, page.meets.length, page.endsOnly, ...paths.map((one) => one.ride)].join("|");
  return { ...base, key, state: "ok", sub: subOf(page), legend, rows, ticks, now, paths, joins, notes, empty: null };
}

/**
 * @param {unknown} value
 * @returns {value is LngLat}
 */
function isSpot(value) {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === "number" && typeof value[1] === "number" && Number.isFinite(value[0]) && Number.isFinite(value[1]) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 85;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isRuns(value) {
  return Array.isArray(value) && value.length <= mapMostStops && value.every((run) => Array.isArray(run) && run.length >= 2 && run.length <= mapMostStops && run.every(isSpot));
}

/**
 * @param {unknown} value
 * @returns {value is MapTrain}
 */
function isMapTrain(value) {
  if (!isObject(value) || Object.keys(value).length !== 9 || (value.source !== "shown" && value.source !== "watch") || !isText(value.label, 80) || !watchTones.includes(/** @type {string} */ (value.tone))) return false;
  if (!isRuns(value.path) || !isRuns(value.gaps)) return false;
  if (!Array.isArray(value.stops) || value.stops.length > mapMostStops || !value.stops.every((stop) => isObject(stop) && Object.keys(stop).length === 3 && isSpot(stop.at) && isText(stop.name, linesMostName) && typeof stop.end === "boolean")) return false;
  const dot = value.dot;
  if (!(dot === null || (isObject(dot) && Object.keys(dot).length === 4 && isSpot(dot.at) && ["waiting", "at", "between", "arrived"].includes(/** @type {string} */ (dot.kind)) && typeof dot.reported === "boolean" && isText(dot.asOf, 5)))) return false;
  return isIndex(value.known, mapMostStops + 1) && isIndex(value.total, mapMostStops + 1) && value.known <= value.total;
}

/**
 * @param {unknown} value
 * @returns {TrainMapPage | null}
 */
export function readTrainMapPage(value) {
  if (!isObject(value) || value.kind !== "trainmap" || !linesStates.includes(/** @type {string} */ (value.state))) return null;
  if (!(value.why === null || isText(value.why, linesMostText)) || typeof value.standIn !== "boolean" || !isTime(value.at) || !isIndex(value.places, 100_000) || !isText(value.credit, linesMostText)) return null;
  if (!Array.isArray(value.trains) || value.trains.length > mapMostTrains || !value.trains.every(isMapTrain)) return null;
  return /** @type {TrainMapPage} */ (value);
}

/**
 * @param {TrainMapPage} page
 * @returns {TrainMapShapes}
 */
export function trainMapShapes(page) {
  const tone = (/** @type {string} */ name) => /** @type {import("./wall-geo.js").MapTone} */ (name);
  /** @type {MapShape[]} */
  const lines = page.trains.flatMap((train) => [...train.path.map((path) => /** @type {MapShape} */ ({ kind: "line", path, tone: tone(train.tone) })), ...train.gaps.map((path) => /** @type {MapShape} */ ({ kind: "line", path, tone: tone(train.tone), fade: 0.3 }))]);
  /** @type {Set<string>} */
  const named = new Set();
  /** @type {MapShape[]} */
  const stops = page.trains.flatMap((train) =>
    train.stops.map((stop) => {
      const first = stop.end && !named.has(stop.name);
      if (stop.end) named.add(stop.name);
      return /** @type {MapShape} */ (first ? { kind: "pin", at: stop.at, label: stop.name, tone: "soft" } : { kind: "pin", at: stop.at, tone: stop.end ? "soft" : tone(train.tone), fade: stop.end ? 0.8 : 0.35 });
    }),
  );
  /** @type {MapShape[]} */
  const dots = page.trains.flatMap((train) => (train.dot === null ? [] : [/** @type {MapShape} */ ({ kind: "pin", at: train.dot.at, label: train.label.slice(0, 5), tone: train.dot.kind === "waiting" || train.dot.kind === "arrived" ? "soft" : "yellow" })]));
  return { lines, stops, dots };
}

/**
 * @param {TrainMapPage} page
 * @returns {import("./wall-geo.js").MapRoom}
 */
export function trainMapRoom(page) {
  const longest = Math.max(0, ...page.trains.flatMap((train) => train.stops.filter((stop) => stop.end).map((stop) => stop.name.length)));
  const side = longest === 0 ? mapEdge : Math.max(mapEdge, Math.min(mapSideMost, longest * 10 + 28));
  return { top: mapEdge, bottom: mapEdge, left: side, right: side };
}

/**
 * @param {MapTrain} train
 * @returns {string}
 */
function whereWords(train) {
  if (train.dot === null) return train.known < 2 ? "where it runs isn't on the map" : "where it is now isn't on the map";
  const how = train.dot.reported ? "by the railway's reports" : "by the timetable";
  const what = train.dot.kind === "waiting" ? "not left yet" : train.dot.kind === "arrived" ? "arrived" : train.dot.kind === "at" ? "at a station" : "moving";
  return `${what}, ${how}, as of ${train.dot.asOf}`;
}

/**
 * @param {TrainMapPage} page
 * @returns {TrainMapView}
 */
export function trainMapView(page) {
  const legend = page.trains.map((train) => {
    const missing = train.total - train.known;
    return { tone: train.tone, text: `${train.source === "watch" ? "Watching the" : "The"} ${train.label}`, sub: [whereWords(train), missing > 0 ? `${missing} of ${train.total} stops have no known place, so that part isn't drawn` : ""].filter((one) => one !== "").join(" · ") };
  });
  const empty = page.trains.length > 0 ? null : page.state === "failed" ? (page.why ?? "Couldn't get the train") : "No train to draw: put one up with Jarvis (“show me the 08:33 from” a station) or watch one";
  const note = `Each line joins a train's stops${page.trains.some((train) => train.dot !== null) ? "; the dot with its time is the train" : ""}`;
  const key = ["map", page.at, page.state, ...page.trains.map((train) => `${train.label}:${train.dot?.at.join(",") ?? "-"}:${train.known}`)].join("|");
  return { key, title: mapTitle, legend, note, credit: page.credit, standIn: page.standIn, empty };
}
