// @ts-check
import { londonClock, londonDay, londonMinutes } from "./london.js";
import { dayName, eventKinds } from "./wall-calendar.js";

export const cardDaysMost = 7;
export const cardEventsMost = 30;
const hidden = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]/u;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @typedef {{ account: "a" | "b", title: string | null, start: string, end: string, allDay: boolean, kind: string, tentative: boolean, location: string | null }} CalendarItem
 * @typedef {{ date: string, events: CalendarItem[], more: number }} CalendarDay
 * @typedef {{ id: "a" | "b", label: string | null, state: string, why: string | null, more: boolean }} CalendarAccount
 * @typedef {{ source: { state: string, why: string | null }, at: string | null, today: string, accounts: CalendarAccount[], days: CalendarDay[] }} CalendarReply
 * @typedef {{ when: string, title: string, where: string, account: string, tentative: boolean, past: boolean }} CardEvent
 * @typedef {{ name: string, sub: string, events: CardEvent[], more: string }} CardDay
 * @typedef {{ days: CardDay[], problems: string[], empty: string, none: string }} CardView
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
  const startDay = londonDay(Date.parse(event.start));
  const endDay = londonDay(Date.parse(event.end));
  const from = startDay < date ? null : londonClock(Date.parse(event.start));
  const until = endDay > date ? null : londonClock(Date.parse(event.end));
  if (from === null && until === null) return "All day";
  if (from === null) return `Until ${until}`;
  if (until === null) return `From ${from}`;
  return from === until ? from : `${from} \u2013 ${until}`;
}

/**
 * @param {string} why
 * @returns {string}
 */
export function problemWords(why) {
  const plain = why.replace(/: open google\.html on the hub$/, "");
  return `${plain.charAt(0).toUpperCase()}${plain.slice(1)}`;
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
  const failed = reply.source.state === "failed";
  const missing = reply.accounts.some((one) => one.state !== "ok");
  const problems = [...new Set([
    ...(failed && reply.source.why !== null ? [reply.source.why] : []),
    ...reply.accounts.filter((one) => one.state !== "ok" && one.why !== null && !failed).map((one) => /** @type {string} */ (one.why)),
  ].map(problemWords))];
  const none = missing ? "Nothing planned in the calendar that could be read." : "Nothing planned.";
  const nothing = shown.every((day) => day.events.length === 0);
  return { days: nothing ? [] : shown.filter((day) => day.events.length > 0 || (day.name === "Today" && !failed)), problems, empty: nothing && !failed ? none : "", none };
}

const tileLetters = 25;
const lineFrom = 7 * 60;
const lineLong = 15 * 60;

/**
 * @param {CalendarReply} reply
 * @param {number} now
 * @returns {import("./home-tiles.js").Part[]}
 */
export function calendarTile(reply, now) {
  const today = reply.days.find((day) => day.date === reply.today);
  const events = today?.events ?? [];
  const count = events.length + (today?.more ?? 0);
  const left = events.filter((event) => !event.allDay && Date.parse(event.end) > now);
  const ahead = reply.days.filter((day) => day.date > reply.today && day.events.length > 0)[0];
  const next = left.find((event) => Date.parse(event.start) > now) ?? left[0] ?? events.find((event) => event.allDay) ?? ahead?.events[0];
  const problem = calendarCard(reply, now).problems[0];
  /** @type {import("./home-tiles.js").Part[]} */
  const trouble = problem === undefined ? [] : [{ is: "look", text: problem }];
  if (next === undefined) return trouble.length > 0 ? trouble : [{ is: "line", text: "Nothing planned." }];
  const named = next.title ?? (next.kind === "event" ? "(No title)" : next.kind.replace(/-/g, " "));
  const going = Date.parse(next.start) <= now;
  const later = ahead !== undefined && ahead.events[0] === next;
  const when = next.allDay ? "" : going ? ` until ${londonClock(Date.parse(next.end))}` : ` ${londonClock(Date.parse(next.start))}`;
  const first = when !== "" && [...named].length + when.length > tileLetters;
  const spans = events.filter((event) => !event.allDay).map((event) => {
    const from = (/** @type {string} */ at, /** @type {number} */ other) => (londonDay(Date.parse(at)) === reply.today ? (londonMinutes(Date.parse(at)) - lineFrom) / lineLong : other);
    return { from: from(event.start, 0), to: from(event.end, 1), ink: /** @type {"accent" | "blue"} */ (event.account === "a" ? "accent" : "blue") };
  });
  return [
    { is: "title", text: !first ? `${named}${when}` : going ? `Until ${londonClock(Date.parse(next.end))}: ${named}` : `${when.trim()} ${named}` },
    ...(spans.length === 0 ? [] : [/** @type {import("./home-tiles.js").Part} */ ({ is: "picture", picture: { draw: "day", spans, now: (londonMinutes(now) - lineFrom) / lineLong } })]),
    { is: "line", text: later ? `${dayName(ahead.date, reply.today).name}${count === 0 ? ", nothing today" : ""}` : `${count} today` },
    ...trouble,
  ];
}
