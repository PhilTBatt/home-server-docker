import assert from "node:assert/strict";
import { test } from "node:test";
import { SourceFailed } from "../network/ask.js";
import { dayStart, latitude, longitude, openMeteoBody, standIn } from "./fixtures.test.js";
import { fetchOpenMeteo, openMeteoPath, openMeteoUrl, openMeteoWhy, openMeteoWhys, readOpenMeteo } from "./openmeteo.js";

test("the hub asks Open-Meteo for the Met Office models in mph, London time, 7 days, with the spot rounded to 2 decimal places", () => {
  const url = new URL(openMeteoUrl(latitude, longitude));
  assert.equal(`${url.origin}${url.pathname}`, "https://api.open-meteo.com/v1/forecast");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    latitude: "10.00",
    longitude: "20.01",
    current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day",
    hourly: "temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset",
    models: "ukmo_seamless",
    forecast_days: "7",
    timezone: "Europe/London",
    wind_speed_unit: "mph",
  });
  assert.ok(!url.href.includes("10.004") && !url.href.includes("20.006"));
});

test("Open-Meteo's reply becomes hours in UTC, days in London dates, rounded, with null kept as unknown", () => {
  const read = readOpenMeteo(openMeteoBody());
  assert.equal(read.hours.length, 168);
  assert.deepEqual(read.hours[16], { at: "2026-11-29T16:00:00.000Z", temp: 9, feels: 3.2, rainChance: 70, rainMm: 1.2, sky: "rain", windMph: 9.3, gustMph: 21.7, day: false });
  assert.equal(read.hours[5].feels, null);
  assert.deepEqual(read.now, { at: "2026-11-29T12:00:00.000Z", temp: 7, feels: 5, rainChance: 10, rainMm: 0, sky: "cloudy", windMph: 9.3, gustMph: 21.7, day: true });
  assert.deepEqual(read.days[0], { date: "2026-11-29", high: 9, low: 3, rainChance: 70, rainMm: 1.2, sky: "cloudy", sunrise: "2026-11-29T07:45:00.000Z", sunset: "2026-11-29T16:00:00.000Z" });
  assert.deepEqual(read.days[6], { date: "2026-12-05", high: null, low: null, rainChance: null, rainMm: null, sky: "clear", sunrise: "2026-12-05T07:45:00.000Z", sunset: "2026-12-05T16:00:00.000Z" });
});

test("rain, showers and gusts, which Open-Meteo gives for the hour before each time, are shown in the hour they fall in", () => {
  const body = openMeteoBody();
  body.hourly.wind_gusts_10m[10] = 40;
  const { hours } = readOpenMeteo(body);
  assert.deepEqual([body.hourly.precipitation[17], hours[16].rainMm, hours[17].rainMm], [1.24, 1.2, 0]);
  assert.deepEqual([hours[15].sky, hours[16].sky, hours[17].sky], ["cloudy", "rain", "cloudy"]);
  assert.deepEqual([hours[9].gustMph, hours[10].gustMph], [40, 21.7]);
});

test("local times are turned back into UTC with the reply's own fixed offset, as Open-Meteo's docs say", () => {
  const from = Date.parse("2026-07-01T00:00:00Z");
  const read = readOpenMeteo(openMeteoBody({ from, offset: 3600, current: from + 12 * 3_600_000 }));
  assert.equal(read.hours[0].at, "2026-07-01T00:00:00.000Z");
  assert.equal(read.now?.at, "2026-07-01T12:00:00.000Z");
  assert.equal(read.days[0].date, "2026-07-01");
});

test("across the clock change on 25 Oct 2026 the reply's labels keep one fixed offset, so the UTC hours stay consecutive and right", () => {
  const from = Date.parse("2026-10-24T23:00:00Z");
  const body = openMeteoBody({ from, offset: 3600, current: from + 4 * 3_600_000 });
  assert.deepEqual(body.hourly.time.slice(0, 5), ["2026-10-25T00:00", "2026-10-25T01:00", "2026-10-25T02:00", "2026-10-25T03:00", "2026-10-25T04:00"]);
  const read = readOpenMeteo(body);
  assert.equal(read.hours.length, 168);
  read.hours.forEach((one, index) => assert.equal(one.at, new Date(from + index * 3_600_000).toISOString()));
  assert.deepEqual(read.hours.slice(0, 5).map((one) => one.at), ["2026-10-24T23:00:00.000Z", "2026-10-25T00:00:00.000Z", "2026-10-25T01:00:00.000Z", "2026-10-25T02:00:00.000Z", "2026-10-25T03:00:00.000Z"]);
  assert.equal(read.now?.at, "2026-10-25T03:00:00.000Z");
  assert.equal(read.days[0].date, "2026-10-25");
});

test("odd values are dropped to null or unknown rather than trusted, and an odd shape is a fixed why", () => {
  const body = openMeteoBody();
  body.hourly.temperature_2m[0] = 999;
  (body.hourly.weather_code as unknown[])[1] = "61";
  (body.hourly.precipitation_probability as unknown[])[3] = -5;
  (body.hourly.wind_speed_10m as unknown[])[3] = Number.NaN;
  (body.hourly.time as unknown[])[4] = "29/11/2026 04:00";
  const read = readOpenMeteo(body);
  assert.deepEqual([read.hours[0].temp, read.hours[1].sky, read.hours[2].rainChance, read.hours[3].windMph], [null, "unknown", null, null]);
  assert.equal(read.hours.length, 167);
  assert.deepEqual([read.hours[166].rainChance, read.hours[166].gustMph], [null, null], "the last hour's rain and gusts come after the reply ends");
  const short = openMeteoBody();
  short.hourly.wind_gusts_10m.pop();
  assert.ok(readOpenMeteo(short).hours.every((hour) => hour.gustMph === null), "a column of the wrong length is unknown, never shifted");
  for (const odd of [null, [], {}, { ...openMeteoBody(), utc_offset_seconds: "0" }, { ...openMeteoBody(), hourly: { time: [] } }, { ...openMeteoBody(), daily: null }]) assert.throws(() => readOpenMeteo(odd), { message: openMeteoWhys.odd });
});

test("a stand-in Open-Meteo is asked once with no key, and its refusals become fixed whys without its words", async (t) => {
  const { asked, url } = await standIn(t, () => ({ body: openMeteoBody() }));
  const read = await fetchOpenMeteo(latitude, longitude, { base: url });
  assert.equal(read.hours[0].at, new Date(dayStart).toISOString());
  assert.equal(asked.length, 1);
  assert.equal(asked[0].path, openMeteoPath);
  assert.equal(asked[0].query.get("latitude"), "10.00");
  assert.equal(asked[0].headers.apikey, undefined);
  for (const [status, why] of [[400, "Open-Meteo refused the request (400)"], [429, openMeteoWhys.tooOften], [500, "Open-Meteo replied 500"]] as const) {
    const refusing = await standIn(t, () => ({ status, body: { error: true, reason: "Latitude must be in range of -90 to 90\u00b0. Given: 10.00" } }));
    const error = await fetchOpenMeteo(latitude, longitude, { base: refusing.url }).catch((caught: unknown) => caught);
    assert.ok(error instanceof SourceFailed);
    assert.equal(openMeteoWhy(error), why);
  }
  const notJson = await standIn(t, () => ({ raw: "<html>" }));
  assert.equal(openMeteoWhy(await fetchOpenMeteo(latitude, longitude, { base: notJson.url }).catch((caught: unknown) => caught)), openMeteoWhys.notJson);
  const moved = await standIn(t, () => ({ redirect: true }));
  assert.equal(openMeteoWhy(await fetchOpenMeteo(latitude, longitude, { base: moved.url }).catch((caught: unknown) => caught)), openMeteoWhys.redirect);
  assert.equal(openMeteoWhy(await fetchOpenMeteo(latitude, longitude, { base: "http://127.0.0.1:9" }).catch((caught: unknown) => caught)), openMeteoWhys.unreachable);
});

test("Open-Meteo's 7-day answer fits well inside ask.ts's 8 MB cap", () => {
  assert.ok(JSON.stringify(openMeteoBody()).length < 100_000);
});
