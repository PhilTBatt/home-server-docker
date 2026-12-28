// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calendarCard, cardWhen, isCalendarReply } from "./calendar-card.js";
import { pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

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
  assert.deepEqual([failed.problems, failed.empty, failed.days], [["No Google account is signed in yet"], "", []]);
  const half = calendarCard({ ...reply, accounts: [reply.accounts[0], { id: "b", label: null, state: "failed", why: "Google's calendar answered 500", more: false }] }, 0);
  assert.deepEqual(half.problems, ["Google's calendar answered 500"]);
  const quiet = calendarCard({ ...reply, days: [{ date: "2026-11-30", more: 0, events: [] }] }, 0);
  assert.deepEqual([quiet.empty, quiet.days.map((day) => day.name)], ["Nothing planned.", []], "said once, not again under Today");
  for (const bad of [null, { ...reply, today: "x" }, { ...reply, accounts: [{ id: "c" }] }, { ...reply, days: [{ ...reply.days[0], events: [{ ...reply.days[0].events[0], title: "a\u202eb" }] }] }, { ...reply, days: [{ ...reply.days[0], events: [{ ...reply.days[0].events[0], kind: "workingLocation" }] }] }]) assert.equal(isCalendarReply(bad), false);
  assert.equal(cardWhen({ account: "a", title: null, start: "2026-11-29T22:00:00.000Z", end: "2026-11-30T09:00:00.000Z", allDay: false, kind: "event", tentative: false, location: null }, "2026-11-30"), "Until 09:00");
});

test("a calendar that couldn't be read never says nothing's planned, and one of two that couldn't is owned up to", () => {
  const blank = [{ date: "2026-11-30", more: 0, events: [] }, { date: "2026-12-01", more: 0, events: [] }];
  const why = "the first Google account was signed in without the calendar: sign out, then sign in again and tick every box";
  const none = calendarCard({ ...reply, source: { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" }, accounts: [], days: blank }, 0);
  assert.deepEqual([none.problems, none.empty, none.days], [["No Google account is signed in yet"], "", []]);
  const two = calendarCard({ ...reply, source: { state: "failed", why }, accounts: reply.accounts.map((one) => ({ ...one, state: "no-access", why })), days: blank }, 0);
  assert.deepEqual([two.problems, two.empty, two.days], [[`T${why.slice(1)}`], "", []]);
  const accounts = [reply.accounts[0], { ...reply.accounts[1], state: "failed", why: "Google's calendar answered 500" }];
  const half = calendarCard({ ...reply, accounts, days: blank }, 0);
  assert.deepEqual([half.empty, half.days], ["Nothing planned in the calendar that could be read.", []]);
  const later = calendarCard({ ...reply, accounts, days: [blank[0], reply.days[2]] }, 0);
  assert.deepEqual([later.days.map((day) => [day.name, day.events.length]), later.none, later.empty], [[["Today", 0], ["Wednesday", 1]], "Nothing planned in the calendar that could be read.", ""]);
  const kept = calendarCard({ ...reply, source: { state: "failed", why: "Google's calendar answered 500" }, days: [blank[0], reply.days[2]] }, 0);
  assert.deepEqual(kept.days.map((day) => day.name), ["Wednesday"], "today isn't said to be empty by a calendar that couldn't be read");
  const same = calendarCard({ ...reply, accounts: reply.accounts.map((one) => ({ ...one, state: "failed", why: "Google's calendar answered 500" })) }, 0);
  assert.deepEqual(same.problems, ["Google's calendar answered 500"], "one reason for both accounts is said once");
});

test("on the page, a day with nothing in it says so once, and a calendar that couldn't be read only says why", async () => {
  const blank = [{ date: "2026-12-14", more: 0, events: [] }, { date: "2026-12-15", more: 0, events: [] }];
  const page = await openPage({ features: { calendar: true }, hash: "#calendar", replies: { ...pageReplies(), "/api/calendar": { ...reply, today: "2026-12-14", days: blank } } });
  assert.equal(page.text("calendar-days"), "Nothing planned.");
  const why = "No Google account is signed in yet: open google.html on the hub";
  const out = await openPage({ features: { calendar: true }, hash: "#calendar", replies: { ...pageReplies(), "/api/calendar": { ...reply, source: { state: "failed", why }, today: "2026-12-14", accounts: [], days: blank } } });
  assert.equal(out.text("calendar-days"), "No Google account is signed in yet");
  const half = await openPage({ features: { calendar: true }, hash: "#calendar", replies: { ...pageReplies(), "/api/calendar": { ...reply, accounts: [reply.accounts[0], { ...reply.accounts[1], state: "failed", why: "Google's calendar answered 500" }], days: [{ ...reply.days[1], date: "2026-11-30" }, reply.days[2]] } } });
  assert.match(half.text("calendar-days"), /Today \u00b7 Mon 30 NovNothing planned in the calendar that could be read\.Wednesday/);
});

test("a title or place carrying hidden tag letters, an isolate or a variation selector is refused, as the API should have cleaned it", () => {
  const event = reply.days[0].events[0];
  for (const hidden of ["\u{e0041}", "\u{e0001}", "\u2066", "\u2069", "\ufe0f", "\u{e0100}", "\u3164", "\u2800", "\u034f"]) {
    assert.equal(isCalendarReply({ ...reply, days: [{ ...reply.days[0], events: [{ ...event, title: `Lunch${hidden}` }] }] }), false, JSON.stringify(hidden));
    assert.equal(isCalendarReply({ ...reply, days: [{ ...reply.days[0], events: [{ ...event, location: `Cafe${hidden}` }] }] }), false, JSON.stringify(hidden));
  }
  assert.ok(isCalendarReply({ ...reply, days: [{ ...reply.days[0], events: [{ ...event, title: "Café 😀 lunch" }] }] }));
});

test("the card refuses the same characters the API takes out (api/src/unseen.ts), so the two lists can't drift apart", () => {
  const classOf = (source, pattern) => {
    const found = source.match(pattern);
    assert.ok(found !== null);
    return found[1];
  };
  const api = classOf(readFileSync(new URL("../api/src/unseen.ts", import.meta.url), "utf8"), /export const unseenCharacters = \/(\[[^\]]+\])\+\/gu;/);
  const card = classOf(readFileSync(new URL("./calendar-card.js", import.meta.url), "utf8"), /const hidden = \/(\[[^\]]+\])\/u;/);
  assert.equal(card, api);
});
