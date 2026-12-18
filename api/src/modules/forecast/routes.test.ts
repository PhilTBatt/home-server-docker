import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { compareNote } from "./forecast.js";
import { compareOff, forecast, forecastOff } from "./routes.js";
import type { Forecast, ForecastCompare, ForecastRead } from "./types.js";

const shown: ForecastRead = { on: true, chosen: "openmeteo", sources: [], summary: "7\u00b0C and cloudy now", credit: "Weather data by Open-Meteo.com" };
const compared: ForecastCompare = { note: compareNote, since: null, hoursCompared: 0, leads: [] };
const stub: Forecast = { read: () => shown, compare: async () => compared, refresh: async () => undefined, start: () => () => undefined };

test("GET /forecast gives the last good read, kept from the browser's cache", async () => {
  const app = Fastify();
  app.register(forecast, { prefix: "/forecast", forecast: stub, compare: false });
  const reply = await app.inject({ method: "GET", url: "/forecast" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"]);
});

test("GET /forecast/compare is a 404 unless both sources are on, and says it shows disagreement, not accuracy", async () => {
  const one = Fastify();
  one.register(forecast, { prefix: "/forecast", forecast: stub, compare: false });
  const refused = await one.inject({ method: "GET", url: "/forecast/compare" });
  assert.deepEqual([refused.statusCode, refused.json()], [404, compareOff]);
  const both = Fastify();
  both.register(forecast, { prefix: "/forecast", forecast: stub, compare: true });
  const reply = await both.inject({ method: "GET", url: "/forecast/compare" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, compared, "no-store"]);
  assert.match(reply.json().note, /how much they disagree, not which is right/);
  assert.ok(!("readingNote" in reply.json()));
});

test("both routes are 404s saying the forecast needs its coordinates while they aren't set", async () => {
  const app = Fastify();
  app.register(forecast, { prefix: "/forecast", compare: true });
  for (const url of ["/forecast", "/forecast/compare"]) {
    const reply = await app.inject({ method: "GET", url });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The forecast is switched off: it needs FORECAST_LATITUDE and FORECAST_LONGITUDE" }]);
  }
  assert.ok(forecastOff.error.length <= 80 && compareOff.error.length <= 80);
});
