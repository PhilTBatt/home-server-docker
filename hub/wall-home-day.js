// @ts-check

import { calendarSlotView, isCalendarSlot } from "./wall-calendar.js";

export const homeRemindersMost = 4;
export const mostWeatherChars = 120;
export const mostReminderChars = 28;

/**
 * @typedef {{ text: string, at: string }} HomeReminder
 * @typedef {{ weather: string | null, reminders: HomeReminder[], calendar?: import("./wall-calendar.js").CalendarSlot }} HomeDay
 * @typedef {{ weather: string, reminders: HomeReminder[], quiet: string, calendar: import("./wall-calendar.js").SlotView | null }} HomeDayView
 */

/**
 * @param {unknown} value
 * @returns {value is HomeReminder}
 */
function isReminder(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const fields = /** @type {Record<string, unknown>} */ (value);
  return typeof fields.text === "string" && fields.text.length <= mostReminderChars && typeof fields.at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(fields.at);
}

/**
 * @param {unknown} value
 * @returns {value is HomeDay}
 */
export function isHomeDay(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const fields = /** @type {Record<string, unknown>} */ (value);
  const weatherOk = fields.weather === null || (typeof fields.weather === "string" && fields.weather.length <= mostWeatherChars);
  return weatherOk && Array.isArray(fields.reminders) && fields.reminders.length <= homeRemindersMost && fields.reminders.every(isReminder) && (fields.calendar === undefined || isCalendarSlot(fields.calendar));
}

/**
 * @param {unknown} value
 * @returns {HomeDayView | null}
 */
export function homeDayView(value) {
  if (!isHomeDay(value)) return null;
  return { weather: value.weather ?? "No forecast just now", reminders: value.reminders, quiet: value.reminders.length === 0 ? "Nothing to remember today" : "", calendar: value.calendar === undefined ? null : calendarSlotView(value.calendar) };
}
