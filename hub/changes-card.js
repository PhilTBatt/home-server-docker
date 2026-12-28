// @ts-check
import { clearLoad, sayLoad, sayWrong } from "./load-line.js";
import { whenWords } from "./phone-inbox-card.js";

/**
 * @typedef {object} Change
 * @property {string} id
 * @property {string} at
 * @property {string} what
 * @property {"back" | "ask" | "none"} way
 * @property {string | null} why
 */

/**
 * @typedef {object} ChangeList
 * @property {boolean} told
 * @property {boolean} running
 * @property {Change[]} changes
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
 * @returns {value is Change}
 */
export function isChange(value) {
  return isObject(value) && typeof value.id === "string" && /^[0-9a-f]{8}$/.test(value.id) && typeof value.at === "string" && Number.isFinite(Date.parse(value.at)) && typeof value.what === "string" && value.what !== "" && value.what.length <= 400 && (value.way === "none" ? typeof value.why === "string" : (value.way === "back" || value.way === "ask") && value.why === null);
}

/**
 * @param {unknown} reply
 * @returns {reply is ChangeList}
 */
export function isChangeList(reply) {
  return isObject(reply) && typeof reply.told === "boolean" && typeof reply.running === "boolean" && Array.isArray(reply.changes) && reply.changes.length <= 30 && reply.changes.every(isChange) && (reply.guest === undefined || typeof reply.guest === "boolean");
}

/**
 * @param {Change} change
 * @returns {{ what: string, when: string, note: string, button: string | null }}
 */
export function changeLine(change) {
  const what = change.what.charAt(0).toUpperCase() + change.what.slice(1);
  if (change.way === "none") return { what, when: whenWords(change.at), note: `Can't be put back: ${change.why}.`, button: null };
  return { what, when: whenWords(change.at), note: change.way === "ask" ? "Claude puts this one back, and may ask first." : "", button: "Put it back" };
}

/**
 * @param {ChangeList} list
 * @returns {string}
 */
export function changesWords(list) {
  if (list.guest === true) return "Hidden while the hub's in guest mode.";
  if (!list.running) return list.changes.length === 0 ? "Jarvis isn't running, so there's nothing to put back." : "Jarvis isn't running, so nothing can be put back until he is.";
  if (!list.told) return "Jarvis hasn't said what he's changed yet. He does when he starts, so restart him if this stays.";
  return list.changes.length === 0 ? "Jarvis hasn't changed anything in the last day." : "";
}

/**
 * @param {ChangeList} list
 * @returns {string}
 */
export function changesSub(list) {
  if (list.guest === true) return "Hidden in guest mode";
  if (!list.told && list.changes.length === 0) return "Jarvis hasn't said yet";
  return list.changes.length === 0 ? "Nothing in the last day" : `Last: ${list.changes[0].what}`;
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

/** @type {((id: string, words: string) => void) | null} */
let follow = null;
/** @type {Set<string>} */
const asked = new Set();

/**
 * @param {boolean} on
 * @param {(id: string, words: string) => void} following
 */
export function showChanges(on, following) {
  part("changes-card").hidden = !on;
  follow = following;
}

/**
 * @param {string} id
 * @returns {Promise<{ id: string } | { error: string }>}
 */
export async function askBack(id) {
  try {
    const response = await fetch(`/api/changes/${id}/back`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 202 && isObject(reply) && typeof reply.id === "string") return { id: reply.id };
    return { error: `Couldn't put it back: ${errorText(reply, response.status)}.` };
  } catch {
    return { error: "Couldn't reach the API." };
  }
}

/**
 * @param {Change} change
 * @param {HTMLButtonElement} button
 */
async function putBack(change, button) {
  const status = part("changes-status");
  button.disabled = true;
  asked.add(change.id);
  status.textContent = "";
  const got = await askBack(change.id);
  asked.delete(change.id);
  button.disabled = false;
  if ("id" in got) follow?.(got.id, `Putting back: ${change.what}`);
  else sayWrong(status, got.error);
}

/**
 * @param {ChangeList} list
 */
function showList(list) {
  const rows = list.changes.map((change) => {
    const line = changeLine(change);
    const row = document.createElement("li");
    row.className = "row";
    const words = document.createElement("span");
    words.className = "row-words";
    const what = document.createElement("span");
    what.className = "door-name";
    what.textContent = line.what;
    const when = document.createElement("span");
    when.className = "row-sub";
    when.textContent = line.note === "" ? line.when : `${line.when}. ${line.note}`;
    words.append(what, when);
    row.append(words);
    if (line.button !== null) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "plain";
      button.textContent = line.button;
      button.setAttribute("aria-label", `${line.button}: ${line.what}`);
      button.disabled = !list.running || asked.has(change.id);
      button.addEventListener("click", () => void putBack(change, button));
      row.append(button);
    }
    return row;
  });
  part("changes-list").replaceChildren(...rows);
  part("changes-sub").textContent = changesSub(list);
  const empty = part("changes-empty");
  empty.textContent = changesWords(list);
  empty.hidden = empty.textContent === "";
}

/**
 * @returns {Promise<boolean>}
 */
export async function loadChanges() {
  const status = part("changes-status");
  try {
    const response = await fetch("/api/changes");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load what Jarvis changed: ${errorText(reply, response.status)}.`);
      return response.status === 404;
    }
    if (!isChangeList(reply)) {
      sayLoad(status, "Couldn't load what Jarvis changed: the API's reply wasn't what this page expected.");
      return false;
    }
    showList(reply);
    clearLoad(status);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}
