import assert from "node:assert/strict";
import { test } from "node:test";
import { dayStart, fakeKey, latitude, longitude, metOfficeDailyBody, metOfficeHourlyBody, standIn } from "./fixtures.test.js";
import { fetchMetOffice, metOfficeDailyPath, metOfficeHourlyPath, metOfficeUrl, metOfficeWhy, metOfficeWhys, readMetOfficeDays, readMetOfficeHours } from "./metoffice.js";

test("the hub asks the DataHub's Global Spot hourly and daily points with the spot rounded, and without the place's name", () => {
  const url = new URL(metOfficeUrl(metOfficeHourlyPath, latitude, longitude));
  assert.equal(`${url.origin}${url.pathname}`, "https://data.hub.api.metoffice.gov.uk/sitespecific/v0/point/hourly");
  assert.deepEqual(Object.fromEntries(url.searchParams), { latitude: "10.00", longitude: "20.01", excludeParameterMetadata: "true", includeLocationName: "false" });
  assert.equal(new URL(metOfficeUrl(metOfficeDailyPath, latitude, longitude)).pathname, "/sitespecific/v0/point/daily");
  assert.ok(!url.href.includes(fakeKey));
});

test("Met Office hours: m/s become mph, codes become skies, null stays unknown, and the place's name is never kept", () => {
  const body = metOfficeHourlyBody({ temp: (index) => (index === 2 ? null : 6.04) });
  const hours = readMetOfficeHours(body);
  assert.equal(hours.length, 49);
  assert.deepEqual(hours[16], { at: "2026-11-29T16:00:00.000Z", temp: 6, feels: 4.1, rainChance: 40, rainMm: 2.5, sky: "heavy-rain", windMph: 10, gustMph: 22, day: null });
  assert.equal(hours[2].temp, null);
  assert.ok(!JSON.stringify(hours).includes("Madeupton"));
});

test("Met Office days: day max and night min, the day's code or else the night's, London dates", () => {
  const days = readMetOfficeDays(metOfficeDailyBody());
  assert.deepEqual(days[0], { date: "2026-11-29", high: 10, low: 2, rainChance: 60, rainMm: null, sky: "rain", sunrise: null, sunset: null });
  assert.equal(days[1].sky, "clear");
  assert.equal(days[7].high, null);
  assert.ok(!JSON.stringify(days).includes("Madeupton"));
});

test("odd Met Office shapes are a fixed why", () => {
  for (const odd of [null, {}, { features: [] }, { features: [{ properties: {} }] }, { features: [{ properties: { timeSeries: [{ time: "yesterday" }] } }] }]) assert.throws(() => readMetOfficeHours(odd), { message: metOfficeWhys.odd });
});

test("a stand-in DataHub gets the key only in the apikey header, twice per fetch, and its refusals become fixed whys", async (t) => {
  const { asked, url } = await standIn(t, (one) => ({ body: one.path === metOfficeHourlyPath ? metOfficeHourlyBody() : metOfficeDailyBody() }));
  const read = await fetchMetOffice(latitude, longitude, fakeKey, { base: url, now: () => dayStart + 12.5 * 3_600_000 });
  assert.deepEqual(asked.map((one) => one.path).sort(), [metOfficeDailyPath, metOfficeHourlyPath]);
  assert.ok(asked.every((one) => one.headers.apikey === fakeKey && !one.query.toString().includes(fakeKey)));
  assert.equal(read.now?.at, "2026-11-29T12:00:00.000Z");
  assert.equal(read.days.length, 8);
  for (const [status, why] of [[401, "The Met Office refused the key (401): check METOFFICE_API_KEY"], [403, "The Met Office refused the key (403): check METOFFICE_API_KEY"], [429, metOfficeWhys.tooOften], [503, "The Met Office replied 503"]] as const) {
    const refusing = await standIn(t, () => ({ status, body: { message: `bad key ${fakeKey}` } }));
    assert.equal(metOfficeWhy(await fetchMetOffice(latitude, longitude, fakeKey, { base: refusing.url }).catch((caught: unknown) => caught)), why);
  }
  assert.equal(metOfficeWhy(await fetchMetOffice(latitude, longitude, fakeKey, { base: "http://127.0.0.1:9" }).catch((caught: unknown) => caught)), metOfficeWhys.unreachable);
  const notJson = await standIn(t, () => ({ raw: "nope" }));
  assert.equal(metOfficeWhy(await fetchMetOffice(latitude, longitude, fakeKey, { base: notJson.url }).catch((caught: unknown) => caught)), metOfficeWhys.notJson);
});
