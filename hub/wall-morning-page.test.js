// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { homeLead, isMorningDay, morningCaps, morningPage, morningSlots, officeLead, shortChange, spanWords, trainModule } from "./wall-morning.js";

const now = Date.parse("2026-11-30T06:45:00.000Z");

/** @returns {import("./wall-calendar.js").CalendarSlot} */
function slot(guest = false) {
  return { kind: "calendar-slot", state: "ok", why: null, guest, events: [{ time: "08:00", until: "08:15", title: guest ? null : "Stand-up", kind: "event", tentative: false, now: false }, { time: "13:00", until: "14:00", title: guest ? null : "Review", kind: "event", tentative: true, now: false }], more: 0, tomorrow: 2 };
}

/**
 * @param {boolean} office
 * @param {Partial<import("./wall-morning.js").MorningDay>} [fields]
 * @returns {import("./wall-morning.js").MorningDay}
 */
function day(office, fields = {}) {
  return {
    office,
    weather: { state: "ok", temp: 5.4, sky: "rain", summary: "5°C and rain now", rain: [{ time: "07:00", chance: 70 }, { time: "08:00", chance: null }], credit: "Weather data by Open-Meteo.com" },
    reminders: [{ text: "Laptop charger", at: "08:30" }],
    calendar: slot(),
    ...fields,
  };
}

/** @type {import("./wall-cards.js").TrainDetails} */
const details = {
  kind: "trains",
  from: "Example Town",
  via: "Midtown",
  to: "Example City",
  updates: 0,
  rows: [
    { leaves: "07:14", expected: "On time", late: false, cancelled: false, bus: false, platform: "1", destination: null, arrives: "08:21", arrivesExpected: null, change: { arrives: "07:24", leaves: "07:33", expected: "On time", platform: "15", minutes: 9, bus: false }, tight: false },
    { leaves: "07:29", expected: "07:33", late: true, cancelled: false, bus: false, platform: "1", destination: null, arrives: "08:36", arrivesExpected: null, change: { arrives: "07:43", leaves: "07:48", expected: "On time", platform: "12", minutes: 5, bus: false }, tight: false },
    { leaves: "07:44", expected: "On time", late: false, cancelled: false, bus: false, platform: "1", destination: null, arrives: "08:51", arrivesExpected: null, change: null, tight: false },
    { leaves: "07:59", expected: "On time", late: false, cancelled: false, bus: false, platform: "1", destination: null, arrives: "09:06", arrivesExpected: null, change: null, tight: false },
  ],
};

/** @type {import("./wall-morning.js").MorningTrain} */
const train = { leaves: "07:14", expected: "On time", platform: "1", to: "Example City", cancelled: false, late: false, inMinutes: 29 };

/**
 * @param {unknown} morningDay
 * @param {Partial<import("./wall-morning.js").MorningPageInput>} [fields]
 */
function page(morningDay, fields = {}) {
  return morningPage({ morning: { phase: "speaking", at: "06:45", snoozedUntil: null }, day: morningDay, picturedDay: "Tuesday morning", mode: null, timers: [{ text: "Leave for the 07:14", due: "2026-11-30T07:02:00.000Z" }], train, details, hours: "06", minutes: "45", snoozedClock: "", now, ...fields });
}

test("the morning's day is only read when every part is what the hub sends, within its caps", () => {
  assert.equal(isMorningDay(day(true)), true);
  assert.equal(isMorningDay(day(false, { weather: null, reminders: null, calendar: null })), true);
  const bad = [null, [], {}, { ...day(true), office: "yes" }, day(true, { reminders: [{ text: "x".repeat(morningCaps.reminder + 1), at: "08:00" }] }), day(true, { reminders: [{ text: "a\u202eb", at: "08:00" }] }), day(true, { reminders: [{ text: "a", at: "8:00" }] }), day(true, { reminders: Array.from({ length: 5 }, () => ({ text: "a", at: "08:00" })) }), day(true, { weather: { state: "ok", temp: 500, sky: "rain", summary: null, rain: [], credit: "" } }), day(true, { weather: { state: "ok", temp: 1, sky: "lava", summary: null, rain: [], credit: "" } }), day(true, { weather: { state: "ok", temp: 1, sky: "rain", summary: null, rain: Array.from({ length: 7 }, () => ({ time: "07:00", chance: 1 })), credit: "" } }), day(true, { calendar: /** @type {never} */ ({ kind: "calendar" }) })];
  for (const value of bad) assert.equal(isMorningDay(value), false, JSON.stringify(value));
  assert.equal(page({}), null);
  assert.equal(page(day(true), { morning: { phase: "up", at: "06:45", snoozedUntil: null } }), null, "only while the morning shows");
});

test("an office day: the clock, the leave countdown, weather and reminders below, the train and the calendar on the right", () => {
  const view = page(day(true));
  assert.ok(view !== null);
  assert.deepEqual([view.office, view.badge, view.wake, view.hours, view.minutes, view.kicker], [true, "Office day", "Wake-up at 06:45 · Tuesday", "06", "45", "Good morning"]);
  assert.deepEqual(view.lead, { text: "Leave in 17 min", tone: "yellow", pulse: true });
  assert.equal(view.leadNote, "leave by 07:02");
  assert.deepEqual(view.left.map((one) => one.kind), ["weather", "reminders"]);
  assert.deepEqual(view.right.map((one) => one.kind), ["train", "calendar"]);
  assert.deepEqual(view.hints.map((one) => one.text), ["Say “I'm up”", "or “five more minutes”"]);
  assert.deepEqual(morningSlots, { office: { left: ["weather", "reminders"], right: ["train", "calendar"] }, home: { left: ["weather", "calendar"], right: ["teams", "messages", "reminders"] } });
  const weather = view.left[0];
  assert.deepEqual(weather, { kind: "weather", temp: "5°", sky: "Rain", summary: "5°C and rain now", rain: [{ hour: "07", level: 0.7, chance: "70%" }, { hour: "08", level: 0, chance: "?" }], credit: "Weather data by Open-Meteo.com" });
  assert.deepEqual(view.left[1], { kind: "reminders", title: "For today · 1", rows: [{ at: "08:30", text: "Laptop charger" }], quiet: "" });
  assert.deepEqual(view.right[1], { kind: "calendar", title: "First up · in 1 h 15 min", head: { when: "08:00", title: "Stand-up", sub: "until 08:15 · 15 min", tentative: false }, rest: [{ when: "13:00", title: "Review", now: false, tentative: true }], note: "2 things tomorrow" });
});

test("the train names the change on every row: the one you're getting and each one after it", () => {
  const module = trainModule(details, train);
  assert.ok(module !== null);
  assert.equal(module.title, "07:14 from Example Town");
  assert.equal(module.arrive, "in at 08:21");
  assert.deepEqual(module.stops, [{ name: "Example Town", time: "07:14", change: false }, { name: "Midtown", time: "change", change: true }, { name: "Example City", time: "08:21", change: false }]);
  assert.equal(module.change, "Change at Midtown: 07:24 to 07:33, platform 15 (9 min)");
  assert.equal(module.others.length, morningCaps.others);
  assert.deepEqual(module.others[0], { leaves: "07:33", arrives: "08:36", status: "4 min late", tone: "warm", change: "change at Midtown 07:43 to 07:48" });
  assert.equal(module.others[1].change, "no connection at Midtown yet");
  assert.equal(trainModule(details, { ...train, leaves: "07:44" })?.title, "07:44 from Example Town", "follows the picture's train");
  assert.equal(shortChange(details.rows[0], null), "");
  assert.equal(shortChange({ ...details.rows[0], cancelled: true }, "Midtown"), "");
  const fallback = trainModule(null, train);
  assert.deepEqual(fallback, { kind: "train", title: "The 07:14 to Example City", status: "On time", tone: "good", arrive: "", stops: [], change: "Platform 1", others: [] });
  assert.equal(trainModule(null, null), null);
});

test("the lead: leave turns warm at 5 minutes and on last call, the train's minutes without a leave timer, nothing without either", () => {
  assert.deepEqual(officeLead([{ text: "Leave for the 07:14", due: "2026-11-30T06:50:00.000Z" }], now, train).lead, { text: "Leave in 5 min", tone: "warm", pulse: true });
  assert.deepEqual(officeLead([{ text: "Last call, the 07:14", due: "2026-11-30T06:55:00.000Z" }], now, train).lead, { text: "Last call in 10 min", tone: "warm", pulse: true });
  assert.deepEqual(officeLead([{ text: "Bins", due: "2026-11-30T06:55:00.000Z" }], now, train), { lead: { text: "Train in 29 min", tone: "yellow", pulse: false }, note: "" });
  assert.deepEqual(officeLead([], now, null), { lead: null, note: "" });
  assert.deepEqual(officeLead([], now, { ...train, cancelled: true }), { lead: null, note: "" });
  assert.deepEqual(homeLead(slot(), "06:45"), { text: "Stand-up in 1 h 15 min", tone: "home", pulse: false });
  assert.deepEqual(homeLead(slot(true), "06:45"), { text: "Busy in 1 h 15 min", tone: "home", pulse: false });
  assert.deepEqual(homeLead({ ...slot(), events: [{ ...slot().events[0], now: true }] }, "08:05"), { text: "Now: Stand-up", tone: "home", pulse: false });
  assert.equal(homeLead(slot(), "15:00"), null);
  assert.equal(homeLead(null, "06:45"), null);
  assert.equal(homeLead({ ...slot(), state: "failed" }, "06:45"), null);
  assert.deepEqual([spanWords(5), spanWords(60), spanWords(135)], ["5 min", "1 h", "2 h 15 min"]);
});

test("a home day: Teams and its messages have no source, so their space stays empty, the mail never shows, and reminders sit under the gap", () => {
  const view = page({ ...day(false), teams: { online: 3 }, messages: [{ who: "x" }], mail: { state: "ok", accounts: [{ label: "Home", state: "ok", unread: 3 }] } });
  assert.ok(view !== null);
  assert.deepEqual([view.office, view.badge, view.leadNote], [false, "Home day", "No train today"]);
  assert.deepEqual(view.lead, { text: "Stand-up in 1 h 15 min", tone: "home", pulse: false });
  assert.deepEqual(view.left.map((one) => one.kind), ["weather", "calendar"]);
  assert.deepEqual(view.right.map((one) => one.kind), ["reminders"]);
  assert.deepEqual([view.gap, view.wide], [true, false]);
  assert.equal(JSON.stringify(view).includes("unread"), false);
  const office = page(day(true));
  assert.deepEqual([office?.gap, office?.wide], [false, false]);
  const noTrain = page(day(true), { details: null, train: null });
  assert.deepEqual([noTrain?.right.map((one) => one.kind), noTrain?.gap], [["calendar"], true], "an empty first slot keeps its space");
});

test("guest mode: no reminder text on the wall, even if the picture still had it, and on a home day the left spans the wall", () => {
  for (const office of [true, false]) {
    const view = page(day(office), { mode: "guest" });
    assert.ok(view !== null);
    const kinds = [...view.left, ...view.right].map((one) => one.kind);
    assert.equal(kinds.includes("reminders"), false);
    const words = JSON.stringify(view);
    assert.equal(words.includes("Laptop charger"), false);
  }
  const fromHub = page(day(false, { reminders: null, calendar: slot(true) }));
  assert.deepEqual([fromHub?.right, fromHub?.gap, fromHub?.wide], [[], false, true]);
  assert.equal(JSON.stringify(fromHub).includes("Stand-up"), false);
});

test("missing modules leave their slot out, a failed or waiting forecast says so, and a snooze shows its time", () => {
  const bare = page(day(true, { weather: null, reminders: null, calendar: null }), { details: null, train: null, timers: [] });
  assert.deepEqual([bare?.left, bare?.right, bare?.lead], [[], [], null]);
  const waiting = page(day(true, { weather: { state: "waiting", temp: null, sky: "unknown", summary: null, rain: [], credit: "c" } }));
  assert.deepEqual(waiting?.left[0], { kind: "weather", temp: "", sky: "", summary: "Waiting for the first forecast", rain: [], credit: "c" });
  const failed = page(day(true, { weather: { state: "failed", temp: -0.2, sky: "cloudy", summary: null, rain: [], credit: "c" } }));
  assert.deepEqual(failed?.left[0], { kind: "weather", temp: "0°", sky: "Cloudy", summary: "The forecast couldn't be read", rain: [], credit: "c" });
  const empty = page(day(true, { calendar: { ...slot(), events: [], tomorrow: 0 } }));
  assert.deepEqual(empty?.right[1], { kind: "calendar", title: "Calendar", head: null, rest: [], note: "Nothing else today · Nothing tomorrow" });
  const snoozed = page(day(true), { morning: { phase: "snoozed", at: "06:45", snoozedUntil: "2026-11-30T06:50:00.000Z" }, snoozedClock: "06:50" });
  assert.deepEqual(snoozed?.hints.map((one) => one.text), ["Five more minutes, till 06:50", "Say “I'm up”"]);
});
