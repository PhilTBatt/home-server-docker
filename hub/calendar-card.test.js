// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarCard, cardWhen, isCalendarReply } from "./calendar-card.js";

const reply = {
  source: { state: "ok", why: null },
  at: "2026-11-30T08:00:00.000Z",
  today: "2026-11-30",
  timeZone: "Europe/London",
  accounts: [{ id: "a", label: "Home", state: "ok", why: null, more: false }, { id: "b", label: null, state: "ok", why: null, more: false }],
  days: [
    { date: "2026-11-30", more: 0, events: [{ account: "a", title: "Bins", start: "2026-11-30", end: "2026-12-01", allDay: true, kind: "event", tentative: false, location: null }, { account: "b", title: "Stand-up", start: "2026-11-30T09:30:00.000Z", end: "2026-11-30T09:45:00.000Z", allDay: false, kind: "event", tentative: false, location: null }, { account: "a", title: "Dentist", start: "2026-11-30T14:00:00.000Z", end: "2026-11-30T14:30:00.000Z", allDay: false, kind: "event", tentative: true, location: "High St" }] },
    { date: "2026-12-01", more: 0, events: [] },
    { date: "2026-12-02", more: 2, events: [{ account: "a", title: null, start: "2026-12-02T22:00:00.000Z", end: "2026-12-03T06:00:00.000Z", allDay: false, kind: "focus", tentative: false, location: null }] },
  ],
};

test("the phone's calendar card reads GET /calendar and shows today and the next days with times, places and whose", () => {
  assert.ok(isCalendarReply(reply));
  const view = calendarCard(reply, Date.parse("2026-11-30T10:00:00Z"));
  assert.deepEqual(view.days.map((day) => [day.name, day.sub, day.events.length, day.more]), [["Today", "Mon 30 Nov", 3, ""], ["Wednesday", "2 Dec", 1, "+ 2 more"]], "an empty day after today is left out");
  assert.deepEqual(view.days[0].events, [
    { when: "All day", title: "Bins", where: "", account: "Home", tentative: false, past: false },
    { when: "09:30 \u2013 09:45", title: "Stand-up", where: "", account: "Second", tentative: false, past: true },
    { when: "14:00 \u2013 14:30", title: "Dentist", where: "High St", account: "Home", tentative: true, past: false },
  ]);
  assert.deepEqual([view.days[1].events[0].when, view.days[1].events[0].title], ["From 22:00", "focus"]);
  assert.deepEqual([view.problems, view.empty], [[], ""]);
  const one = calendarCard({ ...reply, accounts: [reply.accounts[0]] }, 0);
  assert.equal(one.days[0].events[0].account, "", "with one account, whose isn't said");
});

test("problems and an empty week read plainly, and bad replies are refused", () => {
  const failed = calendarCard({ ...reply, source: { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" }, days: [] }, 0);
  assert.deepEqual([failed.problems, failed.empty, failed.days], [["No Google account is signed in yet: open google.html on the hub"], "", []]);
  const half = calendarCard({ ...reply, accounts: [reply.accounts[0], { id: "b", label: null, state: "failed", why: "Google's calendar answered 500", more: false }] }, 0);
  assert.deepEqual(half.problems, ["Google's calendar answered 500"]);
  const quiet = calendarCard({ ...reply, days: [{ date: "2026-11-30", more: 0, events: [] }] }, 0);
  assert.deepEqual([quiet.empty, quiet.days.map((day) => day.name)], ["Nothing planned.", ["Today"]]);
  for (const bad of [null, { ...reply, today: "x" }, { ...reply, accounts: [{ id: "c" }] }, { ...reply, days: [{ ...reply.days[0], events: [{ ...reply.days[0].events[0], title: "a\u202eb" }] }] }, { ...reply, days: [{ ...reply.days[0], events: [{ ...reply.days[0].events[0], kind: "workingLocation" }] }] }]) assert.equal(isCalendarReply(bad), false);
  assert.equal(cardWhen({ account: "a", title: null, start: "2026-11-29T22:00:00.000Z", end: "2026-11-30T09:00:00.000Z", allDay: false, kind: "event", tentative: false, location: null }, "2026-11-30"), "Until 09:00");
});
