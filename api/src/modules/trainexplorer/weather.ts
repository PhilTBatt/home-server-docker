import { credits, rainLikely, rainUnlikely } from "../forecast/forecast.js";
import { skyWords } from "../forecast/sky.js";
import type { ForecastHour, ForecastRead, Sky } from "../forecast/types.js";
import { londonClockOf } from "../rtt/clock.js";

export const hourMs = 3_600_000;
export const weatherNote = "From home's forecast: the hub doesn't know where stations are yet";
const wetSkies: readonly Sky[] = ["drizzle", "rain", "heavy-rain", "showers", "sleet", "hail", "snow", "thunder"];

export type ArrivalWeather = { at: string; sky: Sky; rainChance: number | null; temp: number | null; wet: boolean; text: string; note: string; credit: string };

export function hourFor(hours: readonly ForecastHour[], at: number): ForecastHour | null {
  return hours.find((hour) => {
    const start = Date.parse(hour.at);
    return Number.isFinite(start) && at >= start && at < start + hourMs;
  }) ?? null;
}

export function arrivalWeather(read: ForecastRead | null, arrivesMs: number | null): ArrivalWeather | null {
  if (read === null || arrivesMs === null) return null;
  const view = read.sources.find((one) => one.source === read.chosen);
  if (view === undefined || view.stale) return null;
  const hour = hourFor(view.hours, arrivesMs);
  if (hour === null) return null;
  const likely = hour.rainChance !== null && hour.rainChance >= rainLikely;
  const wet = wetSkies.includes(hour.sky) || likely;
  if (hour.sky === "unknown" && hour.rainChance === null) return null;
  const words = wetSkies.includes(hour.sky) ? skyWords[hour.sky] : likely ? `rain likely (${hour.rainChance}%)` : hour.sky !== "unknown" ? `dry and ${skyWords[hour.sky]}` : hour.rainChance !== null && hour.rainChance >= rainUnlikely ? `${hour.rainChance}% chance of rain` : "dry";
  const temp = hour.temp === null ? null : Math.round(hour.temp) === 0 ? 0 : Math.round(hour.temp);
  const clock = londonClockOf(arrivesMs);
  const text = `${words.charAt(0).toUpperCase()}${words.slice(1)} when you get in at ${clock}${temp === null ? "" : `, ${temp}°C`}`;
  return { at: clock, sky: hour.sky, rainChance: hour.rainChance, temp, wet, text, note: weatherNote, credit: credits[view.source] };
}
