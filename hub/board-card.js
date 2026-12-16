// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";
import { createSeeAll } from "./see-all.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 * @typedef {{ due: string, expected: string, platform: string | null, destination: string | null, via: string | null, operator: string | null, cancelled: boolean, reason: string | null }} StationDeparture
 * @typedef {{ station: string, name: string, at: string, departures: StationDeparture[], buses: number, messages: string[], platforms: boolean | null }} StationBoardReply
 * @typedef {{ time: string, destination: string, platform: string, status: string, late: boolean, reason: string }} PhoneBoardLine
 * @typedef {{ title: string, made: string, lines: PhoneBoardLine[], notes: string[], empty: string | null }} PhoneBoard
 */

export const mostAskedChars = 60;
const namePattern = /^[A-Za-z][A-Za-z0-9 '&().-]*$/;
const timePattern = /^\d{2}:\d{2}$/;
const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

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
 * @returns {value is StationDeparture}
 */
function isDeparture(value) {
  return isObject(value) && isText(value.due, 10) && isText(value.expected, 20) && isTextOrNull(value.platform, 4) && isTextOrNull(value.destination, 80) && isTextOrNull(value.via, 40) && isTextOrNull(value.operator, 40) && typeof value.cancelled === "boolean" && isTextOrNull(value.reason, 200);
}

/**
 * @param {unknown} reply
 * @returns {reply is StationBoardReply}
 */
export function isStationBoard(reply) {
  return isObject(reply) && typeof reply.station === "string" && /^[A-Z]{3}$/.test(reply.station) && isText(reply.name, 40) && typeof reply.at === "string" && !Number.isNaN(Date.parse(reply.at)) && Array.isArray(reply.departures) && reply.departures.length <= 10 && reply.departures.every(isDeparture) && typeof reply.buses === "number" && Array.isArray(reply.messages) && reply.messages.length <= 3 && reply.messages.every((one) => isText(one, 300)) && (reply.platforms === null || typeof reply.platforms === "boolean");
}

/**
 * @param {unknown} reply
 * @returns {string[]}
 */
export function namesFrom(reply) {
  if (!isObject(reply) || !Array.isArray(reply.names)) return [];
  return reply.names
    .map((one) => (isObject(one) ? one.name : one))
    .flatMap((name) => (typeof name === "string" && name.length <= 40 && namePattern.test(name) ? [name] : []))
    .slice(0, 30);
}

/**
 * @param {string} typed
 * @returns {string | null}
 */
export function stationAsked(typed) {
  const plain = typed.trim().replace(/\s+/g, " ");
  return plain === "" || plain.length > mostAskedChars || !namePattern.test(plain) ? null : plain;
}

/**
 * @param {StationDeparture} one
 * @returns {{ status: string, late: boolean }}
 */
function statusOf(one) {
  if (one.cancelled || /^cancel/i.test(one.expected)) return { status: "Cancelled", late: true };
  if (timePattern.test(one.expected)) return one.expected === one.due ? { status: "On time", late: false } : { status: `Exp ${one.expected}`, late: true };
  if (/^delayed$/i.test(one.expected)) return { status: "Delayed", late: true };
  return { status: /^on ?time$/i.test(one.expected) ? "On time" : one.expected, late: false };
}

/**
 * @param {StationBoardReply} reply
 * @returns {PhoneBoard}
 */
export function phoneBoard(reply) {
  const lines = reply.departures.map((one) => ({ time: one.due, destination: [one.destination ?? "See the station's board", one.via ?? ""].filter((part) => part !== "").join(" "), platform: one.platform ?? "", ...statusOf(one), reason: one.reason ?? "" }));
  const notes = [...reply.messages, ...(reply.buses === 0 ? [] : [`${reply.buses} replacement ${reply.buses === 1 ? "bus" : "buses"} on the board.`])];
  return { title: reply.name, made: `Board at ${londonClock.format(new Date(reply.at))}`, lines, notes, empty: lines.length === 0 ? "No trains in the next two hours." : null };
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function boardError(reply, status) {
  if (isObject(reply) && typeof reply.error === "string" && reply.error.length <= 300) {
    const names = namesFrom(reply);
    return names.length === 0 ? reply.error : `${reply.error}. Your names: ${names.join(", ")}.`;
  }
  return `The hub answered ${status}.`;
}

export const linesFirst = 5;
let wired = false;
let busy = false;
/** @type {string | null} */
let unread = null;
/** @type {(read: boolean) => void} */
let told = () => {};
/** @type {string[]} */
let names = [];
/** @type {PhoneBoard | null} */
let board = null;
/** @type {string | null} */
let asked = null;
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;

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
 */
function say(text) {
  part("board-status").textContent = text;
}

/**
 * @param {string} tag
 * @param {string} text
 * @param {string} name
 * @returns {HTMLElement}
 */
function made(tag, text, name) {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  return element;
}

function draw() {
  if (board === null || seeAll === null) return;
  part("board-title").textContent = board.title;
  part("board-made").textContent = board.made;
  part("board-lines").replaceChildren(
    ...seeAll.shown(board.lines).map((line) => {
      const item = made("li", "", "row");
      const words = made("span", "", "row-words");
      words.append(made("span", line.destination, "row-name"), made("span", line.platform === "" ? "No platform yet" : `Platform ${line.platform}`, "row-sub"));
      if (line.reason !== "") words.append(made("span", line.reason, "row-sub"));
      item.append(made("span", line.time, "row-time"), words, made("span", line.status, line.late ? "pill late" : "pill"));
      return item;
    }),
    ...(board.empty === null ? [] : [made("li", board.empty, "row")]),
  );
  part("board-notices").hidden = board.notes.length === 0;
  part("board-notices-count").textContent = board.notes.length === 1 ? "1 notice" : `${board.notes.length} notices`;
  part("board-notices-first").textContent = board.notes[0] ?? "";
  part("board-notes").replaceChildren(...board.notes.map((note) => made("p", note, "small")));
  part("board-shown").hidden = false;
}

function drawNames() {
  const pick = part("board-names");
  pick.hidden = names.length === 0;
  pick.textContent = asked === null ? "Your stations" : (names.find((name) => name.toLowerCase() === asked?.toLowerCase()) ?? "Another station");
}

/**
 * @param {string} station
 * @returns {Promise<boolean>}
 */
async function loadBoard(station) {
  if (busy) return true;
  busy = true;
  unread = null;
  say("Asking National Rail...");
  try {
    const response = await fetch(`/api/stations/board?station=${encodeURIComponent(station)}`, { cache: "no-store" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status !== 200 || !isStationBoard(reply)) {
      say(boardError(reply, response.status));
      if (response.status !== 200 && response.status < 500) return true;
      unread = station;
      return false;
    }
    say("");
    board = phoneBoard(reply);
    asked = station;
    seeAll?.fewer();
    draw();
    drawNames();
    return true;
  } catch {
    say("The hub didn't answer.");
    unread = station;
    return false;
  } finally {
    busy = false;
  }
}

/**
 * @returns {Promise<boolean>}
 */
export async function loadBoardNames() {
  try {
    const response = await fetch("/api/stations", { cache: "no-store" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 404) return true;
    if (response.status !== 200) {
      sayLoad(part("board-status"), `Couldn't load your stations: ${boardError(reply, response.status)}`);
      return false;
    }
    names = namesFrom(reply);
    clearLoad(part("board-status"));
    drawNames();
    return unread === null ? true : loadBoard(unread);
  } catch {
    sayLoad(part("board-status"), "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {string} station
 */
async function pickBoard(station) {
  told(await loadBoard(station));
}

/**
 * @param {boolean} on
 * @param {Sheets} sheets
 * @param {(read: boolean) => void} tell
 */
export function showBoardCard(on, sheets, tell) {
  part("board-card").hidden = !on;
  if (!on || wired) return;
  told = tell;
  wired = true;
  seeAll = createSeeAll(part("board-all"), { most: linesFirst, all: (total) => `See all ${total} departures`, redraw: draw });
  const sheet = /** @type {HTMLDialogElement} */ (part("board-sheet"));
  const problem = part("board-form-status");
  part("board-names").addEventListener("click", () => sheets.pick(part("board-names"), {
    title: "Your stations",
    options: names.map((name) => ({ id: name, name })),
    chosen: names.find((name) => name.toLowerCase() === asked?.toLowerCase()) ?? null,
    picked: (name) => void pickBoard(name),
  }));
  part("board-search").addEventListener("click", () => {
    problem.textContent = "";
    sheets.open(sheet, part("board-search"));
  });
  part("board-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const station = stationAsked(/** @type {HTMLInputElement} */ (part("board-station")).value);
    problem.textContent = station === null ? "Type a station's three-letter code, or one of your names for a station." : "";
    if (station === null) return;
    sheet.close();
    void pickBoard(station);
  });
}
