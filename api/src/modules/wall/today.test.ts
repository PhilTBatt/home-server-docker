import assert from "node:assert/strict";
import test from "node:test";
import type { HubEvent } from "../events/feed.js";
import { londonAt, midnightOf, shortestSpan, todayPage } from "./today.js";

const event = (seq: number, at: string, kind: HubEvent["kind"] = "mode.switched", title = "Mode: Work, by voice"): HubEvent => ({ seq, at, kind, audience: "room", title, facts: {} });

test("London's midnight is found for a winter day, a summer day and both clock-change days", () => {
  assert.equal(new Date(midnightOf("2026-11-28")).toISOString(), "2026-11-28T00:00:00.000Z");
  assert.equal(new Date(midnightOf("2026-07-01")).toISOString(), "2026-06-30T23:00:00.000Z");
  assert.equal(new Date(midnightOf("2026-03-29")).toISOString(), "2026-03-29T00:00:00.000Z");
  assert.equal(new Date(midnightOf("2026-10-25")).toISOString(), "2026-10-24T23:00:00.000Z");
});

test("each event keeps its number, kind and the hub's own title, with its London time and the minutes since midnight", () => {
  const page = todayPage({ day: "2026-07-01", events: [event(1, "2026-06-30T23:05:00.000Z", "hub.started", "The hub started"), event(2, "2026-07-01T06:40:00.000Z", "morning.up", "Up for the morning, by voice")], more: 3 }, "home", new Date("2026-07-01T08:00:30.000Z"));
  assert.deepEqual(page, {
    kind: "today",
    day: "2026-07-01",
    now: "09:00",
    span: 540,
    hours: [{ text: "00:00", minute: 0 }, { text: "06:00", minute: 360 }, { text: "12:00", minute: 720 }, { text: "18:00", minute: 1080 }],
    events: [
      { seq: 1, kind: "hub.started", title: "The hub started", time: "00:05", minute: 5 },
      { seq: 2, kind: "morning.up", title: "Up for the morning, by voice", time: "07:40", minute: 460 },
    ],
    more: 3,
    reach: "home",
  });
});

test("on the day the clocks go back, the minutes keep counting through the repeated hour while the times read as the clock does", () => {
  const page = todayPage({ day: "2026-10-25", events: [event(1, "2026-10-25T00:30:00.000Z"), event(2, "2026-10-25T01:30:00.000Z")], more: 0 }, "room", new Date("2026-10-25T03:00:00.000Z"));
  assert.deepEqual(page.events.map((one) => [one.time, one.minute]), [["01:30", 90], ["01:30", 150]]);
  assert.deepEqual([page.now, page.span], ["03:00", 240]);
  assert.deepEqual(page.hours.map((hour) => [hour.text, hour.minute]), [["00:00", 0], ["06:00", 420], ["12:00", 780], ["18:00", 1140]], "the hours sit where the clock reads them, an hour later after the change");
});

test("on the day the clocks go forward, the hours after the change come an hour sooner, and a clock time that never happens has no moment", () => {
  const page = todayPage({ day: "2026-03-29", events: [], more: 0 }, "room", new Date("2026-03-29T20:00:00.000Z"));
  assert.deepEqual(page.hours.map((hour) => [hour.text, hour.minute]), [["00:00", 0], ["06:00", 300], ["12:00", 660], ["18:00", 1020]]);
  assert.equal(londonAt("2026-03-29", 90), null, "01:30 is skipped that night");
  assert.equal(new Date(londonAt("2026-10-25", 90) ?? 0).toISOString(), "2026-10-25T00:30:00.000Z", "of the two 01:30s, the first");
});

test("just after midnight the day still spans an hour, and an event a clock says is later than now still fits", () => {
  const early = todayPage({ day: "2026-11-28", events: [], more: 0 }, "room", new Date("2026-11-28T00:10:00.000Z"));
  assert.deepEqual([early.span, early.now, early.events], [shortestSpan, "00:10", []]);
  const ahead = todayPage({ day: "2026-11-28", events: [event(1, "2026-11-28T03:00:00.000Z")], more: 0 }, "room", new Date("2026-11-28T02:59:00.000Z"));
  assert.equal(ahead.span, 180);
});
