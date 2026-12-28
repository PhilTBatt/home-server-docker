import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, byDay, type CalendarDay, type CalendarEvent } from "./calendar.js";
import { busiestDay, comingWords, dayFacts, dayKind, dayTitle, eventsIn, factRows, freeDay, isDayOff, monthFacts, nextEvent, nextLine, ordinal, ownColour, thingsWords, weekLook, workingLine } from "./day-facts.js";

const timed = (title: string | null, start: string, end: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ account: "a", title, start: `${start}:00.000Z`, end: `${end}:00.000Z`, allDay: false, kind: "event", tentative: false, location: null, ...more });
const allDay = (title: string, start: string, days = 1, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ account: "a", title, start, end: addDays(start, days), allDay: true, kind: "event", tentative: false, location: null, ...more });
const kindOf = (title: string) => dayKind({ title, kind: "event" });

test("titles sort into work, out, fun and home by whole words, and anything else is plain", () => {
  assert.deepEqual(["Stand-up", "Sprint review", "1:1 with Sam", "1-1 with Sam", "Team meeting", "Office Christmas do"].map(kindOf), ["work", "work", "work", "work", "work", "fun"]);
  assert.deepEqual(["Dentist", "Haircut", "MOT", "Flight to the sun", "Food shop"].map(kindOf), ["out", "out", "out", "out", "out"]);
  assert.deepEqual(["Five-a-side", "Football", "Film: Winter Road", "Lunch", "Workout", "Bank holiday", "Walk"].map(kindOf), ["fun", "fun", "fun", "fun", "fun", "fun", "fun"]);
  assert.deepEqual(["Tidy up", "Boiler service", "Bins out"].map(kindOf), ["home", "home", "home"]);
  assert.deepEqual(["Motivation", "Millbank", "Reviewer\u2019s copy", "Thing"].map(kindOf), ["none", "none", "none", "none"]);
  assert.equal(dayKind({ title: null, kind: "event" }), "none");
  assert.equal(dayKind({ title: null, kind: "focus" }), "work");
  assert.equal(dayKind({ title: "Sam", kind: "birthday" }), "fun");
  assert.equal(ownColour({ colour: 11 }), "#d50000");
  assert.equal(ownColour({}), null);
});

const wednesday = "2026-12-23";
const events = [timed("Stand-up", "2026-12-23T09:30", "2026-12-23T09:45"), timed("Dentist", "2026-12-23T12:30", "2026-12-23T13:15"), timed("Review", "2026-12-23T15:00", "2026-12-23T16:00"), timed("Overlap", "2026-12-23T15:30", "2026-12-23T15:45"), allDay("Trip", wednesday)];

test("a day's facts are its first, last, longest gap in the working day, and when it's done", () => {
  const facts = dayFacts(byDay(events, wednesday, 1)[0]);
  assert.deepEqual(facts, { count: 5, allDay: 1, first: "09:30", last: "15:30", doneBy: "16:00", gap: { from: "09:45", to: "12:30", minutes: 165 } });
  assert.deepEqual(factRows(facts), [["First", "09:30"], ["Longest gap", "09:45 to 12:30"], ["Done by", "16:00"]]);
  assert.deepEqual(dayFacts({ date: wednesday, events: [allDay("Trip", wednesday)], more: 0 }), { count: 1, allDay: 1, first: null, last: null, doneBy: null, gap: null });
  assert.deepEqual(factRows(dayFacts({ date: wednesday, events: [], more: 0 })), []);
  const late = dayFacts({ date: wednesday, events: [timed("Early", "2026-12-23T07:00", "2026-12-23T08:00"), timed("Late", "2026-12-23T19:00", "2026-12-23T20:00")], more: 0 });
  assert.deepEqual(late.gap, { from: "08:00", to: "19:00", minutes: 660 }, "a gap is told from when it starts to when it ends");
  const evening = [timed("Call", "2026-12-23T16:30", "2026-12-23T17:30"), timed("Film", "2026-12-23T20:00", "2026-12-23T22:00")];
  assert.deepEqual(dayFacts({ date: wednesday, events: evening, more: 0 }).gap, { from: "17:30", to: "20:00", minutes: 150 });
  const both = dayFacts({ date: wednesday, events: [timed("Stand-up", "2026-12-23T09:30", "2026-12-23T09:45"), timed("Review", "2026-12-23T12:00", "2026-12-23T17:15"), timed("Late film", "2026-12-23T22:00", "2026-12-23T23:30")], more: 0 });
  assert.deepEqual(both.gap, { from: "09:45", to: "12:00", minutes: 135 }, "the longest in the working day, not the evening after it");
  assert.equal(dayFacts({ date: wednesday, events: [timed("Night", "2026-12-23T22:00", "2026-12-24T02:00")], more: 0 }).doneBy, null);
  assert.deepEqual([dayFacts({ date: wednesday, events: events.slice(0, 3), more: 2 }).gap, dayFacts({ date: wednesday, events: events.slice(0, 3), more: 2 }).doneBy], [null, null]);
});

test("something left over from last night isn't the day's first thing", () => {
  const party = timed("Party", "2026-12-22T20:00", "2026-12-23T01:30");
  assert.deepEqual(dayFacts({ date: wednesday, events: [party, timed("Dentist", "2026-12-23T12:30", "2026-12-23T13:15")], more: 0 }), { count: 2, allDay: 0, first: "12:30", last: "12:30", doneBy: "13:15", gap: null }, "nor is the night after it a gap in the day");
  assert.deepEqual(factRows(dayFacts({ date: wednesday, events: [party], more: 0 })), [["Done by", "01:30"]]);
});

test("a summer day's facts are in London's time, not the server's", () => {
  assert.deepEqual(dayFacts({ date: "2026-07-01", events: [timed("Lunch", "2026-07-01T11:00", "2026-07-01T12:00")], more: 0 }).first, "12:00");
});

test("the next event skips what's over and all-day ones, and says when it's on already", () => {
  const days = byDay([...events, timed("Football", "2026-12-24T19:00", "2026-12-24T20:00", { guests: { yes: 9, asked: 10 } })], wednesday, 3);
  assert.equal(nextEvent(days, new Date("2026-12-23T12:00:00Z"))?.event.title, "Dentist");
  assert.equal(nextEvent(days, new Date("2026-12-23T12:40:00Z"))?.on, true);
  const next = nextEvent(days, new Date("2026-12-23T18:00:00Z"));
  assert.deepEqual([next?.event.title, next?.date, next?.time, next?.until], ["Football", "2026-12-24", "19:00", "20:00"]);
  assert.equal(nextEvent(days, new Date("2026-12-23T18:00:00Z"), 1), null);
  assert.equal(next === null ? null : nextLine(next, wednesday), "Football, tomorrow, 19:00");
  assert.equal(next === null ? null : comingWords(next.event), "9 of 10");
  const long = nextEvent([{ date: wednesday, events: [timed("A very long title that goes on and on", "2026-12-23T19:00", "2026-12-23T20:00")], more: 0 }], new Date("2026-12-23T18:00:00Z"));
  assert.ok(long !== null && [...nextLine(long, wednesday)].length <= 30);
});

const week = (from: string, items: CalendarEvent[] = []): CalendarDay[] => byDay(items, from, 7);

test("the working days are counted up to the next day off, weekend or bank holiday", () => {
  assert.equal(workingLine(week("2026-12-22")), "Three working days, then Christmas.");
  assert.equal(workingLine(week("2026-12-15")), "Four working days, then the weekend.");
  assert.equal(workingLine(week("2026-12-15", [allDay("Annual leave", "2026-12-17", 2)])), "Two working days, then a day off.");
  assert.equal(workingLine(week("2026-12-25")), "Back to work on Tuesday.");
  assert.equal(workingLine(week("2026-12-20")), "Back to work tomorrow.");
  assert.equal(workingLine(week("2027-04-29")), "Two working days, then the weekend.");
  const evening = 18 * 60;
  assert.equal(workingLine(week("2026-12-15"), evening - 1), "Four working days, then the weekend.");
  assert.equal(workingLine(week("2026-12-15"), evening), "Three working days, then the weekend.", "from six today's is done");
  assert.equal(workingLine(week("2026-12-18"), evening), "Back to work on Monday.");
  assert.equal(workingLine(week("2026-12-15", [allDay("Annual leave", "2026-12-16")]), evening), "Back to work on Thursday.");
  assert.equal(workingLine(week("2026-12-20"), evening), "Back to work tomorrow.");
  assert.equal(isDayOff({ date: "2026-12-17", events: [allDay("Off", "2026-12-17", 1, { kind: "out-of-office" })], more: 0 }), true);
  assert.equal(isDayOff({ date: "2026-12-17", events: [timed("Day off?", "2026-12-17T09:00", "2026-12-17T10:00")], more: 0 }), false);
});

test("the week's look, its busiest day and its first free one come from the counts", () => {
  assert.deepEqual([0, 7, 8, 15, 16].map(weekLook), ["Quiet one", "Quiet one", "Steady", "Steady", "Busy one"]);
  assert.deepEqual([0, 1, 3].map(thingsWords), ["Nothing on", "1 thing", "3 things"]);
  assert.equal(busiestDay(week("2026-12-22", events))?.date, wednesday);
  assert.equal(busiestDay(week("2026-12-22", [events[0]])), null);
  assert.equal(freeDay(week("2026-12-23", events))?.date, "2026-12-24");
  assert.deepEqual([dayTitle("2026-12-24", wednesday), dayTitle(wednesday, wednesday), dayTitle("2026-12-29", wednesday), dayTitle("2027-01-05", "2027-01-04")], ["Christmas Eve", "Today", "Tuesday", "Tomorrow"]);
  assert.deepEqual([1, 2, 3, 11, 12, 13, 21, 22, 23, 30].map(ordinal), ["1st", "2nd", "3rd", "11th", "12th", "13th", "21st", "22nd", "23rd", "30th"]);
});

test("the month counts each event once, finds its busiest week and what comes round again", () => {
  const items = [timed("Football", "2026-12-01T19:00", "2026-12-01T20:00"), timed("Lunch", "2026-12-02T12:00", "2026-12-02T13:00"), timed("Film", "2026-12-03T19:00", "2026-12-03T21:00"), timed("football ", "2026-12-08T19:00", "2026-12-08T20:00"), allDay("Annual leave", "2026-12-29", 3), timed("Dentist", "2027-01-04T09:00", "2027-01-04T09:30"), timed("Old", "2026-11-30T09:00", "2026-11-30T09:30")];
  const facts = monthFacts({ source: { state: "ok", why: null }, at: null, today: wednesday, timeZone: "Europe/London", accounts: [], month: "2026-12", days: byDay(items, "2026-11-30", 42) });
  assert.deepEqual(facts, { count: 5, busiestWeek: 0, daysOff: 5, repeats: { title: "Football", count: 2 }, nextMonth: { title: "Dentist", date: "2027-01-04" } });
});

test("something that lasts days counts once, in a week and in a month, and one that ran in from the month before still counts", () => {
  const monthOf = (items: CalendarEvent[]) => monthFacts({ source: { state: "ok", why: null }, at: null, today: wednesday, timeZone: "Europe/London", accounts: [], month: "2026-12", days: byDay(items, "2026-11-30", 42) });
  const leave = [allDay("Annual leave", "2026-12-07", 7), timed("Lunch", "2026-12-15T12:00", "2026-12-15T13:00"), timed("Film", "2026-12-16T19:00", "2026-12-16T21:00")];
  assert.deepEqual([monthOf(leave).count, monthOf(leave).busiestWeek], [3, 2], "a week of leave isn't the busiest one");
  assert.equal(monthOf([timed("Weekend away", "2026-11-28T18:00", "2026-12-01T09:00")]).count, 1);
  assert.deepEqual([eventsIn(week("2026-12-07", leave)), eventsIn(week("2026-12-10", leave))], [1, 3]);
});
