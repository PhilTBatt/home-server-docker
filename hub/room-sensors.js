// @ts-check
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { createSeeAll } from "./see-all.js";

export const sensorsMost = 16;
export const sensorsFirst = 6;
export const addMostMs = 20_000;
export const sensorRoles = ["room", "door", "window", "filament", "other"];
export const roleNames = { room: "A room's air, movement and light", door: "A door", window: "A window", filament: "The filament box", other: "Something else" };
export const noBoardsSays = "No boards yet.";
export const damagedWords = "The hub's file of your sensor boards is damaged, so none show, nothing they send is taken and none can be added. It's been left as it is until api/data/sensor-boards.json is put right or back from a backup, and the hub's restarted.";
export const guestSays = "Hidden while the hub's in guest mode.";
export const neverHeardSays = "Not heard from yet.";
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const tokenShape = /^[A-Za-z0-9_-]{43}$/;
const idShape = /^[a-z0-9-]{1,24}$/;
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * @typedef {{ at: string, temp: number | null, humidity: number | null, pressure: number | null }} Step
 * @typedef {{ id: string, name: string, role: string, heardAt: string | null, quiet: boolean, temp: number | null, humidity: number | null, light: number | null, pressure: number | null, motion: { now: boolean, lastAt: string | null } | null, open: { now: boolean, since: string } | null, trend: Step[] }} Board
 * @typedef {{ id: string, name: string, on: boolean, setting: string, detail: string }} Automation
 * @typedef {{ boards: Board[], roles: string[], most: number, quietAfterMinutes: number, automations?: Automation[], guest?: boolean, damaged?: true }} SensorsReply
 * @typedef {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }} Sheets
 * @typedef {{ id: string, name: string, kind: string | null, says: string }} OldBoard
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
 * @returns {value is string}
 */
function isStamp(value) {
  return typeof value === "string" && stamp.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function numberOrNone(value, least, most) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= least && value <= most);
}

/**
 * @param {unknown} value
 * @returns {value is Board}
 */
export function isBoard(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "heardAt,humidity,id,light,motion,name,open,pressure,quiet,role,temp,trend") return false;
  if (typeof value.id !== "string" || !idShape.test(value.id) || typeof value.name !== "string" || value.name === "" || [...value.name].length > 40 || hidden.test(value.name)) return false;
  if (typeof value.role !== "string" || !sensorRoles.includes(value.role) || typeof value.quiet !== "boolean" || !(value.heardAt === null || isStamp(value.heardAt))) return false;
  if (!numberOrNone(value.temp, -40, 85) || !numberOrNone(value.humidity, 0, 100) || !numberOrNone(value.light, 0, 100000) || !numberOrNone(value.pressure, 300, 1100)) return false;
  const { motion, open, trend } = value;
  if (motion !== null && !(isObject(motion) && typeof motion.now === "boolean" && (motion.lastAt === null || isStamp(motion.lastAt)))) return false;
  if (open !== null && !(isObject(open) && typeof open.now === "boolean" && isStamp(open.since))) return false;
  return Array.isArray(trend) && trend.length <= 192 && trend.every((step) => isObject(step) && isStamp(step.at) && numberOrNone(step.temp, -40, 85) && numberOrNone(step.humidity, 0, 100) && numberOrNone(step.pressure, 300, 1100));
}

/**
 * @param {unknown} value
 * @returns {value is Automation}
 */
export function isAutomation(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "detail,id,name,on,setting") return false;
  if (typeof value.id !== "string" || !/^[A-Za-z]{1,20}$/.test(value.id) || typeof value.on !== "boolean" || typeof value.setting !== "string" || !/^[A-Z][A-Z0-9_]{1,40}$/.test(value.setting)) return false;
  return [value.name, value.detail].every((words) => typeof words === "string" && words !== "" && words.length <= 120 && !hidden.test(words));
}

/**
 * @param {Automation} rule
 * @returns {string}
 */
export function automationLine(rule) {
  return rule.on ? `On. ${rule.detail}.` : `Off. ${rule.detail}. Its switch is ${rule.setting} in api/.env on the server.`;
}

/**
 * @param {unknown} reply
 * @returns {reply is SensorsReply}
 */
export function isSensorsReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.boards) || reply.boards.length > sensorsMost || !reply.boards.every(isBoard)) return false;
  if (new Set(reply.boards.map((board) => board.id)).size !== reply.boards.length) return false;
  if (!Array.isArray(reply.roles) || !reply.roles.every((role) => sensorRoles.includes(role))) return false;
  if (typeof reply.most !== "number" || typeof reply.quietAfterMinutes !== "number") return false;
  if (reply.damaged !== undefined && reply.damaged !== true) return false;
  if (reply.automations !== undefined && !(Array.isArray(reply.automations) && reply.automations.length <= 6 && reply.automations.every(isAutomation))) return false;
  return reply.guest === undefined || reply.guest === true;
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function sensorWhen(at, now) {
  const then = new Date(at);
  return dayKey.format(then) === dayKey.format(new Date(now)) ? clock.format(then) : `${day.format(then)}, ${clock.format(then)}`;
}

/**
 * @param {Board} board
 * @param {number} now
 * @returns {string}
 */
export function readingsLine(board, now) {
  if (board.quiet) return "";
  const parts = [];
  if (board.temp !== null) parts.push(`${board.temp.toFixed(1)}\u00b0C`);
  if (board.humidity !== null) parts.push(`${Math.round(board.humidity)}% humidity`);
  if (board.pressure !== null) parts.push(`${Math.round(board.pressure)} hPa`);
  if (board.light !== null) parts.push(`${board.light} lux`);
  if (board.motion !== null) parts.push(board.motion.now ? "movement now" : board.motion.lastAt === null ? "no movement yet" : `last moved ${sensorWhen(board.motion.lastAt, now)}`);
  if (board.open !== null) parts.push(`${board.open.now ? "Open" : "Shut"} since ${sensorWhen(board.open.since, now)}`);
  return parts.join(" \u00b7 ");
}

/**
 * @param {Board} board
 * @param {number} now
 * @returns {string}
 */
export function heardLine(board, now) {
  if (board.heardAt === null) return neverHeardSays;
  return board.quiet ? `Not heard from since ${sensorWhen(board.heardAt, now)}. It shows no reading until it is.` : `Heard ${sensorWhen(board.heardAt, now)}`;
}

/**
 * @param {Step[]} trend
 * @returns {string}
 */
export function trendPoints(trend) {
  const temps = trend.filter((step) => step.temp !== null);
  if (temps.length < 2) return "";
  const values = temps.map((step) => Number(step.temp));
  const low = Math.min(...values);
  const span = Math.max(1, Math.max(...values) - low);
  const first = Date.parse(temps[0].at);
  const width = Math.max(1, Date.parse(temps[temps.length - 1].at) - first);
  return temps.map((step) => `${(((Date.parse(step.at) - first) / width) * 100).toFixed(1)},${(22 - ((Number(step.temp) - low) / span) * 20).toFixed(1)}`).join(" ");
}

export const hubName = "hub.home";

/**
 * @param {unknown} address
 * @returns {string | null}
 */
export function serverName(address) {
  return typeof address === "string" ? (/^https:\/\/([a-z0-9-]{1,63})$/.exec(address)?.[1] ?? null) : null;
}

/**
 * @param {string | null} server
 * @returns {string}
 */
export function whereLine(server) {
  const lost = "Lost it? Give the board a new token here.";
  const rest = "The rest of secrets.py (the Wi-Fi, ADDRESS and ROOT) is as the board's lesson says.";
  return `${server === null ? "SERVER in the same file is the server's own name: the board looks for that first, then for ADDRESS. " : ""}${rest} ${lost}`;
}

/**
 * @param {string | null} server
 * @param {string} token
 * @returns {string}
 */
export function secretsLines(server, token) {
  return [`HUB = "${hubName}"`, ...(server === null ? [] : [`SERVER = "${server}"`]), `TOKEN = "${token}"`].join("\n");
}

/**
 * @param {string} id
 * @param {string} name
 * @param {string} role
 * @returns {{ id: string, name: string, role: string } | string}
 */
export function boardAsk(id, name, role) {
  const tidyId = id.trim().toLowerCase();
  const tidyName = name.replace(/\s+/g, " ").trim();
  if (!idShape.test(tidyId)) return "The id is 1 to 24 of a to z, 0 to 9 and -, the same as in the board's program, like room or room-door.";
  if (tidyName === "" || [...tidyName].length > 40) return "Give it a name of up to 40 characters.";
  if (!sensorRoles.includes(role)) return "Pick what it's for.";
  return { id: tidyId, name: tidyName, role };
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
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
 * @param {string} text
 * @param {string} label
 * @param {() => void} tapped
 * @returns {HTMLButtonElement}
 */
function button(text, label, tapped) {
  const made = document.createElement("button");
  made.type = "button";
  made.className = "rl-button";
  made.textContent = text;
  made.setAttribute("aria-label", label);
  made.addEventListener("click", tapped);
  return made;
}

/** @type {Sheets | null} */
let sheets = null;
/** @type {() => unknown} */
let changed = () => undefined;
/** @type {string[]} */
let gadgetBoards = [];
/** @type {OldBoard[]} */
let olds = [];
let addedAbove = false;
/** @type {(id: string, from: HTMLButtonElement) => void} */
let addAgain = () => undefined;
/** @type {SensorsReply | null} */
let boardsNow = null;

/**
 * @param {string} token
 * @param {unknown} address
 * @param {string} name
 * @param {HTMLElement | null} from
 */
function showToken(token, address, name, from) {
  const server = serverName(address);
  part("sensors-form").hidden = true;
  part("sensors-token").hidden = false;
  part("sensors-sheet-title").textContent = `${name}'s token`;
  /** @type {HTMLTextAreaElement} */ (part("sensors-lines")).value = secretsLines(server, token);
  part("sensors-copied").textContent = "";
  part("sensors-where").textContent = whereLine(server);
  const sheet = /** @type {HTMLDialogElement} */ (part("sensors-sheet"));
  if (!sheet.open) sheets?.open(sheet, from);
}

function forgetToken() {
  /** @type {HTMLTextAreaElement} */ (part("sensors-lines")).value = "";
  part("sensors-copied").textContent = "";
  part("sensors-token").hidden = true;
  part("sensors-form").hidden = false;
  part("sensors-sheet-title").textContent = "Add a board";
}

/**
 * @param {Board} board
 * @param {HTMLElement} from
 */
async function newToken(board, from) {
  if (!window.confirm(`Give ${board.name} a new token? Its old one stops working at once, so the board is shut out until the new one is in its secrets.py.`)) return;
  const status = part("sensors-status");
  try {
    const response = await fetch(`/api/sensors/boards/${board.id}/token`, { method: "POST" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) status.textContent = `Couldn't do that: ${errorText(reply, response.status)}.`;
    else if (!isObject(reply) || typeof reply.token !== "string" || !tokenShape.test(reply.token)) status.textContent = "Couldn't do that: the hub's reply wasn't a token.";
    else {
      status.textContent = "";
      showToken(reply.token, reply.address, board.name, from);
    }
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
}

/**
 * @param {Board} board
 */
async function removeBoard(board) {
  if (!window.confirm(`Remove ${board.name}? Its token stops working at once and its readings are forgotten.`)) return;
  const status = part("sensors-status");
  try {
    const response = await fetch(`/api/sensors/boards/${board.id}`, { method: "DELETE" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? "Removed." : `Couldn't remove it: ${errorText(reply, response.status)}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  if ((await readSensors()) === null) changed();
}

/**
 * @param {Board} board
 * @param {number} now
 * @returns {HTMLElement}
 */
function manageRow(board, now) {
  const row = document.createElement("li");
  row.className = "rl-light gp-one";
  const name = document.createElement("h3");
  name.className = "rl-name";
  name.textContent = board.name;
  const line = document.createElement("p");
  line.className = "small rl-line";
  line.textContent = `${roleNames[/** @type {keyof typeof roleNames} */ (board.role)] ?? roleNames.other} \u00b7 ${board.heardAt === null ? neverHeardSays : `Heard ${sensorWhen(board.heardAt, now)}`}`;
  const acts = document.createElement("div");
  acts.className = "rl-looks gp-acts";
  const fresh = button("New token", `Give ${board.name} a new token`, () => void newToken(board, fresh));
  acts.append(fresh, button("Remove", `Remove ${board.name}`, () => void removeBoard(board)));
  row.append(name, line);
  const old = olds.find((one) => one.id === board.id);
  if (old !== undefined) {
    const says = document.createElement("p");
    says.className = "small rl-line";
    says.textContent = old.says;
    row.append(says);
    if (old.kind !== null) {
      const again = button("Add it again here", `Add ${board.name} again as a gadget`, () => addAgain(board.id, again));
      acts.prepend(again);
    }
  }
  row.append(acts);
  return row;
}

/**
 * @param {SensorsReply} reply
 * @param {number} now
 */
function showBoards(reply, now) {
  if (reply.guest === true) {
    emptyBoards();
    return;
  }
  boardsNow = reply;
  const boards = reply.boards.filter((board) => !gadgetBoards.includes(board.id));
  part("gadgets-boards").hidden = addedAbove && boards.length === 0;
  part("sensors-none").hidden = boards.length > 0 || reply.damaged === true;
  part("sensors-add").hidden = addedAbove || reply.damaged === true || reply.boards.length >= reply.most;
  part("sensors-boards").replaceChildren(...boards.map((board) => manageRow(board, now)));
}

export function emptyBoards() {
  boardsNow = null;
  const sheet = /** @type {HTMLDialogElement} */ (part("sensors-sheet"));
  if (sheet.open) sheet.close();
  part("gadgets-boards").hidden = true;
  part("sensors-boards").replaceChildren();
}

/**
 * @param {Board} board
 * @param {number} now
 * @returns {HTMLElement}
 */
function boardRow(board, now) {
  const row = document.createElement("li");
  row.className = "rl-light rs-board";
  const name = document.createElement("h3");
  name.className = "rl-name";
  name.textContent = board.name;
  const readings = document.createElement("p");
  readings.className = "rs-readings";
  readings.textContent = readingsLine(board, now);
  const heard = document.createElement("p");
  heard.className = board.quiet && board.heardAt !== null ? "small rl-line rs-quiet" : "small rl-line";
  heard.textContent = heardLine(board, now);
  row.append(name, heard, readings);
  const points = trendPoints(board.trend);
  if (points !== "") {
    const chart = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chart.setAttribute("class", "rs-trend");
    chart.setAttribute("viewBox", "0 0 100 24");
    chart.setAttribute("preserveAspectRatio", "none");
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", `${board.name}'s temperature over the last two days`);
    const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    line.setAttribute("points", points);
    chart.append(line);
    row.append(chart);
  }
  return row;
}

/**
 * @param {SensorsReply} reply
 * @param {number} now
 */
function showSensors(reply, now) {
  const guest = reply.guest === true;
  const none = reply.boards.length === 0 && !guest && reply.damaged !== true;
  part("sensors-empty").hidden = !none;
  part("sensors-guest").hidden = !guest;
  part("sensors-manage").hidden = guest;
  boardsShown = reply.boards;
  drawSensors(now);
  const rules = guest ? [] : (reply.automations ?? []);
  part("sensors-rules").hidden = rules.length === 0;
  part("sensors-rules-says").textContent = `${rules.filter((rule) => rule.on).length} of ${rules.length} on`;
  part("sensors-rules-list").replaceChildren(
    ...rules.map((rule) => {
      const row = document.createElement("li");
      row.className = "rl-light";
      const name = document.createElement("h3");
      name.className = "rl-name";
      name.textContent = rule.name;
      const line = document.createElement("p");
      line.className = "small rl-line";
      line.textContent = automationLine(rule);
      row.append(name, line);
      return row;
    }),
  );
}

/** @type {Board[]} */
let boardsShown = [];
/** @type {{ button: HTMLElement, list: ReturnType<typeof createSeeAll> } | null} */
let seeAll = null;

/**
 * @param {number} now
 */
function drawSensors(now) {
  const button = part("sensors-all");
  if (seeAll?.button !== button) seeAll = { button, list: createSeeAll(button, { most: sensorsFirst, all: (total) => `See all ${total}`, redraw: () => drawSensors(Date.now()) }) };
  const long = boardsShown.length > sensorsFirst;
  const order = long ? [...boardsShown.filter((board) => board.quiet), ...boardsShown.filter((board) => !board.quiet)] : boardsShown;
  part("sensors-list").replaceChildren(...seeAll.list.shown(order).map((board) => boardRow(board, now)));
}

function putSensorsAway() {
  boardsShown = [];
  part("sensors-all").hidden = true;
  for (const id of ["sensors-list", "sensors-rules-list"]) part(id).replaceChildren();
  for (const id of ["sensors-empty", "sensors-rules", "sensors-manage"]) part(id).hidden = true;
}

/**
 * @returns {Promise<string | null>}
 */
export async function readSensors() {
  try {
    const response = await fetch("/api/sensors");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 423) putSensorsAway();
    if (!response.ok) return `Couldn't load the sensors: ${errorText(reply, response.status)}.`;
    if (!isSensorsReply(reply)) return "Couldn't read the API's reply.";
    showSensors(reply, Date.now());
    showBoards(reply, Date.now());
    return reply.damaged === true ? damagedWords : null;
  } catch {
    return "Couldn't reach the API.";
  }
}

export async function loadSensors() {
  const status = part("sensors-load");
  const said = await readSensors();
  if (said === null) clearLoad(status);
  else sayLoad(status, said);
  return said === null || said === damagedWords;
}

/**
 * @param {string[]} gadgets
 * @param {OldBoard[]} old
 * @param {boolean} above
 */
export function leaveOut(gadgets, old, above) {
  if (JSON.stringify([gadgets, old, above]) === JSON.stringify([gadgetBoards, olds, addedAbove])) return;
  gadgetBoards = gadgets;
  olds = old;
  addedAbove = above;
  if (boardsNow !== null) showBoards(boardsNow, Date.now());
}

/**
 * @param {SubmitEvent} event
 */
async function addBoard(event) {
  event.preventDefault();
  const status = part("sensors-form-status");
  const idBox = /** @type {HTMLInputElement} */ (part("sensors-id"));
  const nameBox = /** @type {HTMLInputElement} */ (part("sensors-name"));
  const roleBox = /** @type {HTMLSelectElement} */ (part("sensors-role"));
  const asked = boardAsk(idBox.value, nameBox.value, roleBox.value);
  if (typeof asked === "string") {
    status.textContent = asked;
    return;
  }
  const go = /** @type {HTMLButtonElement} */ (part("sensors-go"));
  go.disabled = true;
  try {
    const response = await fetch("/api/sensors/boards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(asked), signal: within(addMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `Couldn't add it: ${errorText(reply, response.status)}.`;
      return;
    }
    if (!isObject(reply) || typeof reply.token !== "string" || !tokenShape.test(reply.token)) {
      status.textContent = "Couldn't add it: the hub's reply wasn't a token.";
      return;
    }
    status.textContent = "";
    idBox.value = "";
    nameBox.value = "";
    showToken(reply.token, reply.address, asked.name, null);
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    go.disabled = false;
  }
  if ((await readSensors()) === null) changed();
}

async function copyLines() {
  const box = /** @type {HTMLTextAreaElement} */ (part("sensors-lines"));
  const said = part("sensors-copied");
  try {
    await navigator.clipboard.writeText(box.value);
    said.textContent = "Copied. Paste them over the same lines in the board's secrets.py.";
  } catch {
    box.focus();
    if (typeof box.select === "function") box.select();
    said.textContent = "Couldn't copy by itself: the lines are selected, so copy them by hand.";
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showSensorsCard(on) {
  part("sensors-card").hidden = !on;
}

/**
 * @param {Sheets} opener
 * @param {() => unknown} boardsChanged
 * @param {(id: string, from: HTMLButtonElement) => void} again
 */
export function wireBoards(opener, boardsChanged, again) {
  if (wired) return;
  wired = true;
  sheets = opener;
  changed = boardsChanged;
  addAgain = again;
  part("sensors-add").addEventListener("click", () => {
    forgetToken();
    part("sensors-form-status").textContent = "";
    opener.open(/** @type {HTMLDialogElement} */ (part("sensors-sheet")), part("sensors-add"));
  });
  part("sensors-form").addEventListener("submit", (event) => void addBoard(/** @type {SubmitEvent} */ (event)));
  part("sensors-copy").addEventListener("click", () => void copyLines());
  part("sensors-sheet").addEventListener("close", forgetToken);
}
