// @ts-check
import { cardWaitMs, keptNote, within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { londonDay } from "./london.js";
import { tileRead } from "./tile-reads.js";
import { binColour } from "./wall-bins.js";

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
 * @param {string} name
 * @returns {string}
 */
function capital(name) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * @param {string[]} names
 * @returns {string}
 */
function joined(names) {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * @param {string[]} bins
 * @returns {string}
 */
function binsText(bins) {
  return joined(bins.map(capital));
}

/**
 * @param {string} date
 * @returns {string}
 */
function weekdayOf(date) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date(`${date}T12:00:00Z`));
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
 * @param {BinsView | BinsGuest} view
 * @param {number} now
 * @returns {BinsView | BinsGuest}
 */
export function binsNow(view, now) {
  if ("guest" in view) return view;
  const today = Date.parse(`${londonDay(now)}T12:00:00Z`);
  const next = view.next.map((day) => ({ ...day, inDays: Math.round((Date.parse(`${day.date}T12:00:00Z`) - today) / 86_400_000) })).filter((day) => day.inDays >= 0);
  return { ...view, next, tomorrow: londonDay(Date.parse(view.at)) === londonDay(now) ? view.tomorrow : (next.find((day) => day.inDays === 1)?.bins ?? null) };
}

/**
 * @param {BinsView | BinsGuest} view
 * @returns {import("./home-tiles.js").Part[]}
 */
export function binsTile(view) {
  if ("guest" in view) return [{ is: "line", text: "Hidden in guest mode." }];
  const next = view.next[0];
  if (next === undefined) return [{ is: "line", text: "No collections in the council's file yet." }];
  const when = next.inDays === 0 ? "today" : next.inDays === 1 ? (view.tomorrow === null ? "tomorrow" : "out tonight") : `in ${next.inDays} days`;
  return [
    { is: "picture", picture: { draw: "bins", colours: next.bins.map(binColour) } },
    { is: "title", text: next.inDays === 0 ? "Today" : next.inDays === 1 ? "Tomorrow" : weekdayOf(next.date) },
    { is: "line", text: `${capital(joined(next.bins.map((name) => name.replace(/ bin$/i, "").toLowerCase())))} \u00b7 ${when}` },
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

/**
 * @param {{ keep: (route: string, reply: unknown) => Promise<boolean>, read: (route: string) => Promise<{ at: string, reply: unknown } | null>, away: boolean } | null} [kept]
 */
export async function loadBins(kept = null) {
  const status = part("bins-status");
  try {
    if (kept?.away === true) throw new Error("the hub can't be reached");
    const response = await fetch("/api/bins", { cache: "no-store", signal: within(cardWaitMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      const why = errorText(reply, response.status);
      sayLoad(status, `${why.startsWith("Couldn't get the bin days") ? why : `Couldn't load the bin days: ${why}`}.`);
      return false;
    }
    if (!isBinsView(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showView(reply);
    tileRead("bins-card", reply);
    void kept?.keep("/api/bins", reply);
  } catch {
    const old = (await kept?.read("/api/bins")) ?? null;
    if (old === null || !isBinsView(old.reply)) {
      sayLoad(status, "Couldn't reach the API.");
      return false;
    }
    const view = binsNow(old.reply, Date.now());
    showView(view);
    sayLoad(status, `${keptNote(old.at, Date.now())} ${binsCardLines(view).status}`);
    tileRead("bins-card", view, old.at);
  }
}

/**
 * @param {boolean} on
 */
export function showBins(on) {
  part("bins-card").hidden = !on;
}
