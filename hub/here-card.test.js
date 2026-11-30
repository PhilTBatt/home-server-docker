// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { hereCard, hereClock, hereHoursShown, isHereReply } from "./here-card.js";

const now = Date.parse("2026-11-30T12:20:00Z");
const hours = Array.from({ length: 10 }, (_, index) => ({ at: new Date(Date.parse("2026-11-30T11:00:00Z") + index * 3_600_000).toISOString(), temp: 7.4 - index, feels: 5, rainChance: index * 10, rainMm: 0, sky: "rain", windMph: 9, gustMph: 20, day: true }));
const forecast = { source: "openmeteo", state: "ok", why: null, fetchedAt: "2026-11-30T12:01:00.000Z", stale: false, now: null, hours, days: [] };
const reply = JSON.parse(JSON.stringify({ on: true, where: "away", forecastFor: "here", why: null, lastSeen: "2026-11-30T12:04:00.000Z", forecast, summary: "7\u00b0C and rain now", home: "6\u00b0C and cloudy now", credit: "Weather data by Open-Meteo.com" }));

test("away, the card says it's the forecast for where you are, from when, the next 6 hours from this one, home's line and the credit", () => {
  assert.ok(isHereReply(reply));
  const view = hereCard(reply, now);
  assert.equal(view.where, "Away: the forecast for where you are (your phone's position from 12:04)");
  assert.equal(view.summary, "7\u00b0C and rain now");
  assert.equal(view.hours.length, hereHoursShown);
  assert.deepEqual(view.hours[0], { time: "12:00", temp: "6\u00b0", rain: "10%" });
  assert.deepEqual([view.home, view.credit, view.why, view.away], ["At home: 6\u00b0C and cloudy now", "Weather data by Open-Meteo.com", "", true]);
});

test("at home, unknown, guest, and away but not asked, the card says it's home's forecast and why", () => {
  const home = hereCard({ ...reply, where: "home", forecastFor: "home", why: "You're at home, so this is home's forecast and nothing was sent", summary: "6\u00b0C and cloudy now" }, now);
  assert.deepEqual([home.where, home.why, home.home, home.away], ["At home: home's forecast", "", "", false]);
  const unknown = hereCard({ ...reply, where: "unknown", forecastFor: "home", why: "Your phone's last position is over 2 hours old, so this is home's forecast" }, now);
  assert.deepEqual([unknown.where, unknown.why], ["Where you are isn't known: home's forecast", "Your phone's last position is over 2 hours old, so this is home's forecast"]);
  assert.equal(hereCard({ ...reply, where: "guest", forecastFor: "home", lastSeen: null }, now).where, "Guest mode: home's forecast");
  const held = hereCard({ ...reply, forecastFor: "home", why: "The hub asks for where you are at most once every 2 minutes, so this is home's forecast for now" }, now);
  assert.deepEqual([held.where, held.home], ["Away: home's forecast for now (your phone's position from 12:04)", ""]);
  assert.equal(hereCard({ ...reply, summary: null, forecast: null }, now).summary, "No forecast just now");
  assert.equal(hereClock("2026-07-01T12:00:00Z"), "13:00");
});

test("bad replies are refused", () => {
  const bad = [
    null,
    { ...reply, on: false },
    { ...reply, where: "office" },
    { ...reply, forecastFor: "there" },
    { ...reply, summary: "a\u202eb" },
    { ...reply, lastSeen: "soon" },
    { ...reply, credit: 3 },
    { ...reply, forecast: { ...forecast, hours: [{ ...hours[0], temp: 900 }] } },
    { ...reply, forecast: { ...forecast, stale: "no" } },
  ];
  for (const one of bad) assert.equal(isHereReply(one), false, JSON.stringify(one)?.slice(0, 80));
  assert.ok(isHereReply({ ...reply, forecast: null }));
});
