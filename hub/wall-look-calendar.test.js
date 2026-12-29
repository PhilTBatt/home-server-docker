// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { hoursFor, look, placeFor } from "./wall-look-calendar.js";
import * as fixtures from "./wall-look-fixtures/calendar.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

test("every calendar page in the fixtures is one the screen takes, and no label sits on another", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null || tab.id === "reminder") continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written } = drawn(look, page, tab.id);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("a reminder with a long name is cut before it reaches its time", () => {
  const { written } = drawn(look, fixtures.packed, "reminder");
  const [title, , when] = written.slice(-3);
  assert.ok(title.words.endsWith("…") && title.box[2] < when.box[0], `${title.words} / ${when.words}`);
});

test("a day of the month lifted out lists what's on it, and says how many more", () => {
  const { words, written } = drawn(look, fixtures.packed, "month", { pick: "2026-12-14" });
  assert.deepEqual([onTop(written), outsideArea(written)], [[], []]);
  assert.ok(words.includes("and 7 more"));
  assert.equal(words.filter((one) => one === "+9").length, 31);
  assert.ok(!drawn(look, fixtures.packed, "month").words.includes("and 7 more"));
});

test("in a month that ends on a Sunday the last day's count keeps off the names of the colours", () => {
  const page = structuredClone(fixtures.packed);
  const draw = page.tabs.find((/** @type {any} */ tab) => tab.id === "month").body.draw;
  const busy = draw.cells.find((/** @type {any} */ cell) => cell.inside && cell.more > 0);
  draw.weeks = 5;
  draw.cells = Array.from({ length: 35 }, (_, i) => ({ ...busy, key: `2027-01-${String(i - 3).padStart(2, "0")}`, date: String(i - 3), inside: i > 3, today: false }));
  assert.equal(draw.kinds.length, 4);
  for (const t of [0, 5, 10.5, 15.7]) assert.deepEqual(onTop(drawn(look, page, "month", { t }).written), [], `${t}`);
});

test("pointing at a day in the week lifts it, pointing at the lifted one puts it back, and a day of the month is a pick", () => {
  const spots = drawn(look, fixtures.full, "calendar").spots;
  assert.deepEqual([...new Set(spots.map((one) => one.tab))], ["tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "monday"]);
  const lifted = drawn(look, fixtures.full, "wednesday").spots;
  assert.deepEqual([...new Set(lifted.map((one) => one.tab))], ["tuesday", "calendar", "thursday", "friday", "saturday", "sunday", "monday"]);
  const month = drawn(look, fixtures.full, "month").spots;
  assert.deepEqual([month.length, month[0].pick, month[30].pick], [31, "2026-12-01", "2026-12-31"]);
  assert.deepEqual(drawn(look, fixtures.full, "reminder").spots, []);
});

test("the spots sit over what they lift: a day's name is under its own spot and nobody else's", () => {
  for (const tab of ["calendar", "friday"]) {
    const { written, spots } = drawn(look, fixtures.full, tab);
    for (const [name, id] of [["Tue", "tuesday"], ["Fri", "friday"], ["Mon", "monday"]]) {
      const [x, y, X, Y] = /** @type {any} */ (written.find((one) => one.words === name)).box;
      const over = spots.filter(({ box }) => (x + X) / 2 > box[0] && (x + X) / 2 < box[2] && (y + Y) / 2 > box[1] && (y + Y) / 2 < box[3]);
      assert.deepEqual(over.map((one) => one.key), [`${id}-name`], `${tab} ${name}`);
    }
  }
});

test("a day from six till midnight still fits, and an ordinary week runs from eight to ten", () => {
  assert.deepEqual(hoursFor(fixtures.full.tabs[0].body.draw.days), { from: 8, to: 22 });
  const days = fixtures.packed.tabs[0].body.draw.days;
  assert.deepEqual(hoursFor(days), { from: 6, to: 24 });
  const yOf = placeFor(days);
  assert.deepEqual([yOf(0), yOf(6), yOf(24)], [-5.3, -5.3, 5.3]);
});

test("a week or month it can't draw is turned down, and the grey outline says nothing", () => {
  assert.equal(look.fits("calendar", { days: [], kinds: [] }), false);
  assert.equal(look.fits("calendar", { days: [{ name: "Tue", blocks: [{ from: "9" }], allDay: [], list: [] }], kinds: [] }), false);
  assert.equal(look.fits("month", { weeks: 5, cells: [], kinds: [] }), false);
  assert.equal(look.fits("wednesday", { on: "1" }), false);
  assert.throws(() => drawn(look, { ...fixtures.full, tabs: fixtures.full.tabs.map((/** @type {any} */ one) => (one.id === "calendar" ? { ...one, body: { ...one.body, draw: null } } : one)) }, "wednesday"));
  for (const tab of ["calendar", "month", "reminder"]) assert.deepEqual(drawn(look, fixtures.full, tab, { a: -1 }).words.filter((one) => one !== ""), []);
});

test("a day of the month lifted out takes its spot up with it, and the others stay put", () => {
  const key = "2026-12-14";
  const { written, spots } = drawn(look, fixtures.full, "month", { pick: key });
  const spot = /** @type {any} */ (spots.find((one) => one.pick === key));
  const [x, y, X, Y] = /** @type {any} */ (written.find((one) => one.words === "14")).box;
  const beside = /** @type {any} */ (spots.find((one) => one.pick === "2026-12-15"));
  const label = /** @type {any} */ (written.find((one) => one.words === "15")).box;
  const middle = (/** @type {number[]} */ box) => (box[1] + box[3]) / 2;
  assert.ok((x + X) / 2 > spot.box[0] && (x + X) / 2 < spot.box[2] && (y + Y) / 2 < spot.box[3]);
  assert.ok(Math.abs(middle(spot.box) - middle([x, y, X, Y]) - (middle(beside.box) - middle(label))) < 6, "its middle is as far from its date as any other day's");
});
