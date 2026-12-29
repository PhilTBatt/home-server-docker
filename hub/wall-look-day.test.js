// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { dayOf, minuteOf, rowOf } from "./wall-look-day.js";
import * as fixtures from "./wall-look-fixtures/home.js";

/** @type {any} */
const sets = fixtures;
const minute = Math.floor(Date.parse("2026-05-12T17:24:00Z") / 60_000);

test("today's line has each thing with a time on it, in order, from what Home already says", () => {
  const day = dayOf(sets.plain.home, minute);
  assert.deepEqual([day?.now, day?.items.map((one) => [one.time, one.name, one.tab])], [18 * 60 + 24, [["17:52", "2 down", "server"], ["18:51", "Train", "train"], ["19:00", "Five-a-side", "next"], ["20:10", "Print done", "print"], ["22:00", "Most rain", "outside"]]]);
  assert.deepEqual(day?.items.map((one) => one.past), [true, false, false, false, false]);
});

test("something that's been is marked as gone, tomorrow's comes after tonight's, and a part that failed adds nothing", () => {
  const later = dayOf(sets.plain.home, minute + 60);
  assert.deepEqual(later?.items.filter((one) => one.past).map((one) => one.time), ["19:00"]);
  assert.deepEqual(dayOf(sets.failed.home, minute)?.items.map((one) => one.tab), ["outside", "outside"]);
  assert.equal(dayOf(sets.plain.home, null), null);
});

test("the line keeps the wall's own time, unless the page is from another day", () => {
  const page = { ...sets.plain.home, at: "2026-05-12T17:24:00Z" };
  assert.equal(minuteOf(page, Date.parse("2026-05-12T17:30:20Z")), minute + 6);
  assert.equal(minuteOf(page, Date.parse("2026-06-12T17:30:20Z")), minute);
  assert.equal(minuteOf({ ...page, at: "" }), null);
  assert.equal(rowOf(undefined, "Walk"), null);
});
