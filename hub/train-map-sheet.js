// @ts-check
import { askMostMs, within } from "./kept.js";

/**
 * @typedef {{ from: string, at: string, day: string, to?: string }} TrainAsk
 * @typedef {{ mine: "out" | "home", at: string }} MineAsk
 * @typedef {{ mine: "last" }} LastAsk
 * @typedef {{ at: string, late: number | null, seen: boolean }} LastTime
 * @typedef {{ way: "out" | "home", day: string, today: string, leaves: string, from: string, to: string, left: LastTime | null, gotIn: LastTime | null, ends: boolean, sure: boolean, changed: boolean }} LastJourney
 * @typedef {{ kind: "lasttrain", journey: LastJourney | null, on: string | null, damaged: boolean, map: unknown }} LastPage
 * @typedef {{ tone: string, lines: string[] }} Legend
 * @typedef {import("./wall-trainlines.js").TrainMapPage} TrainMapPage
 * @typedef {import("./wall-trainlines.js").MapTrain} MapTrain
 * @typedef {import("./wall-geo.js").MapShape} MapShape
 * @typedef {import("./wall-geo.js").MapStatus} MapStatus
 * @typedef {import("./wall-geo.js").MapRoom} MapRoom
 * @typedef {{ show: (overlay: string, shapes: readonly MapShape[]) => number, fit: (to: "file" | "shapes" | readonly MapShape[], room?: MapRoom) => void, remove: () => void }} GeoMap
 * @typedef {{ createGeoMap: (box: HTMLElement, options: { interactive: boolean, phone: boolean, padding: number, onStatus: (status: MapStatus) => void }) => GeoMap }} Maps
 * @typedef {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }} Sheets
 */

export const mapHook = "__homeHubTrainMap";
export const mapRoute = "/api/train-lines/phone";
export const mapEveryMs = 30_000;
export const mapEdge = 44;
export const mapSideMost = 112;
export const lookingWords = "Finding the train...";
export const awayWords = "The hub didn't answer.";
export const staleWords = "The hub didn't answer, so this is how it last was.";
export const nothingWords = "No train chosen. Look one up in Any train, or ask Jarvis to watch one.";
export const noNextWords = "None of your trains is coming up on the hub's boards.";
export const unreadNextWords = "The hub couldn't read your trains, so it can't say if one is coming up.";
export const dayOffWords = "It isn't an office day, so the hub hasn't looked for your trains.";
export const noLastWords = "No journey kept yet. Tap On my way, or say which train home you're on, and it'll be here once it's in.";
export const lastDamagedWords = "The hub's file of your last journey is damaged. Forget it under What the hub knows about me to start again.";
export const unbuiltWords = "The map couldn't be opened. If it stays like this, the hub's pages need building: on the server, run bash host/hub-build.sh";

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {TrainAsk | MineAsk | LastAsk} ask
 * @returns {string}
 */
export function mapAddress(ask) {
  return `${mapRoute}?${new URLSearchParams(ask).toString()}`;
}

/**
 * @param {unknown} value
 * @returns {value is LastTime | null}
 */
function isLastTime(value) {
  return value === null || (isObject(value) && typeof value.at === "string" && /^\d\d:\d\d$/.test(value.at) && (value.late === null || Number.isInteger(value.late)) && typeof value.seen === "boolean");
}

/**
 * @param {unknown} value
 * @returns {LastPage | null}
 */
export function readLastPage(value) {
  if (!isObject(value) || value.kind !== "lasttrain" || typeof value.damaged !== "boolean" || !(value.on === null || typeof value.on === "string")) return null;
  const journey = value.journey;
  if (journey !== null && !(isObject(journey) && (journey.way === "out" || journey.way === "home") && [journey.day, journey.today].every((day) => typeof day === "string" && Number.isFinite(Date.parse(`${day}T12:00:00Z`))) && [journey.leaves, journey.from, journey.to].every((words) => typeof words === "string") && [journey.ends, journey.sure, journey.changed].every((one) => typeof one === "boolean") && isLastTime(journey.left) && isLastTime(journey.gotIn))) return null;
  return /** @type {LastPage} */ (/** @type {unknown} */ (value));
}

/**
 * @param {string} day
 * @param {string} today
 * @returns {string}
 */
function dayWords(day, today) {
  const at = Date.parse(`${day}T12:00:00Z`);
  const ago = Math.round((Date.parse(`${today}T12:00:00Z`) - at) / 86_400_000);
  if (ago === 0 || ago === 1) return ago === 0 ? "Today" : "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(at);
}

/**
 * @param {number | null} late
 * @returns {string}
 */
function lateWords(late) {
  return late === null ? "" : late === 0 ? ", on time" : late > 0 ? `, ${late} min late` : `, ${-late} min early`;
}

/**
 * @param {LastJourney} journey
 * @param {Pick<MapTrain, "known" | "total">} train
 * @returns {string[]}
 */
export function lastWords(journey, train) {
  const { left, gotIn } = journey;
  const went = left === null ? "" : left.seen ? `Left ${left.at}` : `Due out ${left.at}`;
  const came = gotIn === null ? "When it got in isn't known" : gotIn.seen ? `Got in ${gotIn.at}${lateWords(gotIn.late)}` : `Due in ${gotIn.at}, but the railway never reported it`;
  const missing = train.total - train.known;
  return [
    `${journey.sure ? "The" : "Most likely the"} ${journey.leaves} from ${journey.from}`,
    `${dayWords(journey.day, journey.today)}, to ${journey.to}`,
    journey.ends ? "Only its two ends are known, so the line between them is straight. When it left and got in isn't kept." : [went, came].filter((one) => one !== "").join(". "),
    [
      journey.sure ? (journey.way === "home" ? "You said you were on it." : "You tapped On my way for it.") : "The commute log's best match for your On my way tap.",
      journey.changed ? `Which train you caught after ${journey.to} isn't kept.` : "",
      missing > 0 ? `${missing} of ${train.total} stops have no known place, so that part isn't drawn.` : "",
    ].filter((one) => one !== "").join(" "),
  ];
}

/**
 * @param {MapTrain} train
 * @returns {MapShape[]}
 */
export function trainShapes(train) {
  const spots = train.stops.map((stop) => /** @type {MapShape} */ ({ kind: "pin", at: stop.at }));
  return train.dot === null ? spots : [...spots, { kind: "pin", at: train.dot.at }];
}

/**
 * @param {TrainMapPage} page
 * @returns {MapShape[]}
 */
export function namedStops(page) {
  /** @type {Set<string>} */
  const seen = new Set();
  const stops = page.trains.flatMap((train) => train.stops);
  return [...stops.filter((stop) => stop.end), ...stops.filter((stop) => !stop.end)].flatMap((stop) => {
    if (seen.has(stop.name)) return [];
    seen.add(stop.name);
    return [/** @type {MapShape} */ ({ kind: "pin", at: stop.at, label: stop.name, tone: "soft", ...(stop.end ? {} : { fade: 0.85 }) })];
  });
}

/**
 * @param {MapTrain} train
 * @returns {MapRoom}
 */
export function mapRoom(train) {
  const longest = Math.max(0, ...train.stops.filter((stop) => stop.end).map((stop) => stop.name.length));
  const side = Math.min(mapSideMost, Math.max(mapEdge, longest * 8 + 24));
  return { top: mapEdge, bottom: mapEdge, left: side, right: side };
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @returns {Promise<Maps>}
 */
function loadMaps() {
  const given = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[mapHook];
  return typeof given === "function" ? given() : import("./dist/train-map.js");
}

/** @type {Sheets | null} */
let sheets = null;
let on = false;
/** @type {{ asked: TrainAsk | null, out: MineAsk | null, home: MineAsk | null }} */
const asks = { asked: null, out: null, home: null };
/** @typedef {"none" | "unread" | "day off"} WhyNone */
/** @type {{ out: WhyNone, home: WhyNone }} */
const whyNone = { out: "unread", home: "unread" };
/** @type {TrainAsk | MineAsk | LastAsk | null} */
let ask = null;
/** @type {LastPage | null} */
let last = null;
/** @type {TrainMapPage | null} */
let page = null;
/** @type {GeoMap | null} */
let map = null;
let opening = false;
let fitted = "";
let legendDrawn = "";
let chosen = 0;
let turn = 0;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let timer;

const sheet = () => /** @type {HTMLDialogElement} */ (part("trainmap-sheet"));

/**
 * @param {string} words
 * @param {boolean} [again]
 */
function say(words, again = false) {
  part("txm-status").textContent = words;
  part("txm-again").hidden = !again;
}

function clear() {
  map?.remove();
  map = null;
  opening = false;
  page = null;
  last = null;
  fitted = "";
  legendDrawn = "";
  chosen = 0;
  part("txm-canvas").replaceChildren();
  part("txm-trains").replaceChildren();
  part("txm-note").textContent = "";
  part("txm-credit").textContent = "";
  part("txm-fit").hidden = true;
  part("txm-frame").hidden = false;
}

function fit() {
  const train = page?.trains[chosen];
  if (map === null || train === undefined || train.known === 0) return;
  map.fit(trainShapes(train), mapRoom(train));
}

/**
 * @param {typeof import("./wall-trainlines.js")} words
 */
function drawMap(words) {
  if (map === null || page === null) return;
  const shapes = words.trainMapShapes(page);
  map.show("tln-lines", shapes.lines);
  map.show("tln-stops", namedStops(page));
  map.show("tln-dots", shapes.dots);
  const trains = page.trains.map((train) => train.label).join("|");
  if (fitted === trains) return;
  fitted = trains;
  fit();
}

/**
 * @param {typeof import("./wall-trainlines.js")} words
 */
function drawWords(words) {
  if (page === null) return;
  const view = words.trainMapView(page);
  const journey = last?.journey ?? null;
  /** @type {Legend[]} */
  const legend = journey === null ? view.legend.map((one) => ({ tone: one.tone, lines: [one.text, one.sub] })) : page.trains.map((train) => ({ tone: train.tone, lines: lastWords(journey, train) }));
  chosen = Math.min(chosen, Math.max(0, legend.length - 1));
  part("txm-credit").textContent = view.credit;
  const drawing = JSON.stringify(legend);
  if (drawing === legendDrawn) return;
  legendDrawn = drawing;
  const focused = [...part("txm-trains").querySelectorAll("button")].findIndex((button) => button === document.activeElement);
  part("txm-trains").replaceChildren(...legend.map((one, i) => {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = `txm-train txm-${one.tone}`;
    if (legend.length > 1) button.setAttribute("aria-pressed", String(i === chosen));
    for (const [at, text] of one.lines.entries()) {
      const line = document.createElement("span");
      line.className = at === 0 ? "txm-name" : "txm-where";
      line.textContent = text;
      button.append(line);
    }
    button.addEventListener("click", () => {
      chosen = i;
      [...part("txm-trains").querySelectorAll("button")].forEach((other, at) => {
        if (legend.length > 1) other.setAttribute("aria-pressed", String(at === i));
      });
      fit();
    });
    row.append(button);
    return row;
  }));
  if (focused !== -1) part("txm-trains").querySelectorAll("button")[Math.min(focused, legend.length - 1)]?.focus({ preventScroll: true });
}

/**
 * @param {typeof import("./wall-trainlines.js")} words
 * @param {number} mine
 */
async function openMap(words, mine) {
  if (map !== null || opening || page === null || !page.trains.some((train) => train.known > 0)) return;
  opening = true;
  part("txm-note").textContent = "Opening the map";
  try {
    const [maps, geo] = await Promise.all([loadMaps(), import("./wall-geo.js")]);
    if (mine !== turn || !opening) return;
    map = maps.createGeoMap(part("txm-canvas"), {
      interactive: true,
      phone: true,
      padding: mapEdge,
      onStatus: (status) => {
        if (mine !== turn) return;
        part("txm-note").textContent = geo.geoStatusLine(status);
        part("txm-fit").hidden = status !== "drawn";
      },
    });
    drawMap(words);
  } catch {
    if (mine === turn) part("txm-note").textContent = unbuiltWords;
  }
  opening = false;
}

/**
 * @param {number} mine
 */
async function look(mine) {
  clearTimeout(timer);
  if (ask === null) return;
  if (page === null) say(lookingWords);
  /** @type {Response | null} */
  let response = null;
  /** @type {unknown} */
  let reply = null;
  try {
    response = await fetch(mapAddress(ask), { cache: "no-store", signal: within(askMostMs) });
    reply = await response.json().catch(() => null);
  } catch {
    response = null;
  }
  const words = await import("./wall-trainlines.js").catch(() => null);
  if (mine !== turn) return;
  timer = setTimeout(() => void look(mine), mapEveryMs);
  if (words === null || response === null || response.status >= 500) {
    part("txm-frame").hidden = page === null || part("txm-frame").hidden;
    return say(page === null ? awayWords : staleWords, true);
  }
  const mineLast = "mine" in ask && ask.mine === "last" && response.status === 200 ? readLastPage(reply) : null;
  const read = response.status === 200 ? words.readTrainMapPage(mineLast?.map ?? reply) : null;
  if (read === null) {
    const refused = isObject(reply) && typeof reply.error === "string" ? `${reply.error}.` : `The hub said ${response.status}.`;
    clear();
    part("txm-frame").hidden = true;
    return say(refused, true);
  }
  page = read;
  last = mineLast;
  part("txm-frame").hidden = !read.trains.some((train) => train.known > 0);
  drawWords(words);
  if (map === null) void openMap(words, mine);
  else drawMap(words);
  if (last !== null) {
    const soon = last.on === null ? "" : `The ${last.on} you set off on will be here once it's in.`;
    return say(last.damaged ? lastDamagedWords : last.journey !== null || last.on !== null ? soon : noLastWords);
  }
  if (read.trains.length === 0 && read.why === null) return say(nothingWords);
  say(read.why === null ? "" : `${read.why}.`.replace(/\.\.$/, "."), read.why !== null);
}

/**
 * @returns {MineAsk | null}
 */
function coming() {
  return part("train-card").hidden ? null : (asks.home ?? asks.out);
}

/**
 * @param {TrainAsk | MineAsk | LastAsk | null} next
 */
function show(next) {
  clearTimeout(timer);
  ask = next;
  turn += 1;
  clear();
  const isLast = next !== null && "mine" in next && next.mine === "last";
  part("txm-next").setAttribute("aria-pressed", String(!isLast));
  part("txm-last").setAttribute("aria-pressed", String(isLast));
  if (next !== null) return void look(turn);
  part("txm-frame").hidden = true;
  say(whyNone.out === "day off" ? dayOffWords : [whyNone.out, whyNone.home].includes("unread") ? unreadNextWords : noNextWords);
}

/**
 * @param {"asked" | "now"} which
 */
function open(which) {
  if (!on || sheets === null || (which === "asked" && asks.asked === null)) return;
  part("txm-ways").hidden = which === "asked";
  sheets.open(sheet(), part(`txm-${which}`));
  if (sheet().open) show(which === "asked" ? asks.asked : (coming() ?? { mine: "last" }));
}

/**
 * @param {TrainAsk | null} train
 */
export function offerAskedTrain(train) {
  asks.asked = train;
  part("txm-asked").hidden = !on || train === null;
}

/**
 * @param {"out" | "home"} way
 * @param {string | null} leaves
 * @param {WhyNone} [why]
 */
export function offerMyTrain(way, leaves, why = "none") {
  whyNone[way] = why;
  asks[way] = leaves === null ? null : { mine: way, at: leaves };
}

export function shutTrainMap() {
  if (sheet().open) sheet().close();
}

let wired = false;

/**
 * @param {boolean} shown
 * @param {Sheets} from
 */
export function showTrainMap(shown, from) {
  on = shown;
  sheets = from;
  offerAskedTrain(asks.asked);
  part("txm-now").hidden = !shown;
  if (!shown) shutTrainMap();
  if (!shown || wired) return;
  wired = true;
  part("txm-asked").addEventListener("click", () => open("asked"));
  part("txm-now").addEventListener("click", () => open("now"));
  part("txm-next").addEventListener("click", () => show(coming()));
  part("txm-last").addEventListener("click", () => show({ mine: "last" }));
  part("txm-fit").addEventListener("click", fit);
  part("txm-again").addEventListener("click", () => void look(turn));
  sheet().addEventListener("close", () => {
    turn += 1;
    clearTimeout(timer);
    ask = null;
    clear();
    say("");
  });
  document.addEventListener("visibilitychange", () => {
    if (!sheet().open) return;
    if (document.hidden) clearTimeout(timer);
    else void look(turn);
  });
}
