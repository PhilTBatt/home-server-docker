// @ts-check
import { hiddenWords } from "./email-view.js";
import { londonMinutes } from "./london.js";

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} event
 * @returns {event is { at: string, title: string }}
 */
function isHubEvent(event) {
  return isObject(event) && typeof event.at === "string" && Number.isFinite(Date.parse(event.at)) && typeof event.title === "string";
}

/**
 * @typedef {{ rows: { time: string, title: string }[], earlier: number, guest?: true }} TodayView
 */

export const todayFirst = 6;

/**
 * @param {unknown} reply
 * @param {(at: string) => string} timeOf
 * @returns {TodayView | null}
 */
export function todayRows(reply, timeOf) {
  if (!isObject(reply) || !Array.isArray(reply.events) || !reply.events.every(isHubEvent) || typeof reply.more !== "number") return null;
  /** @type {{ at: string, title: string }[]} */
  const events = reply.events;
  return { rows: [...events].reverse().map((event) => ({ time: timeOf(event.at), title: event.title })), earlier: reply.more, ...(reply.guest === true ? { guest: true } : {}) };
}

/**
 * @param {TodayView} view
 * @returns {string}
 */
export function todayWords(view) {
  const count = view.rows.length + view.earlier;
  if (count === 0) return view.guest ? hiddenWords.guest : "Nothing yet today.";
  return `${countWords(view)}${view.earlier > 0 ? `, the last ${view.rows.length} here` : ""}.${view.guest ? " The rest is hidden while guests are here." : ""}`;
}

/**
 * @param {TodayView} view
 * @returns {string}
 */
export function countWords(view) {
  const count = view.rows.length + view.earlier;
  return `${count} ${count === 1 ? "thing" : "things"} so far today`;
}

/**
 * @param {TodayView} view
 * @returns {string}
 */
export function latestWords(view) {
  const last = view.rows[0];
  return last === undefined ? "" : `${last.time} ${last.title}`;
}

/** @type {Record<string, import("./tile-pictures.js").Ink>} */
const dayInks = { backup: "mint", monitor: "mint", container: "warm", deal: "warm", trains: "blue", place: "blue", morning: "yellow", reminder: "yellow", mode: "purple", lookup: "purple", note: "purple" };

/**
 * @param {unknown} reply
 * @param {string | null} played
 * @param {number} now
 * @returns {import("./home-tiles.js").Part[]}
 */
export function dayTile(reply, played, now) {
  const view = todayRows(reply, () => "");
  const events = view === null ? [] : /** @type {{ events: { at: string, kind?: unknown }[] }} */ (reply).events;
  const count = events.length + (view?.earlier ?? 0);
  const guest = view?.guest === true;
  const told = count > 0 ? `${count} ${count === 1 ? "thing" : "things"} so far${guest ? ", the rest hidden" : ""}` : guest ? hiddenWords.guest : "Nothing yet today";
  return [
    { is: "picture", picture: { draw: "dots", dots: events.map((event) => ({ at: londonMinutes(Date.parse(event.at)) / 1440, ink: dayInks[typeof event.kind === "string" ? event.kind.split(".")[0] : ""] ?? "accent" })), now: londonMinutes(now) / 1440 } },
    { is: "line", text: played === null ? told : `${told} \u00b7 played ${played} this week` },
  ];
}
