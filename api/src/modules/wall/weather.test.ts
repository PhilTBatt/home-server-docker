import assert from "node:assert/strict";
import { test } from "node:test";
import type { ForecastHour, ForecastRead, SourceForecast } from "../forecast/types.js";
import { intensityOf, mostWeatherSummary, mostWeatherWhy, weatherDaysShown, weatherHoursShown, weatherPage, weatherSkies, weatherTop, weatherWhys } from "./weather.js";

const at = new Date("2026-11-30T07:20:00.000Z");

function hour(index: number, fields: Partial<ForecastHour> = {}): ForecastHour {
  return { at: new Date(Date.parse("2026-11-30T07:00:00.000Z") + index * 3_600_000).toISOString(), temp: 5.4 + index * 0.5, feels: 3.2, rainChance: 70, rainMm: 0.6, sky: "rain", windMph: 11.6, gustMph: 24.4, day: null, ...fields };
}

function view(fields: Partial<SourceForecast> = {}): SourceForecast {
  const days = Array.from({ length: 9 }, (_, index) => {
    const date = new Date(Date.parse("2026-11-30T12:00:00.000Z") + index * 86_400_000).toISOString().slice(0, 10);
    return { date, high: 9.6, low: -0.4, rainChance: 55, rainMm: 3.1, sky: "showers" as const, sunrise: index === 0 ? "2026-11-30T07:43:00.000Z" : null, sunset: index === 0 ? "2026-11-30T15:56:00.000Z" : null };
  });
  return { source: "openmeteo", state: "ok", why: null, fetchedAt: "2026-11-30T07:15:00.000Z", stale: false, now: hour(0, { at: "2026-11-30T07:15:00.000Z", day: false }), hours: Array.from({ length: 48 }, (_, index) => hour(index)), days, ...fields };
}

function read(one: SourceForecast = view(), fields: Partial<ForecastRead> = {}): ForecastRead {
  return { on: true, chosen: one.source, sources: [one], summary: "5\u00b0C and raining now; rain likely now (70%); high 10\u00b0C, low 0\u00b0C", credit: "Weather data by Open-Meteo.com", ...fields };
}

test("the weather page gives now, the next 12 hours, 7 days, the sun's times, the credit and when it was fetched, all trimmed to what it draws", () => {
  const page = weatherPage(read(), at);
  assert.equal(page.kind, "weather");
  assert.deepEqual([page.state, page.why, page.source, page.credit, page.fetchedAt, page.stale], ["ok", null, "openmeteo", "Weather data by Open-Meteo.com", "2026-11-30T07:15:00.000Z", false]);
  assert.deepEqual(page.now, { temp: 5, feels: 3, sky: "rain", windMph: 12, gustMph: 24, rainChance: 70, day: false });
  assert.equal(page.hours.length, weatherHoursShown);
  assert.deepEqual(page.hours[0], { time: "07:00", temp: 5, sky: "rain", rainChance: 70, day: false });
  assert.deepEqual(page.hours[1], { time: "08:00", temp: 6, sky: "rain", rainChance: 70, day: true }, "with no day flag, daylight comes from today's sunrise and sunset");
  assert.equal(page.hours[9].day, false);
  assert.equal(page.days.length, weatherDaysShown);
  assert.deepEqual(page.days[0], { date: "2026-11-30", name: "Today", high: 10, low: 0, sky: "showers", rainChance: 55 });
  assert.deepEqual(page.days.map((day) => day.name), ["Today", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.deepEqual([page.sunrise, page.sunset], ["07:43", "15:56"]);
  assert.equal(page.summary, read().summary);
  assert.deepEqual(Object.keys(page).sort(), ["credit", "days", "fetchedAt", "hours", "kind", "now", "source", "stale", "state", "summary", "sunrise", "sunset", "why"]);
});

test("London time for the hours and the sun, in summer too", () => {
  const summer = view({ hours: [hour(0, { at: "2026-07-01T11:00:00.000Z" })], days: [{ date: "2026-07-01", high: 24, low: 14, rainChance: 0, rainMm: 0, sky: "clear", sunrise: "2026-07-01T03:45:00.000Z", sunset: "2026-07-01T20:21:00.000Z" }] });
  const page = weatherPage(read(summer), new Date("2026-07-01T11:30:00.000Z"));
  assert.deepEqual([page.hours[0].time, page.sunrise, page.sunset, page.days[0].name], ["12:00", "04:45", "21:21", "Today"]);
});

test("a stale or failed forecast says so plainly and keeps what it had, and the why is the source's fixed words", () => {
  const failed = weatherPage(read(view({ state: "failed", why: "couldn't reach Open-Meteo", stale: true })), at);
  assert.deepEqual([failed.state, failed.why, failed.stale, failed.hours.length], ["failed", "couldn't reach Open-Meteo", true, 12]);
  const long = weatherPage(read(view({ state: "failed", why: "x".repeat(200) }), { summary: "y".repeat(300) }), at);
  assert.equal(long.why?.length, mostWeatherWhy);
  assert.equal(long.summary?.length, mostWeatherSummary);
  const waiting = weatherPage(read(view({ state: "waiting", why: "The hub hasn't asked yet", fetchedAt: null, now: null, hours: [], days: [] }), { summary: null }), at);
  assert.deepEqual(waiting, { kind: "weather", state: "waiting", why: "The hub hasn't asked yet", source: "openmeteo", credit: "Weather data by Open-Meteo.com", fetchedAt: null, stale: false, summary: null, now: null, hours: [], days: [], sunrise: null, sunset: null });
  const off = weatherPage(null, at);
  assert.deepEqual([off.state, off.why, off.source, off.now, off.hours, off.days], ["off", weatherWhys.off, null, null, [], []]);
  assert.ok(off.why !== null && off.why.length <= mostWeatherWhy);
});

test("with both sources the page shows the chosen one and only its credit", () => {
  const met = view({ source: "metoffice", days: [], now: null });
  const page = weatherPage({ on: true, chosen: "metoffice", sources: [view(), met], summary: null, credit: "Weather data by Open-Meteo.com \u00b7 Contains Met Office data" }, at);
  assert.deepEqual([page.source, page.credit, page.now, page.sunrise], ["metoffice", "Contains Met Office data", null, null]);
});

test("odd numbers and skies become null and unknown, never a broken page", () => {
  const odd = view({ now: hour(0, { temp: Number.NaN, feels: 200, windMph: -3, gustMph: 400, rainChance: 101, sky: "lava" as never, day: "yes" as never }), hours: [hour(0, { at: "not a time" }), hour(1)] });
  const page = weatherPage(read(odd), at);
  assert.deepEqual(page.now, { temp: null, feels: null, sky: "unknown", windMph: null, gustMph: null, rainChance: null, day: false });
  assert.equal(page.hours.length, 1, "an hour without a time is dropped");
  assert.equal(weatherPage(read(view({ now: hour(0, { temp: -0.3 }) })), at).now?.temp, 0);
  assert.ok(Object.is(weatherPage(read(view({ now: hour(0, { temp: -0.3 }) })), at).now?.temp, 0), "never -0");
});

test("the top edge gets just the sky, how hard it's falling, the wind, day or night and whether ripples are on", () => {
  assert.deepEqual(weatherTop(read(), true, at), { sky: "rain", intensity: 1, windMph: 12, day: false, ripples: true });
  assert.deepEqual(weatherTop(read(), false, at).ripples, false);
  const sunny = view({ now: hour(0, { at: "2026-11-30T12:00:00.000Z", sky: "clear", rainMm: 0, day: null }) });
  assert.deepEqual(weatherTop(read(sunny), false, new Date("2026-11-30T12:05:00.000Z")), { sky: "clear", intensity: 0, windMph: 12, day: true, ripples: false });
  const nothing = { sky: "unknown", intensity: 0, windMph: null, day: null, ripples: true };
  assert.deepEqual(weatherTop(null, true, at), nothing);
  assert.deepEqual(weatherTop(read(view({ stale: true })), true, at), nothing, "a stale forecast draws nothing rather than old weather");
  assert.deepEqual(weatherTop(read(view({ now: null })), true, at), nothing);
  assert.deepEqual(weatherTop(read(view({ now: hour(0, { sky: "unknown" }) })), true, at), nothing);
  assert.deepEqual(Object.keys(weatherTop(read(), true, at)).sort(), ["day", "intensity", "ripples", "sky", "windMph"]);
});

test("intensity is 0 when dry, from rain mm an hour (snow on its own scale), and from the sky when the amount isn't known", () => {
  for (const sky of ["clear", "partly", "cloudy", "fog", "unknown"] as const) assert.equal(intensityOf(sky, 5), 0, sky);
  assert.deepEqual([0, 0.1, 1.9, 2, 9.9, 10, 30].map((mm) => intensityOf("rain", mm)), [1, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([0, 0.4, 0.5, 1.9, 2].map((mm) => intensityOf("snow", mm)), [1, 1, 2, 2, 3]);
  assert.deepEqual([0.2, 20].map((mm) => intensityOf("heavy-rain", mm)), [2, 3]);
  assert.deepEqual(["drizzle", "rain", "heavy-rain", "showers", "thunder", "sleet", "hail", "snow"].map((sky) => intensityOf(sky as never, null)), [1, 2, 3, 2, 3, 2, 2, 2]);
  assert.equal(weatherSkies.length, 13);
});

type Shape = "text80" | "text120" | "clock" | "instant" | "date" | "boolean" | "day" | "temp" | "mph" | "chance" | "sky" | readonly string[] | { readonly [key: string]: Shape } | { readonly list: Shape; readonly most: number } | { readonly orNull: Shape };

const temp = { orNull: "temp" } as const;
const mph = { orNull: "mph" } as const;
const chance = { orNull: "chance" } as const;
const day = { orNull: "day" } as const;
const hubShape: Shape = {
  kind: ["weather"],
  state: ["ok", "waiting", "failed", "off"],
  why: { orNull: "text80" },
  source: { orNull: ["openmeteo", "metoffice"] },
  credit: "text80",
  fetchedAt: { orNull: "instant" },
  stale: "boolean",
  summary: { orNull: "text120" },
  now: { orNull: { temp, feels: temp, sky: "sky", windMph: mph, gustMph: mph, rainChance: chance, day } },
  hours: { list: { time: "clock", temp, sky: "sky", rainChance: chance, day }, most: 12 },
  days: { list: { date: "date", name: ["Today", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], high: temp, low: temp, sky: "sky", rainChance: chance }, most: 7 },
  sunrise: { orNull: "clock" },
  sunset: { orNull: "clock" },
};

function whole(value: unknown, low: number, high: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= low && value <= high;
}

function fits(value: unknown, shape: Shape, where: string): void {
  if (Array.isArray(shape)) return assert.ok(shape.includes(value as string), `${where}: ${String(value)}`);
  if (typeof shape === "string") {
    const ok = {
      text80: typeof value === "string" && value.length > 0 && value.length <= 80,
      text120: typeof value === "string" && value.length > 0 && value.length <= 120,
      clock: typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
      instant: typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)),
      date: typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value),
      boolean: typeof value === "boolean",
      day: typeof value === "boolean",
      temp: whole(value, -90, 60),
      mph: whole(value, 0, 300),
      chance: whole(value, 0, 100),
      sky: weatherSkies.includes(value as never),
    }[shape];
    return assert.ok(ok, `${where}: ${JSON.stringify(value)} is not ${shape}`);
  }
  const record = shape as Record<string, Shape>;
  if ("orNull" in record) return value === null ? undefined : fits(value, record.orNull, where);
  if ("list" in record && "most" in record && Object.keys(record).length === 2) {
    assert.ok(Array.isArray(value) && value.length <= (record.most as unknown as number), `${where} is a list of at most ${String(record.most)}`);
    return (value as unknown[]).forEach((one, i) => fits(one, record.list, `${where}[${i}]`));
  }
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value), `${where} is an object`);
  assert.deepEqual(Object.keys(value).sort(), Object.keys(record).sort(), `${where} has exactly the keys the hub takes`);
  for (const key of Object.keys(record)) fits((value as Record<string, unknown>)[key], record[key], `${where}.${key}`);
}

test("every weather page has exactly the keys and types of the fixture in hub/wall-weather.test.js, so the wall takes it", () => {
  const pages = [
    weatherPage(read(), at),
    weatherPage(read(view({ state: "failed", why: "couldn't reach Open-Meteo", stale: true })), at),
    weatherPage(read(view({ state: "waiting", why: "The hub hasn't asked yet", fetchedAt: null, now: null, hours: [], days: [] }), { summary: null }), at),
    weatherPage(null, at),
    weatherPage(read(view({ now: hour(0, { temp: Number.NaN, feels: 200, windMph: -3, gustMph: 400, rainChance: 101, sky: "lava" as never }) })), at),
    weatherPage(read(view({ source: "metoffice" })), new Date("2026-07-01T11:30:00.000Z")),
  ];
  for (const [i, page] of pages.entries()) fits(page, hubShape, `page ${i}`);
  const full = pages[0];
  assert.ok(full.now !== null && full.hours.length === 12 && full.days.length === 7 && full.sunrise !== null && full.summary !== null, "the realistic page fills every part");
});
