import type { ForecastRead, Sky } from "../forecast/types.js";
import type { CalendarRead } from "../google/calendar.js";
import type { MorningPhase } from "../morning/morning.js";
import { calendarSlot, type CalendarSlot } from "./calendar.js";
import { weatherPage } from "./weather.js";

export const morningShownPhases: readonly MorningPhase[] = ["brightening", "sound", "speaking", "snoozed"];
export const morningRainHours = 6;

export type MorningWeather = { state: "ok" | "waiting" | "failed"; temp: number | null; sky: Sky; summary: string | null; rain: { time: string; chance: number | null }[]; credit: string };
export type MorningDay = { office: boolean; weather: MorningWeather | null; reminders: { text: string; at: string }[] | null; calendar: CalendarSlot | null };

export function morningShown(phase: MorningPhase | null): boolean {
  return phase !== null && morningShownPhases.includes(phase);
}

export function morningWeather(read: ForecastRead | null, now: Date): MorningWeather | null {
  if (read === null) return null;
  const page = weatherPage(read, now);
  if (page.state === "off") return null;
  return { state: page.state, temp: page.now?.temp ?? null, sky: page.now?.sky ?? "unknown", summary: page.summary, rain: page.hours.slice(0, morningRainHours).map((hour) => ({ time: hour.time, chance: hour.rainChance })), credit: page.credit };
}

export type MorningDayReads = { office: boolean; guest: boolean; reminders: { text: string; at: string }[] | undefined; forecast: ForecastRead | null | undefined; calendar: CalendarRead | null | undefined };

export function morningDayOf(reads: MorningDayReads, now: Date): MorningDay {
  return {
    office: reads.office,
    weather: reads.forecast === undefined ? null : morningWeather(reads.forecast, now),
    reminders: reads.guest || reads.reminders === undefined ? null : reads.reminders,
    calendar: reads.calendar === undefined || reads.calendar === null ? null : calendarSlot(reads.calendar, reads.guest, now),
  };
}
