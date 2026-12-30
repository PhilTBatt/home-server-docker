// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";
import { londonClock, londonDay } from "./london.js";
import { tileRead } from "./tile-reads.js";
import { createSeeAll } from "./see-all.js";

export const inboxTextMost = 4000;
export const inboxTitleMost = 60;

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 */

/**
 * @typedef {object} InboxItem
 * @property {string} id
 * @property {"jarvis" | "claude"} from
 * @property {string | null} title
 * @property {string} text
 * @property {string} at
 */

/**
 * @typedef {object} InboxList
 * @property {number} most
 * @property {number} keptDays
 * @property {InboxItem[]} items
 * @property {boolean} [guest]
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
 * @returns {value is InboxItem}
 */
export function isInboxItem(value) {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    /^[0-9a-f]{8}$/.test(value.id) &&
    (value.from === "jarvis" || value.from === "claude") &&
    (value.title === null || (typeof value.title === "string" && value.title !== "" && [...value.title].length <= inboxTitleMost)) &&
    typeof value.text === "string" &&
    value.text !== "" &&
    [...value.text].length <= inboxTextMost &&
    typeof value.at === "string" &&
    Number.isFinite(Date.parse(value.at))
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is InboxList}
 */
export function isInboxList(reply) {
  return isObject(reply) && typeof reply.most === "number" && typeof reply.keptDays === "number" && Array.isArray(reply.items) && reply.items.every(isInboxItem) && (reply.guest === undefined || typeof reply.guest === "boolean");
}

/**
 * @param {string} at
 * @returns {string}
 */
export function whenWords(at) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
}

/**
 * @param {InboxItem} item
 * @returns {{ heading: string, when: string, text: string }}
 */
export function inboxLine(item) {
  const who = item.from === "jarvis" ? "Jarvis" : "Claude Code";
  return { heading: item.title === null ? `From ${who}` : `${item.title} (from ${who})`, when: whenWords(item.at), text: item.text };
}

/**
 * @param {InboxList} list
 * @returns {string}
 */
export function emptyWords(list) {
  return list.guest === true ? "Hidden while the hub's in guest mode." : `Nothing waiting. Say "send that to my phone" (kept ${list.keptDays} days).`;
}

/**
 * @param {InboxList} list
 * @param {number} now
 * @returns {import("./home-tiles.js").Part[]}
 */
export function inboxTile(list, now) {
  if (list.guest === true) return [{ is: "line", text: "Hidden while the hub's in guest mode." }];
  const last = list.items[0];
  if (last === undefined) return [{ is: "quiet", text: "Nothing waiting.", chip: "No messages" }];
  const at = Date.parse(last.at);
  return [
    { is: "time", text: londonDay(at) === londonDay(now) ? londonClock(at) : whenWords(last.at) },
    { is: "words", text: `${last.from === "claude" ? "Claude Code: " : ""}${last.title === null ? "" : `${last.title}: `}${last.text.replace(/\s+/g, " ").trim()}` },
  ];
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
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

export const inboxFirst = 5;
/** @type {InboxList | null} */
let latest = null;
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;

/**
 * @param {InboxList} list
 */
function showList(list) {
  latest = list;
  const items = (seeAll?.shown(list.items) ?? list.items).map((item) => {
    const line = inboxLine(item);
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "row door";
    const words = document.createElement("span");
    words.className = "row-words";
    const heading = document.createElement("span");
    heading.className = "door-name";
    heading.textContent = line.heading;
    const text = document.createElement("span");
    text.className = "row-sub two-lines";
    text.textContent = line.text;
    const when = document.createElement("span");
    when.className = "row-sub";
    when.textContent = line.when;
    words.append(heading, text);
    button.append(words, when);
    button.addEventListener("click", () => sheets?.read(button, { title: line.heading, note: line.when, words: line.text }));
    row.append(button);
    return row;
  });
  counted(list.items.length);
  part("inbox-list").replaceChildren(...items);
  const empty = part("inbox-empty");
  empty.textContent = emptyWords(list);
  empty.hidden = items.length > 0;
  /** @type {HTMLButtonElement} */ (part("inbox-clear")).hidden = items.length === 0;
}

/**
 * @param {HTMLElement} status
 * @param {string} text
 * @returns {false}
 */
function notRead(status, text) {
  part("inbox-empty").hidden = true;
  sayLoad(status, text);
  return false;
}

/**
 * @returns {Promise<boolean>}
 */
export async function loadInbox() {
  const status = part("inbox-status");
  try {
    const response = await fetch("/api/inbox");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      return notRead(status, `Couldn't load the inbox: ${errorText(reply, response.status)}.`);
    }
    if (!isInboxList(reply)) {
      return notRead(status, "Couldn't read the API's reply.");
    }
    clearLoad(status);
    showList(reply);
    tileRead("inbox-card", reply);
    return true;
  } catch {
    return notRead(status, "Couldn't reach the API.");
  }
}

async function clearInbox() {
  if (!window.confirm("Clear everything in the inbox?")) return;
  const status = part("inbox-status");
  try {
    const response = await fetch("/api/inbox", { method: "DELETE" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? "Cleared." : `Couldn't clear it: ${errorText(reply, response.status)}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  await loadInbox();
}

/** @type {Sheets | null} */
let sheets = null;
/** @type {(count: number) => void} */
let counted = () => {};

/**
 * @param {boolean} on
 * @param {Sheets} sheetsOnPage
 * @param {(count: number) => void} count
 */
export function showInbox(on, sheetsOnPage, count) {
  part("inbox-card").hidden = !on;
  if (!on || sheets !== null) return;
  sheets = sheetsOnPage;
  counted = count;
  seeAll = createSeeAll(part("inbox-all"), { most: inboxFirst, all: (total) => `See all ${total}`, redraw: () => latest !== null && showList(latest) });
  part("inbox-clear").addEventListener("click", () => void clearInbox());
}
