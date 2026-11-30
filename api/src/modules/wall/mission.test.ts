import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLabTry, parseNight } from "../mission/read.js";
import { labTryLine, nightLine } from "../mission/fixtures.test.js";
import { missionOf } from "../mission/summary.js";
import type { LabTry, Night } from "../mission/types.js";
import { missionPage, wallNeeds } from "./mission.js";

const at = Date.parse("2026-12-01T07:30:00Z");
const read = missionOf({ source: { state: "ok", why: null }, pulled: { at: "2026-12-01T07:20:00.000Z", ok: true, why: null, tries: 1, nights: 1 }, tries: [parseLabTry(labTryLine, "20261201T011500Z", at) as LabTry], nights: [parseNight(nightLine, "2026-12-01", at) as Night], skipped: 0 }, new Date(at));

test("mission control on the wall gets the night's counts, what needs him, the newest try's suites and the newest night's tasks, with no refs, costs or turns", () => {
  const page = missionPage(read, false);
  assert.deepEqual(page.latest, { id: "20261201T011500Z", startedAt: "2026-12-01T01:15:00.000Z", ok: false, base: "4295f2d", head: "aa11bb2", stoppedAt: null, patches: 2, applied: 2, suites: [{ name: "api", ok: true, pass: 3163, tests: 3170 }, { name: "hub", ok: false, pass: 608, tests: 610 }], pages: { ran: true, pages: 2, errors: 1 } });
  assert.deepEqual(page.night, { night: "2026-12-01", result: "ran", tasks: [{ task: "151", result: "patch" }, { task: "152", result: "timed-out" }], waiting: 1 });
  assert.deepEqual(page.needsYou[0], { kind: "invisible", words: "132.patch adds 2 lines with invisible characters." });
  assert.equal(page.needsYou.length, wallNeeds);
  assert.equal(page.moreNeeds, 0);
  assert.deepEqual(page.pulled, { at: "2026-12-01T07:20:00.000Z", ok: true });
  assert.ok(!/costUsd|turns|"ref"/.test(JSON.stringify(page)));
});

test("in guest mode mission control shows nothing of the lab, only that it's hidden", () => {
  const page = missionPage(read, true);
  assert.deepEqual([page.guest, page.latest, page.night, page.tries, page.needsYou, page.pulled, page.slept.tries, page.slept.needsYou], [true, null, null, [], [], null, 0, 0]);
  assert.ok(!/151|\.patch|20261201T/.test(JSON.stringify(page)));
});
