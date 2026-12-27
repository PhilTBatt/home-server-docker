import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isObject } from "../network/ask.js";
import { londonNow } from "../trains/alerts.js";
import { icyAt } from "./ahead.js";
import type { ForecastHour, Sky } from "./types.js";
import { degreesWords, isWetSky } from "./words.js";

export type PastHour = { at: string; temp: number | null; sky: Sky; rainMm: number | null };
export type PastWeather = { load(): Promise<void>; note(hour: ForecastHour, at: number): Promise<void>; read(at: number): PastHour[] };

export const pastFile = "past-hours.json";
export const icyHours = 12;
const mostPastBytes = 64 * 1024;
const hourMs = 3_600_000;
const skies: readonly Sky[] = ["clear", "partly", "cloudy", "fog", "drizzle", "rain", "heavy-rain", "showers", "sleet", "hail", "snow", "thunder", "unknown"];
const startOf = (at: number) => Math.floor(at / hourMs) * hourMs;

function numberIn(value: unknown, low: number, high: number): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= low && value <= high);
}

export function readPast(value: unknown): PastHour[] | null {
  if (!isObject(value) || Object.keys(value).join() !== "hours" || !Array.isArray(value.hours) || value.hours.length > 60) return null;
  const hours: PastHour[] = [];
  for (const one of value.hours as unknown[]) {
    if (!isObject(one) || Object.keys(one).sort().join() !== "at,rainMm,sky,temp" || typeof one.at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:00:00\.000Z$/.test(one.at) || !Number.isFinite(Date.parse(one.at))) return null;
    if (!numberIn(one.temp, -90, 60) || !numberIn(one.rainMm, 0, 500) || !skies.includes(one.sky as Sky)) return null;
    hours.push({ at: one.at, temp: one.temp, sky: one.sky as Sky, rainMm: one.rainMm });
  }
  return hours;
}

export function keptPast(hours: PastHour[], at: number): PastHour[] {
  const { day } = londonNow(new Date(at));
  const yesterday = new Date(Date.parse(`${day}T12:00:00Z`) - 24 * hourMs).toISOString().slice(0, 10);
  return hours.filter((hour) => Date.parse(hour.at) <= at && londonNow(new Date(hour.at)).day >= yesterday);
}

export function withPast(hours: PastHour[], now: ForecastHour, at: number): PastHour[] {
  const start = new Date(startOf(at)).toISOString();
  const before = hours.find((hour) => hour.at === start);
  const sky = now.sky === "unknown" || (before !== undefined && isWetSky(before.sky) && !isWetSky(now.sky)) ? (before?.sky ?? now.sky) : now.sky;
  const rain = [before?.rainMm ?? null, now.rainMm].filter((one): one is number => one !== null);
  const next: PastHour = { at: start, temp: now.temp ?? before?.temp ?? null, sky, rainMm: rain.length === 0 ? null : Math.max(...rain) };
  return keptPast([...hours.filter((hour) => hour.at !== start), next].sort((one, two) => Date.parse(one.at) - Date.parse(two.at)), at);
}

export function createPastWeather(folder: string): PastWeather {
  const file = join(folder, pastFile);
  let hours: PastHour[] = [];
  let saving: Promise<void> = Promise.resolve();
  let saves = 0;
  const save = async (text: string) => {
    const temporary = `${file}.${process.pid}.${(saves += 1)}.tmp`;
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await writeFile(temporary, text, { mode: 0o600 });
    await chmod(temporary, 0o600);
    await rename(temporary, file);
  };
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch {
        return;
      }
      let read: PastHour[] | null = null;
      try {
        read = text.length > mostPastBytes ? null : readPast(JSON.parse(text));
      } catch {
        read = null;
      }
      if (read === null) await rename(file, `${file}.bad`).catch(() => undefined);
      else hours = [...read, ...hours.filter((hour) => !read.some((one) => one.at === hour.at))];
    },
    note(hour, at) {
      hours = withPast(hours, hour, at);
      const text = `${JSON.stringify({ hours })}\n`;
      saving = saving.then(() => save(text)).catch(() => undefined);
      return saving;
    },
    read: (at) => keptPast(hours, at),
  };
}

export function pastBetween(hours: PastHour[], from: Date, to: Date): PastHour[] {
  return hours.filter((hour) => Date.parse(hour.at) + hourMs > from.getTime() && Date.parse(hour.at) < to.getTime());
}

const hoursIn = (from: Date, to: Date) => Math.ceil((to.getTime() - startOf(from.getTime())) / hourMs);
const wasWet = (hour: PastHour) => isWetSky(hour.sky) || (hour.sky === "unknown" && (hour.rainMm ?? 0) > 0);

export function wasWords(hours: PastHour[], from: Date, to: Date): string | null {
  const found = pastBetween(hours, from, to);
  const temps = found.flatMap((hour) => hour.temp ?? []);
  const known = found.filter((hour) => hour.sky !== "unknown" || hour.rainMm !== null);
  const sky = known.some(wasWet) ? "wet" : known.length < hoursIn(from, to) ? null : "dry";
  const temp = temps.length === 0 ? null : degreesWords(temps.reduce((sum, one) => sum + one, 0) / temps.length);
  return sky === null ? temp : temp === null ? sky : `${sky}, ${temp}`;
}

export function rainWas(hours: PastHour[], from: Date, to: Date): "missed it" | "caught you" | null {
  const during = pastBetween(hours, from, to).filter((hour) => hour.sky !== "unknown" || hour.rainMm !== null);
  if (during.some(wasWet)) return "caught you";
  if (during.length < hoursIn(from, to)) return null;
  const { day } = londonNow(from);
  return hours.some((hour) => londonNow(new Date(hour.at)).day === day && wasWet(hour)) ? "missed it" : null;
}

export function mightBeIcy(past: PastHour[], ahead: ForecastHour[], at: Date): boolean {
  const hour = [...ahead, ...past].find((one) => Date.parse(one.at) <= at.getTime() && at.getTime() < Date.parse(one.at) + hourMs);
  if (hour === undefined || hour.temp === null || hour.temp > icyAt) return false;
  const since = at.getTime() - icyHours * hourMs;
  return [...past, ...ahead].some((one) => Date.parse(one.at) + hourMs > since && Date.parse(one.at) <= at.getTime() && (isWetSky(one.sky) || (one.rainMm ?? 0) > 0));
}

export function rainKinds(hours: PastHour[], from: Date, to: Date): "rain" | "snow" | null {
  const wet = pastBetween(hours, from, to).filter(wasWet);
  return wet.length === 0 ? null : wet.some((hour) => hour.sky === "snow") ? "snow" : "rain";
}
