// @ts-check
import { saveWaitMs } from "./half-typed.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { createSeeAll } from "./see-all.js";

export const printTextMost = 80;
export const printNoteMost = 200;
export const printTitleMost = 80;
export const printItemsMost = 100;
export const printEmptyWords = "Nothing to print yet";

/**
 * @typedef {object} PrintModel
 * @property {string} id
 * @property {string} title
 */

/**
 * @typedef {object} PrintItem
 * @property {string} id
 * @property {string} text
 * @property {string | null} note
 * @property {string | null} done
 * @property {PrintModel | null} model
 */

/**
 * @typedef {object} PrintListReply
 * @property {PrintItem[]} items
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
 * @param {number} most
 * @returns {value is string}
 */
function isWords(value, most) {
  return typeof value === "string" && value.trim() !== "" && [...value].length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is PrintItem}
 */
export function isPrintItem(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id) || !isWords(value.text, printTextMost)) return false;
  if (value.note !== null && !isWords(value.note, printNoteMost)) return false;
  if (value.done !== null && (typeof value.done !== "string" || !Number.isFinite(Date.parse(value.done)))) return false;
  const model = value.model;
  return model === null || (isObject(model) && typeof model.id === "string" && /^[a-z0-9-]{1,40}$/.test(model.id) && isWords(model.title, printTitleMost));
}

/**
 * @param {unknown} reply
 * @returns {reply is PrintListReply}
 */
export function isPrintListReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.items) || reply.items.length > printItemsMost) return false;
  if (reply.guest !== undefined && reply.guest !== true) return false;
  return reply.items.every(isPrintItem) && new Set(reply.items.map((one) => one.id)).size === reply.items.length;
}

/**
 * @param {string} typed
 * @returns {{ text: string } | string}
 */
export function printAsk(typed) {
  const tidy = typed.replace(/\s+/g, " ").trim();
  if (tidy === "") return "Type what to print.";
  if ([...tidy].length > printTextMost) return `Keep it to ${printTextMost} characters.`;
  return { text: tidy };
}

/**
 * @param {PrintItem[]} items
 * @returns {string}
 */
export function printCount(items) {
  const left = items.filter((one) => one.done === null).length;
  const made = items.length - left;
  if (items.length === 0) return "";
  const first = left === 0 ? "Nothing left to print" : `${left} to print`;
  return made === 0 ? first : `${first}, ${made} made`;
}

/**
 * @param {PrintItem[]} items
 * @returns {PrintItem[]}
 */
export function printOrder(items) {
  return [...items.filter((one) => one.done === null), ...items.filter((one) => one.done !== null)];
}

const madeDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

/**
 * @param {PrintItem} item
 * @returns {string}
 */
export function printSmall(item) {
  return [item.note, item.model === null ? null : `Model: ${item.model.title}`, item.done === null ? null : `Made ${madeDay.format(new Date(item.done))}`].filter((one) => one !== null).join(" · ");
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

/** @type {PrintListReply | null} */
let lastShown = null;

export function redrawPrintList() {
  if (lastShown !== null) showPrintList(lastShown);
}

export const printFirst = 5;
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;
/** @type {string | null} */
let addedId = null;

/**
 * @param {PrintListReply} reply
 */
function showPrintList(reply) {
  lastShown = reply;
  seeAll ??= createSeeAll(part("printlist-all"), { most: printFirst, all: (total) => `See all ${total}`, redraw: redrawPrintList });
  const guest = reply.guest === true;
  part("printlist-guest").hidden = !guest;
  part("printlist-form").hidden = guest;
  part("printlist-empty").hidden = guest || reply.items.length > 0;
  part("printlist-count").textContent = guest ? "" : printCount(reply.items);
  part("printlist-rows").replaceChildren(
    ...seeAll.shown(printOrder(reply.items), (item) => item.id === addedId).map((item) => {
      const made = item.done !== null;
      const row = document.createElement("li");
      row.className = made ? "lists-row printlist-made" : "lists-row";
      const tick = document.createElement("button");
      tick.type = "button";
      tick.className = "lists-tick";
      tick.textContent = made ? "↺" : "✓";
      tick.setAttribute("aria-label", made ? `Put ${item.text} back to print` : `Tick ${item.text} as made`);
      tick.addEventListener("click", () => void change(tick, `/api/print-list/${item.id}/done`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done: !made }) }, made ? "Back on the list." : "Ticked as made.", "Couldn't change it"));
      const words = document.createElement("span");
      words.className = "lists-words";
      const what = document.createElement("span");
      what.className = "printlist-what";
      what.textContent = item.text;
      words.append(what);
      const small = printSmall(item);
      if (small !== "") {
        const more = document.createElement("span");
        more.className = "printlist-more";
        more.textContent = small;
        words.append(more);
      }
      const lib = item.model === null ? null : linked(item.model.id);
      if (lib !== null && item.model !== null) {
        const open = document.createElement("button");
        open.type = "button";
        open.className = "printlist-model";
        if (lib.picture !== null) {
          const picture = document.createElement("img");
          picture.alt = "";
          picture.loading = "lazy";
          picture.src = `/api/model-library/${lib.id}/picture`;
          open.append(picture);
        }
        const label = document.createElement("span");
        label.textContent = "Open its model";
        open.append(label);
        open.setAttribute("aria-label", `Open the model for ${item.text}`);
        open.addEventListener("click", () => openLinked(lib, open));
        words.append(open);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "lists-tick printlist-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remove ${item.text}`);
      remove.addEventListener("click", () => {
        if (!window.confirm(`Take ${item.text} off the print list? It can't be put back.`)) return;
        void change(remove, `/api/print-list/${item.id}`, { method: "DELETE" }, "Removed.", "Couldn't remove it");
      });
      row.append(tick, words, remove);
      return row;
    }),
  );
}

export async function loadPrintList() {
  const status = part("printlist-status");
  try {
    const response = await fetch("/api/print-list");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 423) {
        showPrintList({ items: [], guest: true });
        lastShown = null;
      }
      sayLoad(status, `Couldn't load the print list: ${errorText(reply, response.status)}.`);
      return false;
    }
    if (!isPrintListReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showPrintList(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {HTMLButtonElement} button
 * @param {string} path
 * @param {RequestInit} ask
 * @param {string} good
 * @param {string} bad
 */
async function change(button, path, ask, good, bad) {
  const status = part("printlist-status");
  button.disabled = true;
  try {
    const response = await fetch(path, { ...ask, signal: within(saveWaitMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? good : `${bad}: ${errorText(reply, response.status)}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  if (!(await loadPrintList())) button.disabled = false;
}

/**
 * @param {SubmitEvent} event
 */
async function addToPrintList(event) {
  event.preventDefault();
  const status = part("printlist-status");
  const box = /** @type {HTMLInputElement} */ (part("printlist-text"));
  const typed = box.value;
  const asked = printAsk(typed);
  if (typeof asked === "string") {
    status.textContent = asked;
    return;
  }
  const button = /** @type {HTMLButtonElement} */ (part("printlist-add"));
  button.disabled = true;
  try {
    const response = await fetch("/api/print-list", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(asked), signal: within(saveWaitMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `Couldn't add it: ${errorText(reply, response.status)}.`;
      return;
    }
    if (isObject(reply) && isObject(reply.item) && typeof reply.item.id === "string") addedId = reply.item.id;
    status.textContent = response.status === 201 ? "Added." : "That was already on it.";
    if (box.value === typed) box.value = "";
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
  }
  await loadPrintList();
}

/** @type {(link: string) => { id: string, picture: string | null } | null} */
let linked = () => null;
/** @type {(model: { id: string }, from: HTMLElement) => void} */
let openLinked = () => {};
let wired = false;

/**
 * @param {(link: string) => { id: string, picture: string | null } | null} [find]
 * @param {(model: { id: string }, from: HTMLElement) => void} [open]
 */
export function showPrintListCard(find, open) {
  if (find !== undefined) linked = find;
  if (open !== undefined) openLinked = open;
  part("printlist-card").hidden = false;
  if (wired) return;
  wired = true;
  part("printlist-form").addEventListener("submit", (event) => void addToPrintList(/** @type {SubmitEvent} */ (event)));
}
