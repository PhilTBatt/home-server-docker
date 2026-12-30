import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLabTry, parseNight } from "./read.js";
import { labTryLine, nightLine, refusedLine } from "./fixtures.test.js";
import { mostNeeds, missionOf, needsFor, sleptOf, sleptWindow } from "./summary.js";
import type { LabTry, MissionFiles, Night } from "./types.js";

const at = Date.parse("2026-12-01T07:30:00Z");
const latestTry = parseLabTry(labTryLine, "20261201T011500Z", at) as LabTry;
const latestNight = parseNight(nightLine, "2026-12-01", at) as Night;
const refused = parseNight(refusedLine, "2026-11-30", at) as Night;
const files: MissionFiles = { source: { state: "ok", why: null }, pulled: { at: "2026-12-01T07:20:00.000Z", ok: true, why: null, tries: 1, nights: 2 }, tries: [latestTry], nights: [latestNight, refused], skipped: 0 };

test("while you slept runs from 18:00 London the evening before, or from 18:00 today once it's past, in summer time too", () => {
  assert.deepEqual(sleptWindow(new Date("2026-12-01T07:30:00Z")), { from: "2026-11-30T18:00:00.000Z", to: "2026-12-01T07:30:00.000Z" });
  assert.deepEqual(sleptWindow(new Date("2026-12-01T19:00:00Z")), { from: "2026-12-01T18:00:00.000Z", to: "2026-12-01T19:00:00.000Z" });
  assert.deepEqual(sleptWindow(new Date("2026-07-01T06:00:00Z")), { from: "2026-06-30T17:00:00.000Z", to: "2026-07-01T06:00:00.000Z" });
});

test("what needs him comes from the newest lab try and the newest night, in the hub's own words with ids only", () => {
  assert.deepEqual(needsFor(files), [
    { kind: "invisible", ref: "132.patch", words: "132.patch adds 2 lines with invisible characters." },
    { kind: "suite-failed", ref: "hub", words: "The hub suite failed 2 of 610 tests in the lab." },
    { kind: "page-errors", ref: "20261201T011500Z", words: "The page rehearsals had 1 policy error." },
    { kind: "patch-to-review", ref: "151", words: "Patch 151 is ready to review: 1 commit, 12 files." },
    { kind: "task-failed", ref: "152", words: "Task 152 ran out of time." },
    { kind: "tasks-waiting", ref: "2026-12-01", words: "1 task still waiting in the overnight queue." },
  ]);
});

test("a patch that didn't apply, a failed pull, a refused night, loose files and a failed try with nothing more to say each get their line", () => {
  const stopped: LabTry = { ...latestTry, ok: false, stoppedAt: "132.patch", patches: [latestTry.patches[0] as LabTry["patches"][number], { name: "132.patch", applied: false, files: 0, invisible: 0 }], suites: [], hostTests: [], pages: { ran: false, why: "stopped", pages: 0, shots: 0, cspErrors: 0, scriptErrors: 0 } };
  const loose: Night = { ...latestNight, waiting: 0, tasks: [{ ...(latestNight.tasks[0] as Night["tasks"][number]), loose: 2, invisible: 1 }] };
  assert.deepEqual(needsFor({ ...files, pulled: { at: "2026-12-01T07:20:00.000Z", ok: false, why: "unreachable", tries: 0, nights: 0 }, tries: [stopped], nights: [loose] }), [
    { kind: "pull-failed", ref: "pull", words: "The last copy from the lab failed: the lab didn't answer." },
    { kind: "patch-not-applied", ref: "132.patch", words: "132.patch doesn't apply in the lab's try 20261201T011500Z." },
    { kind: "patch-to-review", ref: "151", words: "Patch 151 is ready to review: 1 commit, 12 files." },
    { kind: "loose-files", ref: "151", words: "Task 151 left 2 files uncommitted." },
    { kind: "invisible", ref: "151", words: "Task 151's patch adds 1 line with invisible characters." },
  ]);
  assert.deepEqual(needsFor({ ...files, tries: [{ ...stopped, stoppedAt: null, patches: [] }], nights: [refused] }), [
    { kind: "lab-try-failed", ref: "20261201T011500Z", words: "The lab's try 20261201T011500Z needs a look: see its report.md." },
    { kind: "night-refused", ref: "2026-11-30", words: "The overnight build on 2026-11-30 refused to start: the lab's marker wasn't there." },
  ]);
  assert.equal(needsFor({ ...files, nights: [], tries: [{ ...latestTry, patches: [], suites: [], pages: { ran: true, why: null, pages: 3, shots: 1, cspErrors: 2, scriptErrors: 1 } }] })[0]?.words, "The page rehearsals had 2 policy errors, 1 script error and 2 missing screenshots.");
  assert.deepEqual(needsFor({ ...files, tries: [{ ...latestTry, ok: true, patches: [], suites: [], pages: { ran: false, why: "no-chrome", pages: 0, shots: 0, cspErrors: 0, scriptErrors: 0 } }], nights: [] }), [], "a clean try needs nothing");
  const many: Night = { ...latestNight, waiting: 3, tasks: Array.from({ length: 8 }, (_, n) => ({ ...(latestNight.tasks[1] as Night["tasks"][number]), task: String(n), loose: 1 })) };
  assert.equal(needsFor({ ...files, nights: [many] }).length, mostNeeds, "at most twelve");
});

test("a host test that stopped before counting anything says it didn't finish, never that nought failed", () => {
  const hostTests = [{ name: "runner.test.sh", ok: false, passed: 40, failed: 3, seconds: 12 }, { name: "scout.test.sh", ok: false, passed: 0, failed: 0, seconds: 900 }, { name: "lab-try.test.sh", ok: true, passed: 40, failed: 0, seconds: 12 }];
  assert.deepEqual(needsFor({ ...files, tries: [{ ...latestTry, patches: [], suites: [], hostTests, pages: { ran: false, why: "no-chrome", pages: 0, shots: 0, cspErrors: 0, scriptErrors: 0 } }], nights: [] }), [
    { kind: "host-test-failed", ref: "runner.test.sh", words: "runner.test.sh failed 3 in the lab." },
    { kind: "host-test-failed", ref: "scout.test.sh", words: "scout.test.sh didn't finish in the lab." },
  ]);
});

test("the night's counts only take what started in the window, and with nothing from the lab they're all nought", () => {
  const window = sleptWindow(new Date(at));
  assert.deepEqual(sleptOf(files, window, 6), { ...window, tries: 1, patchesTested: 2, patchesApplied: 2, suites: 2, suitesPassed: 1, nights: 1, tasks: 2, patchesMade: 1, needsYou: 6 });
  const empty: MissionFiles = { source: { state: "empty", why: null }, pulled: null, tries: [], nights: [], skipped: 0 };
  const read = missionOf(empty, new Date(at));
  assert.deepEqual(read, { ...empty, needsYou: [], slept: { ...window, tries: 0, patchesTested: 0, patchesApplied: 0, suites: 0, suitesPassed: 0, nights: 0, tasks: 0, patchesMade: 0, needsYou: 0 }, at: "2026-12-01T07:30:00.000Z" });
  assert.deepEqual(Object.keys(missionOf(files, new Date(at))), ["source", "pulled", "tries", "nights", "skipped", "needsYou", "slept", "at"]);
});
