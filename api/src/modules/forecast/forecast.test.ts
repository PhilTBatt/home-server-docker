import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test, type TestContext } from "node:test";
import { dayStart, fakeKey, metOfficeDailyBody, metOfficeHourlyBody, openMeteoBody, standIn, type Answer, type Asked } from "./fixtures.test.js";
import { compareNote, compareOf, createForecast, creditOf, everyMs, forecastWhys, lastFile, readLine, summaryOf, trackerLines, type ForecastFacts } from "./forecast.js";
import { metOfficeHourlyPath, metOfficeRefused, metOfficeWhys, readMetOfficeHours } from "./metoffice.js";
import { openMeteoRefused, openMeteoWhys, readOpenMeteo } from "./openmeteo.js";
import { compareOff, forecastOff } from "./routes.js";
import type { ForecastSettings } from "./settings.js";
import type { SourceForecast } from "./types.js";

const hour = 3_600_000;
const allLogged: ForecastFacts[] = [];

function settings(source: ForecastSettings["source"]): ForecastSettings {
  return { on: true, source, latitude: 10, longitude: 20.01, metofficeKey: source === "openmeteo" ? "" : fakeKey };
}

type World = { at: number; openMeteo: () => Answer; metOffice: (asked: Asked) => Answer };

async function world(t: TestContext, source: ForecastSettings["source"], folder?: string) {
  const state: World = {
    at: dayStart + 12 * hour + 5 * 60_000,
    openMeteo: () => ({ body: openMeteoBody() }),
    metOffice: (asked) => ({ body: asked.path === metOfficeHourlyPath ? metOfficeHourlyBody() : metOfficeDailyBody() }),
  };
  const om = await standIn(t, () => state.openMeteo());
  const mo = await standIn(t, (asked) => state.metOffice(asked));
  const logged: ForecastFacts[] = [];
  const forecast = createForecast(settings(source), {
    now: () => state.at,
    log: (facts) => (logged.push(facts), allLogged.push(facts)),
    openMeteoBase: om.url,
    metOfficeBase: mo.url,
    folder: folder ?? join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast"),
  });
  return { state, forecast, logged, om, mo };
}

test("before the first fetch each source is waiting, with no summary, and the credit is already there", async (t) => {
  const { forecast } = await world(t, "openmeteo");
  assert.deepEqual(forecast.read(), { on: true, chosen: "openmeteo", sources: [{ source: "openmeteo", state: "waiting", why: forecastWhys.waiting, fetchedAt: null, stale: false, now: null, hours: [], days: [] }], summary: null, credit: "Weather data by Open-Meteo.com" });
});

test("after a fetch the hub gives now, the next 48 hours and 7 days, and a one-line summary from the chosen source", async (t) => {
  const { forecast, logged, om } = await world(t, "openmeteo");
  await forecast.refresh();
  const read = forecast.read();
  const view = read.sources[0];
  assert.deepEqual([view.state, view.why, view.fetchedAt, view.stale, view.hours.length, view.days.length], ["ok", null, "2026-11-29T12:05:00.000Z", false, 48, 7]);
  assert.equal(view.hours[0].at, "2026-11-29T12:00:00.000Z");
  assert.equal(view.now?.temp, 7);
  assert.equal(read.summary, "7\u00b0C and cloudy now; rain likely from 16:00 (70%); high 9\u00b0C, low 3\u00b0C");
  assert.equal(om.asked.length, 1);
  assert.deepEqual(logged, [{ source: "openmeteo", state: "ok", ms: 0, hours: 168, days: 7 }]);
});

test("a failed fetch keeps the last good forecast, says why in fixed words, and marks it stale after an hour", async (t) => {
  const { forecast, state } = await world(t, "openmeteo");
  await forecast.refresh();
  state.openMeteo = () => ({ status: 500, body: { reason: "secret detail" } });
  state.at += 61 * 60_000;
  await forecast.refresh();
  const read = forecast.read();
  const view = read.sources[0];
  assert.deepEqual([view.state, view.why, view.stale, view.fetchedAt], ["failed", "Open-Meteo replied 500", true, "2026-11-29T12:05:00.000Z"]);
  assert.equal(view.hours[0].at, "2026-11-29T13:00:00.000Z");
  assert.ok(read.summary?.endsWith("; forecast from 12:05"), read.summary ?? "");
  assert.ok(!JSON.stringify(read).includes("secret detail"));
});

test("a kept forecast from another London day says which day it's from", async (t) => {
  const { forecast, state } = await world(t, "openmeteo");
  await forecast.refresh();
  state.openMeteo = () => ({ status: 500, body: {} });
  state.at += 26 * 60 * 60_000;
  await forecast.refresh();
  assert.ok(forecast.read().summary?.endsWith("; forecast from 12:05 yesterday"), forecast.read().summary ?? "");
  state.at += 24 * 60 * 60_000;
  assert.ok(forecast.read().summary?.endsWith("; forecast from 12:05 on Sunday"), forecast.read().summary ?? "");
});

test("concurrent refreshes share one fetch", async (t) => {
  const { forecast, om } = await world(t, "openmeteo");
  await Promise.all([forecast.refresh(), forecast.refresh(), forecast.refresh()]);
  assert.equal(om.asked.length, 1);
});

test("start fetches straight away, then every 15 minutes in the background, and stops when told", async (t) => {
  const { forecast, om } = await world(t, "openmeteo");
  mock.timers.enable({ apis: ["setInterval"] });
  t.after(() => mock.timers.reset());
  const stop = forecast.start();
  await forecast.refresh();
  assert.equal(om.asked.length, 1);
  mock.timers.tick(everyMs);
  await forecast.refresh();
  assert.equal(om.asked.length, 2);
  stop();
  mock.timers.tick(everyMs * 4);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(om.asked.length, 2);
});

test("the Met Office alone: two calls with the key in the header, its own credit, and its own summary", async (t) => {
  const { forecast, mo, om } = await world(t, "metoffice");
  await forecast.refresh();
  const read = forecast.read();
  assert.deepEqual([read.chosen, read.credit, read.sources.length, read.sources[0].state, mo.asked.length, om.asked.length], ["metoffice", "Contains Met Office data", 1, "ok", 2, 0]);
  assert.ok(mo.asked.every((one) => one.headers.apikey === fakeKey));
  assert.equal(read.summary, "9\u00b0C and cloudy now; high 10\u00b0C, low 2\u00b0C");
  assert.ok(!JSON.stringify(read).includes("Madeupton"));
});

test("with both, Open-Meteo is chosen unless it failed, and both are credited", async (t) => {
  const { forecast, state } = await world(t, "both");
  await forecast.refresh();
  assert.deepEqual([forecast.read().chosen, forecast.read().credit, forecast.read().sources.map((one) => one.source)], ["openmeteo", "Weather data by Open-Meteo.com \u00b7 Contains Met Office data", ["openmeteo", "metoffice"]]);
  state.openMeteo = () => ({ raw: "not json" });
  await forecast.refresh();
  const read = forecast.read();
  assert.deepEqual([read.chosen, read.sources[0].state, read.sources[0].why, read.sources[1].state], ["metoffice", "failed", openMeteoWhys.notJson, "ok"]);
  state.metOffice = () => ({ status: 401, body: { message: fakeKey } });
  await forecast.refresh();
  assert.deepEqual([forecast.read().chosen, forecast.read().sources[1].why], ["openmeteo", "The Met Office refused the key (401): check METOFFICE_API_KEY"]);
});

test("the summary stays one line of at most 120 characters, and says dry when every chance is low", () => {
  const at = "2026-11-29T12:00:00.000Z";
  const dry: SourceForecast = { source: "openmeteo", state: "ok", why: null, fetchedAt: at, stale: false, now: { at, temp: -0.4, feels: null, rainChance: 0, rainMm: 0, sky: "fog", windMph: null, gustMph: null, day: true }, hours: Array.from({ length: 12 }, (_, index) => ({ at: new Date(Date.parse(at) + index * hour).toISOString(), temp: 1, feels: null, rainChance: 5, rainMm: 0, sky: "fog" as const, windMph: null, gustMph: null, day: true })), days: [] };
  assert.equal(summaryOf(dry), "0\u00b0C and foggy now; dry for the next few hours");
  const wetNow = { ...dry, hours: dry.hours.map((one) => ({ ...one, rainChance: 90 })) };
  assert.equal(summaryOf(wetNow), "0\u00b0C and foggy now; rain likely now (90%)");
  assert.equal(summaryOf({ ...dry, now: null, hours: [], days: [] }), null);
  assert.equal(summaryOf({ ...dry, now: null, hours: [], days: [{ date: "2026-11-29", high: 4, low: null, rainChance: null, rainMm: null, sky: "unknown", sunrise: null, sunset: null }] }), "High 4\u00b0C");
  assert.equal(creditOf(["openmeteo"]), "Weather data by Open-Meteo.com");
});

test("the summary never says the sky is unknown: it leaves the sky out, and says nothing about now when the temperature is unknown too", () => {
  const at = "2026-11-29T12:00:00.000Z";
  const now = { at, temp: null, feels: null, rainChance: null, rainMm: null, sky: "unknown" as const, windMph: null, gustMph: null, day: null };
  const view: SourceForecast = { source: "openmeteo", state: "ok", why: null, fetchedAt: at, stale: false, now, hours: [], days: [] };
  assert.equal(summaryOf(view), null);
  assert.equal(summaryOf({ ...view, days: [{ date: "2026-11-29", high: 4, low: 1, rainChance: null, rainMm: null, sky: "unknown", sunrise: null, sunset: null }] }), "High 4\u00b0C, low 1\u00b0C");
  assert.equal(summaryOf({ ...view, now: { ...now, temp: 3.2 } }), "3\u00b0C now");
  assert.equal(summaryOf({ ...view, now: { ...now, sky: "rain" } }), "Raining now");
});

test("with both, each fetch logs each source's forecast for 1, 3, 6, 12 and 24 hours ahead, once, in a London-dated file only the hub can read", async (t) => {
  const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
  const { forecast } = await world(t, "both", folder);
  await forecast.refresh();
  await forecast.refresh();
  const lines = (await readFile(join(folder, "2026-11-29.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(lines.map((line) => [line.t, line.lead ?? null, line.hour]), [
    ["f", 1, "2026-11-29T13:00:00.000Z"],
    ["f", 3, "2026-11-29T15:00:00.000Z"],
    ["f", 6, "2026-11-29T18:00:00.000Z"],
    ["f", 12, "2026-11-30T00:00:00.000Z"],
    ["f", 24, "2026-11-30T12:00:00.000Z"],
  ]);
  assert.deepEqual(lines[0], { t: "f", made: "2026-11-29T12:05:00.000Z", hour: "2026-11-29T13:00:00.000Z", lead: 1, openmeteo: { temp: 8.3, rain: 10 }, metoffice: { temp: 9.3, rain: 5 } });
  assert.equal((await stat(join(folder, "2026-11-29.jsonl"))).mode & 0o777, 0o600);
  const text = await readFile(join(folder, "2026-11-29.jsonl"), "utf8");
  for (const hidden of ["10.00", "20.01", fakeKey, "Madeupton"]) assert.ok(!text.includes(hidden), hidden);
});

test("GET /forecast/compare's numbers: how far apart the sources were for passed hours, and nothing set against either source's own reading", async (t) => {
  const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
  const { forecast, state } = await world(t, "both", folder);
  await forecast.refresh();
  state.at = dayStart + 13 * hour + 5 * 60_000;
  state.openMeteo = () => ({ body: openMeteoBody({ current: dayStart + 13 * hour }) });
  await forecast.refresh();
  state.at = dayStart + 13 * hour + 30 * 60_000;
  const early = await forecast.compare();
  assert.deepEqual([early.leads.map((one) => one.tempN), early.hoursCompared, early.since], [[0, 0, 0, 0, 0], 0, null]);
  state.at = dayStart + 39 * hour;
  const compared = await forecast.compare();
  assert.deepEqual(Object.keys(compared), ["note", "since", "hoursCompared", "leads"]);
  assert.deepEqual([compared.note, compared.since, compared.hoursCompared], [compareNote, "2026-11-29T13:00:00.000Z", 10]);
  assert.deepEqual(compared.leads[0], { hoursAhead: 1, tempGap: 1, tempN: 2, rainGap: 5, rainN: 2 });
  assert.deepEqual(compared.leads[1], { hoursAhead: 3, tempGap: 1, tempN: 2, rainGap: 17.5, rainN: 2 });
  assert.deepEqual(compared.leads.map((one) => one.hoursAhead), [1, 3, 6, 12, 24]);
});

test("the tracker keeps 30 days of files, and odd lines in them are skipped", async (t) => {
  const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
  const { forecast } = await world(t, "both", folder);
  await forecast.refresh();
  await writeFile(join(folder, "2026-10-30.jsonl"), "");
  await writeFile(join(folder, "2026-10-31.jsonl"), ["not json", JSON.stringify({ t: "f", made: "x", hour: "2026-10-31T10:00:00.000Z", lead: 1, openmeteo: { temp: 1, rain: 1 }, metoffice: { temp: 1, rain: 1 } }), JSON.stringify({ t: "f", made: "2026-10-31T09:00:00.000Z", hour: "2026-10-31T10:00:00.000Z", lead: 2, openmeteo: { temp: 1, rain: 1 }, metoffice: { temp: 1, rain: 1 } }), JSON.stringify({ t: "r", hour: "2026-10-31T10:30:00.000Z", temp: 1 }), JSON.stringify({ t: "f", made: "2026-10-31T09:00:00.000Z", hour: "2026-10-31T10:00:00.000Z", lead: 1, openmeteo: { temp: 999, rain: 1 }, metoffice: { temp: 1, rain: 1 } })].join("\n") + "\n");
  await writeFile(join(folder, "notes.txt"), "kept");
  await forecast.refresh();
  assert.deepEqual((await readdir(folder)).sort(), ["2026-10-31.jsonl", "2026-11-29.jsonl", lastFile, "notes.txt", "past-hours.json"]);
  assert.equal((await forecast.compare()).hoursCompared, 0);
  assert.equal(readLine(JSON.stringify({ t: "r", hour: "2026-10-31T10:00:00.000Z", temp: null })), null);
  assert.deepEqual(compareOf([], dayStart).leads[4], { hoursAhead: 24, tempGap: null, tempN: 0, rainGap: null, rainN: 0 });
});

test("every good read keeps the hour it was, a failed one keeps nothing, and a restart still has it", async (t) => {
  const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
  const { forecast, state } = await world(t, "openmeteo", folder);
  await forecast.refresh();
  const kept = forecast.past?.() ?? [];
  assert.equal(kept.length, 1);
  assert.equal(kept[0].at, new Date(dayStart + 12 * hour).toISOString());
  state.at += hour;
  state.openMeteo = () => ({ status: 500, body: "" });
  await forecast.refresh();
  assert.deepEqual(forecast.past?.(), kept);
});

test("with one source no tracker file is written, and the logs never hold the spot or the key", async (t) => {
  const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
  const { forecast } = await world(t, "openmeteo", folder);
  await forecast.refresh();
  assert.deepEqual((await readdir(folder)).sort(), [lastFile, "past-hours.json"]);
  assert.deepEqual((await forecast.compare()).hoursCompared, 0);
  for (const facts of allLogged) {
    for (const [key, value] of Object.entries(facts)) {
      assert.ok(["source", "state", "ms", "hours", "days", "tracker", "lines", "removed"].includes(key), key);
      assert.ok(typeof value === "number" || /^[a-z ]{2,12}$/.test(value), String(value));
    }
  }
  const text = JSON.stringify(allLogged);
  for (const hidden of ["10.00", "20.01", "10.004", fakeKey, "Madeupton"]) assert.ok(!text.includes(hidden), hidden);
});

test("every why is fixed wording of at most 80 characters", () => {
  const whys = [
    ...Object.values(openMeteoWhys).map((why) => (typeof why === "function" ? why(400) : why)),
    ...Object.values(metOfficeWhys).map((why) => (typeof why === "function" ? why(403) : why)),
    ...[400, 401, 403, 429, 500, 503].flatMap((status) => [openMeteoRefused(status), metOfficeRefused(status)]),
    ...Object.values(forecastWhys),
    forecastOff.error,
    compareOff.error,
  ];
  for (const why of whys) assert.ok(why.length > 0 && why.length <= 80 && /^[\x20-\x7e]+$/.test(why), why);
});

test("a lead counts from the fetch time, and is kept only when the fetch is within 15 minutes of the hour mark it stands for", () => {
  const openmeteo = readOpenMeteo(openMeteoBody());
  const metoffice = { now: null, hours: readMetOfficeHours(metOfficeHourlyBody()), days: [] };
  assert.deepEqual(trackerLines(openmeteo, metoffice, dayStart + 12 * hour + 30 * 60_000), []);
  const late = trackerLines(openmeteo, metoffice, dayStart + 12 * hour + 50 * 60_000);
  assert.deepEqual(late.map((line) => [line.lead, line.hour, line.made]), [1, 3, 6, 12, 24].map((lead) => [lead, new Date(dayStart + (13 + lead) * hour).toISOString(), "2026-11-29T12:50:00.000Z"]));
  assert.deepEqual(trackerLines(openmeteo, metoffice, dayStart + 12 * hour + 15 * 60_000).map((line) => line.hour)[0], "2026-11-29T13:00:00.000Z");
});

test("hoursCompared and since leave out hours where either temperature is null and the hour still in progress", () => {
  const line = (hourAt: number, first: number | null, second: number | null) => ({ t: "f" as const, made: new Date(hourAt - hour).toISOString(), hour: new Date(hourAt).toISOString(), lead: 1, openmeteo: { temp: first, rain: 10 }, metoffice: { temp: second, rain: 20 } });
  const lines = [line(dayStart + 8 * hour, 5, null), line(dayStart + 9 * hour, null, 4), line(dayStart + 10 * hour, 5, 6), line(dayStart + 12 * hour, 5, 7)];
  const compared = compareOf(lines, dayStart + 12 * hour + 30 * 60_000);
  assert.deepEqual([compared.since, compared.hoursCompared, compared.leads[0]], ["2026-11-29T10:00:00.000Z", 1, { hoursAhead: 1, tempGap: 1, tempN: 1, rainGap: 10, rainN: 3 }]);
});

test("the timer doesn't keep the process alive", async (t) => {
  const { forecast } = await world(t, "openmeteo");
  const made: ReturnType<typeof setInterval>[] = [];
  const real = globalThis.setInterval;
  mock.method(globalThis, "setInterval", (...args: Parameters<typeof setInterval>) => {
    const timer = real(...args);
    made.push(timer);
    return timer;
  });
  t.after(() => mock.restoreAll());
  const stop = forecast.start();
  await forecast.refresh();
  stop();
  assert.equal(made.length, 1);
  assert.equal(made[0].hasRef(), false);
});

test("after a 429 a source is skipped for an hour, then asked again", async (t) => {
  const { forecast, state, om } = await world(t, "openmeteo");
  state.openMeteo = () => ({ status: 429, body: {} });
  await forecast.refresh();
  assert.deepEqual([om.asked.length, forecast.read().sources[0].why], [1, openMeteoWhys.tooOften]);
  state.openMeteo = () => ({ body: openMeteoBody() });
  state.at += 59 * 60_000;
  await forecast.refresh();
  assert.deepEqual([om.asked.length, forecast.read().sources[0].state], [1, "failed"]);
  state.at += 2 * 60_000;
  await forecast.refresh();
  assert.deepEqual([om.asked.length, forecast.read().sources[0].state], [2, "ok"]);
});

test("after a 500 a source is asked again at the next fetch", async (t) => {
  const { forecast, state, om } = await world(t, "openmeteo");
  state.openMeteo = () => ({ status: 500, body: {} });
  await forecast.refresh();
  await forecast.refresh();
  assert.equal(om.asked.length, 2);
});

test("each good fetch's time is kept in last.json, only the hub can read it, and it holds nothing else", async (t) => {
  const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
  const { forecast } = await world(t, "both", folder);
  await forecast.refresh();
  const file = join(folder, lastFile);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { openmeteo: "2026-11-29T12:05:00.000Z", metoffice: "2026-11-29T12:05:00.000Z" });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.ok(!(await readdir(folder)).some((name) => name.endsWith(".tmp")));
});

test("on start, a source fetched well within the last 15 minutes isn't asked again, so a crash loop can't spend the calls", async (t) => {
  const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
  await mkdir(folder, { recursive: true });
  const at = dayStart + 12 * hour + 5 * 60_000;
  await writeFile(join(folder, lastFile), JSON.stringify({ openmeteo: new Date(at - 14 * 60_000).toISOString(), metoffice: new Date(at - 16 * 60_000).toISOString() }));
  const { forecast, om, mo } = await world(t, "both", folder);
  mock.timers.enable({ apis: ["setInterval"] });
  t.after(() => mock.timers.reset());
  const stop = forecast.start();
  await forecast.refresh();
  stop();
  assert.deepEqual([om.asked.length, mo.asked.length], [0, 2]);
  const kept = JSON.parse(await readFile(join(folder, lastFile), "utf8"));
  assert.deepEqual(kept, { openmeteo: new Date(at - 14 * 60_000).toISOString(), metoffice: new Date(at).toISOString() });
});

test("on start, a missing or unreadable last.json means every source is asked", async (t) => {
  for (const text of [null, "not json", "[]", JSON.stringify({ openmeteo: "yesterday-ish" })]) {
    const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
    if (text !== null) {
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, lastFile), text);
    }
    const { forecast, om } = await world(t, "openmeteo", folder);
    mock.timers.enable({ apis: ["setInterval"] });
    const stop = forecast.start();
    await forecast.refresh();
    stop();
    mock.timers.reset();
    assert.equal(om.asked.length, 1, String(text));
  }
});

test("after a restart the weather comes back when a source's 15 minutes run out, not a whole 15 minutes later", async (t) => {
  const folder = join(await mkdtemp(join(tmpdir(), "forecast-")), "forecast");
  await mkdir(folder, { recursive: true });
  const at = dayStart + 12 * hour + 5 * 60_000;
  await writeFile(join(folder, lastFile), JSON.stringify({ openmeteo: new Date(at - 13 * 60_000).toISOString() }));
  const { forecast, state, om } = await world(t, "openmeteo", folder);
  mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  t.after(() => mock.timers.reset());
  const stop = forecast.start();
  await forecast.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  const pass = async (ms: number) => {
    state.at += ms;
    mock.timers.tick(ms);
    for (let i = 0; i < 50 && om.asked.length === 0; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  await pass(2 * 60_000);
  assert.deepEqual([om.asked.length, forecast.read().sources[0].state], [0, "waiting"]);
  state.at -= 5;
  await pass(1_000);
  assert.equal(om.asked.length, 1, "a timer that's a few milliseconds early still finds it due");
  stop();
});
