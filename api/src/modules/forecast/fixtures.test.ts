import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";

export const latitude = 10.004;
export const longitude = 20.006;
export const fakeKey = "fake-metoffice-key-0123456789abcdef";
export const dayStart = Date.parse("2026-11-29T00:00:00Z");

function local(at: number, offset: number): string {
  return new Date(at + offset * 1000).toISOString().slice(0, 16);
}

export function openMeteoBody(options: { from?: number; offset?: number; current?: number; temp?: (hour: number) => number | null; rain?: (hour: number) => number | null } = {}) {
  const from = options.from ?? dayStart;
  const offset = options.offset ?? 0;
  const hours = Array.from({ length: 168 }, (_, index) => from + index * 3_600_000);
  const temp = options.temp ?? ((index: number) => 5 + (index % 24) / 4);
  const rain = options.rain ?? ((index: number) => (index % 24 === 16 ? 70 : 10));
  const current = options.current ?? from + 12 * 3_600_000;
  return {
    latitude: 10,
    longitude: 20,
    generationtime_ms: 0.5,
    utc_offset_seconds: offset,
    timezone: "Europe/London",
    timezone_abbreviation: offset === 0 ? "GMT" : "BST",
    elevation: 12,
    current_units: { time: "iso8601", interval: "seconds", temperature_2m: "\u00b0C" },
    current: { time: local(current, offset), interval: 900, temperature_2m: 7.04, apparent_temperature: 4.96, weather_code: 3, wind_speed_10m: 9.3, is_day: 1 },
    hourly_units: { time: "iso8601", temperature_2m: "\u00b0C", wind_speed_10m: "mp/h" },
    hourly: {
      time: hours.map((at) => local(at, offset)),
      temperature_2m: hours.map((_, index) => temp(index)),
      apparent_temperature: hours.map((_, index) => (index === 5 ? null : 3.2)),
      precipitation_probability: hours.map((_, index) => rain(index === 0 ? 0 : index - 1)),
      precipitation: hours.map((_, index) => (index % 24 === 17 ? 1.24 : 0)),
      weather_code: hours.map((_, index) => (index % 24 === 17 ? 61 : 3)),
      wind_speed_10m: hours.map(() => 9.3),
      wind_gusts_10m: hours.map(() => 21.66),
      is_day: hours.map((_, index) => (index % 24 >= 8 && index % 24 < 16 ? 1 : 0)),
    },
    daily_units: { time: "iso8601", temperature_2m_max: "\u00b0C" },
    daily: {
      time: Array.from({ length: 7 }, (_, index) => new Date(from + offset * 1000 + index * 86_400_000).toISOString().slice(0, 10)),
      weather_code: [3, 61, 80, 71, 95, 45, 0],
      temperature_2m_max: [9.04, 8, 7, 6, 5, 4, null],
      temperature_2m_min: [3.04, 2, 1, 0, -1, -2, null],
      precipitation_probability_max: [70, 80, 60, 50, 40, 30, null],
      precipitation_sum: [1.24, 3, 2, 1, 0, 0, null],
      sunrise: Array.from({ length: 7 }, (_, index) => local(from + index * 86_400_000 + 7.75 * 3_600_000, offset)),
      sunset: Array.from({ length: 7 }, (_, index) => local(from + index * 86_400_000 + 16 * 3_600_000, offset)),
    },
  };
}

function utcTime(at: number): string {
  return `${new Date(at).toISOString().slice(0, 16)}Z`;
}

export function metOfficeHourlyBody(options: { from?: number; temp?: (hour: number) => number | null; rain?: (hour: number) => number | null } = {}) {
  const from = options.from ?? dayStart;
  const temp = options.temp ?? ((index: number) => 6 + (index % 24) / 4);
  const rain = options.rain ?? ((index: number) => (index % 24 === 16 ? 40 : 5));
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [20, 10, 12] },
        properties: {
          location: { name: "Madeupton" },
          requestPointDistance: 900.2,
          modelRunDate: utcTime(from),
          timeSeries: Array.from({ length: 49 }, (_, index) => ({
            time: utcTime(from + index * 3_600_000),
            screenTemperature: temp(index),
            maxScreenAirTemp: 8,
            minScreenAirTemp: 6,
            screenDewPointTemperature: 2,
            feelsLikeTemperature: 4.1,
            windSpeed10m: 4.47,
            windDirectionFrom10m: 200,
            windGustSpeed10m: 9.83,
            max10mWindGust: 10,
            visibility: 20000,
            screenRelativeHumidity: 80,
            mslp: 101000,
            uvIndex: 0,
            significantWeatherCode: index % 24 === 16 ? 15 : 7,
            precipitationRate: 0,
            totalPrecipAmount: index % 24 === 16 ? 2.5 : 0,
            totalSnowAmount: 0,
            probOfPrecipitation: rain(index),
          })),
        },
      },
    ],
    parameters: [],
  };
}

export function metOfficeDailyBody(options: { from?: number } = {}) {
  const from = options.from ?? dayStart;
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [20, 10, 12] },
        properties: {
          location: { name: "Madeupton" },
          requestPointDistance: 900.2,
          modelRunDate: utcTime(from),
          timeSeries: Array.from({ length: 8 }, (_, index) => ({
            time: utcTime(from + index * 86_400_000),
            midday10MWindSpeed: 4,
            midnight10MWindSpeed: 3,
            dayMaxScreenTemperature: index === 7 ? null : 10 - index,
            nightMinScreenTemperature: 2 - index,
            dayProbabilityOfPrecipitation: 60,
            nightProbabilityOfPrecipitation: 40,
            daySignificantWeatherCode: index === 1 ? undefined : 12,
            nightSignificantWeatherCode: 0,
            maxUvIndex: 1,
          })),
        },
      },
    ],
    parameters: [],
  };
}

test("the fixtures follow Open-Meteo's documented shape and the DataHub's GeoJSON, with made-up places only", () => {
  const body = openMeteoBody();
  assert.deepEqual(Object.keys(body.hourly), ["time", "temperature_2m", "apparent_temperature", "precipitation_probability", "precipitation", "weather_code", "wind_speed_10m", "wind_gusts_10m", "is_day"]);
  assert.match(body.hourly.time[0], /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
  assert.equal(metOfficeHourlyBody().features[0].properties.timeSeries[0].time, "2026-11-29T00:00Z");
});

export type Asked = { path: string; query: URLSearchParams; headers: IncomingHttpHeaders };
export type Answer = { status?: number; body?: unknown; raw?: string; redirect?: boolean };

export async function standIn(t: TestContext, answer: (asked: Asked) => Answer) {
  const asked: Asked[] = [];
  const server = createServer((request, response: ServerResponse) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    const one = { path: url.pathname, query: url.searchParams, headers: request.headers };
    asked.push(one);
    const reply = answer(one);
    if (reply.redirect === true) return (response.writeHead(302, { location: "/elsewhere" }), response.end());
    response.writeHead(reply.status ?? 200, { "content-type": "application/json" });
    response.end(reply.raw ?? JSON.stringify(reply.body ?? {}));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))));
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
