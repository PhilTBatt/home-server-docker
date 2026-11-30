// @ts-check
import { dayName, eventKinds } from "./wall-calendar.js";

export const cardDaysMost = 7;
export const cardEventsMost = 30;
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const londonDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * @typedef {{ account: "a" | "b", title: string | null, start: string, end: string, allDay: boolean, kind: string, tentative: boolean, location: string | null }} CalendarItem
 * @typedef {{ date: string, events: CalendarItem[], more: number }} CalendarDay
 * @typedef {{ id: "a" | "b", label: string | null, state: string, why: string | null, more: boolean }} CalendarAccount
 * @typedef {{ source: { state: string, why: string | null }, at: string | null, today: string, accounts: CalendarAccount[], days: CalendarDay[] }} CalendarReply
 * @typedef {{ when: string, title: string, where: string, account: string, tentative: boolean, past: boolean }} CardEvent
 * @typedef {{ name: string, sub: string, events: CardEvent[], more: string }} CardDay
 * @typedef {{ days: CardDay[], problems: string[], empty: string }} CardView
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
 * @returns {boolean}
 */
function isTextOrNull(value, most) {
  return value === null || (typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWhen(value) {
  return typeof value === "string" && (dayPattern.test(value) || !Number.isNaN(Date.parse(value)));
}

/**
 * @param {unknown} value
 * @returns {value is CalendarItem}
 */
function isItem(value) {
  return isObject(value) && (value.account === "a" || value.account === "b") && isTextOrNull(value.title, 80) && isWhen(value.start) && isWhen(value.end) && typeof value.allDay === "boolean" && typeof value.kind === "string" && eventKinds.includes(value.kind) && typeof value.tentative === "boolean" && isTextOrNull(value.location, 80);
}

/**
 * @param {unknown} value
 * @returns {value is CalendarReply}
 */
export function isCalendarReply(value) {
  if (!isObject(value) || !isObject(value.source) || typeof value.source.state !== "string" || !isTextOrNull(value.source.why, 200)) return false;
  if (typeof value.today !== "string" || !dayPattern.test(value.today)) return false;
  if (!Array.isArray(value.accounts) || value.accounts.length > 2 || !value.accounts.every((one) => isObject(one) && (one.id === "a" || one.id === "b") && isTextOrNull(one.label, 20) && typeof one.state === "string" && isTextOrNull(one.why, 200))) return false;
  return Array.isArray(value.days) && value.days.length <= cardDaysMost && value.days.every((day) => isObject(day) && typeof day.date === "string" && dayPattern.test(day.date) && typeof day.more === "number" && Array.isArray(day.events) && day.events.length <= cardEventsMost && day.events.every(isItem));
}

/**
 * @param {CalendarItem} event
 * @param {string} date
 * @returns {string}
 */
export function cardWhen(event, date) {
  if (event.allDay) return "All day";
  const startDay = londonDate.format(new Date(event.start));
  const endDay = londonDate.format(new Date(event.end));
  const from = startDay < date ? null : londonClock.format(new Date(event.start));
  const until = endDay > date ? null : londonClock.format(new Date(event.end));
  if (from === null && until === null) return "All day";
  if (from === null) return `Until ${until}`;
  if (until === null) return `From ${from}`;
  return from === until ? from : `${from} \u2013 ${until}`;
}

/**
 * @param {CalendarReply} reply
 * @param {number} now
 * @param {number} [days]
 * @returns {CardView}
 */
export function calendarCard(reply, now, days = 3) {
  const labels = new Map(reply.accounts.map((one) => [one.id, one.label ?? (one.id === "a" ? "First" : "Second")]));
  const two = reply.accounts.length > 1;
  const shown = reply.days.slice(0, days).map((day) => {
    const named = dayName(day.date, reply.today);
    const events = day.events.map((event) => ({
      when: cardWhen(event, day.date),
      title: event.title ?? (event.kind === "event" ? "(No title)" : event.kind.replace(/-/g, " ")),
      where: event.location ?? "",
      account: two ? labels.get(event.account) ?? "" : "",
      tentative: event.tentative,
      past: !event.allDay && Date.parse(event.end) <= now,
    }));
    return { name: named.name, sub: named.sub, events, more: day.more > 0 ? `+ ${day.more} more` : "" };
  });
  const problems = [
    ...(reply.source.state === "failed" && reply.source.why !== null ? [reply.source.why] : []),
    ...reply.accounts.filter((one) => one.state !== "ok" && one.why !== null && reply.source.state !== "failed").map((one) => /** @type {string} */ (one.why)),
  ];
  const empty = reply.source.state === "ok" && shown.every((day) => day.events.length === 0) ? "Nothing planned." : "";
  return { days: shown.filter((day) => day.events.length > 0 || day.name === "Today"), problems, empty };
}
