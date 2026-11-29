import { askJson, isObject, SourceFailed, whyOf, type Ask } from "../network/ask.js";
import { celsius, chance, millimetres, mph } from "./openmeteo.js";
import { coordinateText } from "./settings.js";
import { metofficeDaytime, metofficeSky } from "./sky.js";
import type { Fetched, ForecastDay, ForecastHour } from "./types.js";

export const metOfficeBase = "https://data.hub.api.metoffice.gov.uk";
export const metOfficeHourlyPath = "/sitespecific/v0/point/hourly";
export const metOfficeDailyPath = "/sitespecific/v0/point/daily";
export const metresPerSecondInMph = 2.23694;
export const mostSteps = 400;

export const metOfficeWhys = {
  keyRefused: (status: number) => `The Met Office refused the key (${status}): check METOFFICE_API_KEY`,
  tooOften: "The Met Office refused the request (429) for asking too often",
  replied: (status: number) => `The Met Office replied ${status}`,
  odd: "The Met Office's reply wasn't what the hub expected",
  slow: "The Met Office didn't answer within 5 seconds",
  unreachable: "couldn't reach the Met Office",
  tooBig: "The Met Office's reply was too big",
  redirect: "The Met Office answered with a redirect, which isn't followed",
  notJson: "The Met Office's reply wasn't JSON",
  unknown: "couldn't read the Met Office",
} as const;

const who = "The Met Office";

function capital(why: string): string {
  return why.replace(/^couldn't reach The Met Office$/, metOfficeWhys.unreachable).replace(/^couldn't read The Met Office$/, metOfficeWhys.unknown);
}

export function metOfficeRefused(status: number): string {
  if (status === 401 || status === 403) return metOfficeWhys.keyRefused(status);
  if (status === 429) return metOfficeWhys.tooOften;
  return metOfficeWhys.replied(status);
}

export function metOfficeUrl(path: string, latitude: number, longitude: number, base = metOfficeBase): string {
  const query = new URLSearchParams({ latitude: coordinateText(latitude), longitude: coordinateText(longitude), excludeParameterMetadata: "true", includeLocationName: "false" });
  return `${base}${path}?${query.toString()}`;
}

const timePattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?Z$/;

function utcOf(value: unknown): string | null {
  if (typeof value !== "string" || !timePattern.test(value)) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

function stepsOf(body: unknown): Record<string, unknown>[] {
  if (!isObject(body) || !Array.isArray(body.features) || !isObject(body.features[0])) throw new SourceFailed(metOfficeWhys.odd);
  const properties = body.features[0].properties;
  if (!isObject(properties) || !Array.isArray(properties.timeSeries)) throw new SourceFailed(metOfficeWhys.odd);
  return properties.timeSeries.slice(0, mostSteps).filter(isObject);
}

export function readMetOfficeHours(body: unknown): ForecastHour[] {
  const hours = stepsOf(body).flatMap((step): ForecastHour[] => {
    const at = utcOf(step.time);
    if (at === null) return [];
    return [{ at, temp: celsius(step.screenTemperature), feels: celsius(step.feelsLikeTemperature), rainChance: chance(step.probOfPrecipitation), rainMm: millimetres(step.totalPrecipAmount), sky: metofficeSky(step.significantWeatherCode), windMph: mph(step.windSpeed10m, metresPerSecondInMph), gustMph: mph(step.windGustSpeed10m, metresPerSecondInMph), day: metofficeDaytime(step.significantWeatherCode) }];
  });
  if (hours.length === 0) throw new SourceFailed(metOfficeWhys.odd);
  return hours.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

export function readMetOfficeDays(body: unknown): ForecastDay[] {
  const days = stepsOf(body).flatMap((step): ForecastDay[] => {
    const at = utcOf(step.time);
    if (at === null) return [];
    const daySky = metofficeSky(step.daySignificantWeatherCode);
    return [{ date: at.slice(0, 10), high: celsius(step.dayMaxScreenTemperature), low: celsius(step.nightMinScreenTemperature), rainChance: chance(step.dayProbabilityOfPrecipitation), rainMm: null, sky: daySky === "unknown" ? metofficeSky(step.nightSignificantWeatherCode) : daySky, sunrise: null, sunset: null }];
  });
  return days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function nowFrom(hours: ForecastHour[], at: number): ForecastHour | null {
  return hours.find((hour) => Date.parse(hour.at) <= at && at < Date.parse(hour.at) + 3_600_000) ?? null;
}

export async function fetchMetOffice(latitude: number, longitude: number, key: string, options: { base?: string; fetcher?: typeof fetch; now?: () => number } = {}): Promise<Fetched> {
  const ask: Ask = { fetcher: options.fetcher };
  const headers = { apikey: key, accept: "application/json" };
  const [hourly, daily] = await Promise.all([
    askJson(metOfficeUrl(metOfficeHourlyPath, latitude, longitude, options.base), { headers }, who, metOfficeRefused, ask),
    askJson(metOfficeUrl(metOfficeDailyPath, latitude, longitude, options.base), { headers }, who, metOfficeRefused, ask),
  ]);
  const hours = readMetOfficeHours(hourly);
  return { now: nowFrom(hours, (options.now ?? Date.now)()), hours, days: readMetOfficeDays(daily) };
}

export function metOfficeWhy(error: unknown): string {
  return capital(whyOf(error, who));
}
