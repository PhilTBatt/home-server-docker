// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

/**
 * @typedef {{ date: string, weekday: string, inDays: number, bins: string[] }} BinDay
 * @typedef {{ at: string, updated: string, stale: boolean, next: BinDay[], tomorrow: string[] | null, note: string | null, credit: string, tried: string | null, failed: string | null }} BinsView
 * @typedef {{ at: string, guest: true, next: [], tomorrow: null, note: null, credit: string }} BinsGuest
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
 * @returns {value is BinDay}
 */
function isBinDay(value) {
  return isObject(value) && typeof value.date === "string" && /^\d{4}-\d\d-\d\d$/.test(value.date) && typeof value.weekday === "string" && typeof value.inDays === "number" && Array.isArray(value.bins) && value.bins.every((one) => typeof one === "string");
}

/**
 * @param {unknown} value
 * @returns {value is BinsView | BinsGuest}
 */
export function isBinsView(value) {
  if (!isObject(value) || typeof value.credit !== "string" || !Array.isArray(value.next) || !value.next.every(isBinDay)) return false;
  if (value.guest === true) return true;
  return typeof value.updated === "string" && typeof value.stale === "boolean" && (value.tomorrow === null || (Array.isArray(value.tomorrow) && value.tomorrow.every((one) => typeof one === "string"))) && (value.note === null || typeof value.note === "string") && (value.failed === null || typeof value.failed === "string");
}

/**
 * @param {string[]} bins
 * @returns {string}
 */
function binsText(bins) {
  const names = bins.map((name) => name.charAt(0).toUpperCase() + name.slice(1));
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * @param {BinDay} day
 * @returns {string}
 */
export function whenText(day) {
  const [, month, date] = day.date.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const when = `${day.weekday} ${date} ${months[month - 1] ?? ""}`.trim();
  return day.inDays === 0 ? `Today (${when})` : day.inDays === 1 ? `Tomorrow (${when})` : when;
}

/**
 * @param {BinsView | BinsGuest} view
 * @returns {{ tonight: string, days: string[], note: string, status: string, credit: string }}
 */
export function binsCardLines(view) {
  if ("guest" in view) return { tonight: "", days: [], note: "", status: "Hidden in guest mode.", credit: view.credit };
  const read = new Date(view.updated);
  const readText = Number.isNaN(read.getTime()) ? "" : read.toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
  const status = [view.stale ? `The council's files were last read on ${readText}, over two weeks ago.` : `From the council's files, read on ${readText}.`, view.failed === null ? "" : `The last download failed: ${view.failed}.`].filter((part) => part !== "").join(" ");
  return {
    tonight: view.tomorrow === null ? "" : `Tonight: ${binsText(view.tomorrow)} out for tomorrow.`,
    days: view.next.map((day) => `${whenText(day)} · ${binsText(day.bins)}`),
    note: view.note ?? "",
    status,
    credit: view.credit,
  };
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
 * @param {BinsView | BinsGuest} view
 */
function showView(view) {
  const lines = binsCardLines(view);
  part("bins-tonight").textContent = lines.tonight;
  part("bins-tonight").hidden = lines.tonight === "";
  part("bins-list").replaceChildren(
    ...(lines.days.length === 0 && !("guest" in view) ? ["No collections in the council's file yet."] : lines.days).map((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }),
  );
  part("bins-note").textContent = lines.note;
  part("bins-note").hidden = lines.note === "";
  part("bins-status").textContent = lines.status;
  part("bins-credit").textContent = lines.credit;
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

export async function loadBins() {
  const status = part("bins-status");
  try {
    const response = await fetch("/api/bins", { cache: "no-store" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the bin days: ${errorText(reply, response.status)}.`);
      return;
    }
    if (!isBinsView(reply)) {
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
 * @param {boolean} on
 */
export function showBins(on) {
  part("bins-card").hidden = !on;
}
