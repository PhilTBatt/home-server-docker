import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { homeDayView, isHomeDay } from "./wall-home-day.js";

const fromApi = { weather: "8\u00b0C and cloudy now; high 11\u00b0C, low 4\u00b0C", reminders: [{ text: "Stretch", at: "07:22" }, { text: "Bins out", at: "18:30" }] };

test("the API's home day, pasted from buildPicture's output, is accepted and shown with its weather and reminders", () => {
  assert.equal(isHomeDay(fromApi), true);
  assert.deepEqual(homeDayView(fromApi), { weather: "8\u00b0C and cloudy now; high 11\u00b0C, low 4\u00b0C", reminders: fromApi.reminders, quiet: "", calendar: null });
});

test("no forecast and no reminders still make a calm morning, saying so", () => {
  assert.deepEqual(homeDayView({ weather: null, reminders: [] }), { weather: "No forecast just now", reminders: [], quiet: "Nothing to remember today", calendar: null });
});

test("anything else is refused, so an office day or a bad picture shows the morning as before", () => {
  for (const bad of [undefined, null, [], {}, { weather: 3, reminders: [] }, { weather: null }, { weather: null, reminders: [{ text: "x", at: "7:22" }] }, { weather: null, reminders: [{ text: "x".repeat(29), at: "07:22" }] }, { weather: "x".repeat(121), reminders: [] }, { weather: null, reminders: Array(5).fill({ text: "x", at: "07:00" }) }]) assert.equal(homeDayView(bad), null, JSON.stringify(bad));
});

const withCalendar = { ...fromApi, calendar: { kind: "calendar-slot", state: "ok", why: null, guest: false, events: [{ time: null, until: null, title: "Bins", kind: "event", tentative: false, now: false }, { time: "09:30", until: "09:45", title: "Stand-up", kind: "event", tentative: false, now: true }, { time: "14:00", until: "14:30", title: "Dentist", kind: "event", tentative: false, now: false }], more: 0, tomorrow: 1 } };

test("with the calendar on, the home day's slot (pasted from buildPicture's output) shows what's left today and tomorrow's count; without it the slot stays hidden", () => {
  assert.equal(isHomeDay(withCalendar), true);
  assert.deepEqual(homeDayView(withCalendar)?.calendar, { lines: [{ when: "All day", title: "Bins", now: false, tentative: false }, { when: "Now", title: "Stand-up", now: true, tentative: false }, { when: "14:00", title: "Dentist", now: false, tentative: false }], more: "", tomorrow: "1 thing tomorrow", empty: "", problem: "" });
  assert.equal(homeDayView(fromApi)?.calendar, null);
  assert.equal(homeDayView({ ...fromApi, calendar: { ...withCalendar.calendar, kind: "calendar" } }), null, "a bad slot is refused with the rest");
});

test("the slot is in the home-day panel, with its list and its note", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const slot = html.slice(html.indexOf('<div id="morning-home-calendar"'), html.indexOf("</section>", html.indexOf('<div id="morning-home-calendar"')));
  for (const id of ["morning-home-events", "morning-home-calendar-note"]) assert.ok(slot.includes(`id="${id}"`), id);
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(js, /byId\("morning-home-calendar"\)\.hidden = calendar === null;/);
});
