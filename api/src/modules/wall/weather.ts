import { londonNow } from "../trains/alerts.js";
import { credits } from "../forecast/forecast.js";
import type { ForecastDay, ForecastHour, ForecastRead, ForecastSourceName, Sky, SourceForecast } from "../forecast/types.js";
import { cutWhole } from "../../unseen.js";

export const weatherSkies: readonly Sky[] = ["clear", "partly", "cloudy", "fog", "drizzle", "rain", "heavy-rain", "showers", "sleet", "hail", "snow", "thunder", "unknown"];
export const weatherHoursShown = 12;
export const weatherDaysShown = 7;
export const mostWeatherWhy = 80;
export const mostWeatherSummary = 120;

export const weatherWhys = {
  off: "The hub had no forecast to read",
} as const;

export type WeatherNow = { temp: number | null; feels: number | null; sky: Sky; windMph: number | null; gustMph: number | null; rainChance: number | null; day: boolean | null };
export type WeatherHour = { time: string; temp: number | null; sky: Sky; rainChance: number | null; day: boolean | null };
export type WeatherDay = { date: string; name: string; high: number | null; low: number | null; sky: Sky; rainChance: number | null };
export type WeatherPage = {
  kind: "weather";
  state: "ok" | "waiting" | "failed" | "off";
  why: string | null;
  source: ForecastSourceName | null;
  credit: string;
  fetchedAt: string | null;
  stale: boolean;
  summary: string | null;
  now: WeatherNow | null;
  hours: WeatherHour[];
  days: WeatherDay[];
  sunrise: string | null;
  sunset: string | null;
};
export type WeatherTop = { sky: Sky; intensity: 0 | 1 | 2 | 3; windMph: number | null; day: boolean | null; ripples: boolean };

const wet: Partial<Record<Sky, "rain" | "snow">> = { drizzle: "rain", rain: "rain", "heavy-rain": "rain", showers: "rain", thunder: "rain", sleet: "snow", hail: "snow", snow: "snow" };
const unsure: Readonly<Partial<Record<Sky, 1 | 2 | 3>>> = { drizzle: 1, rain: 2, "heavy-rain": 3, showers: 2, thunder: 3, sleet: 2, hail: 2, snow: 2 };
const least: Readonly<Partial<Record<Sky, 1 | 2>>> = { "heavy-rain": 2, thunder: 2 };

function whole(value: number | null, low: number, high: number): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded < low || rounded > high) return null;
  return rounded === 0 ? 0 : rounded;
}

const degrees = (value: number | null) => whole(value, -90, 60);
const speed = (value: number | null) => whole(value, 0, 300);
const percent = (value: number | null) => whole(value, 0, 100);

function skyOf(value: unknown): Sky {
  return weatherSkies.includes(value as Sky) ? (value as Sky) : "unknown";
}

function dayOf(value: unknown): boolean | null {
  return value === true || value === false ? value : null;
}

function cut(text: string, most: number): string {
  return text.length <= most ? text : `${cutWhole(text, most - 1).trimEnd()}\u2026`;
}

function clock(at: string | null): string | null {
  if (at === null || !Number.isFinite(Date.parse(at))) return null;
  const minutes = londonNow(new Date(at)).minutes;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function weekday(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(new Date(`${date}T12:00:00Z`));
}

function chosenView(read: ForecastRead): SourceForecast | null {
  return read.sources.find((view) => view.source === read.chosen) ?? null;
}

function todayOf(view: SourceForecast, at: Date): ForecastDay | null {
  const first = view.days[0];
  return first !== undefined && first.date === londonNow(at).day ? first : null;
}

function daylight(view: SourceForecast, hour: ForecastHour, at: Date): boolean | null {
  const flag = dayOf(hour.day);
  if (flag !== null) return flag;
  const today = todayOf(view, at);
  if (today === null || today.sunrise === null || today.sunset === null) return null;
  const when = Date.parse(hour.at);
  const rise = Date.parse(today.sunrise);
  const set = Date.parse(today.sunset);
  if (!Number.isFinite(when) || !Number.isFinite(rise) || !Number.isFinite(set) || londonNow(new Date(when)).day !== today.date) return null;
  return when >= rise && when < set;
}

export function intensityOf(sky: Sky, rainMm: number | null): 0 | 1 | 2 | 3 {
  const kind = wet[sky];
  if (kind === undefined) return 0;
  const floor = least[sky] ?? 1;
  if (rainMm === null || !Number.isFinite(rainMm) || rainMm < 0) return unsure[sky] ?? 1;
  const steps = kind === "snow" ? [0.5, 2] : [2, 10];
  const measured = rainMm < steps[0] ? 1 : rainMm < steps[1] ? 2 : 3;
  return Math.max(floor, measured) as 1 | 2 | 3;
}

function offPage(): WeatherPage {
  return { kind: "weather", state: "off", why: weatherWhys.off, source: null, credit: credits.openmeteo, fetchedAt: null, stale: false, summary: null, now: null, hours: [], days: [], sunrise: null, sunset: null };
}

export function weatherPage(read: ForecastRead | null, at: Date = new Date()): WeatherPage {
  if (read === null) return offPage();
  const view = chosenView(read);
  if (view === null) return offPage();
  const today = londonNow(at).day;
  const sunToday = todayOf(view, at);
  const now = view.now;
  return {
    kind: "weather",
    state: view.state,
    why: view.state === "ok" || view.why === null ? null : cut(view.why, mostWeatherWhy),
    source: view.source,
    credit: credits[view.source],
    fetchedAt: view.fetchedAt,
    stale: view.stale,
    summary: read.summary === null ? null : cut(read.summary, mostWeatherSummary),
    now: now === null ? null : { temp: degrees(now.temp), feels: degrees(now.feels), sky: skyOf(now.sky), windMph: speed(now.windMph), gustMph: speed(now.gustMph), rainChance: percent(now.rainChance), day: daylight(view, now, at) },
    hours: view.hours.slice(0, weatherHoursShown).flatMap((hour) => {
      const time = clock(hour.at);
      return time === null ? [] : [{ time, temp: degrees(hour.temp), sky: skyOf(hour.sky), rainChance: percent(hour.rainChance), day: daylight(view, hour, at) }];
    }),
    days: view.days.slice(0, weatherDaysShown).map((day) => ({ date: day.date, name: day.date === today ? "Today" : weekday(day.date), high: degrees(day.high), low: degrees(day.low), sky: skyOf(day.sky), rainChance: percent(day.rainChance) })),
    sunrise: sunToday === null ? null : clock(sunToday.sunrise),
    sunset: sunToday === null ? null : clock(sunToday.sunset),
  };
}

export function weatherTop(read: ForecastRead | null, ripples: boolean, at: Date = new Date()): WeatherTop {
  const nothing: WeatherTop = { sky: "unknown", intensity: 0, windMph: null, day: null, ripples };
  if (read === null) return nothing;
  const view = chosenView(read);
  if (view === null || view.stale || view.now === null) return nothing;
  const sky = skyOf(view.now.sky);
  if (sky === "unknown") return nothing;
  return { sky, intensity: intensityOf(sky, view.now.rainMm), windMph: speed(view.now.windMph), day: daylight(view, view.now, at), ripples };
}
