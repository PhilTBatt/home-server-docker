import type { PastHour } from "./past.js";

export type Sky = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "heavy-rain" | "showers" | "sleet" | "hail" | "snow" | "thunder" | "unknown";
export type ForecastSourceName = "openmeteo" | "metoffice";
export type ForecastHour = { at: string; temp: number | null; feels: number | null; rainChance: number | null; rainMm: number | null; sky: Sky; windMph: number | null; gustMph: number | null; day: boolean | null };
export type ForecastDay = { date: string; high: number | null; low: number | null; rainChance: number | null; rainMm: number | null; sky: Sky; sunrise: string | null; sunset: string | null };
export type SourceForecast = { source: ForecastSourceName; state: "ok" | "failed" | "waiting"; why: string | null; fetchedAt: string | null; stale: boolean; now: ForecastHour | null; hours: ForecastHour[]; days: ForecastDay[] };
export type ForecastRead = { on: boolean; chosen: ForecastSourceName; sources: SourceForecast[]; summary: string | null; credit: string };
export type Fetched = { now: ForecastHour | null; hours: ForecastHour[]; days: ForecastDay[] };
export type LeadGap = { hoursAhead: number; tempGap: number | null; tempN: number; rainGap: number | null; rainN: number };
export type ForecastCompare = { note: string; since: string | null; hoursCompared: number; leads: LeadGap[] };
export type Forecast = { read(): ForecastRead; compare(): Promise<ForecastCompare>; refresh(): Promise<void>; start(): () => void; past?(): PastHour[] };
