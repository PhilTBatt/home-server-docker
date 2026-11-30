import assert from "node:assert/strict";
import { test } from "node:test";
import type { DiagnosticId, DiagnosticResult } from "./checks.js";
import { createDiagnostics, mostNeeds, needsOf, overallOf, suitesOffer, summaryOf, type DiagnosticCheck, type DiagnosticStep } from "./run.js";

type Held = { id: DiagnosticId; resolve: (result: DiagnosticResult) => void; reject: (error: Error) => void };

function held(ids: DiagnosticId[]) {
  const asked: Held[] = [];
  const checks: DiagnosticCheck[] = ids.map((id) => ({ id, run: () => new Promise<DiagnosticResult>((resolve, reject) => asked.push({ id, resolve, reject })) }));
  return { asked, checks };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const ok: DiagnosticResult = { state: "ok", detail: "Fine", needs: [] };

test("checks run one at a time in the fixed order, each ticked off as its real answer arrives, with how long it took", async () => {
  let clock = 1_000;
  const { asked, checks } = held(["suites", "backup", "doctor"]);
  const facts: unknown[] = [];
  const diagnostics = createDiagnostics({ checks, offer: true, clock: () => clock, log: (one) => facts.push(one) });
  const first = diagnostics.since(0);
  assert.deepEqual(first.steps.map((step) => [step.id, step.state]), [["doctor", "running"], ["backup", "waiting"], ["suites", "waiting"]]);
  assert.equal(first.summary, "Asking the server doctor: 0 of 3 done");
  assert.deepEqual([first.running, first.done, first.total, first.state, first.offer, first.endedAt], [true, 0, 3, "running", null, null]);
  await tick();
  assert.deepEqual(asked.map((one) => one.id), ["doctor"], "only the first is asked");
  clock += 420;
  asked[0].resolve({ state: "problem", detail: "1 of 2 checks fine", needs: ["Jellyfin: Not answering"] });
  await tick();
  const second = diagnostics.since(0);
  assert.deepEqual(second.steps.map((step) => [step.id, step.state, step.ms]), [["doctor", "problem", 420], ["backup", "running", null], ["suites", "waiting", null]]);
  assert.equal(second.summary, "Reading the last backup: 1 of 3 done");
  assert.deepEqual(asked.map((one) => one.id), ["doctor", "backup"]);
  clock += 5;
  asked[1].resolve({ state: "warn", detail: "No backup has run yet", needs: ["The backups: none has run yet"] });
  await tick();
  clock += 30;
  asked[2].resolve(ok);
  await tick();
  const last = diagnostics.since(0);
  assert.deepEqual([last.running, last.done, last.state, last.endedAt], [false, 3, "problem", new Date(clock).toISOString()]);
  assert.deepEqual(last.needs, ["Jellyfin: Not answering", "The backups: none has run yet"]);
  assert.equal(last.needCount, 2);
  assert.equal(last.summary, "All done. 2 things need you.");
  assert.equal(last.offer, suitesOffer);
  assert.deepEqual(facts, [{ ms: 455, problem: 1, warn: 1, failed: 0, off: 0 }], "one log line, numbers only");
});

test("a check that throws or takes too long is marked failed and the rest still run", async () => {
  const diagnostics = createDiagnostics({ checks: [{ id: "doctor", run: async () => { throw new Error("secret words"); } }, { id: "backup", run: () => new Promise<DiagnosticResult>(() => undefined) }, { id: "security", run: async () => ok }], offer: false, waitMs: 20 });
  const view = await diagnostics.fresh();
  assert.deepEqual(view.steps.map((step) => [step.id, step.state, step.detail]), [["doctor", "failed", "Couldn't run it just now"], ["backup", "failed", "It didn't finish in time"], ["security", "ok", "Fine"]]);
  assert.deepEqual(view.needs, ["Server doctor couldn't be run", "Backups didn't finish in time"]);
  assert.ok(!JSON.stringify(view).includes("secret words"), "an error's own words are never shown");
  assert.equal(view.state, "problem");
  assert.equal(view.offer, null, "no offer without chores");
});

test("the page starts a new run when it was opened after the last one started, and never starts a second while one is running", async () => {
  let clock = 10_000;
  let runs = 0;
  const diagnostics = createDiagnostics({ checks: [{ id: "doctor", run: async () => { runs += 1; return ok; } }], offer: false, clock: () => clock });
  assert.equal(diagnostics.latest(), null);
  diagnostics.since(clock);
  diagnostics.since(clock + 50);
  await tick();
  assert.equal(runs, 1, "one at a time");
  clock += 1_000;
  assert.equal(diagnostics.since(9_000).startedAt, new Date(10_000).toISOString(), "opened before it started: the same run");
  diagnostics.since(clock);
  await tick();
  assert.equal(runs, 2, "opened again: a new run");
});

test("GET's run is reused for a minute after it ends, then run again", async () => {
  let clock = 0;
  let runs = 0;
  const diagnostics = createDiagnostics({ checks: [{ id: "doctor", run: async () => { runs += 1; return ok; } }], offer: false, clock: () => clock });
  await diagnostics.fresh();
  clock += 59_000;
  await diagnostics.fresh();
  assert.equal(runs, 1);
  clock += 2_000;
  const again = await diagnostics.fresh();
  assert.equal(runs, 2);
  assert.equal(again.summary, "All done: 1 of 1 checks passed. Nothing needs you.");
});

function step(id: DiagnosticId, state: DiagnosticStep["state"], needs: string[] = []): DiagnosticStep {
  return { id, name: id, doing: id, state, detail: "", needs, ms: null };
}

test("the overall state, the needs (problems first, at most twelve) and the summary's words", () => {
  assert.equal(overallOf([step("doctor", "ok"), step("backup", "off")]), "ok");
  assert.equal(overallOf([step("doctor", "warn"), step("backup", "failed")]), "problem");
  assert.equal(overallOf([step("doctor", "warn"), step("backup", "ok")]), "warn");
  assert.equal(overallOf([step("doctor", "ok"), step("backup", "waiting")]), "running");
  assert.deepEqual(needsOf([step("doctor", "warn", ["a"]), step("backup", "problem", ["b", "c"])]), ["b", "c", "a"]);
  assert.equal(needsOf([step("doctor", "warn", Array.from({ length: 20 }, (_, i) => String(i)))]).length, mostNeeds);
  assert.equal(summaryOf([step("doctor", "ok"), step("connections", "off")]), "All done: 1 of 2 checks passed, 1 check switched off. Nothing needs you.");
  assert.equal(summaryOf([step("doctor", "warn", ["a"])]), "All done. One thing needs you.");
  assert.equal(summaryOf([step("doctor", "failed"), step("backup", "failed")]), "All done. 2 checks couldn't run.");
});
