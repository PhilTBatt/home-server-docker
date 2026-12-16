// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

export const listTextMost = 80;
export const listsMost = 5;
export const listItemsMost = 50;
export const listDefault = "shopping";
export const listRowsShown = 8;

/** @type {Set<string>} */
const opened = new Set();
/** @type {ListsReply | null} */
let latest = null;

/**
 * @typedef {object} ListItem
 * @property {string} id
 * @property {string} text
 */

/**
 * @typedef {object} OneList
 * @property {string} name
 * @property {ListItem[]} items
 */

/**
 * @typedef {object} ListsReply
 * @property {OneList[]} lists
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
 * @returns {value is string}
 */
export function isListName(value) {
  return typeof value === "string" && value.length <= 24 && /^[a-z0-9]+(?: [a-z0-9]+){0,2}$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is ListItem}
 */
export function isListItem(value) {
  return isObject(value) && typeof value.id === "string" && /^[0-9a-f]{8}$/.test(value.id) && typeof value.text === "string" && value.text.trim() !== "" && [...value.text].length <= listTextMost;
}

/**
 * @param {unknown} reply
 * @returns {reply is ListsReply}
 */
export function isListsReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.lists) || reply.lists.length > listsMost) return false;
  if (reply.guest !== undefined && reply.guest !== true) return false;
  /** @type {string[]} */
  const names = [];
  for (const one of reply.lists) {
    if (!isObject(one) || !isListName(one.name) || names.includes(one.name)) return false;
    if (!Array.isArray(one.items) || one.items.length > listItemsMost || !one.items.every(isListItem)) return false;
    names.push(one.name);
  }
  return true;
}

/**
 * @param {string} name
 * @returns {string}
 */
export function listTitle(name) {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} list`;
}

/**
 * @param {string} typed
 * @returns {{ text: string } | string}
 */
export function listAsk(typed) {
  const tidy = typed.replace(/\s+/g, " ").trim();
  if (tidy === "") return "Type what to add.";
  if ([...tidy].length > listTextMost) return `Keep it to ${listTextMost} characters.`;
  return { text: tidy };
}

/**
 * @param {number} count
 * @returns {string}
 */
export function countWords(count) {
  return count === 0 ? "Nothing on it" : count === 1 ? "1 thing" : `${count} things`;
}

/**
 * @param {number} count
 * @param {boolean} open
 * @returns {{ rows: number, more: string | null }}
 */
export function rowsShown(count, open) {
  if (count <= listRowsShown) return { rows: count, more: null };
  return open ? { rows: count, more: "Show fewer" } : { rows: listRowsShown, more: `Show all ${count}` };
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
 * @param {string} name
 * @returns {string}
 */
function pathOf(name) {
  return `/api/lists/${encodeURIComponent(name)}`;
}

/**
 * @param {ListsReply} reply
 */
function showLists(reply) {
  latest = reply;
  const guest = reply.guest === true;
  part("lists-guest").hidden = !guest;
  part("lists-form").hidden = guest;
  const blocks = reply.lists.map((list) => {
    const block = document.createElement("div");
    block.className = "lists-block";
    const head = document.createElement("div");
    head.className = "lists-head";
    const title = document.createElement("h3");
    title.className = "lists-title";
    title.textContent = listTitle(list.name);
    const count = document.createElement("span");
    count.className = "lists-count";
    count.textContent = countWords(list.items.length);
    head.append(title, count);
    const rows = document.createElement("ul");
    rows.className = "lists-rows";
    const fit = rowsShown(list.items.length, opened.has(list.name));
    for (const item of list.items.slice(0, fit.rows)) {
      const row = document.createElement("li");
      row.className = "lists-row";
      const tick = document.createElement("button");
      tick.type = "button";
      tick.className = "lists-tick";
      tick.textContent = "✓";
      tick.setAttribute("aria-label", `Tick off ${item.text}`);
      tick.addEventListener("click", () => void tickOff(list.name, item, tick));
      const words = document.createElement("span");
      words.className = "lists-words";
      words.textContent = item.text;
      row.append(tick, words);
      rows.append(row);
    }
    block.append(head, rows);
    if (fit.more !== null) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "lists-clear";
      more.textContent = fit.more;
      more.addEventListener("click", () => {
        if (!opened.delete(list.name)) opened.add(list.name);
        if (latest !== null) showLists(latest);
      });
      block.append(more);
    }
    if (list.items.length > 0) {
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "lists-clear";
      clear.textContent = `Clear the ${list.name} list`;
      clear.addEventListener("click", () => void clearList(list));
      block.append(clear);
    }
    return block;
  });
  part("lists-all").replaceChildren(...blocks);
  const which = /** @type {HTMLSelectElement} */ (part("lists-which"));
  const chosen = which.value;
  const names = reply.lists.map((list) => list.name);
  which.replaceChildren(
    ...names.map((name) => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = listTitle(name);
      return option;
    }),
  );
  if (names.includes(chosen)) which.value = chosen;
  const several = names.length > 1;
  which.hidden = !several;
  part("lists-which-label").hidden = !several;
}

export async function loadLists() {
  const status = part("lists-status");
  try {
    const response = await fetch("/api/lists");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the lists: ${errorText(reply, response.status)}.`);
      return;
    }
    if (!isListsReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return;
    }
    clearLoad(status);
    showLists(reply);
  } catch {
    sayLoad(status, "Couldn't reach the API.");
  }
}

/**
 * @param {string} name
 * @param {ListItem} item
 * @param {HTMLButtonElement} button
 */
async function tickOff(name, item, button) {
  const status = part("lists-status");
  button.disabled = true;
  try {
    const response = await fetch(`${pathOf(name)}/items/${item.id}`, { method: "DELETE" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? "Ticked off." : `Couldn't tick it off: ${errorText(reply, response.status)}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  await loadLists();
}

/**
 * @param {OneList} list
 */
async function clearList(list) {
  if (!window.confirm(`Clear the ${list.name} list? ${countWords(list.items.length)} will go.`)) return;
  const status = part("lists-status");
  try {
    const response = await fetch(pathOf(list.name), { method: "DELETE" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? "Cleared." : `Couldn't clear it: ${errorText(reply, response.status)}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  await loadLists();
}

/**
 * @param {SubmitEvent} event
 */
async function addToList(event) {
  event.preventDefault();
  const status = part("lists-status");
  const box = /** @type {HTMLInputElement} */ (part("lists-text"));
  const which = /** @type {HTMLSelectElement} */ (part("lists-which"));
  const asked = listAsk(box.value);
  if (typeof asked === "string") {
    status.textContent = asked;
    return;
  }
  const name = isListName(which.value) ? which.value : listDefault;
  const button = /** @type {HTMLButtonElement} */ (part("lists-add"));
  button.disabled = true;
  try {
    const response = await fetch(`${pathOf(name)}/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(asked) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `Couldn't add it: ${errorText(reply, response.status)}.`;
      return;
    }
    status.textContent = response.status === 201 ? "Added." : "That was already on it.";
    box.value = "";
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
  }
  await loadLists();
}

let wired = false;

/**
 * @param {boolean} on
 * @param {boolean} reminders
 */
export function showListsSection(on, reminders) {
  part("lists-section").hidden = !on;
  part("reminders-list").hidden = on && !reminders;
  part("reminders-heading").textContent = on && !reminders ? "Lists" : on ? "Reminders and lists" : "Reminders";
  if (!on || wired) return;
  wired = true;
  part("lists-form").addEventListener("submit", (event) => void addToList(/** @type {SubmitEvent} */ (event)));
}
