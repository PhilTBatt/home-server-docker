// @ts-check

import { londonDayOf, noteFrom } from "./wall-fireflies.js";

export const rememberDays = ["today", "tomorrow", "week"];
export const repeats = ["daily", "weekdays", "weekly"];
export const noteStates = ["ok", "off", "failed"];
export const pageKeys = ["columns", "guest", "kind", "later", "notes"];
export const columnKeys = ["count", "day", "items"];
export const itemKeys = ["at", "next", "repeat", "snoozed", "text", "wentOff"];
export const noteKeys = ["count", "days", "state"];
export const most = { items: 5, count: 50, text: 40, flies: 6, notes: 100_000 };
export const columnNames = { today: "Today", tomorrow: "Tomorrow", week: "This week" };
export const repeatWords = { daily: "every day", weekdays: "weekdays", weekly: "every week" };
export const flyHomes = [
  { x: 48, y: 72 },
  { x: 176, y: 136 },
  { x: 64, y: 200 },
  { x: 200, y: 256 },
  { x: 40, y: 320 },
  { x: 160, y: 380 },
];
export const hints = ["\u201cRemind me to put the bins out at 8\u201d", "\u201cNote this \u2026\u201d", "\u201cMove that one to Saturday\u201d"];
export const rememberNote = "Reminders by day from the hub, the next one due glowing. Notes waiting in the brain\u2019s inbox drift as fireflies until they\u2019re filed; what they say stays in the brain.";
export const guestNote = "Guest mode: reminders show their times, never their words.";
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const weekdayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" });
const longWeekdayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });
const dateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });

/**
 * @param {string} day
 * @returns {string}
 */
export function dayBefore(day) {
  return new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * @typedef {"today" | "tomorrow" | "week"} RememberDay
 * @typedef {{ text: string | null, at: string, repeat: "daily" | "weekdays" | "weekly" | null, snoozed: boolean, wentOff: boolean, next: boolean }} RememberItem
 * @typedef {{ day: RememberDay, count: number, items: RememberItem[] }} RememberColumn
 * @typedef {{ state: "ok" | "off" | "failed", count: number, days: (string | null)[] }} RememberNotes
 * @typedef {{ kind: "remember", guest: boolean, columns: RememberColumn[], later: number, notes: RememberNotes }} RememberPage
 * @typedef {{ what: string, when: string, due: boolean, went: boolean }} CardView
 * @typedef {{ day: RememberDay, name: string, count: string, cards: CardView[], more: string, empty: boolean }} ColumnView
 * @typedef {{ text: string, x: number, y: number, path: "rem-fly1" | "rem-fly2", seconds: number, delay: number }} FlyView
 * @typedef {{ columns: ColumnView[], flies: FlyView[], notesLine: string, notesState: "ok" | "off" | "failed", hints: string[], note: string, guest: boolean }} RememberView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} value
 * @param {string[]} keys
 * @returns {boolean}
 */
function hasKeys(value, keys) {
  const got = Object.keys(value).sort();
  return got.length === keys.length && got.every((key, i) => key === keys[i]);
}

/**
 * @param {unknown} value
 * @param {number} high
 * @returns {value is number}
 */
function isCount(value, high) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= high;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isInstant(value) {
  return typeof value === "string" && value.length <= 40 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @param {boolean} guest
 * @returns {value is RememberItem}
 */
function isItem(value, guest) {
  if (!isObject(value) || !hasKeys(value, itemKeys)) return false;
  const text = value.text;
  const words = text === null ? true : !guest && typeof text === "string" && text.length > 0 && [...text].length <= most.text && text.trim() === text && !hidden.test(text);
  return words && isInstant(value.at) && (value.repeat === null || (typeof value.repeat === "string" && repeats.includes(value.repeat))) && typeof value.snoozed === "boolean" && typeof value.wentOff === "boolean" && typeof value.next === "boolean" && !(value.wentOff && (value.next || value.snoozed));
}

/**
 * @param {unknown} value
 * @param {string} day
 * @param {boolean} guest
 * @returns {value is RememberColumn}
 */
function isColumn(value, day, guest) {
  if (!isObject(value) || !hasKeys(value, columnKeys) || value.day !== day || !Array.isArray(value.items)) return false;
  const items = value.items;
  return items.length <= most.items && isCount(value.count, most.count) && value.count >= items.length && items.every((item) => isItem(item, guest)) && (day === "today" || items.every((item) => !(/** @type {RememberItem} */ (item).wentOff)));
}

/**
 * @param {unknown} value
 * @returns {value is RememberNotes}
 */
function isNotes(value) {
  if (!isObject(value) || !hasKeys(value, noteKeys) || typeof value.state !== "string" || !noteStates.includes(value.state) || !isCount(value.count, most.notes) || !Array.isArray(value.days)) return false;
  const days = value.days;
  if (value.state !== "ok" && (value.count !== 0 || days.length !== 0)) return false;
  return days.length <= most.flies && days.length <= value.count && days.every((day) => day === null || (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(`${day}T12:00:00Z`))));
}

/**
 * @param {unknown} value
 * @returns {value is RememberPage}
 */
export function isRememberPage(value) {
  if (!isObject(value) || !hasKeys(value, pageKeys) || value.kind !== "remember" || typeof value.guest !== "boolean" || !isCount(value.later, most.count) || !isNotes(value.notes) || !Array.isArray(value.columns) || value.columns.length !== rememberDays.length) return false;
  const guest = value.guest;
  const columns = value.columns;
  if (!rememberDays.every((day, i) => isColumn(columns[i], day, guest))) return false;
  return /** @type {RememberColumn[]} */ (columns).flatMap((column) => column.items).filter((item) => item.next).length <= 1;
}

/**
 * @param {string} iso
 * @returns {string}
 */
function clockOf(iso) {
  return clockWords.format(new Date(iso));
}

/**
 * @param {RememberItem} item
 * @param {RememberDay} day
 * @param {number} now
 * @returns {string}
 */
export function whenFor(item, day, now) {
  const at = Date.parse(item.at);
  const today = londonDayOf(new Date(now).toISOString());
  if (item.wentOff) {
    const went = londonDayOf(item.at);
    if (went === today || went > today) return `went off at ${clockOf(item.at)}`;
    if (went === dayBefore(today)) return `went off yesterday at ${clockOf(item.at)}`;
    const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${went}T12:00:00Z`)) / 86_400_000);
    return days < 7 ? `went off ${longWeekdayWords.format(new Date(at))} at ${clockOf(item.at)}` : `went off on ${dateWords.format(new Date(at))} at ${clockOf(item.at)}`;
  }
  const minutes = Math.ceil((at - now) / 60_000);
  const time = day === "week" ? `${weekdayWords.format(new Date(at))} ${clockOf(item.at)}` : day === "today" && minutes <= 0 ? "now" : day === "today" && minutes < 60 ? `in ${minutes} min` : clockOf(item.at);
  const lead = item.snoozed ? (time.startsWith("in ") || time === "now" ? `snoozed, ${time}` : `snoozed to ${time}`) : time;
  return item.repeat === null ? lead : `${lead} \u00b7 ${repeatWords[item.repeat]}`;
}

/**
 * @param {RememberNotes} notes
 * @returns {string}
 */
export function notesLineFor(notes) {
  if (notes.state === "off") return "Notes as fireflies need WALL_NOTES and MEMORY_INBOX on";
  if (notes.state === "failed") return "The brain\u2019s inbox couldn\u2019t be read just now";
  if (notes.count === 0) return "No notes waiting for the brain";
  return `${notes.count.toLocaleString("en-GB")} waiting in the brain\u2019s inbox`;
}

/**
 * @param {RememberPage} page
 * @param {number} now
 * @returns {RememberView}
 */
export function rememberView(page, now) {
  const today = londonDayOf(new Date(now).toISOString());
  const columns = page.columns.map((column) => {
    const cards = column.items.map((item) => ({ what: item.text ?? "A reminder", when: whenFor(item, column.day, now), due: item.next, went: item.wentOff }));
    const hiddenCount = column.count - column.items.length;
    const later = column.day === "week" && page.later > 0 ? `${page.later} more after this week` : "";
    const more = [hiddenCount > 0 ? `and ${hiddenCount} more` : "", later].filter((one) => one !== "").join(" \u00b7 ");
    return { day: column.day, name: columnNames[column.day], count: `${column.count}`, cards, more, empty: column.count === 0 };
  });
  const flies = page.notes.days.map((day, i) => ({ text: noteFrom(day, today), x: flyHomes[i].x, y: flyHomes[i].y, path: /** @type {"rem-fly1" | "rem-fly2"} */ (i % 2 === 0 ? "rem-fly1" : "rem-fly2"), seconds: 8 + (i % 3) * 2, delay: -Math.round(i * 13) / 10 }));
  return {
    columns,
    flies,
    notesLine: notesLineFor(page.notes),
    notesState: page.notes.state,
    hints: page.notes.state === "off" ? hints.filter((hint) => !hint.includes("Note this")) : [...hints],
    note: page.guest ? guestNote : rememberNote,
    guest: page.guest,
  };
}
