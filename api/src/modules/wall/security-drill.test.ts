import assert from "node:assert/strict";
import { test } from "node:test";
import { drillWhys } from "../drill/read.js";
import type { DrillRead } from "../drill/types.js";
import { securityPage, type SecurityInput } from "./security.js";
import { drillRow, withDrill } from "./security-drill.js";

const now = new Date("2026-12-01T09:00:00.000Z");
const input: SecurityInput = { guard: true, wallOn: true, tally: { token: 0, login: 0, pairing: 0, since: null }, backup: { lastRun: { time: "2026-12-01T03:30:05Z", problem: null }, lastSuccess: "2026-12-01T03:30:05Z" }, bootAt: new Date("2026-11-20T10:00:00.000Z"), apiAt: new Date("2026-11-30T10:00:00.000Z"), now };
const ok = (fields: Partial<DrillRead>): DrillRead => ({ source: { state: "ok", why: null }, checkedAt: "2026-12-01T05:00:12.000Z", result: "pass", bytes: 4096, step: null, stale: false, ...fields });
const failedRead = (why: string): DrillRead => ({ source: { state: "failed", why }, checkedAt: null, result: null, bytes: null, step: null, stale: false });

test("a pass, a fail and an old result read in a few words, with the London day and never a name or a byte count", () => {
  assert.deepEqual(drillRow(ok({})), { k: "Restore drill", v: "Passed \u00b7 Tue 1 Dec", tone: "good" });
  assert.deepEqual(drillRow(ok({ result: "fail", step: "compare", bytes: 12 })), { k: "Restore drill", v: "Failed \u00b7 Tue 1 Dec", tone: "warn" });
  assert.deepEqual(drillRow(ok({ checkedAt: "2026-10-01T04:00:09.000Z", stale: true })), { k: "Restore drill", v: "Thu 1 Oct \u00b7 over a month ago", tone: "warn" });
  assert.deepEqual(drillRow(ok({ checkedAt: "2026-11-30T23:30:00.000Z" })).v, "Passed \u00b7 Mon 30 Nov");
});

test("not run yet and an unreadable result are plain, not alarms", () => {
  assert.deepEqual(drillRow(failedRead(drillWhys.notYet)), { k: "Restore drill", v: "Not run yet", tone: "plain" });
  assert.deepEqual(drillRow(failedRead(drillWhys.odd)), { k: "Restore drill", v: "Couldn't read it", tone: "plain" });
  assert.deepEqual(drillRow(null), { k: "Restore drill", v: "Couldn't read it", tone: "plain" });
});

test("every row fits the wall's 40-character limit", () => {
  for (const read of [ok({}), ok({ result: "fail", step: "pick" }), ok({ checkedAt: "2026-09-30T04:00:09.000Z", stale: true }), failedRead(drillWhys.notYet), null]) assert.ok(drillRow(read).v.length <= 40);
});

test("the drill joins the backups card after the last backup, and a warning counts like any other", () => {
  const page = securityPage(input);
  const good = withDrill(page, ok({}));
  const running = good.cards.find((card) => card.id === "running");
  assert.deepEqual(running?.rows.map((row) => row.k), ["Last backup", "Restore drill", "Server running since", "The hub running since"]);
  assert.deepEqual([good.look, running?.look, good.cards.length], [page.look, false, page.cards.length]);
  const bad = withDrill(page, ok({ result: "fail", step: "restore" }));
  assert.deepEqual([bad.look, bad.cards.find((card) => card.id === "running")?.look], [page.look + 1, true]);
  assert.deepEqual(bad.cards.filter((card) => card.id !== "running"), page.cards.filter((card) => card.id !== "running"));
});

test("without the drill the page is exactly as before", () => {
  assert.deepEqual(securityPage(input), securityPage(input));
  assert.equal(JSON.stringify(securityPage(input)).includes("Restore drill"), false);
});
