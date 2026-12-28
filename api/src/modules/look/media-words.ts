import { clockOf, failedBody, type rowsOf } from "./parts.js";
import type { LookBody } from "./types.js";

const londonDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const dayName = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });
const dayAndMonth = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long" });
const small = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export const gap = "\u00a0";

export function dayOf(at: Date | number): string {
  return londonDay.format(new Date(at));
}

export function daysBetween(from: Date | number, to: Date | number): number {
  return Math.round((Date.parse(dayOf(to)) - Date.parse(dayOf(from))) / 86_400_000);
}

export function dateWords(at: Date | string | number, now: Date): string {
  const when = new Date(at);
  return Math.abs(daysBetween(when, now)) > 300 ? `${dayAndMonth.format(when)} ${dayOf(when).slice(0, 4)}` : dayAndMonth.format(when);
}

export function dayWords(at: Date | string | number, now: Date): string {
  const when = new Date(at);
  const ago = daysBetween(when, now);
  if (ago === 0) return "today";
  if (ago === 1) return "yesterday";
  if (ago === -1) return "tomorrow";
  return Math.abs(ago) < 7 ? dayName.format(when) : dateWords(when, now);
}

export function onDay(at: Date | string | number, now: Date): string {
  const words = dayWords(at, now);
  return ["today", "yesterday", "tomorrow"].includes(words) ? words : `on ${words}`;
}

export function sinceClock(at: Date | string | number, now: Date): string {
  const day = onDay(at, now);
  return day === "today" ? clockOf(at) : `${clockOf(at)} ${day}`;
}

export function noAnswerBody(from: string, worked: Date | string | null | undefined, now: Date, rows: Parameters<typeof rowsOf>[0] = []): LookBody {
  const body = failedBody(from, null, rows);
  return worked === null || worked === undefined ? body : { ...body, sub: `It last worked at ${sinceClock(worked, now)}. I’ll keep trying.` };
}

export function numberWord(count: number): string {
  return small[count] ?? String(count);
}

export function first(words: string): string {
  return words === "" ? "" : `${words[0].toUpperCase()}${words.slice(1)}`;
}

export function many(count: number, one: string, more = `${one}s`): string {
  return `${count.toLocaleString("en-GB")}${gap}${count === 1 ? one : more}`;
}

export function spanWords(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  if (whole < 60) return `${whole}${gap}min`;
  const hours = Math.floor(whole / 60);
  return whole % 60 === 0 ? `${hours}${gap}h` : `${hours}${gap}h${gap}${whole % 60}`;
}

export function longSpan(minutes: number): string {
  const whole = Math.max(1, Math.round(minutes));
  if (whole < 60) return `${whole <= 12 ? numberWord(whole) : whole}${gap}minute${whole === 1 ? "" : "s"}`;
  return halfHours(whole);
}

export function plainSpan(minutes: number): string {
  const whole = Math.max(1, Math.round(minutes));
  return whole < 60 ? `${whole}${gap}minute${whole === 1 ? "" : "s"}` : spanWords(whole);
}

export function halves(minutes: number): string {
  const halfHour = Math.round(minutes / 30);
  const hours = Math.floor(halfHour / 2);
  return `${hours === 0 && halfHour % 2 === 1 ? "" : hours}${halfHour % 2 === 1 ? "½" : ""}`;
}

export function halfHours(minutes: number): string {
  const halfHour = Math.round(minutes / 30);
  if (halfHour === 0) return `${Math.max(0, Math.round(minutes))}${gap}min`;
  if (halfHour === 1) return "half an hour";
  return `${halves(minutes)}${gap}hour${halfHour === 2 ? "" : "s"}`;
}

export function sizeWords(bytes: number): string {
  const gigabytes = bytes / 1024 ** 3;
  if (gigabytes >= 1000) return `${(gigabytes / 1024).toFixed(1).replace(/\.0$/, "")}${gap}TB`;
  if (gigabytes >= 1) return `${gigabytes < 10 ? gigabytes.toFixed(1).replace(/\.0$/, "") : Math.round(gigabytes)}${gap}GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))}${gap}MB`;
}

export function speedWords(bytes: number): string {
  const megabytes = bytes / 1024 ** 2;
  return megabytes >= 1 ? `${megabytes < 10 ? megabytes.toFixed(1).replace(/\.0$/, "") : Math.round(megabytes)}${gap}MB/s` : `${Math.round(bytes / 1024)}${gap}KB/s`;
}

export function clockAbout(at: Date | number): string {
  return `about ${clockOf(at)}`;
}
