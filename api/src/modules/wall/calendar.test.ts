import assert from "node:assert/strict";
import { test } from "node:test";
import { byDay, readEvent, type CalendarEvent, type CalendarRead } from "../google/calendar.js";
import { calendarPage, calendarSlot, slotEventsMost, wallCalendarDays, wallEventsPerDay } from "./calendar.js";

const timed = (summary: string, start: string, end: string, extra: Record<string, unknown> = {}) => ({ status: "confirmed", summary, start: { dateTime: start }, end: { dateTime: end }, ...extra });
const allDay = (summary: string, start: string, end: string, extra: Record<string, unknown> = {}) => ({ status: "confirmed", summary, start: { date: start }, end: { date: end }, ...extra });

const events = [
  readEvent(timed("Stand-up", "2026-11-30T09:30:00Z", "2026-11-30T09:45:00Z"), "a"),
  readEvent(timed("Dentist", "2026-11-30T14:00:00Z", "2026-11-30T14:30:00Z", { location: "Somewhere" }), "b"),
  readEvent(allDay("Bins", "2026-11-30", "2026-12-01"), "a"),
  readEvent(timed("Book club", "2026-12-01T19:00:00Z", "2026-12-01T20:00:00Z", { attendees: [{ self: true, responseStatus: "tentative" }] }), "a"),
  readEvent(allDay("Away", "2026-12-02", "2026-12-05", { eventType: "outOfOffice" }), "b"),
  readEvent(timed("Overnight", "2026-12-02T22:00:00Z", "2026-12-03T06:00:00Z"), "a"),
].filter((event): event is CalendarEvent => event !== null);

export const sampleRead: CalendarRead = { source: { state: "ok", why: null }, at: "2026-11-30T08:00:00.000Z", today: "2026-11-30", timeZone: "Europe/London", accounts: [{ id: "a", label: "Home", state: "ok", why: null, more: false }, { id: "b", label: "Work", state: "ok", why: null, more: false }], days: byDay(events, "2026-11-30", 7) };

test("the calendar page shows 4 days of at most 6 events each, in London times, without places", () => {
  const page = calendarPage(sampleRead, false);
  assert.deepEqual([wallCalendarDays, wallEventsPerDay], [4, 6]);
  assert.deepEqual(Object.keys(page), ["kind", "source", "at", "guest", "today", "accounts", "days"]);
  assert.deepEqual([page.kind, page.guest, page.today, page.days.length], ["calendar", false, "2026-11-30", 4]);
  assert.deepEqual(page.accounts, [{ id: "a", label: "Home", state: "ok" }, { id: "b", label: "Work", state: "ok" }]);
  assert.deepEqual(page.days[0], { date: "2026-11-30", more: 0, events: [{ time: null, until: null, title: "Bins", kind: "event", tentative: false, account: "a", multiDay: false }, { time: "09:30", until: "09:45", title: "Stand-up", kind: "event", tentative: false, account: "a", multiDay: false }, { time: "14:00", until: "14:30", title: "Dentist", kind: "event", tentative: false, account: "b", multiDay: false }] });
  assert.deepEqual(page.days[1].events, [{ time: "19:00", until: "20:00", title: "Book club", kind: "event", tentative: true, account: "a", multiDay: false }]);
  assert.deepEqual(page.days[2].events.map((one) => [one.title, one.time, one.until, one.multiDay, one.kind]), [["Away", null, null, true, "out-of-office"], ["Overnight", "22:00", null, true, "event"]]);
  assert.deepEqual(page.days[3].events.map((one) => [one.title, one.time, one.until]), [["Away", null, null]], "an overnight event shows only on the day it starts");
  assert.ok(!JSON.stringify(page).includes("Somewhere"), "places never reach the wall");
  for (const day of page.days) for (const event of day.events) assert.deepEqual(Object.keys(event), ["time", "until", "title", "kind", "tentative", "account", "multiDay"]);
});

test("in guest mode the page keeps times and kinds but no titles or labels", () => {
  const page = calendarPage(sampleRead, true);
  assert.equal(page.guest, true);
  assert.ok(page.days.every((day) => day.events.every((event) => event.title === null)));
  assert.deepEqual(page.accounts.map((one) => one.label), [null, null]);
  for (const words of ["Dentist", "Bins", "Home", "Work"]) assert.ok(!JSON.stringify(page).includes(words), words);
});

test("a crowded day counts what's left off", () => {
  const many = Array.from({ length: 9 }, (_, i) => readEvent(timed(`E${i}`, `2026-11-30T1${i}:00:00Z`, `2026-11-30T1${i}:30:00Z`), "a") as CalendarEvent);
  const page = calendarPage({ ...sampleRead, days: byDay(many, "2026-11-30", 4) }, false);
  assert.deepEqual([page.days[0].events.length, page.days[0].more], [6, 3]);
});

test("the morning's calendar slot is today's events not yet over, up to 4, with what's on now and tomorrow's count", () => {
  const slot = calendarSlot(sampleRead, false, new Date("2026-11-30T09:40:00Z"));
  assert.equal(slotEventsMost, 4);
  assert.deepEqual(slot, { kind: "calendar-slot", state: "ok", why: null, guest: false, events: [{ time: null, until: null, title: "Bins", kind: "event", tentative: false, now: false }, { time: "09:30", until: "09:45", title: "Stand-up", kind: "event", tentative: false, now: true }, { time: "14:00", until: "14:30", title: "Dentist", kind: "event", tentative: false, now: false }], more: 0, tomorrow: 1 });
  assert.deepEqual(calendarSlot(sampleRead, false, new Date("2026-11-30T15:00:00Z")).events.map((one) => one.title), ["Bins"]);
  assert.ok(calendarSlot(sampleRead, true, new Date("2026-11-30T09:00:00Z")).events.every((one) => one.title === null));
  assert.deepEqual(calendarSlot({ ...sampleRead, source: { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" }, days: [] }, false, new Date("2026-11-30T09:00:00Z")), { kind: "calendar-slot", state: "failed", why: "No Google account is signed in yet: open google.html on the hub", guest: false, events: [], more: 0, tomorrow: 0 });
});

export const hubFixture = '{"kind":"calendar","source":{"state":"ok","why":null},"at":"2026-11-30T08:00:00.000Z","guest":false,"today":"2026-11-30","accounts":[{"id":"a","label":"Home","state":"ok"},{"id":"b","label":"Work","state":"ok"}],"days":[{"date":"2026-11-30","events":[{"time":null,"until":null,"title":"Bins","kind":"event","tentative":false,"account":"a","multiDay":false},{"time":"09:30","until":"09:45","title":"Stand-up","kind":"event","tentative":false,"account":"a","multiDay":false},{"time":"14:00","until":"14:30","title":"Dentist","kind":"event","tentative":false,"account":"b","multiDay":false}],"more":0},{"date":"2026-12-01","events":[{"time":"19:00","until":"20:00","title":"Book club","kind":"event","tentative":true,"account":"a","multiDay":false}],"more":0},{"date":"2026-12-02","events":[{"time":null,"until":null,"title":"Away","kind":"out-of-office","tentative":false,"account":"b","multiDay":true},{"time":"22:00","until":null,"title":"Overnight","kind":"event","tentative":false,"account":"a","multiDay":true}],"more":0},{"date":"2026-12-03","events":[{"time":null,"until":null,"title":"Away","kind":"out-of-office","tentative":false,"account":"b","multiDay":true}],"more":0}]}';

test("the fixture pasted in hub/wall-calendar.test.js is this page's real output", () => {
  assert.equal(JSON.stringify(calendarPage(sampleRead, false)), hubFixture);
});
