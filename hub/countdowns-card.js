// @ts-check
import { clearLoad, sayLoad, sayWrong } from "./load-line.js";
import { tileRead } from "./tile-reads.js";

export const countdownNameMost = 40;

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 * @typedef {object} CountdownItem
 * @property {string} id
 * @property {string} name
 * @property {string} date
 * @property {number} days
 * @property {string} [createdAt]
 */

/**
 * @typedef {object} CountdownList
 * @property {string} today
 * @property {number} most
 * @property {CountdownItem[]} countdowns
 * @property {true} [damaged]
 */

export const damagedWords = "The file your countdowns are in is damaged, so none show and none can be set. It's been left as it is until api/data/countdowns.json is put right or back from a backup.";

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
function isDate(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}

/**
 * @param {unknown} value
 * @returns {value is CountdownItem}
 */
export function isCountdownItem(value) {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    /^[0-9a-f]{8}$/.test(value.id) &&
    typeof value.name === "string" &&
    value.name !== "" &&
    [...value.name].length <= countdownNameMost &&
    isDate(value.date) &&
    typeof value.days === "number" &&
    Number.isInteger(value.days) &&
    value.days >= 0
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is CountdownList}
 */
export function isCountdownList(reply) {
  return isObject(reply) && isDate(reply.today) && typeof reply.most === "number" && Array.isArray(reply.countdowns) && reply.countdowns.every(isCountdownItem) && (reply.damaged === undefined || reply.damaged === true);
}

/**
 * @param {string} date
 * @returns {string}
 */
export function dateWords(date) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00Z`));
}

/**
 * @param {number} days
 * @returns {string}
 */
export function leftWords(days) {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `${days} days`;
}

/**
 * @param {CountdownItem} item
 * @returns {{ name: string, left: string, when: string }}
 */
export function countdownLine(item) {
  return { name: item.name, left: leftWords(item.days), when: dateWords(item.date) };
}

/**
 * @param {string} name
 * @param {string} date
 * @returns {{ name: string, date: string } | string}
 */
export function countdownAsk(name, date) {
  const tidy = name.replace(/\s+/g, " ").trim();
  if (tidy === "") return "Give it a name.";
  if ([...tidy].length > countdownNameMost) return `Keep the name to ${countdownNameMost} characters.`;
  if (!isDate(date)) return "Pick a date.";
  return { name: tidy, date };
}

/**
 * @param {CountdownList} list
 * @returns {import("./home-tiles.js").Part[]}
 */
export function countdownsTile(list) {
  const next = [...list.countdowns].sort((a, b) => a.days - b.days)[0];
  if (next === undefined) return [list.damaged === true ? { is: "look", text: "Your countdowns can't be read." } : { is: "quiet", text: "Nothing counting down.", chip: "No countdowns" }];
  const from = Date.parse((next.createdAt ?? "").slice(0, 10));
  const whole = Date.parse(next.date) - from;
  return [
    next.days <= 1 ? { is: "title", text: next.days === 0 ? "Today" : "Tomorrow" } : { is: "big", text: String(next.days), unit: "days" },
    { is: "line", text: next.days <= 1 ? next.name : `to ${next.name}` },
    ...(Number.isFinite(whole) && whole > 0 ? [/** @type {import("./home-tiles.js").Part} */ ({ is: "picture", picture: { draw: "bar", share: (Date.parse(list.today) - from) / whole } })] : []),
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

/**
 * @param {CountdownList} list
 */
function showList(list) {
  const items = list.countdowns.map((item) => {
    const line = countdownLine(item);
    const row = document.createElement("li");
    row.className = "row";
    const words = document.createElement("span");
    words.className = "row-words";
    const name = document.createElement("span");
    name.className = "door-name";
    name.textContent = line.name;
    const when = document.createElement("span");
    when.className = "row-sub";
    when.textContent = line.when;
    words.append(name, when);
    const left = document.createElement("span");
    left.className = item.days <= 1 ? "countdown-left soon" : "countdown-left";
    left.textContent = line.left;
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.setAttribute("aria-label", `Cancel the countdown to ${line.name}`);
    cancel.addEventListener("click", () => void cancelCountdown(item));
    row.append(words, left, cancel);
    return row;
  });
  part("countdowns-list").replaceChildren(...items);
  part("countdowns-empty").hidden = items.length > 0 || list.damaged === true;
  /** @type {HTMLInputElement} */ (part("countdowns-date")).min = list.today;
}

export async function loadCountdowns() {
  const status = part("countdowns-status");
  try {
    const response = await fetch("/api/countdowns");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the countdowns: ${errorText(reply, response.status)}.`);
      return false;
    }
    if (!isCountdownList(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    if (reply.damaged === true) sayLoad(status, damagedWords);
    else clearLoad(status);
    showList(reply);
    tileRead("countdowns-card", reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {CountdownItem} item
 */
async function cancelCountdown(item) {
  if (!window.confirm(`Cancel the countdown to ${item.name}?`)) return;
  const status = part("countdowns-status");
  try {
    const response = await fetch(`/api/countdowns/${item.id}`, { method: "DELETE" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.ok) status.textContent = "Cancelled.";
    else sayWrong(status, `Couldn't cancel it: ${errorText(reply, response.status)}.`);
  } catch {
    sayWrong(status, "Couldn't reach the API.");
  }
  await loadCountdowns();
}

/**
 * @param {SubmitEvent} event
 */
async function addCountdown(event) {
  event.preventDefault();
  const status = part("countdowns-form-status");
  const nameBox = /** @type {HTMLInputElement} */ (part("countdowns-name"));
  const dateBox = /** @type {HTMLInputElement} */ (part("countdowns-date"));
  const asked = countdownAsk(nameBox.value, dateBox.value);
  if (typeof asked === "string") {
    status.textContent = asked;
    return;
  }
  const button = /** @type {HTMLButtonElement} */ (part("countdowns-add"));
  button.disabled = true;
  try {
    const response = await fetch("/api/countdowns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(asked) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `Couldn't set it: ${errorText(reply, response.status)}.`;
      return;
    }
    status.textContent = "";
    part("countdowns-status").textContent = response.status === 201 ? "Counting down." : "That one was already set.";
    /** @type {HTMLDialogElement} */ (part("countdowns-sheet")).close();
    nameBox.value = "";
    dateBox.value = "";
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
  }
  await loadCountdowns();
}

let wired = false;

/**
 * @param {boolean} on
 * @param {Sheets} sheets
 */
export function showCountdowns(on, sheets) {
  part("countdowns-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  for (const id of ["countdowns-new", "countdowns-first"]) {
    part(id).addEventListener("click", () => {
      part("countdowns-form-status").textContent = "";
      sheets.open(/** @type {HTMLDialogElement} */ (part("countdowns-sheet")), part(id));
    });
  }
  part("countdowns-form").addEventListener("submit", (event) => void addCountdown(/** @type {SubmitEvent} */ (event)));
}
