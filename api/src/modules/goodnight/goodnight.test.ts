import assert from "node:assert/strict";
import { test } from "node:test";
import type { CalendarEvent, CalendarRead } from "../google/calendar.js";
import type { CommuteView } from "../commute/log.js";
import type { CommuteJourney } from "../commute/record.js";
import type { OfficeView } from "../office/days.js";
import type { Reminder } from "../reminders/reminders.js";
import type { LeaveSettings } from "../trains/leave-settings.js";
import { clockFromMinutes, goodnightPage, nightLine, weekdayName, type GoodnightSources } from "./goodnight.js";

const now = new Date("2026-11-24T22:12:00.000Z");

function event(title: string | null, start: string, end: string, more: Partial<CalendarEvent> = {}): CalendarEvent {
  return { account: "a", title, start, end, allDay: false, kind: "event", tentative: false, location: "Example Town", ...more };
}

function calendar(days: { date: string; events: CalendarEvent[] }[], state: "ok" | "failed" = "ok"): CalendarRead {
  return { source: { state, why: state === "ok" ? null : "couldn't read" }, at: now.toISOString(), today: "2026-11-24", timeZone: "Europe/London", accounts: [], days: days.map((day) => ({ ...day, more: 0 })) };
}

function office(today: boolean, tomorrow: boolean): OfficeView {
  return { days: ["tue"], today: { day: "2026-11-24", weekday: "tue", office: today, oneOff: false }, tomorrow: { day: "2026-11-25", weekday: "wed", office: tomorrow, oneOff: false }, oneOffs: [] };
}

function reminder(id: string, text: string, more: Partial<Reminder>): Reminder {
  return { id, text, kind: "reminder", mode: null, first: "2026-11-20T08:00:00.000Z", at: null, repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-11-20T08:00:00.000Z", ...more };
}

const leave: LeaveSettings = { nudge: true, train: "07:14", walk: 12, spare: 3, link: null };

const days = calendar([
  {
    date: "2026-11-24",
    events: [event("Standup", "2026-11-24T10:30:00.000Z", "2026-11-24T10:45:00.000Z"), event("Five-a-side", "2026-11-24T17:30:00.000Z", "2026-11-24T18:30:00.000Z"), event("Late film", "2026-11-24T22:00:00.000Z", "2026-11-24T23:30:00.000Z", { tentative: true })],
  },
  {
    date: "2026-11-25",
    events: [
      event("Standup", "2026-11-25T10:30:00.000Z", "2026-11-25T10:45:00.000Z"),
      event("Planning", "2026-11-25T14:00:00.000Z", "2026-11-25T15:00:00.000Z"),
      event(null, "2026-11-25T09:00:00.000Z", "2026-11-25T09:30:00.000Z"),
      event("Away", "2026-11-25", "2026-11-26", { allDay: true, kind: "out-of-office" }),
    ],
  },
]);

test("the days are named in full, and minutes go round the clock", () => {
  assert.equal(weekdayName("2026-11-24"), "Tuesday");
  assert.equal(weekdayName("2026-11-25"), "Wednesday");
  assert.equal(clockFromMinutes(7 * 60 - 20), "06:40");
  assert.equal(clockFromMinutes(-10), "23:50");
  assert.equal(clockFromMinutes(24 * 60 + 5), "00:05");
});

test("today is the calendar's events and the reminders that went off, in time order, done ones marked, tomorrow morning's up to noon, then the afternoon with when it's free", async () => {
  const reminders = [reminder("00000001", "Bins out", { firedAt: "2026-11-24T19:00:00.000Z" }), reminder("00000002", "Call the vet", { at: "2026-11-25T08:15:00.000Z" }), reminder("00000003", "A timer", { at: "2026-11-24T22:20:00.000Z", timer: true }), reminder("00000004", "Night mode", { kind: "mode", mode: "bedtime", at: "2026-11-24T23:00:00.000Z" }), reminder("00000005", "Next week", { at: "2026-12-01T08:00:00.000Z" })];
  const page = await goodnightPage({ calendar: async () => days, reminders: () => reminders }, false, now);
  assert.equal(page.kind, "goodnight");
  assert.equal(page.at, now.toISOString());
  assert.deepEqual(page.today, {
    date: "2026-11-24",
    weekday: "Tuesday",
    office: null,
    items: [
      { time: "10:30", title: "Standup", note: "15 min", kind: "event", done: true },
      { time: "17:30", title: "Five-a-side", note: "1 hour", kind: "event", done: true },
      { time: "19:00", title: "Bins out", note: "Reminder, done", kind: "reminder", done: true },
      { time: "22:00", title: "Late film", note: "1 h 30 min, maybe", kind: "event", done: false },
    ],
    more: 0,
  });
  assert.deepEqual(page.tomorrow.items, [
    { time: null, title: "Out of office", note: "All day", kind: "event", done: false },
    { time: "08:15", title: "Call the vet", note: "Reminder", kind: "reminder", done: false },
    { time: "09:00", title: "Busy", note: "30 min", kind: "event", done: false },
  ]);
  assert.equal(page.tomorrow.more, 1, "the 10:30 standup didn't fit the morning's three");
  assert.deepEqual(page.tomorrow.afternoon, { items: [{ time: "14:00", title: "Planning", note: "1 hour", kind: "event", done: false }], more: 0, freeFrom: "15:00" });
  assert.equal(page.tomorrow.first, "08:15");
  assert.equal(page.tomorrow.weekday, "Wednesday");
  assert.deepEqual(page.sources, { calendar: "ok", office: "off", reminders: "ok", trains: "off" });
  assert.equal(page.wake, null);
  assert.equal(page.line, "Night. Tomorrow starts at 08:15.");
  assert.ok(!JSON.stringify(page).includes("Example Town"), "never where an event is");
  assert.ok(!JSON.stringify(page).includes("A timer") && !JSON.stringify(page).includes("Night mode") && !JSON.stringify(page).includes("Next week"));
});

test("today shows at most four, counting the rest, and long titles are cut", async () => {
  const many = calendar([{ date: "2026-11-24", events: [1, 2, 3, 4, 5, 6].map((hour) => event(`Meeting ${hour} ${"x".repeat(60)}`, `2026-11-24T1${hour}:00:00.000Z`, `2026-11-24T1${hour}:30:00.000Z`)) }]);
  const page = await goodnightPage({ calendar: async () => many }, false, now);
  assert.equal(page.today.items.length, 4);
  assert.equal(page.today.more, 2);
  for (const item of page.today.items) assert.ok([...item.title].length <= 40, item.title);
});

test("an office day tomorrow with the leave settings gives a leave-by time and says it; today's usual train shows on an office day", async () => {
  const page = await goodnightPage({ calendar: async () => days, office: () => office(true, true), leave }, false, now);
  assert.equal(page.tomorrow.office, true);
  assert.deepEqual(page.tomorrow.items[1], { time: "06:59", title: "Leave by 06:59", note: "For the 07:14 train", kind: "leave", done: false });
  assert.deepEqual(page.today.items[0], { time: "07:14", title: "07:14 train", note: "Your usual train", kind: "train", done: true });
  assert.equal(page.line, "Night. Tomorrow's an office day: leave by 06:59.");
  assert.deepEqual(page.sources, { calendar: "ok", office: "ok", reminders: "off", trains: "ok" });
});

test("the commute log's journeys today replace the usual train, with how late they were", async () => {
  const journey = (way: "morning" | "evening", planned: string, late: number | null, cancelled = false): CommuteJourney => ({ day: "2026-11-24", way, planned, taken: planned, by: "usual", late, cancelled, change: null, lost: null, platform: null, ride: null, tram: null, trains: [] });
  const commute = async () => ({ journeys: [journey("morning", "07:14", 3), journey("evening", "17:32", 0), { ...journey("morning", "07:14", 0), day: "2026-11-23" }, journey("evening", "18:02", null, true)] }) as unknown as CommuteView;
  const page = await goodnightPage({ office: () => office(true, false), leave, commute }, false, now);
  assert.deepEqual(page.today.items, [
    { time: "07:14", title: "07:14 train", note: "3 min late", kind: "train", done: true },
    { time: "17:32", title: "17:32 train home", note: "On time", kind: "train", done: true },
    { time: "18:02", title: "18:02 train home", note: "Cancelled", kind: "train", done: true },
  ]);
  const failed = await goodnightPage({ commute: async () => Promise.reject(new Error("no")) }, false, now);
  assert.equal(failed.sources.trains, "failed");
});

test("the summary line says what tomorrow is, and claims nothing it couldn't read", async () => {
  assert.equal((await goodnightPage({ calendar: async () => days, office: () => office(true, false) }, false, now)).line, "Night. Tomorrow's a home day, nothing before 09:00.");
  const empty = calendar([]);
  assert.equal((await goodnightPage({ calendar: async () => empty, office: () => office(true, false) }, false, now)).line, "Night. Tomorrow's a home day, nothing in the calendar.");
  assert.equal((await goodnightPage({ calendar: async () => calendar([], "failed"), office: () => office(true, false) }, false, now)).line, "Night. Tomorrow's a home day.", "a calendar that wasn't read can't say there's nothing");
  assert.equal((await goodnightPage({ calendar: async () => Promise.reject(new Error("down")), office: () => office(true, false) }, false, now)).sources.calendar, "failed");
  assert.equal((await goodnightPage({ calendar: async () => days, office: () => office(false, true) }, false, now)).line, "Night. Tomorrow's an office day, starting at 09:00.");
  assert.equal((await goodnightPage({ office: () => office(false, true) }, false, now)).line, "Night. Tomorrow's an office day.");
  assert.equal((await goodnightPage({ calendar: async () => empty }, false, now)).line, "Night. Nothing in the calendar tomorrow.");
  assert.equal((await goodnightPage({}, false, now)).line, "Night. Sleep well.");
  assert.equal((await goodnightPage({ office: () => { throw new Error("no"); } }, false, now)).sources.office, "failed");
  const page = await goodnightPage({}, false, now);
  assert.equal(nightLine({ ...page, guest: true }), "Goodnight. Sleep well.");
});

test("an all-day thing isn't nothing in the calendar, and one account that couldn't be read makes no promises about when tomorrow starts", async () => {
  const wholeDay = calendar([{ date: "2026-11-25", events: [event("Visitors", "2026-11-25", "2026-11-26", { allDay: true })] }]);
  assert.equal((await goodnightPage({ calendar: async () => wholeDay, office: () => office(true, false) }, false, now)).line, "Night. Tomorrow's a home day.");
  assert.equal((await goodnightPage({ calendar: async () => wholeDay }, false, now)).line, "Night. Sleep well.");
  const half = { ...calendar([]), accounts: [{ id: "a", state: "ok" }, { id: "b", state: "failed" }] } as unknown as CalendarRead;
  const page = await goodnightPage({ calendar: async () => half, office: () => office(true, false), reminders: () => [reminder("00000001", "Bins", { at: "2026-11-25T09:30:00.000Z", first: "2026-11-25T09:30:00.000Z" })] }, false, now);
  assert.equal(page.sources.calendar, "failed");
  assert.equal(page.line, "Night. Tomorrow's a home day, with a reminder at 09:30.");
  const dentist = { ...calendar([{ date: "2026-11-25", events: [event("Dentist", "2026-11-25T09:30:00.000Z", "2026-11-25T10:00:00.000Z")] }]), accounts: half.accounts } as unknown as CalendarRead;
  assert.equal((await goodnightPage({ calendar: async () => dentist, office: () => office(true, false) }, false, now)).line, "Night. Tomorrow's a home day, with something at 09:30.", "an event is never called a reminder");
});

test("in guest mode nothing is read and nothing private is shown: no events, reminders, trains, office day or wake time", async () => {
  let asked = 0;
  const sources: GoodnightSources = {
    calendar: async () => (asked++, days),
    office: () => (asked++, office(true, true)),
    reminders: () => (asked++, [reminder("00000001", "Bins out", { at: "2026-11-25T08:00:00.000Z" })]),
    leave,
    commute: async () => (asked++, { journeys: [] }) as unknown as CommuteView,
    bedtimeUntil: 450,
  };
  const page = await goodnightPage(sources, true, now);
  assert.equal(asked, 0);
  assert.deepEqual(page, {
    kind: "goodnight",
    at: now.toISOString(),
    guest: true,
    today: { date: "2026-11-24", weekday: "Tuesday", office: null, items: [], more: 0 },
    tomorrow: { date: "2026-11-25", weekday: "Wednesday", office: null, items: [], more: 0, afternoon: null, first: null },
    wake: null,
    line: "Goodnight. Sleep well.",
    sources: { calendar: "off", office: "off", reminders: "off", trains: "off" },
  });
  const out = await goodnightPage(sources, false, now);
  assert.equal(out.wake, "07:30", "out of guest mode, bedtime's end is the wake time");
});

test("after midnight and before four, goodnight still means the day just gone and the day just started", async () => {
  const late = new Date("2026-11-25T01:30:00.000Z");
  const reminders = [reminder("00000001", "Bins out", { firedAt: "2026-11-24T19:00:00.000Z" }), reminder("00000002", "Call the vet", { at: "2026-11-25T08:15:00.000Z" })];
  const page = await goodnightPage({ office: () => ({ ...office(true, false), today: { day: "2026-11-25", weekday: "wed", office: true, oneOff: false } }), reminders: () => reminders, leave }, false, late);
  assert.equal(page.today.date, "2026-11-24");
  assert.equal(page.tomorrow.date, "2026-11-25");
  assert.equal(page.today.office, null, "the office days only know today and tomorrow, so yesterday's isn't claimed");
  assert.equal(page.tomorrow.office, true, "the day just started is tomorrow's");
  assert.deepEqual(page.today.items, [{ time: "19:00", title: "Bins out", note: "Reminder, done", kind: "reminder", done: true }]);
  assert.deepEqual(page.tomorrow.items.map((item) => item.title), ["Leave by 06:59", "Call the vet"]);
  const morning = await goodnightPage({}, false, new Date("2026-11-25T04:00:00.000Z"));
  assert.equal(morning.today.date, "2026-11-25");
});

test("when to leave by is never cut from tomorrow by all-day things before it, on the page or in what's said", async () => {
  const allDay = ["Away day", "Birthday", "Conference"].map((title) => event(title, "2026-11-25", "2026-11-26", { allDay: true }));
  const page = await goodnightPage({ calendar: async () => calendar([{ date: "2026-11-25", events: allDay }]), office: () => office(true, true), leave }, false, now);
  assert.deepEqual([page.tomorrow.items.map((item) => item.title), page.tomorrow.more], [["Away day", "Birthday", "Leave by 06:59"], 1]);
  assert.equal(page.line, "Night. Tomorrow's an office day: leave by 06:59.");
});

test("nor is tomorrow's first thing with a time, whatever lasts all day before it", async () => {
  const allDay = ["Away day", "Birthday", "Conference"].map((title) => event(title, "2026-11-25", "2026-11-26", { allDay: true }));
  const dentist = event("Dentist", "2026-11-25T09:00:00.000Z", "2026-11-25T09:30:00.000Z");
  const titles = async (more: Partial<GoodnightSources>) => (await goodnightPage({ calendar: async () => calendar([{ date: "2026-11-25", events: [...allDay, dentist] }]), ...more }, false, now)).tomorrow.items.map((item) => item.title);
  assert.deepEqual(await titles({}), ["Away day", "Birthday", "Dentist"]);
  assert.deepEqual(await titles({ office: () => office(true, true), leave }), ["Away day", "Birthday", "Leave by 06:59"]);
});

test("goodnight goes by the train picked for the day, today's and tomorrow's, and by the usual one when none is", async () => {
  const days = () => office(true, true);
  const chosen = () => [{ day: "2026-11-24", train: "07:29" }, { day: "2026-11-25", train: "08:04" }];
  const page = await goodnightPage({ office: days, leave, chosen }, false, now);
  assert.deepEqual(page.today.items.filter((item) => item.kind === "train").map((item) => [item.title, item.note]), [["07:29 train", "The train you picked"]]);
  assert.deepEqual(page.tomorrow.items.filter((item) => item.kind === "leave").map((item) => [item.title, item.note]), [["Leave by 07:49", "For the 08:04 train"]]);
  const usual = await goodnightPage({ office: days, leave, chosen: () => [] }, false, now);
  assert.deepEqual([usual.today.items[0].note, usual.tomorrow.items[0].title], ["Your usual train", "Leave by 06:59"]);
});
