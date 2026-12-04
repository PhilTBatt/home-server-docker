// @ts-check

/**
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

let wired = false;
let busy = false;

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

/**
 * @param {PhoneBoard} board
 */
function draw(board) {
  part("board-title").textContent = board.title;
  part("board-made").textContent = board.made;
  part("board-lines").replaceChildren(
    ...board.lines.map((line) => {
      const item = document.createElement("li");
      item.className = line.late ? "board-line board-late" : "board-line";
      item.append(made("span", line.time, "board-time"), made("span", line.destination, "board-where"), made("span", line.platform, "board-plat"), made("span", line.status, "board-status-word"));
      if (line.reason !== "") item.append(made("span", line.reason, "board-reason"));
      return item;
    }),
    ...(board.empty === null ? [] : [made("li", board.empty, "board-line board-none")]),
  );
  part("board-notes").replaceChildren(...board.notes.map((note) => made("p", note, "small board-note")));
  part("board-shown").hidden = false;
}

/**
 * @param {string} station
 */
async function loadBoard(station) {
  if (busy) return;
  busy = true;
  say("Asking National Rail...");
  try {
    const response = await fetch(`/api/stations/board?station=${encodeURIComponent(station)}`, { cache: "no-store" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status !== 200 || !isStationBoard(reply)) {
      say(boardError(reply, response.status));
      return;
    }
    say("");
    draw(phoneBoard(reply));
  } catch {
    say("The hub didn't answer.");
  } finally {
    busy = false;
  }
}

async function loadNames() {
  try {
    const response = await fetch("/api/stations", { cache: "no-store" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status !== 200) return;
    part("board-names").replaceChildren(
      ...namesFrom(reply).map((name) => {
        const button = made("button", name, "board-name");
        button.setAttribute("type", "button");
        button.addEventListener("click", () => void loadBoard(name));
        return button;
      }),
    );
  } catch {
    return;
  }
}

/**
 * @param {boolean} on
 */
export function showBoardCard(on) {
  part("board-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("board-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const station = stationAsked(/** @type {HTMLInputElement} */ (part("board-station")).value);
    if (station === null) return say("Type a station's three-letter code, or one of your names for a station.");
    void loadBoard(station);
  });
  void loadNames();
}
