// @ts-check
import { askMostMs, within } from "./kept.js";
import { clearLoad, sayLoad, sayWrong } from "./load-line.js";
import { createSeeAll } from "./see-all.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 * @typedef {{ due: string, expected: string, platform: string | null, destination: string | null, via: string | null, operator: string | null, cancelled: boolean, reason: string | null }} StationDeparture
 * @typedef {{ station: string, name: string, at: string, departures: StationDeparture[], buses: number, messages: string[], platforms: boolean | null }} StationBoardReply
 * @typedef {{ time: string, destination: string, platform: string, status: string, late: boolean, reason: string }} PhoneBoardLine
 * @typedef {{ title: string, made: string, lines: PhoneBoardLine[], why: string[], notes: string[], empty: string | null }} PhoneBoard
 * @typedef {{ crs: string, name: string }} Favourite
 * @typedef {{ chosen: boolean, most: number, list: Favourite[], damaged?: true }} Favourites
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
 * @param {unknown} reply
 * @returns {Map<string, string>}
 */
export function codesFrom(reply) {
  const names = namesFrom(reply);
  const all = isObject(reply) && Array.isArray(reply.names) ? reply.names : [];
  return new Map(all.flatMap((one) => (isObject(one) && typeof one.name === "string" && names.includes(one.name) && typeof one.crs === "string" && /^[A-Z]{3}$/.test(one.crs) ? [[one.name, one.crs]] : [])));
}

/**
 * @param {unknown} reply
 * @returns {Favourites | null}
 */
export function favouritesFrom(reply) {
  const found = isObject(reply) ? reply.favourites : null;
  if (!isObject(found) || typeof found.chosen !== "boolean" || typeof found.most !== "number" || !Array.isArray(found.list) || found.list.length > 10) return null;
  const list = found.list.flatMap((one) => (isObject(one) && typeof one.crs === "string" && /^[A-Z]{3}$/.test(one.crs) && typeof one.name === "string" && isText(one.name, 40) ? [{ crs: one.crs, name: one.name }] : []));
  return list.length === found.list.length ? { chosen: found.chosen, most: found.most, list, ...(found.damaged === true ? { damaged: /** @type {const} */ (true) } : {}) } : null;
}

/**
 * @param {Favourites} now
 * @param {string} crs
 * @returns {{ stations: string[] } | { full: string }}
 */
export function starPressed(now, crs) {
  const codes = now.list.map((one) => one.crs);
  if (codes.includes(crs)) return { stations: codes.filter((one) => one !== crs) };
  return codes.length >= now.most ? { full: `${now.most === 4 ? "Four" : now.most} is the most. Take one off first: press the magnifying glass at the top, and they're under Tabs on the wall.` } : { stations: [...codes, crs] };
}

/**
 * @param {Favourites} now
 * @param {string} crs
 * @returns {string[]}
 */
export function movedUp(now, crs) {
  const codes = now.list.map((one) => one.crs);
  const at = codes.indexOf(crs);
  if (at > 0) [codes[at - 1], codes[at]] = [codes[at], codes[at - 1]];
  return codes;
}

/**
 * @param {Favourites} now
 * @returns {string}
 */
export function tabsNote(now) {
  if (now.damaged === true) return "The hub's file of the stations you picked is damaged, so your own train's stations show and none can be picked. It's been left as it is until api/data/station-favourites.json is put right or back from a backup.";
  if (!now.chosen) return now.list.length === 0 ? "None yet. Show a station's board, then press the star under it." : "You haven't picked any, so these are your own train's stations. Press the star under a board to add one.";
  return now.list.length >= now.most ? "In this order. Four is the most." : "In this order. Press the star under a board to add one.";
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
 * @param {string} typed
 * @param {string[]} own
 * @param {Favourite[]} listed
 * @returns {string}
 */
export function knownStation(typed, own, listed) {
  const wanted = typed.toLowerCase();
  if (own.some((name) => name.toLowerCase() === wanted)) return typed;
  return listed.find((one) => one.name.toLowerCase() === wanted)?.crs ?? typed;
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
 * @param {string | null} reason
 * @returns {string}
 */
export function shortReason(reason) {
  const cut = (reason ?? "").replace(/^This train (?:has been|was|is|will be) (?:delayed|cancelled) (?:by|because of|due to) /i, "").replace(/\.$/, "");
  return cut === reason ? cut : cut.charAt(0).toUpperCase() + cut.slice(1);
}

/**
 * @param {StationBoardReply} reply
 * @returns {PhoneBoard}
 */
export function phoneBoard(reply) {
  /** @type {Map<string, number>} */
  const said = new Map();
  for (const why of reply.departures.map((one) => shortReason(one.reason))) if (why !== "") said.set(why, (said.get(why) ?? 0) + 1);
  const shared = [...said].filter(([, count]) => count > 1);
  const alone = (/** @type {string} */ why) => ((said.get(why) ?? 0) > 1 ? "" : why);
  const lines = reply.departures.map((one) => ({ time: one.due, destination: [one.destination ?? "See the station's board", one.via ?? ""].filter((part) => part !== "").join(" "), platform: one.platform ?? "", ...statusOf(one), reason: alone(shortReason(one.reason)) }));
  const notes = [...reply.messages, ...(reply.buses === 0 ? [] : [`${reply.buses} replacement ${reply.buses === 1 ? "bus" : "buses"} on the board.`])];
  return { title: reply.name, made: `Board at ${londonClock.format(new Date(reply.at))}`, lines, why: shared.map(([why, count]) => `${count} trains: ${why}`), notes, empty: lines.length === 0 ? "No trains in the next two hours." : null };
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function boardError(reply, status) {
  if (isObject(reply) && typeof reply.error === "string" && reply.error.length <= 300) {
    const names = namesFrom(reply);
    const error = reply.error.replace("one of the names in STATION_BOARD_NAMES", "one of your own names for a station");
    return names.length === 0 ? error : `${error}. Your names: ${names.join(", ")}.`;
  }
  return `The hub answered ${status}.`;
}

export const linesFirst = 5;
let wired = false;
let turn = 0;
let opened = false;
let byItself = false;
/** @type {string | null} */
let unread = null;
/** @type {(read: boolean) => void} */
let told = () => {};
/** @type {string[]} */
let names = [];
/** @type {Map<string, string>} */
let codes = new Map();
/** @type {PhoneBoard | null} */
let board = null;
/** @type {string | null} */
let asked = null;
/** @type {string | null} */
let shownCrs = null;
/** @type {Favourites | null} */
let favourites = null;
let wallOn = false;
let keeping = false;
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
  part("board-why").hidden = board.why.length === 0;
  part("board-why").replaceChildren(...board.why.map((why) => made("li", why, "")));
  part("board-notices").hidden = board.notes.length === 0;
  part("board-notices-count").textContent = board.notes.length === 1 ? "1 notice" : `${board.notes.length} notices`;
  part("board-notices-first").textContent = board.notes[0] ?? "";
  part("board-notes").replaceChildren(...board.notes.map((note) => made("p", note, "small")));
  part("board-shown").hidden = false;
}

function drawKept() {
  const starred = favourites !== null && favourites.list.some((one) => one.crs === shownCrs);
  const star = /** @type {HTMLButtonElement} */ (part("board-star"));
  star.hidden = favourites === null;
  star.setAttribute("aria-pressed", String(starred));
  star.textContent = starred ? "★ A tab on the wall" : "☆ Keep as a tab on the wall";
  star.disabled = keeping;
  part("board-wall").hidden = !wallOn;
  part("board-keep").hidden = shownCrs === null || (favourites === null && !wallOn);
  part("board-tabs").hidden = favourites === null;
  if (favourites === null) return;
  const now = favourites;
  part("board-tabs-note").textContent = tabsNote(now);
  part("board-tabs-list").replaceChildren(...now.list.map((one, i) => {
    const item = made("li", "", "row");
    const words = made("span", "", "row-words");
    words.append(made("span", one.name, "row-name"));
    item.append(words);
    /** @type {[string, string, () => string[]][]} */
    const actions = [["Up", `Move ${one.name} up`, () => movedUp(now, one.crs)], ["Remove", `Remove ${one.name}`, () => now.list.map((each) => each.crs).filter((crs) => crs !== one.crs)]];
    for (const [label, spoken, next] of i === 0 ? actions.slice(1) : actions) {
      const button = /** @type {HTMLButtonElement} */ (made("button", label, "board-tab-button"));
      button.type = "button";
      button.disabled = keeping;
      button.setAttribute("aria-label", spoken);
      button.addEventListener("click", () => void keep(next(), "board-tabs-status"));
      item.append(button);
    }
    return item;
  }));
}

/**
 * @param {string[]} stations
 * @param {string} where
 */
async function keep(stations, where) {
  if (keeping) return;
  keeping = true;
  drawKept();
  part(where).textContent = "Saving...";
  try {
    const response = await fetch("/api/stations/favourites", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stations }), signal: within(askMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    const next = response.status === 200 ? favouritesFrom(reply) : null;
    if (next !== null) favourites = next;
    sayWrong(part(where), next === null ? boardError(reply, response.status) : "");
  } catch {
    const now = await fetch("/api/stations", { cache: "no-store", signal: within(askMostMs) }).then(async (response) => (response.ok ? favouritesFrom(await response.json().catch(() => null)) : null)).catch(() => null);
    if (now !== null) favourites = now;
    sayWrong(part(where), now === null ? "The hub didn't answer, so it may not have been changed." : "The hub didn't answer. This is what it has now.");
  } finally {
    keeping = false;
    drawKept();
  }
}

async function putOnWall() {
  const station = shownCrs;
  if (station === null) return;
  part("board-keep-status").textContent = "Asking the wall...";
  try {
    const response = await fetch("/api/stations/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ station, by: "words" }), signal: within(askMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    sayWrong(part("board-keep-status"), response.status === 200 ? "It's on the wall." : boardError(reply, response.status));
  } catch {
    sayWrong(part("board-keep-status"), "The hub didn't answer, so it may not be on the wall.");
  }
}

/**
 * @returns {string | null}
 */
function nameShown() {
  const wanted = asked?.toLowerCase();
  return names.find((name) => name.toLowerCase() === wanted) ?? names.find((name) => codes.has(name) && codes.get(name)?.toLowerCase() === wanted) ?? null;
}

function drawNames() {
  const pick = part("board-names");
  pick.hidden = names.length === 0;
  part("board-heading").classList.toggle("unseen", names.length > 0);
  pick.textContent = asked === null ? "Your stations" : (nameShown() ?? "Another station");
}

/**
 * @param {string} station
 * @param {boolean} [itself]
 * @param {HTMLDialogElement | null} [sheet]
 * @returns {Promise<boolean>}
 */
async function loadBoard(station, itself = false, sheet = null) {
  turn += 1;
  const mine = turn;
  opened = true;
  byItself = itself;
  const before = unread;
  unread = null;
  /** @param {string} text */
  const tell = (text) => {
    const inSheet = sheet !== null && sheet.open;
    if (inSheet) part("board-form-status").textContent = text;
    say(inSheet && board !== null ? "" : text);
  };
  const missed = () => {
    unread = sheet !== null && sheet.open && board !== null ? before : station;
    return unread === null;
  };
  tell("Asking National Rail...");
  try {
    const response = await fetch(`/api/stations/board?station=${encodeURIComponent(station)}`, { cache: "no-store", signal: within(askMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (mine !== turn) return true;
    if (response.status !== 200 || !isStationBoard(reply)) {
      tell(boardError(reply, response.status));
      return (response.status !== 200 && response.status < 500) || missed();
    }
    tell("");
    if (sheet?.open) sheet.close();
    board = phoneBoard(reply);
    asked = station;
    shownCrs = reply.station;
    part("board-keep-status").textContent = "";
    seeAll?.fewer();
    draw();
    drawNames();
    drawKept();
    return true;
  } catch {
    if (mine !== turn) return true;
    tell("The hub didn't answer.");
    return missed();
  }
}

function putAway() {
  turn += 1;
  opened = byItself = false;
  board = asked = shownCrs = unread = null;
  part("board-shown").hidden = true;
  part("board-form-status").textContent = "";
  drawNames();
  drawKept();
}

/**
 * @param {boolean} [guests]
 * @returns {Promise<boolean>}
 */
export async function loadBoardNames(guests = false) {
  if (guests && byItself) putAway();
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
    codes = codesFrom(reply);
    favourites = favouritesFrom(reply);
    wallOn = isObject(reply) && reply.wall === true;
    clearLoad(part("board-status"));
    drawNames();
    drawKept();
    if (unread !== null) return loadBoard(unread, byItself);
    const first = guests ? undefined : favourites?.list[0]?.crs;
    if (!opened && first !== undefined) return loadBoard(first, true);
    if (!opened) sayLoad(part("board-status"), names.length === 0 ? "Press the magnifying glass and type a station to see its trains." : "Pick one of your stations, or press the magnifying glass for any other.");
    return true;
  } catch {
    sayLoad(part("board-status"), "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {string} station
 * @param {HTMLDialogElement | null} [sheet]
 */
async function pickBoard(station, sheet = null) {
  told(await loadBoard(station, false, sheet));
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
    chosen: nameShown(),
    picked: (name) => void pickBoard(name),
  }));
  part("board-star").addEventListener("click", () => {
    if (favourites === null || shownCrs === null) return;
    const next = starPressed(favourites, shownCrs);
    if ("full" in next) part("board-keep-status").textContent = next.full;
    else void keep(next.stations, "board-keep-status");
  });
  part("board-wall").addEventListener("click", () => void putOnWall());
  part("board-search").addEventListener("click", () => {
    problem.textContent = "";
    part("board-tabs-status").textContent = "";
    sheets.open(sheet, part("board-search"));
  });
  part("board-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const station = stationAsked(/** @type {HTMLInputElement} */ (part("board-station")).value);
    problem.textContent = station === null ? "Type a station's three-letter code, or one of your names for a station." : "";
    if (station === null) return;
    const shown = board !== null && shownCrs !== null ? [{ crs: shownCrs, name: board.title }] : [];
    void pickBoard(knownStation(station, names, [...(favourites?.list ?? []), ...shown]), sheet);
  });
}
