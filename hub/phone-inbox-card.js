// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

export const inboxTextMost = 4000;
export const inboxTitleMost = 60;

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
  const who = item.from === "jarvis" ? "From Jarvis" : "From Claude Code";
  return { heading: item.title === null ? who : `${item.title} (${who.toLowerCase()})`, when: whenWords(item.at), text: item.text };
}

/**
 * @param {InboxList} list
 * @returns {string}
 */
export function emptyWords(list) {
  return list.guest === true ? "Hidden while the hub's in guest mode." : `Nothing waiting. Say "send that to my phone" after Jarvis answers, and it lands here for ${list.keptDays} days.`;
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

/**
 * @param {InboxList} list
 */
function showList(list) {
  const items = list.items.map((item) => {
    const line = inboxLine(item);
    const row = document.createElement("li");
    row.className = "inbox-row";
    const top = document.createElement("div");
    top.className = "inbox-top";
    const heading = document.createElement("span");
    heading.className = "inbox-heading";
    heading.textContent = line.heading;
    const when = document.createElement("span");
    when.className = "when";
    when.textContent = line.when;
    top.append(heading, when);
    const text = document.createElement("p");
    text.className = "inbox-text";
    text.textContent = line.text;
    row.append(top, text);
    return row;
  });
  part("inbox-list").replaceChildren(...items);
  const empty = part("inbox-empty");
  empty.textContent = emptyWords(list);
  empty.hidden = items.length > 0;
  /** @type {HTMLButtonElement} */ (part("inbox-clear")).hidden = items.length === 0;
}

export async function loadInbox() {
  const status = part("inbox-status");
  try {
    const response = await fetch("/api/inbox");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the inbox: ${errorText(reply, response.status)}.`);
      return;
    }
    if (!isInboxList(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return;
    }
    clearLoad(status);
    showList(reply);
  } catch {
    sayLoad(status, "Couldn't reach the API.");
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

let wired = false;

/**
 * @param {boolean} on
 */
export function showInbox(on) {
  part("inbox-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("inbox-clear").addEventListener("click", () => void clearInbox());
}
