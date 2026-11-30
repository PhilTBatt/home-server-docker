// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calendarSlotView, calendarView, dayName, isCalendarPage, isCalendarSlot, readCalendarPage, whenText } from "./wall-calendar.js";

const fixture = JSON.parse('{"kind":"calendar","source":{"state":"ok","why":null},"at":"2026-11-30T08:00:00.000Z","guest":false,"today":"2026-11-30","accounts":[{"id":"a","label":"Home","state":"ok"},{"id":"b","label":"Work","state":"ok"}],"days":[{"date":"2026-11-30","events":[{"time":null,"until":null,"title":"Bins","kind":"event","tentative":false,"account":"a","multiDay":false},{"time":"09:30","until":"09:45","title":"Stand-up","kind":"event","tentative":false,"account":"a","multiDay":false},{"time":"14:00","until":"14:30","title":"Dentist","kind":"event","tentative":false,"account":"b","multiDay":false}],"more":0},{"date":"2026-12-01","events":[{"time":"19:00","until":"20:00","title":"Book club","kind":"event","tentative":true,"account":"a","multiDay":false}],"more":0},{"date":"2026-12-02","events":[{"time":null,"until":null,"title":"Away","kind":"out-of-office","tentative":false,"account":"b","multiDay":true},{"time":"22:00","until":null,"title":"Overnight","kind":"event","tentative":false,"account":"a","multiDay":true}],"more":0},{"date":"2026-12-03","events":[{"time":null,"until":null,"title":"Away","kind":"out-of-office","tentative":false,"account":"b","multiDay":true}],"more":0}]}');

test("the API's real calendar page is accepted and drawn as four days, all-day first, with London times", () => {
  const page = readCalendarPage(fixture);
  assert.ok(page !== null);
  const view = calendarView(page);
  assert.deepEqual(view.days.map((day) => [day.name, day.sub, day.today, day.events.length]), [["Today", "Mon 30 Nov", true, 3], ["Tomorrow", "Tue 1 Dec", false, 1], ["Wednesday", "2 Dec", false, 2], ["Thursday", "3 Dec", false, 1]]);
  assert.deepEqual(view.days[0].events.map((one) => [one.when, one.title, one.account, one.allDay]), [["All day", "Bins", "a", true], ["09:30 \u2013 09:45", "Stand-up", "a", false], ["14:00 \u2013 14:30", "Dentist", "b", false]]);
  assert.deepEqual(view.days[1].events[0].tentative, true);
  assert.deepEqual(view.days[2].events.map((one) => [one.when, one.title]), [["All day", "Away"], ["From 22:00", "Overnight"]]);
  assert.deepEqual(view.accounts, [{ id: "a", name: "Home", state: "ok" }, { id: "b", name: "Work", state: "ok" }]);
  assert.deepEqual([view.problem, view.guest, view.two], ["", "", true]);
  assert.equal(view.note, "Read-only, from Google Calendar at 08:00.");
});

test("bad input is refused: wrong kinds, too many days or events, hidden characters, odd times", () => {
  const bad = [
    null,
    { ...fixture, kind: "github" },
    { ...fixture, days: [...fixture.days, ...fixture.days] },
    { ...fixture, today: "30/11/2026" },
    { ...fixture, accounts: [{ id: "c", label: null, state: "ok" }] },
    { ...fixture, days: [{ ...fixture.days[0], events: Array(7).fill(fixture.days[0].events[0]) }] },
    { ...fixture, days: [{ ...fixture.days[0], events: [{ ...fixture.days[0].events[0], title: "a\u202eb" }] }] },
    { ...fixture, days: [{ ...fixture.days[0], events: [{ ...fixture.days[0].events[0], time: "25:00" }] }] },
    { ...fixture, days: [{ ...fixture.days[0], events: [{ ...fixture.days[0].events[0], kind: "workingLocation" }] }] },
    { ...fixture, days: [{ ...fixture.days[0], more: -1 }] },
    { ...fixture, source: { state: "maybe", why: null } },
  ];
  for (const one of bad) assert.equal(isCalendarPage(one), false, JSON.stringify(one)?.slice(0, 80));
});

test("guest mode, missing titles and failures read plainly", () => {
  const guest = calendarView({ ...fixture, guest: true, accounts: fixture.accounts.map((one) => ({ ...one, label: null })), days: fixture.days.map((day) => ({ ...day, events: day.events.map((event) => ({ ...event, title: null })) })) });
  assert.equal(guest.guest, "Guest mode: times only");
  assert.deepEqual(guest.days[0].events.map((one) => one.title), ["Busy", "Busy", "Busy"]);
  assert.deepEqual(guest.days[2].events[0].title, "Out of office", "a kind says itself without a title");
  assert.deepEqual(guest.accounts.map((one) => one.name), ["First account", "Second account"]);
  const failed = calendarView({ ...fixture, source: { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" }, at: null, days: [] });
  assert.deepEqual([failed.problem, failed.note], ["No Google account is signed in yet: open google.html on the hub", "Read-only, from Google Calendar."]);
  assert.equal(calendarView({ ...fixture, accounts: [{ id: "a", label: null, state: "failed" }, { id: "b", label: null, state: "ok" }] }).problem, "One account couldn't be read just now");
  const crowded = calendarView({ ...fixture, days: [{ ...fixture.days[0], more: 3 }] });
  assert.equal(crowded.days[0].more, "+ 3 more");
  assert.equal(calendarView({ ...fixture, days: [{ date: "2026-11-30", events: [], more: 0 }] }).days[0].empty, true);
});

test("day names and times", () => {
  assert.deepEqual(dayName("2027-01-01", "2026-12-31"), { name: "Tomorrow", sub: "Fri 1 Jan" });
  assert.deepEqual(dayName("2026-12-05", "2026-11-30"), { name: "Saturday", sub: "5 Dec" });
  assert.deepEqual([whenText({ time: null, until: "09:00" }, false), whenText({ time: "09:00", until: "09:00" }, false), whenText({ time: "09:00", until: null }, false)], ["Until 09:00", "09:00", "From 09:00"]);
});

test("the morning page's calendar slot is checked and drawn: what's on now, what's left, tomorrow's count", () => {
  const slot = { kind: "calendar-slot", state: "ok", why: null, guest: false, events: [{ time: null, until: null, title: "Bins", kind: "event", tentative: false, now: false }, { time: "09:30", until: "09:45", title: "Stand-up", kind: "event", tentative: false, now: true }], more: 2, tomorrow: 1 };
  assert.ok(isCalendarSlot(slot));
  assert.deepEqual(calendarSlotView(slot), { lines: [{ when: "All day", title: "Bins", now: false, tentative: false }, { when: "Now", title: "Stand-up", now: true, tentative: false }], more: "+ 2 more today", tomorrow: "1 thing tomorrow", empty: "", problem: "" });
  assert.deepEqual(calendarSlotView({ ...slot, events: [], more: 0, tomorrow: 3 }), { lines: [], more: "", tomorrow: "3 things tomorrow", empty: "Nothing else today", problem: "" });
  assert.equal(calendarSlotView({ ...slot, state: "failed", why: "x", events: [] }).problem, "The calendar couldn't be read");
  for (const bad of [{ ...slot, kind: "calendar" }, { ...slot, events: Array(5).fill(slot.events[0]) }, { ...slot, tomorrow: "1" }, { ...slot, events: [{ ...slot.events[0], now: "yes" }] }]) assert.equal(isCalendarSlot(bad), false);
});

test("the page's classes all start cal- and none was in wall.css before, and its moving parts respect reduced motion", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const section = html.slice(html.indexOf('<section id="calendar"'), html.indexOf("</section>", html.indexOf('<section id="calendar"')));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^cal-/, one);
  assert.ok(css.includes(".stage.cal-shown > .middle"));
  const block = css.slice(css.indexOf(".cal-page {"));
  assert.match(block, /@media \(prefers-reduced-motion: reduce\) \{\s*\.cal-page \{\s*animation: none;/);
});
