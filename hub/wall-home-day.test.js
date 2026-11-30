import assert from "node:assert/strict";
import { test } from "node:test";
import { homeDayView, isHomeDay } from "./wall-home-day.js";

const fromApi = { weather: "8\u00b0C and cloudy now; high 11\u00b0C, low 4\u00b0C", reminders: [{ text: "Stretch", at: "07:22" }, { text: "Bins out", at: "18:30" }] };

test("the API's home day, pasted from buildPicture's output, is accepted and shown with its weather and reminders", () => {
  assert.equal(isHomeDay(fromApi), true);
  assert.deepEqual(homeDayView(fromApi), { weather: "8\u00b0C and cloudy now; high 11\u00b0C, low 4\u00b0C", reminders: fromApi.reminders, quiet: "" });
});

test("no forecast and no reminders still make a calm morning, saying so", () => {
  assert.deepEqual(homeDayView({ weather: null, reminders: [] }), { weather: "No forecast just now", reminders: [], quiet: "Nothing to remember today" });
});

test("anything else is refused, so an office day or a bad picture shows the morning as before", () => {
  for (const bad of [undefined, null, [], {}, { weather: 3, reminders: [] }, { weather: null }, { weather: null, reminders: [{ text: "x", at: "7:22" }] }, { weather: null, reminders: [{ text: "x".repeat(29), at: "07:22" }] }, { weather: "x".repeat(121), reminders: [] }, { weather: null, reminders: Array(5).fill({ text: "x", at: "07:00" }) }]) assert.equal(homeDayView(bad), null, JSON.stringify(bad));
});
