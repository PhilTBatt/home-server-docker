// @ts-check
import { clearLoad, sayLoad, sayWrong } from "./load-line.js";

/**
 * @typedef {object} CantDoLine
 * @property {string} asked
 * @property {"cant" | "misheard" | "failed"} kind
 * @property {number} times
 * @property {string} last
 * @property {string | null} said
 * @property {string | null} built
 */

/**
 * @typedef {object} CantDoList
 * @property {string | null} sentAt
 * @property {number} keptDays
 * @property {number} most
 * @property {CantDoLine[]} lines
 * @property {boolean} [guest]
 * @property {boolean} [locked]
 * @property {boolean} [forgetting]
 */

const kinds = ["cant", "misheard", "failed"];
const dayPattern = /^\d{4}-\d\d-\d\d$/;
const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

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
  return typeof value === "string" && value !== "" && [...value].length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is CantDoLine}
 */
function isLine(value) {
  return isObject(value) && isText(value.asked, 300) && kinds.includes(/** @type {string} */ (value.kind)) && typeof value.times === "number" && Number.isSafeInteger(value.times) && value.times >= 1 && typeof value.last === "string" && Number.isFinite(Date.parse(value.last)) && (value.said === null || isText(value.said, 300)) && (value.built === null || (typeof value.built === "string" && dayPattern.test(value.built)));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFlag(value) {
  return value === undefined || typeof value === "boolean";
}

/**
 * @param {unknown} reply
 * @returns {reply is CantDoList}
 */
export function isCantDoList(reply) {
  return isObject(reply) && (reply.sentAt === null || (typeof reply.sentAt === "string" && Number.isFinite(Date.parse(reply.sentAt)))) && typeof reply.keptDays === "number" && typeof reply.most === "number" && Array.isArray(reply.lines) && reply.lines.length <= 50 && reply.lines.every(isLine) && isFlag(reply.guest) && isFlag(reply.locked) && isFlag(reply.forgetting);
}

/**
 * @param {string} at
 * @returns {string}
 */
export function dayWords(at) {
  return dayFormat.format(new Date(dayPattern.test(at) ? `${at}T12:00:00Z` : at));
}

/**
 * @param {number} times
 * @returns {string}
 */
function timesWords(times) {
  return times === 1 ? "Once" : times === 2 ? "Twice" : `${times} times`;
}

/**
 * @param {CantDoLine} line
 * @returns {{ what: string, note: string, button: string | null }}
 */
export function cantDoLine(line) {
  const what = line.asked.charAt(0).toUpperCase() + line.asked.slice(1);
  const how = line.said !== null ? `He said: ${line.said}` : line.kind === "misheard" ? "He misheard it." : line.kind === "failed" ? "It failed." : "He couldn't.";
  const built = line.built === null ? "" : ` On the build list since ${dayWords(line.built)}.`;
  return { what, note: `${timesWords(line.times)}, last ${dayWords(line.last)}. ${how}${built}`, button: line.built === null ? "Build this" : null };
}

/**
 * @param {CantDoList} list
 * @returns {string}
 */
export function cantDoWords(list) {
  if (list.guest === true) return "Hidden while the hub's in guest mode.";
  if (list.locked === true) return "Hidden while the hub's locked down.";
  if (list.forgetting === true) return "Forgotten here. Jarvis forgets his own list at his next report.";
  if (list.sentAt === null) return "Jarvis hasn't sent his list yet. He does when he starts and whenever it changes, so start him if this stays.";
  return list.lines.length === 0 ? `Nothing Jarvis couldn't do in the last ${list.keptDays} days.` : "";
}

/**
 * @param {CantDoList} list
 * @returns {string}
 */
export function cantDoSub(list) {
  if (list.guest === true) return "Hidden in guest mode";
  if (list.locked === true) return "Hidden while locked down";
  if (list.forgetting === true) return "Forgotten here";
  if (list.sentAt === null) return "Jarvis hasn't sent his list yet";
  const count = list.lines.length;
  return count === 0 ? `Nothing in the last ${list.keptDays} days` : `${count} ${count === 1 ? "thing" : "things"} in the last ${list.keptDays} days`;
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

/** @type {Set<string>} */
const going = new Set();
/** @type {string | null} */
let asking = null;
/** @type {CantDoList | null} */
let last = null;
let askedAt = 0;

export const quickTapMs = 500;

export const buildAsks = "Put this on the build list? A chat with Claude picks it up later. Nothing gets built or changed now.";

/**
 * @param {string | null} asked
 * @param {string} focus
 */
function ask(asked, focus) {
  asking = asked;
  askedAt = Date.now();
  part("cantdo-status").textContent = "";
  if (last !== null) showList(last);
  /** @type {HTMLElement | undefined} */ ([...part("cantdo-list").querySelectorAll("button")].find((one) => one.dataset.asked === focus))?.focus();
}

/**
 * @param {CantDoLine} line
 */
async function build(line) {
  if (Date.now() - askedAt < quickTapMs) return;
  const status = part("cantdo-status");
  going.add(line.asked);
  status.textContent = "";
  asking = null;
  if (last !== null) showList(last);
  try {
    const response = await fetch("/api/cant-do/build", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ asked: line.asked }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    const words = isObject(reply) && typeof reply.words === "string" ? reply.words : line.asked;
    if (response.status === 201) status.textContent = `On the build list: ${words}.`;
    else if (response.status === 200) status.textContent = "That's on the build list already.";
    else sayWrong(status, `Couldn't put it on the build list: ${errorText(reply, response.status)}.`);
  } catch {
    sayWrong(status, "Couldn't reach the API.");
  } finally {
    going.delete(line.asked);
    if (last !== null) showList(last);
  }
  await loadCantDo();
}

/**
 * @param {CantDoList} list
 */
function showList(list) {
  last = list;
  const rows = list.lines.map((line) => {
    const shown = cantDoLine(line);
    const row = document.createElement("li");
    row.className = "row";
    const words = document.createElement("span");
    words.className = "row-words";
    const what = document.createElement("span");
    what.className = "door-name";
    what.textContent = shown.what;
    const note = document.createElement("span");
    note.className = "row-sub";
    note.textContent = shown.note;
    words.append(what, note);
    row.append(words);
    if (shown.button === null) return row;
    /**
     * @param {string} name
     * @param {string} label
     * @param {() => void} press
     */
    const button = (name, label, press) => {
      const one = document.createElement("button");
      one.type = "button";
      one.className = "plain";
      one.textContent = name;
      one.setAttribute("aria-label", label);
      one.disabled = going.has(line.asked);
      one.dataset.asked = line.asked;
      one.addEventListener("click", press);
      return one;
    };
    if (asking !== line.asked) {
      row.append(button(shown.button, `${shown.button}: ${shown.what}`, () => ask(line.asked, line.asked)));
      return row;
    }
    row.classList.add("cantdo-asking");
    const box = document.createElement("div");
    box.className = "cantdo-ask";
    const question = document.createElement("p");
    question.className = "small";
    question.textContent = buildAsks;
    box.append(question, button("Cancel", `Cancel: ${shown.what}`, () => ask(null, line.asked)), button("Add to list", `Add to list: ${shown.what}`, () => void build(line)));
    row.append(box);
    return row;
  });
  part("cantdo-list").replaceChildren(...rows);
  part("cantdo-sub").textContent = cantDoSub(list);
  const empty = part("cantdo-empty");
  empty.textContent = cantDoWords(list);
  empty.hidden = empty.textContent === "";
}

/**
 * @param {boolean} on
 */
export function showCantDo(on) {
  part("cantdo-card").hidden = !on;
}

/**
 * @returns {Promise<boolean>}
 */
export async function loadCantDo() {
  const status = part("cantdo-status");
  try {
    const response = await fetch("/api/cant-do");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load what Jarvis couldn't do: ${errorText(reply, response.status)}.`);
      return false;
    }
    if (!isCantDoList(reply)) {
      sayLoad(status, "Couldn't load what Jarvis couldn't do: the API's reply wasn't what this page expected.");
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
