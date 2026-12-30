// @ts-check
import { askMostMs, within } from "./kept.js";
import { offerAskedTrain } from "./train-map-sheet.js";

export const stationPattern = /^[A-Za-z0-9][A-Za-z0-9 '&.,()-]{1,59}$/;
export const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * @typedef {{ booked: string | null, expected: string | null, actual: boolean, late: number | null }} Times
 * @typedef {{ now: string | null, booked: string | null, confirmed: boolean, changed: boolean, usual: string | null }} Platform
 * @typedef {{ name: string, code: string | null, arrive: Times | null, depart: Times | null, platform: Platform, cancelled: boolean, status: string | null, asked: "from" | "to" | null }} RunStop
 * @typedef {{ kind: string, stop: number | null, next: number | null, fraction: number, reported: boolean, words: string }} RunWhere
 * @typedef {object} RunReply
 * @property {boolean} standIn
 * @property {{ headcode: string | null, operator: string | null, departs: string, from: string, to: string, destination: string, cancelled: boolean, late: number | null }} train
 * @property {RunStop[]} stops
 * @property {RunWhere} where
 * @property {{ text: string, note: string } | null} weather
 * @property {string[]} reasons
 * @property {string} credit
 * @property {{ minute: number, hour: number, day: number }} left
 * @typedef {{ name: string, booked: string, expected: string, platform: string, note: string, tone: "past" | "here" | "later", asked: boolean, cancelled: boolean, dot: "at" | "after" | null }} RunLine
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
 * @returns {boolean}
 */
function isClockOrNull(value) {
  return value === null || (typeof value === "string" && clockPattern.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTimes(value) {
  return value === null || (isObject(value) && isClockOrNull(value.booked) && isClockOrNull(value.expected) && typeof value.actual === "boolean" && (value.late === null || (typeof value.late === "number" && Number.isInteger(value.late))));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPlatformText(value) {
  return value === null || (typeof value === "string" && /^[A-Z0-9]{1,5}$/.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStop(value) {
  if (!isObject(value) || typeof value.name !== "string" || value.name.length === 0 || value.name.length > 60) return false;
  const platform = value.platform;
  return isTimes(value.arrive) && isTimes(value.depart) && isObject(platform) && isPlatformText(platform.now) && isPlatformText(platform.booked) && isPlatformText(platform.usual) && typeof platform.confirmed === "boolean" && typeof platform.changed === "boolean" && typeof value.cancelled === "boolean" && (value.asked === null || value.asked === "from" || value.asked === "to");
}

/**
 * @param {unknown} value
 * @returns {value is RunReply}
 */
export function isRunReply(value) {
  if (!isObject(value) || typeof value.standIn !== "boolean" || typeof value.credit !== "string") return false;
  const train = value.train;
  if (!isObject(train) || typeof train.from !== "string" || typeof train.to !== "string" || typeof train.destination !== "string" || !isClockOrNull(train.departs) || typeof train.cancelled !== "boolean") return false;
  if (!Array.isArray(value.stops) || value.stops.length === 0 || value.stops.length > 300 || !value.stops.every(isStop)) return false;
  const where = value.where;
  if (!isObject(where) || typeof where.kind !== "string" || typeof where.words !== "string" || typeof where.fraction !== "number") return false;
  const weather = value.weather;
  if (weather !== null && !(isObject(weather) && typeof weather.text === "string" && typeof weather.note === "string")) return false;
  return Array.isArray(value.reasons) && value.reasons.every((one) => typeof one === "string") && isObject(value.left);
}

/**
 * @param {number | null} late
 * @returns {string}
 */
export function lateText(late) {
  if (late === null) return "no live time";
  if (late === 0) return "on time";
  return late < 0 ? `${-late} min early` : `${late} min late`;
}

/**
 * @param {RunReply} reply
 * @returns {{ title: string, sub: string, lines: RunLine[], where: string, weather: string, weatherNote: string, reasons: string, credit: string }}
 */
export function runView(reply) {
  const where = reply.where;
  const passed = where.kind === "arrived" ? reply.stops.length : where.kind === "between" ? (where.stop ?? -1) : where.kind === "at" ? (where.stop ?? 0) - 1 : -1;
  const lines = reply.stops.map((stop, i) => {
    const times = stop.asked === "to" ? (stop.arrive ?? stop.depart) : (stop.depart ?? stop.arrive);
    const booked = times?.booked ?? "";
    const expected = stop.cancelled ? "cancelled" : times?.expected === null || times?.expected === undefined ? "" : times.expected === booked ? "on time" : times.expected;
    const platform = stop.platform.now ?? stop.platform.usual ?? "";
    const note = stop.platform.confirmed ? (stop.platform.changed ? "changed" : "") : stop.platform.usual !== null && stop.platform.usual !== stop.platform.now ? `usually ${stop.platform.usual}` : stop.platform.now === null ? "" : "not confirmed";
    /** @type {RunLine} */
    const line = { name: stop.name, booked, expected, platform, note, tone: i <= passed ? "past" : where.kind === "at" && where.stop === i ? "here" : "later", asked: stop.asked !== null, cancelled: stop.cancelled, dot: where.stop === i && (where.kind === "at" || where.kind === "waiting" || where.kind === "arrived") ? "at" : where.stop === i && where.kind === "between" ? "after" : null };
    return line;
  });
  const train = reply.train;
  return {
    title: `The ${train.departs} from ${train.from}`,
    sub: [`to ${train.destination}`, train.headcode ?? "", train.cancelled ? "cancelled" : lateText(train.late), reply.standIn ? "stand-in trains" : ""].filter((one) => one !== "").join(" · "),
    lines,
    where: where.words,
    weather: reply.weather?.text ?? "",
    weatherNote: reply.weather?.note ?? "",
    reasons: reply.reasons.join("; "),
    credit: reply.credit,
  };
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function errorText(reply, status) {
  const body = isObject(reply) ? reply : {};
  const error = typeof body.error === "string" ? body.error : `The hub said ${status}.`;
  if (Array.isArray(body.choices) && body.choices.length > 0) return `${error}: ${body.choices.filter((one) => typeof one === "string").join(", ")}.`;
  if (Array.isArray(body.nearest) && body.nearest.length > 0) return `${error}. Near then: ${body.nearest.filter(isObject).map((one) => `${String(one.departs)} to ${String(one.to)}`).join(", ")}.`;
  return error;
}

/**
 * @param {{ from: string, at: string, day: string, to: string }} fields
 * @returns {{ from: string, at: string, day: string, to?: string } | string}
 */
export function askOf(fields) {
  const from = fields.from.trim().replace(/ {2,}/g, " ");
  const to = fields.to.trim().replace(/ {2,}/g, " ");
  if (!stationPattern.test(from)) return "Type the station's name or its three-letter code.";
  if (!clockPattern.test(fields.at)) return "Pick the train's time.";
  if (to !== "" && !stationPattern.test(to)) return "Where you get off: a station's name or code, or leave it empty.";
  const day = fields.day === "tomorrow" ? "tomorrow" : "today";
  return to === "" ? { from, at: fields.at, day } : { from, at: fields.at, day, to };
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
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function input(id) {
  return /** @type {HTMLInputElement} */ (part(id));
}

/**
 * @param {string} text
 */
function say(text) {
  part("txc-status").textContent = text;
}

/**
 * @param {string} tag
 * @param {string} text
 * @param {string} [name]
 * @returns {HTMLElement}
 */
function made(tag, text, name) {
  const one = document.createElement(tag);
  one.textContent = text;
  if (name !== undefined) one.className = name;
  return one;
}

/**
 * @param {RunReply} reply
 */
function draw(reply) {
  const view = runView(reply);
  part("txc-title").textContent = view.title;
  part("txc-sub").textContent = view.sub;
  part("txc-where").textContent = view.where;
  part("txc-weather").textContent = view.weather === "" ? "" : `${view.weather}. ${view.weatherNote}.`;
  part("txc-reasons").textContent = view.reasons === "" ? "" : `Reason given: ${view.reasons}`;
  part("txc-credit").textContent = view.credit;
  part("txc-stops").replaceChildren(
    ...view.lines.map((line) => {
      const row = made("li", "", ["txc-stop", `txc-${line.tone}`, line.asked ? "txc-asked" : "", line.cancelled ? "txc-cancelled" : "", line.dot === null ? "" : `txc-dot-${line.dot}`].filter((one) => one !== "").join(" "));
      row.append(made("span", line.name, "txc-name"), made("span", line.booked, "txc-booked"), made("span", line.expected, "txc-expected"), made("span", line.platform === "" ? "" : `Plat ${line.platform}${line.note === "" ? "" : ` (${line.note})`}`, "txc-platform"));
      return row;
    }),
  );
  part("txc-run").hidden = false;
}

/**
 * @returns {{ from: string, at: string, day: string, to?: string } | null}
 */
function asked() {
  const ask = askOf({ from: input("txc-from").value, at: input("txc-at").value, day: input("txc-tomorrow").checked ? "tomorrow" : "today", to: input("txc-to").value });
  if (typeof ask === "string") {
    say(ask);
    return null;
  }
  return ask;
}

let turn = 0;

async function look() {
  const ask = asked();
  if (ask === null) return;
  turn += 1;
  const mine = turn;
  say("Asking...");
  try {
    const response = await fetch(`/api/train-explorer/run?${new URLSearchParams(ask).toString()}`, { cache: "no-store", signal: within(askMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (mine !== turn) return;
    if (response.status !== 200 || !isRunReply(reply)) {
      part("txc-run").hidden = true;
      say(errorText(reply, response.status));
      return;
    }
    say("");
    draw(reply);
    offerAskedTrain(ask);
    part("txc-run").scrollIntoView({ block: "start" });
  } catch {
    if (mine === turn) say("The hub didn't answer.");
  }
}

async function wall() {
  const ask = asked();
  if (ask === null) return;
  say("Asking the wall...");
  try {
    const response = await fetch("/api/train-explorer/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ask, by: "words" }), signal: within(askMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    say(response.status === 200 ? "It's on the wall." : errorText(reply, response.status));
  } catch {
    say("The hub didn't answer.");
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showTrainExplorer(on) {
  part("txc-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("txc-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void look();
  });
  part("txc-wall").addEventListener("click", () => void wall());
}
