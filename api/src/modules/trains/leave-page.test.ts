import assert from "node:assert/strict";
import { test } from "node:test";
import { createLeaveNudge, type LeaveTrain } from "./leave.js";
import { minutesLate, wallLeave, withLeavePage } from "./leave-page.js";
import type { LeaveSettings } from "./leave-settings.js";
import type { Mode } from "../modes/modes.js";

const settings: LeaveSettings = { nudge: true, train: "07:14", walk: 12, spare: 4, link: null };
const on = (clock: string) => new Date(`2026-12-01T${clock}:00Z`);
const train = (due: string, more: Partial<LeaveTrain> = {}): LeaveTrain => ({ due, expected: "On time", platform: "2", cancelled: false, ...more });
const nudgeWith = (mode: Mode | null = null) => createLeaveNudge(settings, { days: ["tue"], send: async () => {}, mode: () => mode });

test("minutes late counts forward round midnight and never goes negative", () => {
  assert.equal(minutesLate("07:14", "07:20"), 6);
  assert.equal(minutesLate("07:14", "07:14"), 0);
  assert.equal(minutesLate("23:58", "00:03"), 5);
  assert.equal(minutesLate("07:14", "07:10"), 0);
  assert.equal(minutesLate("07:14", "soon"), 0);
});

test("the wall's leave page gets the nudge's own train, times and the walk, only while its countdown runs", () => {
  const nudge = nudgeWith();
  nudge.see([train("06:58"), train("07:14", { platform: "1" }), train("07:29")], on("06:40"));
  assert.deepEqual(wallLeave(nudge, settings, on("06:50")), { kind: "leave", usual: "07:14", train: "07:14", expected: "07:14", late: 0, platform: "1", leaveAt: "06:58", plannedLeaveAt: "06:58", lastCall: "07:02", due: "2026-12-01T06:58:00.000Z", walk: 12, spare: 4, usualCancelled: false, board: "live" });
  assert.equal(wallLeave(nudgeWith(), settings, on("05:30")), null, "more than an hour before: no countdown, no page");
});

test("a late train moves the leave time back and keeps the planned one beside it", () => {
  const nudge = nudgeWith();
  nudge.see([train("07:14", { expected: "07:20" })], on("06:50"));
  const leave = wallLeave(nudge, settings, on("06:52"));
  assert.deepEqual([leave?.late, leave?.leaveAt, leave?.plannedLeaveAt, leave?.expected], [6, "07:04", "06:58", "07:20"]);
});

test("a cancelled usual train hands the page the next one, saying so", () => {
  const nudge = nudgeWith();
  nudge.see([train("07:14", { cancelled: true }), train("07:29")], on("06:50"));
  const leave = wallLeave(nudge, settings, on("06:55"));
  assert.deepEqual([leave?.train, leave?.usualCancelled, leave?.leaveAt, leave?.plannedLeaveAt], ["07:29", true, "07:13", "06:58"]);
});

test("after the first nudge the page counts down to the last call", async () => {
  const nudge = nudgeWith();
  nudge.see([train("07:14")], on("06:50"));
  await nudge.tick(on("06:58"));
  const leave = wallLeave(nudge, settings, on("06:59"));
  assert.deepEqual([leave?.kind, leave?.due], ["last", "2026-12-01T07:02:00.000Z"]);
});

test("guest mode, away and a stopped nudge give no page", () => {
  for (const mode of ["guest", "away"] as const) {
    const nudge = nudgeWith(mode);
    nudge.see([train("07:14")], on("06:40"));
    assert.equal(wallLeave(nudge, settings, on("06:50")), null, mode);
  }
  const nudge = nudgeWith();
  nudge.see([train("07:14")], on("06:40"));
  nudge.stop("tap", on("06:45"));
  assert.equal(wallLeave(nudge, settings, on("06:50")), null);
});

test("withLeavePage adds leave only with a nudge and settings, and leaves the picture as it was otherwise", async () => {
  const picture = { at: "x", timers: [] };
  assert.deepEqual(await withLeavePage(Promise.resolve(picture), undefined, settings, () => on("06:50")), picture);
  const nudge = nudgeWith();
  nudge.see([train("07:14")], on("06:40"));
  assert.deepEqual(await withLeavePage(Promise.resolve(picture), nudge, undefined, () => on("06:50")), picture);
  assert.equal("leave" in (await withLeavePage(Promise.resolve(picture), nudge, settings, () => on("05:00"))), false);
  const made = await withLeavePage(Promise.resolve(picture), nudge, settings, () => on("06:50"));
  assert.equal("leave" in made && made.leave.train, "07:14");
});

test("a train picked for the day is the plan the page shows, not the usual one", async () => {
  const nudge = nudgeWith();
  assert.deepEqual(await nudge.choose("2026-12-01", "07:29", on("06:30")), { ok: true });
  nudge.see([train("07:14"), train("07:29", { expected: "07:33" })], on("06:50"));
  const leave = wallLeave(nudge, settings, on("06:55"));
  assert.deepEqual([leave?.usual, leave?.train, leave?.plannedLeaveAt, leave?.leaveAt], ["07:29", "07:29", "07:13", "07:17"]);
});
