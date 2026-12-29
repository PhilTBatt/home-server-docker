import assert from "node:assert/strict";
import { test } from "node:test";
import { aheadQueries, daysIn, enoughUndated, mostPointWords, pointOf } from "./point.js";

const now = Date.parse("2026-12-23T10:00:00Z");
const dayMs = 86_400_000;
const daysAgo = (days: number) => now - days * dayMs;

test("days are read the ways people write them, with the year worked out from when the email came", () => {
  const sent = "2026-12-14";
  const cases: [string, string[]][] = [
    ["by 28/12/2026", ["2026-12-28"]],
    ["before the 4th of january", ["2027-01-04"]],
    ["on january 9, 2027", ["2027-01-09"]],
    ["by 9 jan", ["2027-01-09"]],
    ["ends 2027-01-04", ["2027-01-04"]],
    ["within 14 days", ["2026-12-28"]],
    ["no later than 28 days after you travelled", ["2027-01-11"]],
    ["by friday", ["2026-12-18"]],
    ["by monday 28th", ["2026-12-28", "2026-12-14"]],
    ["by the end of the month", ["2026-12-31"]],
    ["thurs 24/12, 8-10am", ["2026-12-24"]],
    ["good for twelve months from the day they're sent", ["2027-12-14"]],
    ["it is open for 28 days from the day you travelled", ["2027-01-11"]],
    ["trial began 13/12, length 14 days", ["2026-12-28"]],
    ["on 31 february", []],
    ["she's been away for 3 days, scored 24/12", []],
    ["room 12 at 14.30", []],
  ];
  for (const [text, days] of cases) assert.deepEqual(daysIn(text, sent), days, text);
  assert.deepEqual(daysIn("by 4 january", "2025-01-02"), ["2025-01-04"], "an old email's January was that January");
});

test("a sentence with something to lose or do, and a day still to come, is the point; adverts and past days aren't", () => {
  const points = [
    "Your booking will be cancelled unless you pay the balance by 2 January.",
    "The sum of GBP 60.00 will be accepted if received by 28/12/2026. After that date the sum is GBP 100.00.",
    "Please let me know by the 30th of December if the plumber can come in on the 7th.",
    "This will wait for you until 23:59 on Saturday 26 December.",
    "If we don't hear from you by 8 January your place will be offered to someone else.",
    "Your refund isn't automatic: claim it before 30 December.",
    "The card we have on file has expired, so we'll skip your next delivery unless you update it by Monday 28th.",
    "Your parcel is at the depot and goes back to the sender after 29 December.",
    "We've taken £25 off your bill, so please pay the rest by 5 January.",
    "We've taken £25 off your rent, so please pay the rest by 5 January.",
  ];
  for (const text of points) assert.ok((pointOf(`Hello there. ${text}`, daysAgo(8), now)?.score ?? 0)  >= enoughUndated, text);
  for (const text of ["If yours is one of them please unplug it and don't use it again.", "Because your Direct Debit was cancelled we have no bank account to pay this into."]) assert.ok((pointOf(`Hello there. ${text}`, daysAgo(200), now)?.score ?? 0) >= enoughUndated, text);
  for (const text of ["We sent you a letter and it came back to us, so please tell us where you live now.", "The address we have for you looks wrong.", "The card we have on file expires this month.", "Your costs have gone over your budget of $10."]) assert.ok((pointOf(`Hello there. ${text}`, daysAgo(9), now)?.score ?? 0) >= enoughUndated, text);
  for (const text of ["Your gift card expires soon.", "Our address is 12 High Street.", "We post twice a week.", "Low cost flights this spring."]) assert.equal(pointOf(`Hello there. ${text}`, daysAgo(9), now), null, text);
  for (const text of ["Issue 48 is out on 4 January.", "The match is on 28 December."]) {
    const plain = pointOf(`Hello there. ${text}`, daysAgo(3), now);
    assert.ok(plain !== null && plain.score < enoughUndated, "a plain day still to come is worth a look, behind the rest");
  }
  const nothing = [
    "Our winter sale ends on 2 January, so shop now.",
    "Order by 23 December for delivery in time for Christmas.",
    "Use code FROST by 31 December for 20% off everything.",
    "We're closed from 24 December to 2 January. Happy Christmas!",
    "Our branch is open until 2pm on Christmas Eve and will then be closed until Tuesday 29 December.",
    "Tickets from £12 for our show on 9 January.",
    "Save up to £50 when you book by 3 January.",
    "Use your £10 off before 5 January.",
  ];
  for (const text of nothing) assert.equal(pointOf(`Hello there. ${text}`, daysAgo(3), now), null, text);
  assert.equal(pointOf("Your booking will be cancelled unless you pay the balance by 2 January.", daysAgo(400), now), null, "last winter's");
  assert.equal(pointOf("", now, now), null);
});

test("the point is found under a long body, kept short, and nasty text doesn't hold it up", () => {
  const long = "We hope you've had a lovely autumn with us and enjoyed the garden. ".repeat(150);
  const found = pointOf(`${long}\nYour deposit will be lost unless you reply by 5 January.\n${long}`, daysAgo(4), now);
  assert.match(found?.words ?? "", /unless you reply by 5 January/);
  assert.ok((found?.words.length ?? 0) <= mostPointWords);
  const three = pointOf(`${long}\nItem: garden store. Renewal: manual. Date: 29-DEC-2026.\nThank you.\nItems marked manual are not renewed for you, and stop working on the day.\n${long}`, daysAgo(14), now);
  assert.match(three?.words ?? "", /29-DEC-2026.* \.\.\. .*not renewed for you/);
  const started = performance.now();
  for (const nasty of ["by ".repeat(20_000), "unless you ".repeat(8_000), "1 jan".repeat(20_000), "a.".repeat(40_000), `${"please ".repeat(10_000)}by 2 January`]) pointOf(nasty, daysAgo(1), now);
  assert.ok(performance.now() - started < 3_000);
});

test("older mail is asked for by the days still to come, in searches Gmail takes", () => {
  const queries = aheadQueries(daysAgo(730), now);
  assert.equal(queries.length, 11);
  assert.ok(queries.every((q) => q.length < 1_500 && /^\{(?:"[^"]+" ?)+\} /.test(q) && / -in:sent -in:drafts$/.test(q)));
  assert.ok(queries[0].includes('"23 December"') && queries.some((q) => q.includes('"January 4"') && q.includes('"4th January"') && q.includes('"04/01/2027"') && q.includes('"04/01/27"')));
});
