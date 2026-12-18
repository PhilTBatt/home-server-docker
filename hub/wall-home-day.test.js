import assert from "node:assert/strict";
import { test } from "node:test";
import { isHomeDay } from "./wall-home-day.js";

const fromApi = { weather: "8\u00b0C and cloudy now; high 11\u00b0C, low 4\u00b0C", reminders: [{ text: "Stretch", at: "07:22" }, { text: "Bins out", at: "18:30" }] };

test("the API's home day, pasted from buildPicture's output, is accepted, and one with no forecast and no reminders too", () => {
  assert.equal(isHomeDay(fromApi), true);
  assert.equal(isHomeDay({ weather: null, reminders: [] }), true);
});

test("anything else is refused, so an office day or a bad picture isn't taken for a day at home", () => {
  for (const bad of [undefined, null, [], {}, { weather: 3, reminders: [] }, { weather: null }, { weather: null, reminders: [{ text: "x", at: "7:22" }] }, { weather: null, reminders: [{ text: "x".repeat(29), at: "07:22" }] }, { weather: "x".repeat(121), reminders: [] }, { weather: null, reminders: Array(5).fill({ text: "x", at: "07:00" }) }]) assert.equal(isHomeDay(bad), false, JSON.stringify(bad));
});

const withCalendar = { ...fromApi, calendar: { kind: "calendar-slot", state: "ok", why: null, guest: false, events: [{ time: null, until: null, title: "Bins", kind: "event", tentative: false, now: false }, { time: "09:30", until: "09:45", title: "Stand-up", kind: "event", tentative: false, now: true }, { time: "14:00", until: "14:30", title: "Dentist", kind: "event", tentative: false, now: false }], more: 0, tomorrow: 1 } };

test("with the calendar on, the home day's slot is checked with the rest", () => {
  assert.equal(isHomeDay(withCalendar), true);
  assert.equal(isHomeDay({ ...fromApi, calendar: { ...withCalendar.calendar, kind: "calendar" } }), false);
});
