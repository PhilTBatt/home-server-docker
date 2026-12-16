// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { todayRows, todayWords } from "./today.js";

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

test("a reply that isn't today's events is refused rather than shown in part", () => {
  for (const reply of [null, [], {}, { events: [] }, { events: {}, more: 0 }, { events: [{ at: "soon", title: "x" }], more: 0 }, { events: [{ at: "2026-11-28T09:00:00.000Z" }], more: 0 }, { events: [{ at: "2026-11-28T09:00:00.000Z", title: 3 }], more: 0 }, { events: [], more: "0" }]) {
    assert.equal(todayRows(reply, timeOf), null, JSON.stringify(reply));
  }
});
