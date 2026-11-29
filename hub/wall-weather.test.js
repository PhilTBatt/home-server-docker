// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { chart, dayKeys, headlineOf, hourKeys, iconFor, isDaytime, isWeatherPage, most, nowKeys, pageKeys, tiles, weatherView } from "./wall-weather.js";
import { pageGroups } from "./wall-pages.js";
import { detailPages } from "./wall-cards.js";

/** @type {import("./wall-weather.js").WeatherPage} */
const fromTheApi = {
  kind: "weather",
  state: "ok",
  why: null,
  source: "openmeteo",
  credit: "Weather data by Open-Meteo.com",
  fetchedAt: "2026-11-30T07:15:00.000Z",
  stale: false,
  summary: "4\u00b0C and drizzle now; rain likely this morning (85%); high 9\u00b0C, low 2\u00b0C",
  now: { temp: 4, feels: 2, sky: "drizzle", windMph: 13, gustMph: 30, rainChance: 65, day: false },
  hours: [
    { time: "07:00", temp: 5, sky: "drizzle", rainChance: 65, day: false },
    { time: "08:00", temp: 5, sky: "rain", rainChance: 80, day: true },
    { time: "09:00", temp: 5, sky: "heavy-rain", rainChance: 85, day: true },
    { time: "10:00", temp: 6, sky: "rain", rainChance: 70, day: true },
    { time: "11:00", temp: 7, sky: "showers", rainChance: 45, day: true },
    { time: "12:00", temp: 8, sky: "cloudy", rainChance: 30, day: true },
    { time: "13:00", temp: 9, sky: "partly", rainChance: 20, day: true },
    { time: "14:00", temp: 9, sky: "partly", rainChance: 15, day: true },
    { time: "15:00", temp: 8, sky: "clear", rainChance: 10, day: true },
    { time: "16:00", temp: 8, sky: "clear", rainChance: 10, day: false },
    { time: "17:00", temp: 7, sky: "cloudy", rainChance: 15, day: false },
    { time: "18:00", temp: 6, sky: "cloudy", rainChance: 25, day: false },
  ],
  days: [
    { date: "2026-11-30", name: "Today", high: 9, low: 2, sky: "rain", rainChance: 85 },
    { date: "2026-12-01", name: "Tue", high: 8, low: 1, sky: "showers", rainChance: 60 },
    { date: "2026-12-02", name: "Wed", high: 8, low: 0, sky: "cloudy", rainChance: 25 },
    { date: "2026-12-03", name: "Thu", high: 7, low: -1, sky: "partly", rainChance: 10 },
    { date: "2026-12-04", name: "Fri", high: 6, low: -2, sky: "snow", rainChance: 55 },
    { date: "2026-12-05", name: "Sat", high: 5, low: -3, sky: "clear", rainChance: 0 },
    { date: "2026-12-06", name: "Sun", high: 4, low: -4, sky: "fog", rainChance: 5 },
  ],
  sunrise: "07:43",
  sunset: "15:56",
};

/**
 * @param {Partial<import("./wall-weather.js").WeatherPage>} [over]
 * @returns {import("./wall-weather.js").WeatherPage}
 */
function page(over = {}) {
  return { ...structuredClone(fromTheApi), ...over };
}

test("the API's real weather page, pasted from weatherPage(), is taken as it is", () => {
  assert.equal(isWeatherPage(fromTheApi), true);
  assert.deepEqual(Object.keys(fromTheApi).sort(), pageKeys);
  assert.deepEqual(Object.keys(/** @type {object} */ (fromTheApi.now)).sort(), nowKeys);
  assert.deepEqual(Object.keys(fromTheApi.hours[0]).sort(), hourKeys);
  assert.deepEqual(Object.keys(fromTheApi.days[0]).sort(), dayKeys);
  assert.equal(isWeatherPage(page({ state: "waiting", why: "The hub hasn't asked yet", fetchedAt: null, summary: null, now: null, hours: [], days: [], sunrise: null, sunset: null })), true);
  assert.equal(isWeatherPage(page({ state: "failed", why: "couldn't reach Open-Meteo", stale: true })), true);
  assert.equal(isWeatherPage(page({ state: "off", why: "The hub had no forecast to read", source: null, fetchedAt: null, summary: null, now: null, hours: [], days: [], sunrise: null, sunset: null })), true);
  assert.equal(isWeatherPage(page({ source: "metoffice", credit: "Contains Met Office data" })), true);
});

test("anything that isn't the API's shape is refused", () => {
  const good = page();
  const hour = good.hours[0];
  const day = good.days[0];
  const now = /** @type {import("./wall-weather.js").WeatherNow} */ (good.now);
  const { why: _why, ...noWhy } = good;
  const { name: _name, ...noName } = day;
  for (const bad of [
    null,
    [],
    { ...good, kind: "network" },
    { ...good, extra: 1 },
    noWhy,
    { ...good, stale: "no" },
    { ...good, state: "fine" },
    { ...good, why: "" },
    { ...good, why: "x".repeat(most.why + 1) },
    { ...good, summary: "y".repeat(most.summary + 1) },
    { ...good, source: "bbc" },
    { ...good, credit: "" },
    { ...good, credit: "x".repeat(most.credit + 1) },
    { ...good, credit: "Weather\u200b data" },
    { ...good, fetchedAt: "yesterday" },
    { ...good, sunrise: "2026-11-30T07:43:00.000Z" },
    { ...good, sunset: "24:00" },
    { ...good, sunrise: 7 },
    { ...good, hours: [...good.hours, hour] },
    { ...good, days: [...good.days, day] },
    { ...good, hours: [{ ...hour, at: "2026-11-30T07:00:00.000Z" }] },
    { ...good, hours: [{ ...hour, time: "7:00" }] },
    { ...good, hours: [{ ...hour, sky: "sunny" }] },
    { ...good, hours: [{ ...hour, temp: 61 }] },
    { ...good, hours: [{ ...hour, temp: 5.5 }] },
    { ...good, hours: [{ ...hour, temp: Number.NaN }] },
    { ...good, hours: [{ ...hour, rainChance: 101 }] },
    { ...good, hours: [{ ...hour, rainChance: 12.5 }] },
    { ...good, hours: [{ ...hour, day: "yes" }] },
    { ...good, days: [{ ...day, date: "28 Nov" }] },
    { ...good, days: [{ ...day, date: "2026-02-30" }] },
    { ...good, days: [noName] },
    { ...good, days: [{ ...day, name: "Monday" }] },
    { ...good, days: [{ ...day, low: -91 }] },
    { ...good, now: { ...now, windMph: -1 } },
    { ...good, now: { ...now, gustMph: 301 } },
    { ...good, now: { ...now, feels: "cold" } },
    { ...good, now: { ...now, at: "2026-11-30T07:15:00.000Z" } },
    { ...good, hours: "none" },
  ]) assert.equal(isWeatherPage(bad), false, JSON.stringify(bad)?.slice(0, 120));
  for (const fine of [{ ...good, days: [{ ...day, low: -90, high: 60 }] }, { ...good, now: { ...now, windMph: 300, gustMph: 0 } }]) assert.equal(isWeatherPage(fine), true);
});

test("the page shows now, the next 12 hours as a temperature line and rain bars, and 7 days, with the API's London times and day names", () => {
  const view = weatherView(page());
  assert.equal(view.mode, "full");
  assert.equal(view.state, "ok");
  assert.equal(view.temp, "4\u00b0");
  assert.equal(view.headline, "Dry from 12:00");
  assert.equal(view.source, "Fetched 07:15");
  assert.equal(view.hours.length, 12);
  assert.deepEqual(view.hours.map((hour) => hour.label), fromTheApi.hours.map((hour) => hour.time));
  assert.deepEqual(view.hours.map((hour) => hour.x), Array.from({ length: 12 }, (_, i) => chart.left + i * chart.step));
  assert.ok(view.hours.every((hour) => hour.dotY >= chart.tempTop && hour.dotY <= chart.tempBottom));
  assert.equal(view.hours[0].dotY, chart.tempBottom);
  assert.equal(view.hours[6].dotY, chart.tempTop);
  assert.deepEqual(view.hours.filter((hour) => hour.warmest).map((hour) => hour.label), ["13:00", "14:00"]);
  assert.deepEqual([view.hours[1].rain, view.hours[1].rainShown, view.hours[7].rainShown], ["80%", true, false]);
  assert.equal(view.hours[2].barHeight, Math.round(0.85 * chart.barMost));
  assert.equal(view.hours[2].barY + view.hours[2].barHeight, chart.base);
  assert.deepEqual(view.hours.map((hour) => hour.icon), ["rain", "rain", "rain", "rain", "rain", "cloud", "sun", "sun", "sun", "night", "cloud", "cloud"], "day and night come from the API's day flag");
  assert.equal(view.line.split(" ").length, 12);
  assert.deepEqual(view.now, { kicker: "Take a coat", coat: true, title: "Drizzle, feels like 2\u00b0", lines: ["Wind 13 mph, gusts 30 mph", "65% chance of rain", "Sunrise 07:43 \u00b7 sunset 15:56"] });
  assert.deepEqual(view.days.map((day) => day.name), ["Today", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.deepEqual(view.days[0], { name: "Today", icon: "rain", high: "9\u00b0", low: "2\u00b0", rain: "85%", wet: true, x: tiles.dayLeft });
  assert.ok(view.days[6].x + tiles.dayWidth <= 1240, "the days fit on the wall");
  assert.equal(view.credit, "Weather data by Open-Meteo.com");
  assert.equal(view.fetched, "Fetched 07:15, asked every 15 minutes");
  assert.equal(view.empty, "");
});

test("a clear day reads as dry, with no coat", () => {
  const clear = page({ now: { temp: 14, feels: 14, sky: "clear", windMph: 4, gustMph: 4, rainChance: 0, day: true }, hours: page().hours.map((hour) => ({ ...hour, sky: "clear", rainChance: 0 })) });
  const view = weatherView(clear);
  assert.equal(view.headline, "Dry for the next 12 hours");
  assert.deepEqual(view.now, { kicker: "Right now", coat: false, title: "Clear, 14\u00b0", lines: ["Wind 4 mph", "0% chance of rain", "Sunrise 07:43 \u00b7 sunset 15:56"] });
  assert.ok(view.hours.every((hour) => hour.barHeight === 4 && !hour.rainShown));
});

test("stale, waiting and failed are said plainly with the why, and the credit always stays", () => {
  const stale = weatherView(page({ stale: true }));
  assert.equal(stale.stale, true);
  assert.equal(stale.source, "Stale: the last good forecast is from 07:15");
  assert.equal(stale.fetched, "Stale, last fetched 07:15, asked every 15 minutes");
  const waiting = weatherView(page({ state: "waiting", why: "The hub hasn't asked yet", fetchedAt: null, summary: null, now: null, hours: [], days: [], sunrise: null, sunset: null }));
  assert.deepEqual([waiting.mode, waiting.temp, waiting.headline, waiting.source, waiting.failed], ["empty", "\u2013", "Waiting", "Waiting for the first forecast", false]);
  assert.equal(waiting.empty, "Waiting for the first forecast. The hub hasn't asked yet. It asks every 15 minutes.");
  assert.equal(waiting.credit, "Weather data by Open-Meteo.com");
  const failed = weatherView(page({ state: "failed", why: "couldn't reach Open-Meteo", fetchedAt: null, now: null, hours: [], days: [], sunrise: null, sunset: null }));
  assert.deepEqual([failed.mode, failed.headline, failed.source, failed.failed, failed.stale], ["empty", "Not read", "The forecast couldn't be read", true, true]);
  assert.equal(failed.empty, "The forecast couldn't be read. Couldn't reach Open-Meteo. The hub asks again every 15 minutes.");
  assert.equal(failed.fetched, "Couldn't reach Open-Meteo, asked every 15 minutes");
  assert.equal(failed.credit, "Weather data by Open-Meteo.com");
  const kept = weatherView(page({ state: "failed", why: "couldn't reach Open-Meteo", stale: true }));
  assert.deepEqual([kept.mode, kept.source, kept.fetched, kept.empty], ["full", "Stale: the last good forecast is from 07:15", "Couldn't reach Open-Meteo \u00b7 last fetched 07:15, asked every 15 minutes", ""]);
  const off = weatherView(page({ state: "off", why: "The hub had no forecast to read", source: null, fetchedAt: null, summary: null, now: null, hours: [], days: [], sunrise: null, sunset: null }));
  assert.deepEqual([off.mode, off.headline, off.empty, off.credit], ["empty", "No forecast", "No forecast to show. The hub had no forecast to read.", "Weather data by Open-Meteo.com"]);
});

test("headlines find the first change in the next hours", () => {
  const dryNow = page({ now: { temp: 6, feels: 6, sky: "cloudy", windMph: 3, gustMph: null, rainChance: 10, day: true }, hours: page().hours.map((hour, i) => ({ ...hour, sky: i < 3 ? "cloudy" : "snow", rainChance: 10 })) });
  assert.equal(headlineOf(dryNow), "Snow from 10:00");
  const wet = page({ hours: page().hours.map((hour) => ({ ...hour, sky: "rain", rainChance: 80 })) });
  assert.equal(headlineOf(wet), "Wet for the next 12 hours");
  assert.equal(headlineOf(page({ hours: [] })), "Drizzle");
  assert.equal(weatherView(page({ now: { temp: 5, feels: null, sky: "fog", windMph: null, gustMph: null, rainChance: null, day: null } })).now.lines.length, 1);
});

test("icons follow the sky and the sun", () => {
  assert.deepEqual(["clear", "partly", "cloudy", "fog", "drizzle", "showers", "heavy-rain", "hail", "sleet", "snow", "thunder", "unknown"].map((sky) => iconFor(/** @type {import("./wall-weather.js").Sky} */ (sky), true)), ["sun", "sun", "cloud", "fog", "rain", "rain", "rain", "rain", "snow", "snow", "thunder", "none"]);
  assert.equal(iconFor("clear", false), "night");
  assert.equal(isDaytime("12:00", "07:43", "15:56"), true);
  assert.equal(isDaytime("17:00", "07:43", "15:56"), false);
  assert.equal(isDaytime("03:00", null, null), false);
  const unsure = weatherView(page({ hours: [{ time: "17:00", temp: 6, sky: "clear", rainChance: 0, day: null }] }));
  assert.equal(unsure.hours[0].icon, "night", "with no day flag, the API's sunrise and sunset decide");
});

test("the weather page has a group on the map of maps and asks for its details", () => {
  assert.ok(pageGroups.find((group) => group.name === "Your day")?.ids.includes("weather"));
  assert.ok(detailPages.includes("weather"));
});

test("the weather page and the top edge are wired into the wall with their own class names", () => {
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(js, /stage\.classList\.toggle\("weathered", shown\)/);
  assert.match(js, /"watching-media", "weathered"\];/);
  const section = /<section id="weather"[\s\S]*?<\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^wx-/, one);
  assert.match(html, /<div id="stage" class="stage">\n\s*<canvas id="wx-top" class="wx-top" width="1280" height="90" aria-hidden="true" hidden><\/canvas>/, "the top edge is the stage's first child, so it sits behind everything");
  const madeIn = js.slice(js.indexOf("function weatherIcon"), js.indexOf("function drawPointer"));
  for (const name of madeIn.match(/made\("[a-z]+", [`"][^`"$]*/g) ?? []) for (const one of name.replace(/^made\("[a-z]+", [`"]?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^wx-/, one);
  for (const name of madeIn.match(/line\(`?"?[a-z- ]+/g) ?? []) for (const one of name.replace(/^line\(`?"?/, "").split(" ").filter((word) => word !== "")) assert.match(one, /^wx-/, one);
  assert.doesNotMatch(madeIn, /innerHTML|srcdoc|https?:|setAttribute\("style"/);
  assert.equal((css.match(/\.weathered\b/g) ?? []).length, (css.match(/\.stage\.weathered\b/g) ?? []).length, "the stage word is used only on the stage");
  const before = css.slice(0, css.indexOf(".wx-top {"));
  assert.doesNotMatch(before, /\.wx-|weathered/, "no wx- class was in wall.css before");
  const weatherCss = css.slice(css.indexOf(".wx-top {"));
  for (const block of weatherCss.split("}").filter((one) => /animation:\s*wx-/.test(one) && !/@media/.test(one))) assert.match(block, /animation-play-state: paused/, block);
  assert.match(weatherCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(weatherCss, /url\(|@import|font-face/);
});
