import { addDays, londonDay } from "../google/calendar.js";
import { clockPattern, londonLocalMs, minutesOfClock } from "../rtt/clock.js";
import type { Pulled } from "./types.js";

export const calendarPage = "https://calendar.google.com/calendar/render";
export const unsaidPastDays = 200;
export const unsaidAheadDays = 366;
export const calendarNote = "From an email the hub read for you.";

export type PulledItem = Pulled & { remind: string | null; calendar: string | null };

const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const weekdayWords = [/\bsun(?:day)?\b/, /\bmon(?:day)?\b/, /\btue(?:s|sday)?\b/, /\bwed(?:s|nesday)?\b/, /\bthu(?:r|rs|rsday)?\b/, /\bfri(?:day)?\b/, /\bsat(?:urday)?\b/];
const monthWord = `(${months.map((month) => `${month}|${month.slice(0, 3)}`).join("|")}|sept)`;
const dayFirst = new RegExp(`(?<![\\d.:/])(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?[\\s\\-/.,]{0,3}${monthWord}\\b(?:[\\s\\-/.,']{0,3}(\\d{4}|\\d{2})(?!\\d|\\s?[:.]\\d|\\s?[ap]\\.?m))?`, "g");
const monthFirst = new RegExp(`\\b${monthWord}\\b[\\s\\-/.]{0,3}(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])(?:[\\s,]{1,3}(\\d{4}))?`, "g");
const yearFirst = /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/g;
const numbered = /(?<![\d.])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/g;
const shortNumbered = /(?<![\d/.])(\d{1,2})\/(\d{1,2})(?![\d/])/g;
const ordinal = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)\b/g;
const clocks = /(?<![\d.:£$€])(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?(?::\d{2})?\s*(a\.?m\b|p\.?m\b|o'?clock\b|noon\b|hrs\b|hours\b)?/g;

function plain(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[^\S\n]+/g, " ");
}

function dayOf(year: number, month: number, day: number): string | null {
  const at = new Date(Date.UTC(year, month - 1, day));
  return month >= 1 && month <= 12 && day >= 1 && at.getUTCMonth() === month - 1 && at.getUTCDate() === day ? at.toISOString().slice(0, 10) : null;
}

export function datesIn(text: string, writtenAt: number): Set<string> {
  const words = plain(text);
  const written = londonDay(new Date(writtenAt));
  const year = Number(written.slice(0, 4));
  const found = new Set<string>();
  const added = new Set<string>();
  const add = (given: string | undefined, month: number, day: number) => {
    const one = `${given ?? ""} ${month} ${day}`;
    if (added.has(one)) return;
    added.add(one);
    const stated = given === undefined ? null : dayOf(given.length === 2 ? 2000 + Number(given) : Number(given), month, day);
    if (stated !== null) found.add(stated);
    if (given?.length === 4) return;
    for (const one of [year - 1, year, year + 1]) {
      const date = dayOf(one, month, day);
      if (date !== null && date >= addDays(written, -unsaidPastDays) && date <= addDays(written, unsaidAheadDays)) found.add(date);
    }
  };
  const monthOf = (word: string) => months.findIndex((month) => month.startsWith(word.slice(0, 3))) + 1;
  for (const [, day, month, given] of words.matchAll(dayFirst)) add(given, monthOf(month), Number(day));
  for (const [, month, day, given] of words.matchAll(monthFirst)) add(given, monthOf(month), Number(day));
  for (const [, given, month, day] of words.matchAll(yearFirst)) add(given, Number(month), Number(day));
  for (const [, first, second, given] of words.matchAll(numbered)) add(given, Number(second) > 12 ? Number(first) : Number(second), Number(second) > 12 ? Number(second) : Number(first));
  for (const [, day, month] of words.matchAll(shortNumbered)) add(undefined, Number(month), Number(day));
  for (const [, day] of words.matchAll(ordinal)) for (const start of [written, addDays(`${written.slice(0, 7)}-01`, 32)]) add(start.slice(0, 4), Number(start.slice(5, 7)), Number(day));
  if (/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/.test(words)) found.add(written);
  if (/\btomorrow\b/.test(words)) found.add(addDays(written, 1));
  for (let ahead = 0; ahead <= 14; ahead += 1) {
    const day = addDays(written, ahead);
    if (weekdayWords[new Date(`${day}T12:00:00Z`).getUTCDay()].test(words)) found.add(day);
  }
  return found;
}

function clockText(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

const ranges = /(?<!\d)(\d{1,2})(?=\s?(?:-|to|until|till)\s?\d{1,2}(?:[:.]\d{2})?\s?[ap]\.?m)/g;

export function timesIn(text: string): Set<string> {
  const words = plain(text);
  const found = new Set<string>();
  const nearby = new Set([...words.matchAll(ranges)].map(([, hours]) => hours));
  for (const [, hours, minutes, half] of words.matchAll(clocks)) {
    const hour = Number(hours);
    const minute = minutes === undefined ? 0 : Number(minutes);
    if (hour > 23 || minute > 59) continue;
    const kind = half?.charAt(0);
    if (kind === "a" && hour <= 12) found.add(clockText(hour % 12, minute));
    else if ((kind === "p" || kind === "n") && hour <= 12) found.add(clockText((hour % 12) + 12, minute));
    else if (kind !== undefined || minutes !== undefined) {
      found.add(clockText(hour, minute));
      if (hour >= 1 && hour < 12) found.add(clockText(hour + 12, minute));
    } else if (hour >= 1 && hour <= 12 && nearby.has(hours)) {
      found.add(clockText(hour % 12, 0));
      found.add(clockText((hour % 12) + 12, 0));
    }
  }
  if (/\b(?:noon|midday)\b/.test(words)) found.add("12:00");
  if (/\bmidnight\b/.test(words)) found.add("00:00");
  return found;
}

function squeezed(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[\s\u2010-\u2015-]+/g, "");
}

export function codeIn(text: string, code: string): boolean {
  const wanted = squeezed(code);
  if (wanted === "") return false;
  const parts = text.normalize("NFKC").toLowerCase().replace(/[\u2010-\u2015]/g, "-").split(/[^\p{L}\p{N}-]+/u).map(squeezed).filter((part) => part !== "");
  for (let from = 0; from < parts.length; from += 1) {
    let joined = "";
    for (let to = from; to < parts.length && joined.length < wanted.length; to += 1) {
      joined += parts[to];
      if (joined === wanted) return true;
    }
  }
  return false;
}

export function amountIn(text: string, amount: string): boolean {
  const number = (value: string) => value.replace(/,/g, "").replace(/\.00$/, "");
  const wanted = number(amount.replace(/^[^\d]+/, ""));
  return (text.normalize("NFKC").match(/\d[\d,]*(?:\.\d{1,2})?/g) ?? []).some((one) => number(one) === wanted);
}

export type SaidIn = { dates: Set<string>; times: Set<string> };

export function inTheWords(item: Pulled, text: string, writtenAt: number, said: SaidIn = { dates: datesIn(text, writtenAt), times: timesIn(text) }): boolean {
  const { dates, times } = said;
  if (item.date !== null && !dates.has(item.date)) return false;
  if (item.time !== null && !times.has(item.time)) return false;
  if (item.until !== null && !(clockPattern.test(item.until) ? times : dates).has(item.until)) return false;
  if (item.code !== null && !codeIn(text, item.code)) return false;
  return item.amount === null || amountIn(text, item.amount);
}

export function remindFor(item: Pulled, now: number): string | null {
  if (item.date === null) return null;
  const minutes = item.time === null ? null : minutesOfClock(item.time);
  const times = [...(minutes === null ? [] : [londonLocalMs(item.date, minutes) - 2 * 3_600_000]), ...(minutes === null ? [londonLocalMs(addDays(item.date, -1), 9 * 60), londonLocalMs(item.date, 9 * 60)] : [])];
  const next = times.find((at) => at > now);
  return next === undefined ? null : new Date(next).toISOString();
}

export function calendarFor(item: Pulled, now: number): string | null {
  if (item.date === null || item.date < londonDay(new Date(now))) return null;
  const bare = (day: string) => day.replaceAll("-", "");
  const stamp = (day: string, minutes: number) => `${bare(addDays(day, Math.floor(minutes / 1440)))}T${clockText(Math.floor((minutes % 1440) / 60), minutes % 60).replace(":", "")}00`;
  const start = item.time === null ? null : minutesOfClock(item.time);
  const end = item.until === null ? null : minutesOfClock(item.until);
  const lastDay = item.until !== null && end === null && item.until > item.date ? item.until : item.date;
  const dates = start === null ? `${bare(item.date)}/${bare(addDays(lastDay, 1))}` : `${stamp(item.date, start)}/${stamp(item.date, end === null ? start + 60 : end > start ? end : end + 1440)}`;
  const details = [item.code === null ? null : `Code: ${item.code}`, item.amount === null ? null : `Amount: ${item.amount}`, calendarNote].filter((line) => line !== null).join("\n");
  return `${calendarPage}?${new URLSearchParams({ action: "TEMPLATE", text: item.title, dates, ctz: "Europe/London", details, ...(item.place === null ? {} : { location: item.place }) }).toString()}`;
}

export function pulledItems(items: readonly Pulled[], text: string, writtenAt: number, now: number): PulledItem[] {
  if (items.length === 0) return [];
  const said = { dates: datesIn(text, writtenAt), times: timesIn(text) };
  return items.filter((item) => inTheWords(item, text, writtenAt, said)).map((item) => ({ ...item, remind: remindFor(item, now), calendar: calendarFor(item, now) }));
}
