import { askJson, isObject, SourceFailed, whyOf, type Ask } from "../network/ask.js";
import { coordinateText } from "./settings.js";
import { wmoSky } from "./sky.js";
import type { Fetched, ForecastDay, ForecastHour } from "./types.js";

export const openMeteoBase = "https://api.open-meteo.com";
export const openMeteoPath = "/v1/forecast";
export const openMeteoHourly = ["temperature_2m", "apparent_temperature", "precipitation_probability", "precipitation", "weather_code", "wind_speed_10m", "wind_gusts_10m", "is_day"] as const;
export const openMeteoDaily = ["weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max", "precipitation_sum", "sunrise", "sunset"] as const;
export const openMeteoCurrent = ["temperature_2m", "apparent_temperature", "weather_code", "wind_speed_10m", "is_day"] as const;
export const mostHours = 7 * 24 + 48;
export const mostDays = 16;

export const openMeteoWhys = {
  refused: (status: number) => `Open-Meteo refused the request (${status})`,
  tooOften: "Open-Meteo refused the request (429) for asking too often",
  replied: (status: number) => `Open-Meteo replied ${status}`,
  odd: "Open-Meteo's reply wasn't what the hub expected",
  slow: "Open-Meteo didn't answer within 5 seconds",
  unreachable: "couldn't reach Open-Meteo",
  tooBig: "Open-Meteo's reply was too big",
  redirect: "Open-Meteo answered with a redirect, which isn't followed",
  notJson: "Open-Meteo's reply wasn't JSON",
  unknown: "couldn't read Open-Meteo",
} as const;

export function openMeteoRefused(status: number): string {
  if (status === 429) return openMeteoWhys.tooOften;
  if (status === 400 || status === 401 || status === 403) return openMeteoWhys.refused(status);
  return openMeteoWhys.replied(status);
}

export function oneDecimal(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

export function celsius(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= -90 && value <= 60 ? oneDecimal(value) : null;
}

export function chance(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null;
}

export function millimetres(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000 ? oneDecimal(value) : null;
}

export function mph(value: unknown, times = 1): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const speed = value * times;
  return speed <= 300 ? oneDecimal(speed) : null;
}

const localPattern = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)$/;
const datePattern = /^\d{4}-\d\d-\d\d$/;

export function openMeteoUrl(latitude: number, longitude: number, base = openMeteoBase): string {
  const query = new URLSearchParams({
    latitude: coordinateText(latitude),
    longitude: coordinateText(longitude),
    current: openMeteoCurrent.join(","),
    hourly: openMeteoHourly.join(","),
    daily: openMeteoDaily.join(","),
    models: "ukmo_seamless",
    forecast_days: "7",
    timezone: "Europe/London",
    wind_speed_unit: "mph",
  });
  return `${base}${openMeteoPath}?${query.toString()}`;
}

function utcOf(local: unknown, offsetSeconds: number): string | null {
  if (typeof local !== "string") return null;
  const match = localPattern.exec(local);
  if (match === null) return null;
  const at = Date.parse(`${match[1]}T${match[2]}:00Z`);
  return Number.isFinite(at) ? new Date(at - offsetSeconds * 1000).toISOString() : null;
}

function column(block: Record<string, unknown>, name: string, length: number): unknown[] {
  const values = block[name];
  return Array.isArray(values) && values.length === length ? values : [];
}

function dayFlag(value: unknown): boolean | null {
  return value === 1 ? true : value === 0 ? false : null;
}

function codeFor(codes: unknown[], index: number): unknown {
  const falling = (code: unknown): boolean => typeof code === "number" && code >= 51;
  const next = codes[index + 1];
  return next !== undefined && (falling(next) || falling(codes[index])) ? next : codes[index];
}

export function readOpenMeteo(body: unknown): Fetched {
  if (!isObject(body)) throw new SourceFailed(openMeteoWhys.odd);
  const offset = body.utc_offset_seconds;
  if (typeof offset !== "number" || !Number.isInteger(offset) || Math.abs(offset) > 18 * 3600) throw new SourceFailed(openMeteoWhys.odd);
  if (!isObject(body.hourly) || !Array.isArray(body.hourly.time) || !isObject(body.daily) || !Array.isArray(body.daily.time)) throw new SourceFailed(openMeteoWhys.odd);
  const hourly = body.hourly;
  const times = (body.hourly.time as unknown[]).slice(0, mostHours);
  const length = (body.hourly.time as unknown[]).length;
  const [temps, feels, chances, amounts, codes, winds, gusts, days] = openMeteoHourly.map((name) => column(hourly, name, length));
  const hours: ForecastHour[] = [];
  times.forEach((time, index) => {
    const at = utcOf(time, offset);
    if (at === null) return;
    hours.push({ at, temp: celsius(temps[index]), feels: celsius(feels[index]), rainChance: chance(chances[index + 1]), rainMm: millimetres(amounts[index + 1]), sky: wmoSky(codeFor(codes, index)), windMph: mph(winds[index]), gustMph: mph(gusts[index + 1]), day: dayFlag(days[index]) });
  });
  if (hours.length === 0) throw new SourceFailed(openMeteoWhys.odd);
  const daily = body.daily;
  const dayLength = (body.daily.time as unknown[]).length;
  const [dayCodes, highs, lows, dayChances, daySums, sunrises, sunsets] = openMeteoDaily.map((name) => column(daily, name, dayLength));
  const forecastDays: ForecastDay[] = [];
  (body.daily.time as unknown[]).slice(0, mostDays).forEach((date, index) => {
    if (typeof date !== "string" || !datePattern.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`))) return;
    forecastDays.push({ date, high: celsius(highs[index]), low: celsius(lows[index]), rainChance: chance(dayChances[index]), rainMm: millimetres(daySums[index]), sky: wmoSky(dayCodes[index]), sunrise: utcOf(sunrises[index], offset), sunset: utcOf(sunsets[index], offset) });
  });
  let now: ForecastHour | null = null;
  if (isObject(body.current)) {
    const at = utcOf(body.current.time, offset);
    if (at !== null) {
      const hourStart = new Date(Math.floor(Date.parse(at) / 3_600_000) * 3_600_000).toISOString();
      const same = hours.find((hour) => hour.at === hourStart);
      const current = body.current;
      now = { at, temp: celsius(current.temperature_2m), feels: celsius(current.apparent_temperature), rainChance: same?.rainChance ?? null, rainMm: same?.rainMm ?? null, sky: wmoSky(current.weather_code), windMph: mph(current.wind_speed_10m), gustMph: same?.gustMph ?? null, day: dayFlag(current.is_day) };
    }
  }
  return { now, hours, days: forecastDays };
}

export async function fetchOpenMeteo(latitude: number, longitude: number, options: { base?: string; fetcher?: typeof fetch } = {}): Promise<Fetched> {
  const ask: Ask = { fetcher: options.fetcher };
  const body = await askJson(openMeteoUrl(latitude, longitude, options.base), { headers: { accept: "application/json" } }, "Open-Meteo", openMeteoRefused, ask);
  return readOpenMeteo(body);
}

export function openMeteoWhy(error: unknown): string {
  return whyOf(error, "Open-Meteo");
}
