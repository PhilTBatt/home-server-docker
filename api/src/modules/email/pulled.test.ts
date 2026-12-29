import assert from "node:assert/strict";
import { test } from "node:test";
import { amountIn, calendarFor, codeIn, datesIn, inTheWords, pulledItems, remindFor, timesIn } from "./pulled.js";
import type { Pulled } from "./types.js";
import { cpuMs } from "./words-stand-in.js";

const written = Date.parse("2026-12-20T10:00:00Z");
const now = Date.parse("2026-12-20T12:00:00Z");
const item = (more: Partial<Pulled> = {}): Pulled => ({ what: "booking", title: "Dentist", date: null, time: null, until: null, place: null, amount: null, code: null, ...more });

test("a date is taken only when the email's own words say it", () => {
  const said: [string, string][] = [
    ["Your appointment is on 14 January 2027 at 9.30am", "2027-01-14"],
    ["see you on the 14th of January", "2027-01-14"],
    ["Thursday 14 Jan, 10am", "2027-01-14"],
    ["January 14th, 2027", "2027-01-14"],
    ["due 14/01/2027", "2027-01-14"],
    ["due 14.01.27", "2027-01-14"],
    ["due 14/1", "2027-01-14"],
    ["see you Tues at 3", "2026-12-22"],
    ["free Weds?", "2026-12-23"],
    ["the plumber's coming Thurs", "2026-12-24"],
    ["2027-01-14T09:30", "2027-01-14"],
    ["arriving tomorrow before noon", "2026-12-21"],
    ["we'll call today", "2026-12-20"],
    ["next Wednesday", "2026-12-23"],
    ["on Fri", "2026-12-25"],
    ["pay by the 28th", "2026-12-28"],
    ["pay by the 3rd", "2027-01-03"],
    ["your order of 3 November", "2026-11-03"],
    ["renews on 10 August", "2027-08-10"],
    ["14\u00a0January\u00a02027", "2027-01-14"],
  ];
  for (const [text, date] of said) assert.ok(datesIn(text, written).has(date), text);
  const unsaid: [string, string][] = [
    ["Your appointment is on 14 January 2027", "2027-01-15"],
    ["Your appointment is on 14 January", "2026-01-14"],
    ["Your appointment is on 14 January 2027", "2026-01-14"],
    ["31 February 2027", "2027-03-03"],
    ["Call 0113 496 0000 about order 140127", "2027-01-14"],
    ["You owe £14.01", "2027-01-14"],
    ["Nothing about when", "2026-12-21"],
    ["pay by the 28th", "2026-12-27"],
  ];
  for (const [text, date] of unsaid) assert.ok(!datesIn(text, written).has(date), text);
});

test("a time is taken only when the email's own words say it", () => {
  const said: [string, string][] = [["at 9.30am", "09:30"], ["at 9:30 pm", "21:30"], ["at 14:05", "14:05"], ["at 2pm", "14:00"], ["2 p.m.", "14:00"], ["12am", "00:00"], ["12 noon", "12:00"], ["midday", "12:00"], ["at 9:30", "21:30"], ["between 10-11.30am", "10:00"], ["between 10-11.30am", "11:30"], ["1 to 5pm", "13:00"]];
  for (const [text, time] of said) assert.ok(timesIn(text).has(time), text);
  const unsaid: [string, string][] = [["at 9.30am", "21:30"], ["at 2pm", "02:00"], ["£9.30", "09:30"], ["on 14 January", "14:00"], ["25:00", "01:00"], ["no time given", "00:00"]];
  for (const [text, time] of unsaid) assert.ok(!timesIn(text).has(time), text);
});

test("a code or an amount the email doesn't have is never shown", () => {
  assert.ok(codeIn("Your locker code is AB 12-34.", "AB12-34"));
  assert.ok(codeIn("code: 482913", "482 913"));
  assert.ok(!codeIn("code: 4829135", "482913"));
  assert.ok(!codeIn("code: 482914", "482913"));
  assert.ok(amountIn("It's £1,412.00 this year", "£1412"));
  assert.ok(amountIn("It's £412.50", "£412.50"));
  assert.ok(!amountIn("It's £412.50", "£41.25"));
  assert.ok(!amountIn("It's £4120", "£412"));
});

test("anything with one fact the words don't have is left out whole, and the rest stay", () => {
  const text = "Your dentist's appointment is on 14 January at 9.30am. Reference KX42. £26.80 to pay.";
  const right = item({ date: "2027-01-14", time: "09:30", code: "KX42", amount: "£26.80" });
  assert.ok(inTheWords(right, text, written));
  for (const wrong of [{ date: "2027-01-15" }, { time: "10:30" }, { until: "11:00" }, { until: "2027-01-16" }, { code: "KX43" }, { amount: "£268" }]) assert.ok(!inTheWords({ ...right, ...wrong }, text, written), JSON.stringify(wrong));
  assert.deepEqual(pulledItems([right, { ...right, date: "2027-01-15" }], text, written, now).map((one) => one.date), ["2027-01-14"]);
});

test("a reminder is 9am the day before, or 2 hours before a time, and never in the past", () => {
  assert.equal(remindFor(item({ date: "2027-01-14" }), now), "2027-01-13T09:00:00.000Z");
  assert.equal(remindFor(item({ date: "2027-07-14" }), now), "2027-07-13T08:00:00.000Z");
  assert.equal(remindFor(item({ date: "2027-01-14", time: "09:30" }), now), "2027-01-14T07:30:00.000Z");
  assert.equal(remindFor(item({ date: "2026-12-21" }), now), "2026-12-21T09:00:00.000Z");
  assert.equal(remindFor(item({ date: "2026-12-20", time: "13:00" }), now), null);
  assert.equal(remindFor(item({ date: "2026-12-19" }), now), null);
  assert.equal(remindFor(item(), now), null);
});

test("the calendar link is Google's own page filled in: London time, an hour if no end's given, no guests and no links", () => {
  const read = (more: Partial<Pulled>) => {
    const url = new URL(calendarFor(item(more), now) as string);
    assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
    return Object.fromEntries(url.searchParams);
  };
  assert.deepEqual(read({ date: "2027-01-14", time: "09:30", place: "High Street & Co", title: "Dentist & hygienist" }), { action: "TEMPLATE", text: "Dentist & hygienist", dates: "20270114T093000/20270114T103000", ctz: "Europe/London", details: "From an email the hub read for you.", location: "High Street & Co" });
  assert.equal(read({ date: "2027-01-14", time: "09:30", until: "11:00" }).dates, "20270114T093000/20270114T110000");
  assert.equal(read({ date: "2027-01-14", time: "23:30" }).dates, "20270114T233000/20270115T003000");
  assert.equal(read({ date: "2027-01-14", time: "22:00", until: "02:00" }).dates, "20270114T220000/20270115T020000");
  assert.equal(read({ date: "2027-12-31" }).dates, "20271231/20280101");
  assert.equal(read({ date: "2027-01-14", until: "2027-01-17" }).dates, "20270114/20270118");
  assert.equal(read({ date: "2027-01-14", code: "KX42", amount: "£26.80" }).details, "Code: KX42\nAmount: £26.80\nFrom an email the hub read for you.");
  assert.ok(!(calendarFor(item({ date: "2027-01-14" }), now) as string).includes("add="));
  assert.equal(calendarFor(item({ date: "2026-12-19" }), now), null);
  assert.equal(calendarFor(item(), now), null);
});

test("a code that isn't there is looked for quickly, however odd the words", () => {
  const started = performance.now();
  assert.equal(codeIn("- ".repeat(10_000), "AB12"), false);
  assert.equal(codeIn("Your code: AB - 12", "AB12"), true);
  assert.ok(performance.now() - started < 1_000);
});

test("a huge email of numbers is checked in no time, and a time said as a range is still found", () => {
  for (const one of ["1-", "1 ", "12 ", "1/", "1st ", "1 jan ", "9:30 "]) {
    const text = one.repeat(Math.ceil(20_000 / one.length));
    const bill = item({ what: "bill", date: "2027-01-05", time: "10:30", amount: "\u00a312.00", code: "ABC123" });
    const took = cpuMs(() => void pulledItems(Array.from({ length: 6 }, () => bill), text, written, now));
    assert.ok(took < 500, `${one} ${Math.round(took)} ms`);
  }
  assert.ok(timesIn("We come 9-11am").has("09:00") && timesIn("We come 1 to 3pm").has("13:00") && !timesIn("never 4").has("16:00"));
});
