// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { dayTile, todayRows, todayWords } from "./today.js";

const timeOf = (/** @type {string} */ at) => at.slice(11, 16);

test("today's events are shown newest first, each with its time, and how many earlier ones were left out", () => {
  const reply = { events: [{ at: "2026-11-28T09:00:00.000Z", title: "The hub started" }, { at: "2026-11-28T10:30:00.000Z", title: "Mode: Gaming, by voice" }], more: 0 };
  const rows = [{ time: "10:30", title: "Mode: Gaming, by voice" }, { time: "09:00", title: "The hub started" }];
  assert.deepEqual(todayRows(reply, timeOf), { rows, earlier: 0 });
  assert.deepEqual([todayWords({ rows, earlier: 0 }), todayWords({ rows, earlier: 3 }), todayWords({ rows: rows.slice(1), earlier: 0 })], ["2 things so far today.", "5 things so far today, the last 2 here.", "1 thing so far today."]);
});

test("a day with nothing yet says so", () => {
  assert.deepEqual(todayRows({ events: [], more: 0 }, timeOf), { rows: [], earlier: 0 });
  assert.equal(todayWords({ rows: [], earlier: 0 }), "Nothing yet today.");
});

test("with guests here the day says the rest is hidden, on the page and its tile, and never that nothing's happened", () => {
  const event = { at: "2026-11-28T10:30:00.000Z", title: "Mode: Guest, by voice", kind: "mode.switched" };
  const said = (/** @type {unknown[]} */ events) => {
    const reply = { events, more: 0, guest: true };
    const view = /** @type {import("./today.js").TodayView} */ (todayRows(reply, timeOf));
    return [todayWords(view), /** @type {{ text: string }} */ (dayTile(reply, null, Date.parse(event.at))[1]).text];
  };
  assert.deepEqual(said([event]), ["1 thing so far today. The rest is hidden while guests are here.", "1 thing so far, the rest hidden"]);
  assert.deepEqual(said([]), ["Hidden while guests are here.", "Hidden while guests are here."]);
});

test("a reply that isn't today's events is refused rather than shown in part", () => {
  for (const reply of [null, [], {}, { events: [] }, { events: {}, more: 0 }, { events: [{ at: "soon", title: "x" }], more: 0 }, { events: [{ at: "2026-11-28T09:00:00.000Z" }], more: 0 }, { events: [{ at: "2026-11-28T09:00:00.000Z", title: 3 }], more: 0 }, { events: [], more: "0" }]) {
    assert.equal(todayRows(reply, timeOf), null, JSON.stringify(reply));
  }
});
