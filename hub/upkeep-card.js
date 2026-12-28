// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 * @typedef {"fine" | "soon" | "due" | "overdue" | "when needed"} DueState
 * @typedef {{ id: string, title: string, state: DueState, snoozedUntil: string | null, interval: string, guess: boolean, steps: string[], link: string, doneAt: string | null, doneHours: number | null, hoursSince: number | null, daysSince: number | null, hoursLeft: number | null, daysLeft: number | null }} UpkeepTask
 * @typedef {{ guest?: true, damaged?: true, hoursUnread?: true, hours: number, checked: boolean, note: string, tasks: UpkeepTask[] }} UpkeepReply
 * @typedef {{ id: string, title: string, chip: string, tone: "bad" | "warn" | "ok" | "quiet", when: string }} UpkeepRow
 */

export const upkeepEveryMs = 60_000;
export const upkeepMost = 40;
export const upkeepWikiStart = "https://wiki.bambulab.com/";
export const stateWords = /** @type {const} */ ({ fine: "Fine", soon: "Due soon", due: "Due", overdue: "Overdue", "when needed": "When needed" });
export const allFineWords = "Nothing is due";
export const damagedWords = "The hub can't read its note of when each job was done, so these count from when it last started and nothing can be marked. Forget Printer upkeep under What the hub knows about me to start again.";
export const hoursUnreadWords = "Print hours can't be counted: the hub can't read its list of past prints";
const tones = /** @type {const} */ ({ fine: "ok", soon: "warn", due: "bad", overdue: "bad", "when needed": "quiet" });
const hiddenCharacters = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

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
function words(value, most) {
  return typeof value === "string" && value !== "" && value.length <= most && !hiddenCharacters.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function whenOrNone(value) {
  return value === null || (typeof value === "string" && Number.isFinite(Date.parse(value)));
}

/**
 * @param {unknown} value
 * @param {number} least
 * @returns {boolean}
 */
function numberOrNone(value, least) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= least && value <= 1_000_000);
}

/**
 * @param {unknown} value
 * @returns {value is UpkeepTask}
 */
function isTask(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[a-z-]{1,20}$/.test(value.id) || !words(value.title, 60) || typeof value.state !== "string" || !Object.hasOwn(stateWords, value.state)) return false;
  if (!words(value.interval, 240) || typeof value.guess !== "boolean" || !Array.isArray(value.steps) || value.steps.length < 1 || value.steps.length > 8 || !value.steps.every((step) => words(step, 240))) return false;
  if (typeof value.link !== "string" || !value.link.startsWith(upkeepWikiStart) || !/^[\w:/.-]+$/.test(value.link) || value.link.length > 200) return false;
  if (!whenOrNone(value.snoozedUntil) || !whenOrNone(value.doneAt) || !numberOrNone(value.doneHours, 0) || !numberOrNone(value.hoursSince, 0) || !numberOrNone(value.daysSince, 0)) return false;
  return numberOrNone(value.hoursLeft, -1_000_000) && numberOrNone(value.daysLeft, -1_000_000);
}

/**
 * @param {unknown} reply
 * @returns {reply is UpkeepReply}
 */
export function isUpkeepReply(reply) {
  if (!isObject(reply) || [reply.guest, reply.damaged, reply.hoursUnread].some((one) => one !== undefined && one !== true) || typeof reply.hours !== "number" || !Number.isFinite(reply.hours) || reply.hours < 0) return false;
  return typeof reply.checked === "boolean" && words(reply.note, 240) && Array.isArray(reply.tasks) && reply.tasks.length <= upkeepMost && reply.tasks.every(isTask);
}

/**
 * @param {UpkeepTask} task
 * @returns {string}
 */
export function whenWords(task) {
  if (task.state === "when needed") return task.interval;
  /** @type {string[]} */
  const parts = [];
  if (task.hoursLeft !== null) parts.push(task.hoursLeft > 0 ? `in ${Math.ceil(task.hoursLeft)} print hours` : task.hoursLeft === 0 ? "now" : `${Math.ceil(-task.hoursLeft)} print hours ago`);
  if (task.daysLeft !== null) parts.push(task.daysLeft > 1 ? `in ${task.daysLeft} days` : task.daysLeft === 1 ? "tomorrow" : task.daysLeft === 0 ? "today" : task.daysLeft === -1 ? "yesterday" : `${-task.daysLeft} days ago`);
  const due = parts.length === 0 ? "" : `Due ${parts.join(" or ")}`;
  return task.snoozedUntil === null ? due : `Snoozed until ${day.format(new Date(task.snoozedUntil))}`;
}

/**
 * @param {UpkeepTask} task
 * @returns {UpkeepRow}
 */
export function upkeepRow(task) {
  const snoozed = task.snoozedUntil !== null;
  return { id: task.id, title: task.title, chip: snoozed ? "Snoozed" : stateWords[task.state], tone: snoozed ? "quiet" : tones[task.state], when: whenWords(task) };
}

/**
 * @param {UpkeepReply} reply
 * @returns {{ guest: boolean, damaged: string, count: string, hours: string, note: string, rows: UpkeepRow[] }}
 */
export function upkeepView(reply) {
  if (reply.guest === true) return { guest: true, damaged: "", count: "", hours: "", note: "", rows: [] };
  const due = reply.tasks.filter((task) => (task.state === "due" || task.state === "overdue") && task.snoozedUntil === null).length;
  const unsure = reply.damaged === true || reply.hoursUnread === true;
  return { guest: false, damaged: reply.damaged === true ? damagedWords : "", count: due === 0 ? (unsure ? "" : allFineWords) : due === 1 ? "1 job due" : `${due} jobs due`, hours: reply.hoursUnread === true ? hoursUnreadWords : `${reply.hours} print hours so far`, note: reply.checked ? "" : `${reply.note}.`, rows: reply.tasks.map(upkeepRow) };
}

/**
 * @param {UpkeepTask} task
 * @returns {{ title: string, interval: string, last: string, steps: string[], link: string, snooze: boolean }}
 */
export function upkeepSheetView(task) {
  const last = task.doneAt === null ? "Not done since the hub started counting" : `Last done on ${day.format(new Date(task.doneAt))}${task.doneHours === null ? "" : `, at ${task.doneHours} print hours`}`;
  return { title: task.title, interval: `${task.interval}${task.guess ? " (a guess, not Bambu's figure)" : ""}`, last, steps: task.steps, link: task.link, snooze: task.state !== "when needed" && task.state !== "fine" };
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
 * @param {string} tag
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function made(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/** @type {Sheets | null} */
let cardSheets = null;
/** @type {UpkeepReply | null} */
let shown = null;
let openId = "";

/**
 * @param {HTMLElement} from
 * @param {UpkeepTask} task
 */
function openTask(from, task) {
  const view = upkeepSheetView(task);
  openId = task.id;
  part("upkeep-sheet-title").textContent = view.title;
  part("upkeep-sheet-interval").textContent = view.interval;
  part("upkeep-sheet-last").textContent = view.last;
  part("upkeep-sheet-steps").replaceChildren(...view.steps.map((step) => made("li", "", step)));
  const link = /** @type {HTMLAnchorElement} */ (part("upkeep-sheet-link"));
  link.href = view.link;
  part("upkeep-sheet-snooze").hidden = !view.snooze;
  cardSheets?.open(/** @type {HTMLDialogElement} */ (part("upkeep-sheet")), from);
}

/**
 * @param {UpkeepReply} reply
 */
export function showUpkeep(reply) {
  shown = reply;
  if (reply.guest === true) /** @type {HTMLDialogElement} */ (part("upkeep-sheet")).close();
  const view = upkeepView(reply);
  part("upkeep-guest").hidden = !view.guest;
  part("upkeep-count").textContent = view.count;
  for (const [id, text] of /** @type {const} */ ([["upkeep-damaged", view.damaged], ["upkeep-hours", view.hours], ["upkeep-note", view.note]])) {
    part(id).textContent = text;
    part(id).hidden = text === "";
  }
  part("upkeep-rows").replaceChildren(...view.rows.map((row, index) => {
    const item = made("li", "", "");
    const button = /** @type {HTMLButtonElement} */ (made("button", "upkeep-row", ""));
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    const text = made("span", "upkeep-words", "");
    text.append(made("span", "printer-file-title", row.title), made("span", "printer-past-more", row.when));
    button.append(text, made("span", `upkeep-chip upkeep-${row.tone}`, row.chip));
    button.addEventListener("click", () => openTask(button, reply.tasks[index]));
    item.append(button);
    return item;
  }));
}

export async function loadUpkeep() {
  const status = part("upkeep-status");
  try {
    const response = await fetch("/api/printer/upkeep");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 423) showUpkeep({ guest: true, hours: 0, checked: true, note: "", tasks: [] });
      sayLoad(status, `Couldn't load the printer's upkeep: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
      return false;
    }
    if (!isUpkeepReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showUpkeep(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {"done" | "snooze"} what
 * @param {HTMLButtonElement} button
 */
async function mark(what, button) {
  const status = part("upkeep-status");
  const id = openId;
  if (!/^[a-z-]{1,20}$/.test(id) || shown === null) return;
  button.disabled = true;
  try {
    const response = await fetch(`/api/printer/upkeep/${id}/${what}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? (what === "done" ? "Marked as done." : "Snoozed for a week.") : `Couldn't keep that: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
  }
  /** @type {HTMLDialogElement} */ (part("upkeep-sheet")).close();
  await loadUpkeep();
}

let wired = false;

/**
 * @param {boolean} on
 * @param {Sheets} sheets
 */
export function showUpkeepCard(on, sheets) {
  part("upkeep-card").hidden = !on;
  if (wired || !on) return;
  wired = true;
  cardSheets = sheets;
  const done = /** @type {HTMLButtonElement} */ (part("upkeep-sheet-done"));
  const snooze = /** @type {HTMLButtonElement} */ (part("upkeep-sheet-snooze"));
  done.addEventListener("click", () => void mark("done", done));
  snooze.addEventListener("click", () => void mark("snooze", snooze));
}
