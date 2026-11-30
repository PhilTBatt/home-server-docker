import assert from "node:assert/strict";
import { test } from "node:test";
import type { Reminder } from "../reminders/reminders.js";
import { byDay, readEvent, type CalendarEvent, type CalendarRead } from "../google/calendar.js";
import { buildPicture, homeRemindersMost, todaysReminders, type WallSources } from "./picture.js";

const monday = new Date("2026-11-30T07:02:00Z");
const alerts = { days: ["mon", "wed"], start: 420, end: 510, reminder: 405 };

function reminder(fields: Partial<Reminder>): Reminder {
  return { id: "0123456789abcdef", text: "Stretch", kind: "reminder", mode: null, first: "2026-11-30T07:00:00Z", at: "2026-11-30T07:22:00Z", repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-11-30T06:52:00Z", ...fields };
}

function sources(office: boolean | undefined, asked: { trains: number }): WallSources {
  return {
    problems: async () => [],
    backup: async () => ({ lastRun: null, lastSuccess: null }),
    trains: async () => (asked.trains++, { from: "AAA", to: "B", departures: [{ due: "07:14", expected: "On time", platform: "2", cancelled: false, reason: null, destination: null }], buses: 0, messages: [] }),
    reminders: () => [reminder({}), reminder({ text: "Bins out", at: "2026-11-30T18:30:00Z" }), reminder({ text: "Tomorrow's", at: "2026-12-01T09:00:00Z" })],
    weather: () => "8\u00b0C and cloudy now; high 11\u00b0C, low 4\u00b0C",
    ...(office === undefined ? {} : { officeDay: () => office }),
  };
}

test("with OFFICE_DAYS empty the picture is as before: the train, the morning phase and no home day", async () => {
  const asked = { trains: 0 };
  const picture = await buildPicture(sources(undefined, asked), { speaking: "wobble", trainAlerts: alerts }, monday);
  assert.equal(asked.trains, 1);
  assert.notEqual(picture.train, null);
  assert.equal(picture.phase, "morning");
  assert.ok(picture.items.some((item) => item.key === "train"));
  assert.equal("homeDay" in picture, false);
});

test("on an office day the train and the morning phase show as now, with no home day", async () => {
  const asked = { trains: 0 };
  const picture = await buildPicture(sources(true, asked), { speaking: "wobble", trainAlerts: alerts }, monday);
  assert.equal(asked.trains, 1);
  assert.equal(picture.train?.leaves, "07:14");
  assert.equal(picture.phase, "morning");
  assert.equal("homeDay" in picture, false);
});

test("on a home day the board isn't asked, the journey card and train stay away, the morning is calm, and today's weather and reminders come instead", async () => {
  const asked = { trains: 0 };
  const picture = await buildPicture(sources(false, asked), { speaking: "wobble", trainAlerts: alerts }, monday);
  assert.equal(asked.trains, 0);
  assert.equal(picture.train, null);
  assert.ok(!picture.items.some((item) => item.key === "train"));
  assert.equal(picture.phase, "daytime");
  assert.deepEqual(picture.homeDay, { weather: "8\u00b0C and cloudy now; high 11\u00b0C, low 4\u00b0C", reminders: [{ text: "Stretch", at: "07:22" }, { text: "Bins out", at: "18:30" }] });
});

test("bedtime stays bedtime on a home day, and a home day with no weather or reminders still says so", async () => {
  const asked = { trains: 0 };
  const bedtime = await buildPicture({ ...sources(false, asked), mode: () => ({ mode: "bedtime", since: "2026-11-30T00:00:00Z", until: null, by: "phone", held: 0 }) }, { speaking: "wobble", trainAlerts: alerts }, monday);
  assert.equal(bedtime.phase, "bedtime");
  const bare = await buildPicture({ problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), officeDay: () => false, weather: () => { throw new Error("no forecast"); } }, { speaking: "wobble", trainAlerts: null }, monday);
  assert.deepEqual(bare.homeDay, { weather: null, reminders: [] });
});

test("today's reminders are today's in London, still to come, soonest first, at most four, with London times", () => {
  const list = [
    reminder({ text: "Gone", at: "2026-11-30T06:00:00Z" }),
    reminder({ text: "Late", at: "2026-11-30T23:30:00Z" }),
    reminder({ text: "Snoozed", at: null, snoozedTo: "2026-11-30T08:00:00Z" }),
    reminder({ text: "Mode", kind: "mode" }),
    ...["A", "B", "C", "D"].map((text, i) => reminder({ text, at: `2026-11-30T1${i}:00:00Z` })),
  ];
  assert.deepEqual(todaysReminders(list, monday), [{ text: "Snoozed", at: "08:00" }, { text: "A", at: "10:00" }, { text: "B", at: "11:00" }, { text: "C", at: "12:00" }]);
  assert.equal(homeRemindersMost, 4);
  const summer = new Date("2027-06-01T07:00:00Z");
  assert.deepEqual(todaysReminders([reminder({ text: "Midnight", at: "2027-06-01T23:30:00Z" })], summer), [], "23:30 UTC in summer is tomorrow in London");
});

const calendarEvents = [
  readEvent({ status: "confirmed", summary: "Stand-up", start: { dateTime: "2026-11-30T09:30:00Z" }, end: { dateTime: "2026-11-30T09:45:00Z" } }, "a"),
  readEvent({ status: "confirmed", summary: "Dentist", start: { dateTime: "2026-11-30T14:00:00Z" }, end: { dateTime: "2026-11-30T14:30:00Z" } }, "b"),
  readEvent({ status: "confirmed", summary: "Bins", start: { date: "2026-11-30" }, end: { date: "2026-12-01" } }, "a"),
  readEvent({ status: "confirmed", summary: "Book club", start: { dateTime: "2026-12-01T19:00:00Z" }, end: { dateTime: "2026-12-01T20:00:00Z" } }, "a"),
].filter((event): event is CalendarEvent => event !== null);
const sampleRead: CalendarRead = { source: { state: "ok", why: null }, at: "2026-11-30T08:00:00.000Z", today: "2026-11-30", timeZone: "Europe/London", accounts: [{ id: "a", label: "Home", state: "ok", why: null, more: false }], days: byDay(calendarEvents, "2026-11-30", 2) };

test("with the calendar on, a home day's morning carries patch 108's calendar slot (titles only outside guest mode); an office day never asks Google", async () => {
  const asked = { trains: 0, calendar: 0 };
  const calendar = async () => (asked.calendar++, sampleRead);
  const at = new Date("2026-11-30T09:40:00Z");
  const home = await buildPicture({ ...sources(false, asked), calendar }, { speaking: "wobble", trainAlerts: alerts }, at);
  assert.deepEqual(Object.keys(home.homeDay ?? {}), ["weather", "reminders", "calendar"]);
  assert.deepEqual(home.homeDay?.calendar, { kind: "calendar-slot", state: "ok", why: null, guest: false, events: [{ time: null, until: null, title: "Bins", kind: "event", tentative: false, now: false }, { time: "09:30", until: "09:45", title: "Stand-up", kind: "event", tentative: false, now: true }, { time: "14:00", until: "14:30", title: "Dentist", kind: "event", tentative: false, now: false }], more: 0, tomorrow: 1 });
  const guest = await buildPicture({ ...sources(false, asked), calendar, mode: () => ({ mode: "guest", since: "2026-11-30T09:00:00Z", until: null, by: "phone", held: 0 }) }, { speaking: "wobble", trainAlerts: alerts }, at);
  assert.equal(guest.homeDay?.calendar?.guest, true);
  assert.ok(guest.homeDay?.calendar?.events.every((one) => one.title === null));
  assert.equal(asked.calendar, 2);
  const office = await buildPicture({ ...sources(true, asked), calendar }, { speaking: "wobble", trainAlerts: alerts }, at);
  assert.equal("homeDay" in office, false);
  assert.equal(asked.calendar, 2, "not asked on an office day");
  const slow = await buildPicture({ ...sources(false, asked), calendar: () => new Promise(() => undefined) }, { speaking: "wobble", trainAlerts: alerts, waitMs: 20 }, at);
  assert.deepEqual(Object.keys(slow.homeDay ?? {}), ["weather", "reminders"], "a slow or failed read leaves the slot hidden");
});

test("in guest mode a home day's reminders are [] (their words never reach the wall), and the weather still shows", async () => {
  const asked = { trains: 0 };
  const guest = await buildPicture({ ...sources(false, asked), mode: () => ({ mode: "guest", since: "2026-11-30T06:00:00Z", until: null, by: "phone", held: 0 }) }, { speaking: "wobble", trainAlerts: alerts }, monday);
  assert.deepEqual(guest.homeDay, { weather: "8°C and cloudy now; high 11°C, low 4°C", reminders: [] });
  assert.ok(!JSON.stringify(guest.homeDay).includes("Bins out"));
});
