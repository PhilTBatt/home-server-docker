// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

/**
 * @typedef {object} DogLast
 * @property {string | null} last
 * @property {"phone" | "voice" | null} by
 * @property {number} today
 */

/**
 * @typedef {object} DogView
 * @property {string} day
 * @property {DogLast} fed
 * @property {DogLast} walked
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
 * @returns {value is DogLast}
 */
function isDogLast(value) {
  return (
    isObject(value) &&
    (value.last === null || (typeof value.last === "string" && Number.isFinite(Date.parse(value.last)))) &&
    (value.by === null || value.by === "phone" || value.by === "voice") &&
    typeof value.today === "number" &&
    Number.isSafeInteger(value.today) &&
    value.today >= 0 &&
    value.today <= 1000
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is DogView}
 */
export function isDogView(reply) {
  return isObject(reply) && typeof reply.day === "string" && /^\d{4}-\d\d-\d\d$/.test(reply.day) && isDogLast(reply.fed) && isDogLast(reply.walked);
}

/**
 * @param {Date} at
 * @returns {{ day: string, time: string, weekday: string }}
 */
function london(at) {
  /** @type {Record<string, string>} */
  const parts = {};
  for (const part of new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at)) parts[part.type] = part.value;
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, weekday: parts.weekday };
}

/**
 * @param {"Fed" | "Walked"} name
 * @param {DogLast} done
 * @param {Date} now
 * @returns {string}
 */
function dogLine(name, done, now) {
  if (done.last === null) return `${name}: not logged this week`;
  const at = london(new Date(done.last));
  if (at.day === london(now).day) return `${name}: ${at.time} today${done.today > 1 ? `, ${done.today} times` : ""}`;
  if (at.day === london(new Date(now.getTime() - 86_400_000)).day) return `${name}: yesterday ${at.time}`;
  return `${name}: ${at.weekday} ${at.time}`;
}

/**
 * @param {DogView} view
 * @param {Date} now
 * @returns {string[]}
 */
export function dogsLines(view, now) {
  return [dogLine("Fed", view.fed, now), dogLine("Walked", view.walked, now)];
}

/**
 * @param {"fed" | "walked"} what
 * @param {number} status
 * @returns {string}
 */
export function loggedText(what, status) {
  if (status === 201) return what === "fed" ? "Noted: the dogs were fed." : "Noted: the dogs were walked.";
  return "Already noted a moment ago.";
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
 * @param {DogView} view
 */
function showView(view) {
  part("dogs-list").replaceChildren(
    ...dogsLines(view, new Date()).map((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      return item;
    }),
  );
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

export async function loadDogs() {
  const status = part("dogs-status");
  try {
    const response = await fetch("/api/dogs");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the dog log: ${errorText(reply, response.status)}.`);
      return;
    }
    if (!isDogView(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return;
    }
    clearLoad(status);
    showView(reply);
  } catch {
    sayLoad(status, "Couldn't reach the API.");
  }
}

/**
 * @param {"fed" | "walked"} what
 */
async function logDogs(what) {
  const buttons = [/** @type {HTMLButtonElement} */ (part("dogs-fed")), /** @type {HTMLButtonElement} */ (part("dogs-walked"))];
  const status = part("dogs-status");
  for (const button of buttons) button.disabled = true;
  try {
    const response = await fetch("/api/dogs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what, by: "phone" }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `Couldn't log it: ${errorText(reply, response.status)}.`;
      return;
    }
    status.textContent = loggedText(what, response.status);
    if (isObject(reply) && isDogView(reply.view)) showView(reply.view);
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showDogs(on) {
  part("dogs-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("dogs-fed").addEventListener("click", () => void logDogs("fed"));
  part("dogs-walked").addEventListener("click", () => void logDogs("walked"));
}
