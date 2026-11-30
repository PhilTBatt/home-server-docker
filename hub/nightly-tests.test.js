// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isNightlyView, nightlyShows } from "./nightly-tests.js";

/** @type {import("./nightly-tests.js").NightlyView} */
const passed = { at: "04:00", day: "2026-11-30", fresh: true, state: "passed", endedAt: "2026-11-30T04:10:30Z", failed: [], timedOut: false, missed: null };

test("the nightly tests' view is checked before it's used, the API's real output among the good ones", () => {
  const fromApi = JSON.parse('{"at":"04:00","day":"2026-11-30","fresh":true,"state":"failed","endedAt":"2026-11-30T04:10:30Z","failed":["jarvis"],"timedOut":false,"missed":null}');
  for (const good of [passed, fromApi, { ...passed, day: null, state: "none", endedAt: null }, { ...passed, state: "missed", missed: "runner" }]) assert.equal(isNightlyView(good), true, JSON.stringify(good));
  for (const bad of [null, [], "passed", { ...passed, at: "4:00" }, { ...passed, day: "today" }, { ...passed, fresh: "yes" }, { ...passed, state: "odd" }, { ...passed, endedAt: "soon" }, { ...passed, failed: ["<b>"] }, { ...passed, failed: "jarvis" }, { ...passed, failed: ["api", "mcp", "jarvis", "ears", "api"] }, { ...passed, timedOut: 0 }, { ...passed, missed: "why" }]) assert.equal(isNightlyView(bad), false, JSON.stringify(bad));
});

test("it says every suite passed, or names the one that failed, or why they didn't run", () => {
  assert.deepEqual(nightlyShows(passed), { text: "The 04:00 tests: every suite passed.", tone: "good" });
  assert.deepEqual(nightlyShows({ ...passed, state: "failed", failed: ["jarvis"] }), { text: "The 04:00 tests: Jarvis failed.", tone: "warn" });
  assert.equal(nightlyShows({ ...passed, state: "failed", failed: ["api", "mcp", "ears"] }).text, "The 04:00 tests: The API, the hub's tools and ears failed.");
  assert.equal(nightlyShows({ ...passed, state: "failed", failed: ["ears"], timedOut: true }).text, "The 04:00 tests: Ears failed, out of time.");
  assert.equal(nightlyShows({ ...passed, state: "failed", timedOut: true }).text, "The 04:00 tests ran out of time.");
  assert.equal(nightlyShows({ ...passed, state: "failed" }).text, "The 04:00 tests didn't pass.");
  assert.deepEqual(nightlyShows({ ...passed, state: "missed", missed: "runner" }), { text: "The 04:00 tests didn't run: the chores runner didn't pick them up.", tone: "warn" });
  assert.equal(nightlyShows({ ...passed, state: "running" }).text, "The 04:00 tests are running.");
  assert.deepEqual(nightlyShows({ ...passed, fresh: false }), { text: "The 04:00 tests didn't run last night.", tone: "warn" });
  assert.deepEqual(nightlyShows({ ...passed, day: null, state: "none", endedAt: null, at: "02:30" }), { text: "The 02:30 tests haven't run yet.", tone: "plain" });
});
