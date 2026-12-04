import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import type { ForecastHour, ForecastRead, SourceForecast } from "../forecast/types.js";
import { byDay, readEvent, type CalendarEvent, type CalendarRead } from "../google/calendar.js";
import type { MailRead } from "../google/gmail.js";
import type { MorningPhase, MorningView } from "../morning/morning.js";
import type { Reminder } from "../reminders/reminders.js";
import { morningDayOf, morningRainHours, morningShown, morningShownPhases, morningWeather } from "./morning-day.js";
import { buildPicture, type PictureSettings, type WallSources } from "./picture.js";

const at = new Date("2026-11-30T07:00:00.000Z");
const wallToken = "test-wall-token-0123456789abcdef0123";
const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
const both: PictureSettings = { speaking: "wobble", trainAlerts: null, preact: true, morningR9: true };

function hour(index: number, fields: Partial<ForecastHour> = {}): ForecastHour {
  return { at: new Date(Date.parse("2026-11-30T07:00:00.000Z") + index * 3_600_000).toISOString(), temp: 5.4, feels: 3.2, rainChance: 70 - index * 10, rainMm: 0.6, sky: "rain", windMph: 11.6, gustMph: 24.4, day: null, ...fields };
}

function forecastRead(fields: Partial<SourceForecast> = {}): ForecastRead {
  const one: SourceForecast = { source: "openmeteo", state: "ok", why: null, fetchedAt: "2026-11-30T06:55:00.000Z", stale: false, now: hour(0), hours: Array.from({ length: 24 }, (_, index) => hour(index)), days: [], ...fields };
  return { on: true, chosen: "openmeteo", sources: [one], summary: "5°C and rain now", credit: "Weather data by Open-Meteo.com" };
}

const calendarEvents = [readEvent({ status: "confirmed", summary: "Stand-up", start: { dateTime: "2026-11-30T09:30:00Z" }, end: { dateTime: "2026-11-30T09:45:00Z" } }, "a")].filter((event): event is CalendarEvent => event !== null);
const calendarRead: CalendarRead = { source: { state: "ok", why: null }, at: "2026-11-30T06:58:00.000Z", today: "2026-11-30", timeZone: "Europe/London", accounts: [{ id: "a", label: "Home", state: "ok", why: null, more: false }], days: byDay(calendarEvents, "2026-11-30", 2) };
const mailRead: MailRead = {
  source: { state: "ok", why: null },
  at: "2026-11-30T06:59:00.000Z",
  accounts: [
    { id: "a", label: "Home", state: "ok", why: null, unread: 3, more: 0, messages: [{ from: "Corner Shop", subject: "Your order", at: "2026-11-30T06:00:00.000Z" }] },
    { id: "b", label: "Work", state: "no-access", why: "sign out, then sign in again and tick the Gmail box", unread: null, more: 0, messages: [] },
  ],
};

function reminder(fields: Partial<Reminder>): Reminder {
  return { id: "0123456789abcdef", text: "Laptop charger", kind: "reminder", mode: null, first: "2026-11-30T07:00:00Z", at: "2026-11-30T08:30:00Z", repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-11-30T06:52:00Z", ...fields };
}

function morningAt(phase: MorningPhase): MorningView {
  return { phase, day: "2026-11-30", at: "06:45", speakSlot: null, upAt: null, by: null, snoozedUntil: null };
}

type Asked = { calendar: number; mail: number; forecast: number };

function sources(office: boolean, phase: MorningPhase, asked: Asked, guest = false): WallSources {
  return {
    problems: async () => [],
    backup: async () => ({ lastRun: null, lastSuccess: null }),
    officeDay: () => office,
    morning: () => morningAt(phase),
    reminders: () => [reminder({}), reminder({ text: "Bins out", at: "2026-11-30T18:30:00Z" })],
    calendar: async () => (asked.calendar++, calendarRead),
    forecast: () => (asked.forecast++, forecastRead()),
    ...(guest ? { mode: () => ({ mode: "guest" as const, since: "2026-11-30T06:00:00Z", until: null, by: "phone" as const, held: 0 }) } : {}),
  };
}

test("WALL_MORNING_R9 is left out unless set to on, needs WALL_PREACT=on, and anything else is refused", () => {
  assert.equal("morningR9" in readConfig(base).wall, false);
  assert.equal("morningR9" in readConfig({ ...base, WALL_MORNING_R9: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_PREACT: "on", WALL_MORNING_R9: "on" }).wall.morningR9, true);
  assert.throws(() => readConfig({ ...base, WALL_MORNING_R9: "on" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_MORNING_R9 (on needs WALL_PREACT=on too)" });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...base, WALL_MORNING_R9: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_MORNING_R9 (off or on)" }, value);
});

test("the morning's day comes only with both switches on and only while the morning page shows, and nothing extra is asked otherwise", async () => {
  assert.deepEqual(morningShownPhases, ["brightening", "sound", "speaking", "snoozed"]);
  for (const settings of [{ speaking: "wobble", trainAlerts: null }, { speaking: "wobble", trainAlerts: null, preact: true }, { speaking: "wobble", trainAlerts: null, morningR9: true }] as PictureSettings[]) {
    const asked = { calendar: 0, mail: 0, forecast: 0 };
    const picture = await buildPicture(sources(false, "speaking", asked), settings, at);
    assert.equal("morningDay" in picture, false);
    assert.deepEqual([asked.mail, asked.forecast], [0, 0]);
  }
  for (const phase of ["none", "skipped", "before", "early", "up", "over"] as MorningPhase[]) {
    const asked = { calendar: 0, mail: 0, forecast: 0 };
    const picture = await buildPicture(sources(true, phase, asked), both, at);
    assert.equal("morningDay" in picture, false, phase);
    assert.deepEqual(asked, { calendar: 0, mail: 0, forecast: 0 }, phase);
    assert.equal(morningShown(phase), false);
  }
  assert.equal(morningShown(null), false);
  const asked = { calendar: 0, mail: 0, forecast: 0 };
  const plain = await buildPicture(sources(false, "speaking", asked), { speaking: "wobble", trainAlerts: null, preact: true }, at);
  const on = await buildPicture(sources(false, "speaking", asked), both, at);
  assert.deepEqual({ ...on, morningDay: undefined }, { ...plain, morningDay: undefined }, "nothing else in the picture changes");
});

test("on an office day and a home day alike: weather, today's reminders and the calendar, and never any mail", async () => {
  for (const office of [true, false]) {
    const asked = { calendar: 0, mail: 0, forecast: 0 };
    const picture = await buildPicture(sources(office, "speaking", asked), both, at);
    assert.deepEqual([asked.calendar, asked.forecast], [1, 1]);
    const day = picture.morningDay;
    assert.deepEqual(Object.keys(day ?? {}), ["office", "weather", "reminders", "calendar"]);
    assert.equal(day?.office, office);
    assert.deepEqual(day?.reminders, [{ text: "Laptop charger", at: "08:30" }, { text: "Bins out", at: "18:30" }]);
    assert.deepEqual(day?.calendar?.events.map((one) => one.title), ["Stand-up"]);
    assert.deepEqual(day?.weather, { state: "ok", temp: 5, sky: "rain", summary: "5\u00b0C and rain now", rain: [{ time: "07:00", chance: 70 }, { time: "08:00", chance: 60 }, { time: "09:00", chance: 50 }, { time: "10:00", chance: 40 }, { time: "11:00", chance: 30 }, { time: "12:00", chance: 20 }], credit: "Weather data by Open-Meteo.com" });
  }
  assert.equal(morningRainHours, 6);
});

test("in guest mode the morning carries no reminder text, and the calendar keeps only times", async () => {
  const asked = { calendar: 0, mail: 0, forecast: 0 };
  const picture = await buildPicture(sources(false, "speaking", asked, true), both, at);
  assert.equal(picture.morningDay?.reminders, null);
  assert.equal(picture.morningDay?.calendar?.guest, true);
  assert.ok(picture.morningDay?.calendar?.events.every((one) => one.title === null));
  const words = JSON.stringify(picture.morningDay);
  for (const secret of ["Laptop charger", "Bins out", "Stand-up"]) assert.equal(words.includes(secret), false, secret);
  assert.deepEqual(morningDayOf({ office: false, guest: true, reminders: [{ text: "a", at: "08:00" }], forecast: undefined, calendar: undefined }, at), { office: false, weather: null, reminders: null, calendar: null }, "guest drops reminders even when handed them");
});

test("with Gmail on, the morning board never asks Gmail and the picture has no mail in it", async () => {
  const id = "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com";
  const asked = { calendar: 0, mail: 0, forecast: 0 };
  const config = readConfig({ ...base, MORNING: "on", MORNING_AT: "06:45", GMAIL: "on", GOOGLE_CALENDAR: "on", GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: "GOCSPX-madeUpSecretForTests01", WALL_PREACT: "on", WALL_MORNING_R9: "on" });
  const google = { auth: {} as never, calendar: { read: async () => (asked.calendar++, calendarRead) }, mail: { read: async () => (asked.mail++, mailRead) } };
  const app = await buildApp({ logger: false, config, google, wallSources: { morning: () => morningAt("speaking"), officeDay: () => false } });
  const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
  await app.close();
  assert.equal(answer.statusCode, 200);
  const picture = answer.json() as Record<string, unknown>;
  assert.ok("morningDay" in picture);
  assert.equal(asked.mail, 0);
  assert.equal(asked.calendar, 1);
  const words = answer.body;
  for (const secret of ["Corner Shop", "Your order", "unread", "\"mail\""]) assert.equal(words.includes(secret), false, secret);
});

test("a missing or broken source leaves its module empty instead of failing the picture", async () => {
  const asked = { calendar: 0, mail: 0, forecast: 0 };
  const bare: WallSources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), morning: () => morningAt("speaking") };
  const picture = await buildPicture(bare, both, at);
  assert.deepEqual(picture.morningDay, { office: true, weather: null, reminders: null, calendar: null });
  const broken = await buildPicture({ ...sources(true, "speaking", asked), forecast: () => { throw new Error("no"); }, calendar: async () => Promise.reject(new Error("no")) }, both, at);
  assert.equal(broken.morningDay?.weather, null);
  assert.equal(broken.morningDay?.calendar, null);
  assert.equal(morningWeather(forecastRead({ state: "failed", why: "down", now: null, hours: [] }), at)?.state, "failed");
  assert.deepEqual(morningDayOf({ office: false, guest: false, reminders: [], forecast: undefined, calendar: undefined }, at), { office: false, weather: null, reminders: [], calendar: null });
});

test("GET /wall never carries the morning's day while MORNING is off, whatever the two switches say", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...base, WALL_PREACT: "on", WALL_MORNING_R9: "on" }) });
  const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
  await app.close();
  assert.equal(answer.statusCode, 200);
  const picture = answer.json() as Record<string, unknown>;
  assert.equal(picture.preact, true);
  assert.equal("morningDay" in picture, false);
});
