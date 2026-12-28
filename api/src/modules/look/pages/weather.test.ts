import assert from "node:assert/strict";
import { test } from "node:test";
import type { ForecastDay, ForecastHour, ForecastRead } from "../../forecast/types.js";
import type { LookBody, LookPage } from "../types.js";
import { gameOn, weatherLook, type WeatherParts } from "./weather.js";

const hourMs = 3_600_000;
const evening = new Date("2026-12-22T18:24:00Z");
const ask = { tab: null, guest: false, now: evening, picked: null };
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function hours(change: (time: string, date: string) => Partial<ForecastHour> = () => ({}), count = 48): ForecastHour[] {
  return Array.from({ length: count }, (_, index) => {
    const at = new Date(Date.parse("2026-12-22T18:00:00.000Z") + index * hourMs).toISOString();
    return { at, temp: 4, feels: 1, rainChance: 5, rainMm: 0, sky: "cloudy", windMph: 6, gustMph: 14, day: false, ...change(clock.format(new Date(at)), at.slice(0, 10)) };
  });
}

const days: ForecastDay[] = [[6, 2, 80, "rain"], [5, -1, 10, "partly"], [3, -2, 5, "cloudy"], [2, -3, 5, "cloudy"], [4, -1, 20, "cloudy"], [6, 2, 40, "cloudy"], [8, 3, 35, "cloudy"]].map(([high, low, rainChance, sky], index) => {
  const date = new Date(Date.parse("2026-12-22T12:00:00Z") + index * 24 * hourMs).toISOString().slice(0, 10);
  return { date, high, low, rainChance, rainMm: 0, sky, sunrise: `${date}T08:22:00.000Z`, sunset: `${date}T15:45:00.000Z` } as ForecastDay;
});
const night = (time: string): Partial<ForecastHour> => (["21:00", "22:00", "23:00"].includes(time) ? { sky: "rain", rainChance: time === "22:00" ? 88 : 62, rainMm: time === "22:00" ? 2 : 0.5 } : time === "06:00" ? { temp: -1.2 } : {});

function readOf(more: Partial<ForecastRead["sources"][number]> = {}): () => ForecastRead {
  const list = more.hours ?? hours(night);
  return () => ({ on: true, chosen: "openmeteo", summary: null, credit: "Weather data by Open-Meteo.com", sources: [{ source: "openmeteo", state: "ok", why: null, fetchedAt: "2026-12-22T18:00:00.000Z", stale: false, now: list[0] ?? null, hours: list, days, ...more }] });
}

async function page(parts: WeatherParts, more: Partial<typeof ask> = {}): Promise<LookPage> {
  return (await weatherLook(parts)?.({ ...ask, ...more })) as LookPage;
}
const bodyIn = (from: LookPage, tab: string) => from.tabs.find((one) => one.id === tab)?.body as LookBody;

test("there's no weather page without a forecast", () => {
  assert.equal(weatherLook({}), undefined);
});

test("the four tabs say what the forecast says, each with its credit", async () => {
  const read = await page({ read: readOf() });
  assert.deepEqual(read.tabs.map((tab) => [tab.id, tab.name, tab.body?.big]), [["weather", "Now", "4\u00b0, dry"], ["tonight", "Tonight", "Rain at nine"], ["tomorrow", "Tomorrow", "5\u00b0 and bright"], ["week", "The week", "Cold and dry"]]);
  assert.ok(read.tabs.every((tab) => tab.body?.credit === "Weather data by Open-Meteo.com"));
  assert.equal(bodyIn(read, "tonight").sub, "Three hours of it, then frost by six.");
  assert.equal(bodyIn(read, "week").sub, "No snow forecast for Christmas.");
  assert.deepEqual((bodyIn(read, "week").draw as { on: number }).on, 3);
});

test("rain is only drawn when it's raining, or on the night or day it's likely", async () => {
  const wetOf = (from: LookPage, tab: string) => (bodyIn(from, tab).draw as { wet: number }).wet;
  const read = await page({ read: readOf() });
  assert.deepEqual([wetOf(read, "weather"), wetOf(read, "tonight"), wetOf(read, "tomorrow")], [0, 0.7, 0]);
  const maybe = await page({ read: readOf({ hours: hours((time) => (time === "21:00" ? { rainChance: 40, sky: "cloudy" } : {})) }) });
  assert.equal(wetOf(maybe, "tonight"), 0);
  const raining = await page({ read: readOf({ hours: hours((time, date) => (time === "18:00" && date === "2026-12-22" ? { sky: "drizzle", rainChance: 90 } : {})) }) });
  assert.equal(wetOf(raining, "weather"), 0.35);
});

test("a tomorrow that's only wet in the night is dry by day in its words and its drawing", async () => {
  const wetDays = days.map((day, index) => (index === 1 ? { ...day, sky: "rain" as const, rainChance: 85 } : day));
  const wetAt = (from: string, to: string) => hours((time, date) => (date === "2026-12-23" && time >= from && time < to ? { sky: "rain", rainChance: 85, rainMm: 1 } : {}));
  const night = bodyIn(await page({ read: readOf({ days: wetDays, hours: wetAt("03:00", "06:00") }) }), "tomorrow");
  assert.deepEqual([night.big, night.sub, (night.draw as { wet: number }).wet], ["5\u00b0 and dry", "Dry all day.", 0]);
  const noon = bodyIn(await page({ read: readOf({ days: wetDays, hours: wetAt("12:00", "14:00") }) }), "tomorrow");
  assert.deepEqual([noon.big, noon.sub, (noon.draw as { wet: number }).wet], ["5\u00b0 and wet", "Rain likely at midday.", 0.7]);
});

test("the line has each hour's clock and only the chances worth showing", async () => {
  const draw = bodyIn(await page({ read: readOf() }), "weather").draw as { hours: { hour: string; temp: number; rain: number | null }[]; night: boolean };
  assert.equal(draw.hours.length, 12);
  assert.deepEqual(draw.hours.slice(2, 5), [{ hour: "20", temp: 4, rain: null }, { hour: "21", temp: 4, rain: 62 }, { hour: "22", temp: 4, rain: 88 }]);
  assert.equal(draw.night, true);
});

test("fine for football is only said when the hours of the game are known dry and calm, and never to guests", async () => {
  const football = async () => ({ from: new Date("2026-12-22T19:00:00Z"), until: new Date("2026-12-22T20:00:00Z") });
  const sub = async (parts: WeatherParts, more = {}) => bodyIn(await page(parts, more), "weather").sub;
  assert.equal(await sub({ read: readOf(), football }), "Feels like 1\u00b0. Fine for football.");
  assert.equal(await sub({ read: readOf(), football }, { guest: true }), "Feels like 1\u00b0. Take a coat and an umbrella.");
  assert.equal(await sub({ read: readOf() }), "Feels like 1\u00b0. Take a coat and an umbrella.");
  for (const change of [{ rainChance: 45 }, { windMph: 25 }, { gustMph: 40 }, { rainChance: null, sky: "unknown" as const, rainMm: null }, { windMph: null }]) {
    assert.doesNotMatch(await sub({ read: readOf({ hours: hours((time) => (time === "19:00" ? change : {})) }), football }), /football/);
  }
  assert.doesNotMatch(await sub({ read: readOf({ hours: hours(() => ({}), 1) }), football }), /football/);
  assert.doesNotMatch(await sub({ read: readOf(), football: async () => ({ from: new Date("2026-12-22T17:00:00Z"), until: new Date("2026-12-22T18:00:00Z") }) }), /football/);
  assert.doesNotMatch(await sub({ read: readOf(), football: async () => Promise.reject(new Error("no")) }), /football/);
});

test("an old forecast says when it's from, a failed one with nothing says so, and one never read is waited for", async () => {
  assert.match(bodyIn(await page({ read: readOf({ state: "failed", why: "slow" }) }), "weather").sub, /Forecast from 18:00\.$/);
  const none = bodyIn(await page({ read: readOf({ state: "failed", why: "slow", now: null, hours: [], days: [] }) }), "tonight");
  assert.deepEqual([none.state, none.big, none.sub, none.draw], ["failed", "From the forecast", "It last worked at 18:00. I\u2019ll keep trying.", null]);
  const waiting = bodyIn(await page({ read: readOf({ state: "waiting", fetchedAt: null, now: null, hours: [], days: [] }) }), "week");
  assert.deepEqual([waiting.state, waiting.big], ["waiting", "Not yet"]);
});

test("a forecast with gaps in it is never called no answer: the week is said from the days it has, and a night with an hour missing says it can't tell", async () => {
  const blank = { high: null, low: null, rainChance: null, rainMm: null, sky: "unknown" as const };
  const last = days.map((day, index) => (index === 6 ? { ...day, ...blank } : day));
  const week = bodyIn(await page({ read: readOf({ days: last }) }, { now: new Date("2026-12-22T18:24:00Z") }), "week");
  assert.deepEqual([week.state, week.big, (week.draw as { days: unknown[] }).days.length], ["ok", "Cold and dry", 7]);
  const spring = (list: ForecastDay[]) => list.map((day, index) => ({ ...day, date: `2026-12-${26 + index}`.replace("2026-12-32", "2027-01-01") }));
  const later = { now: new Date("2026-12-26T18:24:00Z") };
  const sub = async (list: ForecastDay[]) => bodyIn(await page({ read: readOf({ days: spring(list), hours: [] }) }, later), "week").sub;
  assert.equal(await sub(last.slice(1)), "", "no rain likely isn't said with a day not known");
  assert.equal(await sub(last.map((day, index) => (index === 1 ? { ...day, rainChance: 90 } : day))), "Rain likely on two of the six days I know about.");
  const gap = bodyIn(await page({ read: readOf({ hours: hours((time) => (time === "02:00" ? { rainChance: null, rainMm: null, sky: "unknown" } : {})) }) }), "tonight");
  assert.deepEqual([gap.state, gap.kick, gap.big, gap.draw], ["empty", "Tonight", "Can\u2019t say yet", null]);
  const old = bodyIn(await page({ read: readOf({ stale: true, hours: [], now: null }) }), "tonight");
  assert.deepEqual([old.state, old.kick], ["failed", "No answer"]);
});

test("yesterday's column goes at midnight, even when the forecast is still the old one", async () => {
  const draw = bodyIn(await page({ read: readOf({ stale: true }) }, { now: new Date("2026-12-23T00:20:00Z") }), "week").draw as { days: { name: string }[] };
  assert.deepEqual(draw.days.map((day) => day.name), ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon"]);
});

test("the game is the first football still to finish, and nothing else in the day", () => {
  const at = (clock: string, until: string | null, football = true) => ({ football, at: clock, until, startMs: Date.parse(`2026-12-22T${clock}:00Z`) });
  assert.deepEqual(gameOn([at("12:30", "13:00", false), at("17:00", "18:00"), at("19:00", "20:30")], evening), { from: new Date("2026-12-22T19:00:00Z"), until: new Date("2026-12-22T20:30:00Z") });
  assert.deepEqual(gameOn([at("23:30", "00:30")], evening)?.until, new Date("2026-12-23T00:30:00Z"));
  assert.equal(gameOn([at("12:30", "13:00", false), at("17:00", null)], evening), null);
});
