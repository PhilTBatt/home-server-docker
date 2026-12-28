import { londonNow } from "../trains/alerts.js";
import type { ForecastHour, ForecastRead, Sky } from "./types.js";
import { isWetSky } from "./words.js";

export type AheadHour = ForecastHour & { date: string; time: string };
export type AheadDay = { date: string; name: string; high: number | null; low: number | null; sky: Sky; rainChance: number | null; rainMm: number | null; sunrise: string | null; sunset: string | null };
export type Ahead = { state: "ok" | "waiting" | "failed"; why: string | null; credit: string; from: string | null; stale: boolean; now: AheadHour | null; hours: AheadHour[]; days: AheadDay[] };
export type Wetness = "likely" | "maybe" | "dry" | "unknown";
export type WetSpell = { from: AheadHour; likely: boolean; hours: AheadHour[]; dryAgain: AheadHour | null };

export const likelyChance = 60;
export const maybeChance = 30;
export const umbrellaChance = 50;
export const shownChance = 20;
export const coatUnder = 12;
export const coldUnder = 7;
export const warmFrom = 18;
export const windyMph = 18;
export const gustyMph = 30;
export const icyAt = 2;
export const eveningFrom = 17 * 60;
export const nightFrom = 18 * 60;
export const nightUntil = 8 * 60;
export const nightOver = 5 * 60;
const hourMs = 3_600_000;
const dayMs = 24 * hourMs;

export function clockOf(at: string | null): string | null {
  if (at === null || !Number.isFinite(Date.parse(at))) return null;
  const { minutes } = londonNow(new Date(at));
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function minutesOf(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export function dayName(date: string, today: string): string {
  return date === today ? "today" : new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date(`${date}T12:00:00Z`));
}

export function dayFrom(date: string, count: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + count * dayMs).toISOString().slice(0, 10);
}

export function sinceWords(at: string | null, now: Date): string | null {
  const clock = clockOf(at);
  if (at === null || clock === null) return null;
  const today = londonNow(now).day;
  const { day } = londonNow(new Date(at));
  return day === today ? clock : day === dayFrom(today, -1) ? `${clock} yesterday` : `${clock} on ${dayName(day, today)}`;
}

function asSeen(hours: AheadHour[], seen: AheadHour | null, now: Date): AheadHour[] {
  const [first, ...rest] = hours;
  if (first === undefined || seen === null || !isWetSky(seen.sky) || Date.parse(first.at) > now.getTime() || wetnessOf(first) !== "dry") return hours;
  return [{ ...first, sky: seen.sky, rainChance: null }, ...rest];
}

function hourOf(hour: ForecastHour): AheadHour | null {
  const time = clockOf(hour.at);
  return time === null ? null : { ...hour, date: londonNow(new Date(hour.at)).day, time };
}

export function aheadOf(read: ForecastRead | null, now: Date): Ahead | null {
  const view = read === null ? undefined : read.sources.find((one) => one.source === read.chosen);
  if (read === null || view === undefined) return null;
  const today = londonNow(now).day;
  const seen = view.now === null ? null : hourOf(view.now);
  return {
    state: view.state,
    why: view.why,
    credit: read.credit,
    from: sinceWords(view.fetchedAt, now),
    stale: view.stale,
    now: seen,
    hours: asSeen(view.hours.flatMap((hour) => hourOf(hour) ?? []), seen, now),
    days: view.days.map((day) => ({ date: day.date, name: dayName(day.date, today), high: day.high, low: day.low, sky: day.sky, rainChance: day.rainChance, rainMm: day.rainMm, sunrise: clockOf(day.sunrise), sunset: clockOf(day.sunset) })),
  };
}

export function wetnessOf(hour: Pick<ForecastHour, "rainChance" | "rainMm" | "sky">): Wetness {
  if (hour.rainChance !== null) return hour.rainChance >= likelyChance ? "likely" : hour.rainChance >= maybeChance ? "maybe" : "dry";
  if (isWetSky(hour.sky) || (hour.rainMm !== null && hour.rainMm >= 0.1)) return "likely";
  return hour.sky === "unknown" && hour.rainMm === null ? "unknown" : "dry";
}

const isWet = (hour: AheadHour) => ["likely", "maybe"].includes(wetnessOf(hour));
const follows = (before: AheadHour, after: AheadHour) => Date.parse(after.at) - Date.parse(before.at) <= hourMs;

export function hoursBetween(hours: AheadHour[], from: Date, to: Date): AheadHour[] {
  return hours.filter((hour) => Date.parse(hour.at) + hourMs > from.getTime() && Date.parse(hour.at) < to.getTime());
}

export function nextHours(hours: AheadHour[], now: Date, count: number): AheadHour[] {
  return hoursBetween(hours, now, new Date(now.getTime() + count * hourMs));
}

export function covers(hours: AheadHour[], from: Date, to: Date): boolean {
  const found = hoursBetween(hours, from, to);
  return found.length > 0 && Date.parse(found[0].at) <= from.getTime() && Date.parse(found[found.length - 1].at) + hourMs >= to.getTime() && found.every((hour, index) => index === 0 || follows(found[index - 1], hour));
}

export function dayHours(hours: AheadHour[], date: string, from = 0, until = 24 * 60): AheadHour[] {
  return hours.filter((hour) => hour.date === date && minutesOf(hour.time) >= from && minutesOf(hour.time) < until);
}

export function nightHours(hours: AheadHour[], now: Date): AheadHour[] {
  const { day, minutes } = londonNow(now);
  const evening = minutes < nightOver ? dayFrom(day, -1) : day;
  const morning = dayFrom(evening, 1);
  return hours.filter((hour) => (hour.date === evening && minutesOf(hour.time) >= nightFrom) || (hour.date === morning && minutesOf(hour.time) < nightUntil));
}

export function firstWet(hours: AheadHour[]): AheadHour | null {
  return hours.find(isWet) ?? null;
}

export function wetSpell(hours: AheadHour[]): WetSpell | null {
  const start = hours.findIndex(isWet);
  if (start === -1) return null;
  const spell = [hours[start]];
  let next = start + 1;
  while (next < hours.length && isWet(hours[next]) && follows(hours[next - 1], hours[next])) spell.push(hours[next++]);
  const after = hours[next];
  return { from: hours[start], likely: spell.some((hour) => wetnessOf(hour) === "likely"), hours: spell, dryAgain: after !== undefined && follows(hours[next - 1], after) && wetnessOf(after) === "dry" ? after : null };
}

export function dryUntil(hours: AheadHour[]): { wetNow: boolean; until: AheadHour | null; last: AheadHour } | null {
  const first = hours[0];
  if (first === undefined || wetnessOf(first) === "unknown") return null;
  if (isWet(first)) return { wetNow: true, until: null, last: first };
  let last = first;
  for (const hour of hours.slice(1)) {
    if (!follows(last, hour) || wetnessOf(hour) === "unknown") return { wetNow: false, until: null, last };
    if (isWet(hour)) return { wetNow: false, until: hour, last };
    last = hour;
  }
  return { wetNow: false, until: null, last };
}

function most(hours: AheadHour[], score: (hour: AheadHour) => number | null): AheadHour | null {
  let found: { hour: AheadHour; score: number } | null = null;
  for (const hour of hours) {
    const value = score(hour);
    if (value !== null && (found === null || value > found.score)) found = { hour, score: value };
  }
  return found === null ? null : found.hour;
}

export function heaviest(hours: AheadHour[]): AheadHour | null {
  const wet = hours.filter(isWet);
  return most(wet, (hour) => (hour.rainMm === null || hour.rainMm <= 0 ? null : hour.rainMm)) ?? most(wet, (hour) => hour.rainChance) ?? wet[0] ?? null;
}

export function coldest(hours: AheadHour[]): AheadHour | null {
  return most(hours, (hour) => (hour.temp === null ? null : -Math.round(hour.temp)));
}

export function warmest(hours: AheadHour[]): AheadHour | null {
  return most(hours, (hour) => (hour.temp === null ? null : Math.round(hour.temp)));
}

export function windiest(hours: AheadHour[]): AheadHour | null {
  return most(hours, (hour) => (hour.windMph === null ? null : Math.round(hour.windMph)));
}

export function frostHour(hours: AheadHour[]): AheadHour | null {
  return hours.find((hour) => hour.temp !== null && Math.round(hour.temp) <= 0) ?? null;
}

export function isWindy(hour: AheadHour): boolean {
  return (hour.windMph !== null && Math.round(hour.windMph) >= windyMph) || (hour.gustMph !== null && Math.round(hour.gustMph) >= gustyMph);
}

export function needsCoat(hours: AheadHour[]): boolean | null {
  const low = coldest(hours);
  return low === null || low.temp === null ? null : Math.round(low.temp) < coatUnder;
}

export function needsUmbrella(hours: AheadHour[]): boolean | null {
  const known = hours.filter((hour) => wetnessOf(hour) !== "unknown");
  if (known.length === 0) return null;
  return known.some((hour) => (hour.rainChance === null ? wetnessOf(hour) === "likely" : hour.rainChance >= umbrellaChance));
}

export function staysDry(hours: AheadHour[], from: Date, to: Date): boolean | null {
  const found = hoursBetween(hours, from, to);
  if (found.some(isWet)) return false;
  return covers(hours, from, to) && found.every((hour) => wetnessOf(hour) === "dry") ? true : null;
}
