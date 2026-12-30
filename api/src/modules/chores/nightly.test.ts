import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { createChores, pauseChoresWith, type ChoreResult } from "./chores.js";
import { createNightly, createNightlyStore, failedSuites, nightlyNotification, readNightlyAt, readRun, suiteNames, waitingMostMs, type NightlyRun, type NightlyStore } from "./nightly.js";
import { nightlyOff, nightlyRoutes } from "./nightly-routes.js";
import type { Notification } from "../notify/notifier.js";

const passing = ["== api", "ℹ tests 1814", "ℹ pass 1814", "ℹ fail 0", "== mcp", "ℹ tests 186", "ℹ pass 186", "ℹ fail 0", "== jarvis", "# tests 1941", "# pass 1941", "# fail 0", "== ears", "ℹ tests 487", "ℹ pass 487", "ℹ fail 0"];
const jarvisFails = passing.map((line) => (line === "# pass 1941" ? "# pass 1939" : line === "# fail 0" ? "# fail 2" : line));
const at0400 = new Date("2026-11-30T04:00:10.000Z");
const later = (from: Date, ms: number) => new Date(from.getTime() + ms);

async function folder() {
  const dir = await mkdtemp(join(tmpdir(), "nightly75-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  return dir;
}

function memoryStore(start: NightlyRun | "missing" | null = "missing"): NightlyStore & { saved: NightlyRun[] } {
  const saved: NightlyRun[] = [];
  let now = start;
  return {
    saved,
    async load() {
      return now;
    },
    async save(run) {
      saved.push(run);
      now = run;
    },
  };
}

async function setUp(options: { store?: NightlyStore & { saved: NightlyRun[] }; sendFails?: () => boolean; at?: number } = {}) {
  const dir = await folder();
  const ids = ["0123456789abcdef", "fedcba9876543210", "00000000000000aa"];
  const chores = createChores({ dir, makeId: () => ids.shift() ?? "ffffffffffffffff" });
  const store = options.store ?? memoryStore();
  const sent: Notification[] = [];
  const logs: { message: string; fields: Record<string, unknown> }[] = [];
  const nightly = createNightly({
    settings: { on: true, at: options.at ?? 4 * 60 },
    chores,
    store,
    send: async (notification) => {
      if (options.sendFails?.() === true) throw new Error("ntfy is down");
      sent.push(notification);
    },
    log: { info: (fields, message) => logs.push({ message, fields }), warn: (fields, message) => logs.push({ message, fields }) },
  });
  await nightly.load(at0400);
  const finish = async (id: string, exit: number, output: string[], timedOut = false) => {
    await writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, job: "run-tests", state: "done", exit, timedOut, seconds: 600, startedAt: "2026-11-30T04:00:30Z", endedAt: "2026-11-30T04:10:30Z", limitSeconds: 2400 }));
    await writeFile(join(dir, "results", `${id}.out`), output.join("\n"));
  };
  const running = async (id: string) => writeFile(join(dir, "results", `${id}.json`), JSON.stringify({ id, job: "run-tests", state: "running", startedAt: "2026-11-30T04:00:30Z", limitSeconds: 2400 }));
  return { dir, nightly, store, sent, logs, finish, running };
}

test("NIGHTLY_TESTS_AT is a 24-hour time", () => {
  assert.deepEqual(["04:00", "00:00", "23:59", "4:00", "24:00", "04:60", "0400", " 04:00"].map(readNightlyAt), [240, 0, 1439, null, null, null, null, null]);
});

test("before the time nothing is asked; at 04:00 London it asks the run-tests chore once, and a passing run sends nothing", async () => {
  const { dir, nightly, store, sent, finish, running } = await setUp();
  await nightly.tick(new Date("2026-11-30T03:59:50.000Z"));
  assert.deepEqual(await readdir(join(dir, "requests")), []);
  assert.equal(nightly.view(new Date("2026-11-30T03:59:50.000Z")).state, "none");
  await nightly.tick(at0400);
  assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"]);
  assert.equal(await readFile(join(dir, "requests", "0123456789abcdef.job"), "utf8"), "run-tests\n");
  assert.deepEqual(nightly.view(at0400), { at: "04:00", day: "2026-11-30", fresh: true, state: "waiting", endedAt: null, failed: [], timedOut: false, missed: null });
  await nightly.tick(later(at0400, 30_000));
  assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"], "asked once, not again each tick");
  await running("0123456789abcdef");
  await nightly.tick(later(at0400, 60_000));
  assert.equal(nightly.view(at0400).state, "running");
  await finish("0123456789abcdef", 0, passing);
  await nightly.tick(later(at0400, 90_000));
  assert.deepEqual(nightly.view(later(at0400, 90_000)), { at: "04:00", day: "2026-11-30", fresh: true, state: "passed", endedAt: "2026-11-30T04:10:30Z", failed: [], timedOut: false, missed: null });
  assert.deepEqual(sent, []);
  assert.equal(store.saved.at(-1)?.told, true);
  const savedCount = store.saved.length;
  await nightly.tick(later(at0400, 30 * 60_000));
  assert.deepEqual([store.saved.length, store.saved.at(-1)?.id], [savedCount, "0123456789abcdef"], "nothing more that day");
});

test("in summer the time is still London's: 04:00 BST is 03:00 UTC", async () => {
  const { dir, nightly } = await setUp();
  await nightly.tick(new Date("2026-07-01T02:59:00.000Z"));
  assert.deepEqual(await readdir(join(dir, "requests")), []);
  await nightly.tick(new Date("2026-07-01T03:00:05.000Z"));
  assert.deepEqual(await readdir(join(dir, "requests")), ["0123456789abcdef.job"]);
});

test("a failing suite is named, and the phone gets one alert that isn't urgent, so bedtime and batching hold it", async () => {
  const { nightly, sent, finish } = await setUp();
  await nightly.tick(at0400);
  await finish("0123456789abcdef", 1, jarvisFails);
  await nightly.tick(later(at0400, 30_000));
  await nightly.tick(later(at0400, 60_000));
  assert.deepEqual(nightly.view(later(at0400, 60_000)).failed, ["jarvis"]);
  assert.deepEqual(sent, [{ title: "Home Hub: last night's tests failed", message: "Jarvis failed. The code page and get_nightly_tests have the counts.", tags: "test_tube" }]);
  assert.equal(sent[0].urgent, undefined);
  assert.equal(sent[0].unbatched, undefined);
  assert.equal(sent[0].priority, undefined);
});

test("an alert ntfy didn't take is tried again at the next tick, and only once it's sent is it marked told", async () => {
  let fails = true;
  const { nightly, sent, store, finish } = await setUp({ sendFails: () => fails });
  await nightly.tick(at0400);
  await finish("0123456789abcdef", 1, jarvisFails);
  await nightly.tick(later(at0400, 30_000));
  assert.equal(store.saved.at(-1)?.told, false);
  fails = false;
  await nightly.tick(later(at0400, 60_000));
  assert.equal(sent.length, 1);
  assert.equal(store.saved.at(-1)?.told, true);
  await nightly.tick(later(at0400, 90_000));
  assert.equal(sent.length, 1);
});

test("which suites failed: those with failures, or with a non-zero exit and no failures, those that gave no counts", () => {
  const result = (exit: number, output: string[], timedOut = false): ChoreResult => ({ id: "0123456789abcdef", state: "done", job: "run-tests", exit, timedOut, seconds: 1, startedAt: null, endedAt: null, limitSeconds: 2400, why: null, output });
  assert.deepEqual(failedSuites(result(1, jarvisFails)), ["jarvis"]);
  assert.deepEqual(failedSuites(result(0, passing)), []);
  assert.deepEqual(failedSuites(result(1, ["== api", "ℹ tests 3", "ℹ pass 3", "ℹ fail 0", "== mcp", "== jarvis", "# tests 2", "# pass 2", "# fail 0"])), ["mcp", "ears"], "npm ci failing gives a header and no counts; a suite never reached gives nothing");
  assert.deepEqual(failedSuites(result(1, passing)), []);
  assert.equal(suiteNames(["api", "mcp", "ears"]), "The API, The hub's tools and Ears");
  assert.equal(suiteNames(["jarvis"]), "Jarvis");
});

test("the phone's words say which failed, ran out of time or why the tests didn't run, in fixed words only", () => {
  const run = (over: Partial<NightlyRun>): NightlyRun => ({ day: "2026-11-30", id: "0123456789abcdef", state: "failed", askedAt: at0400.toISOString(), endedAt: null, failed: [], timedOut: false, missed: null, told: false, ...over });
  assert.equal(nightlyNotification(run({ failed: ["api", "jarvis"] }))?.message, "The API and Jarvis failed. The code page and get_nightly_tests have the counts.");
  assert.equal(nightlyNotification(run({ failed: ["ears"], timedOut: true }))?.message, "Ears failed, out of time. The code page and get_nightly_tests have the counts.");
  assert.equal(nightlyNotification(run({ timedOut: true }))?.message, "The tests ran out of time. The code page and get_nightly_tests have the counts.");
  assert.equal(nightlyNotification(run({ state: "passed" })), null);
  assert.equal(nightlyNotification(run({ state: "running" })), null);
  assert.deepEqual(nightlyNotification(run({ state: "missed", missed: "runner" })), { title: "Home Hub: last night's tests didn't run", message: "The tests didn't run: the chores runner didn't pick them up (is home-hub-runner@<user>.path enabled?).", tags: "test_tube" });
});

test("a request the runner never picks up is missed, says the runner, and is sent to the phone", async () => {
  const { nightly, sent } = await setUp();
  await nightly.tick(at0400);
  await nightly.tick(later(at0400, waitingMostMs - 1000));
  assert.equal(nightly.view(at0400).state, "waiting");
  await nightly.tick(later(at0400, waitingMostMs + 1000));
  assert.deepEqual([nightly.view(at0400).state, nightly.view(at0400).missed], ["missed", "runner"]);
  assert.equal(sent.length, 1);
  assert.match(sent[0].message, /runner didn't pick them up/);
});

test("while another chore holds the runner it waits and tries again; after an hour that night is missed as busy", async () => {
  const { dir, nightly, sent } = await setUp();
  await writeFile(join(dir, "requests", "aaaaaaaaaaaaaaaa.job"), "rebuild-api\n");
  await utimes(join(dir, "requests", "aaaaaaaaaaaaaaaa.job"), at0400, at0400);
  await nightly.tick(at0400);
  assert.equal(nightly.view(at0400).state, "none");
  await nightly.tick(new Date("2026-11-30T05:00:10.000Z"));
  assert.deepEqual([nightly.view(at0400).state, nightly.view(at0400).missed], ["missed", "busy"]);
  assert.match(sent[0]?.message ?? "", /another chore was running/);
});

test("once the other chore is done within the hour, the tests are asked for", async () => {
  const { dir, nightly, sent } = await setUp();
  await writeFile(join(dir, "requests", "aaaaaaaaaaaaaaaa.job"), "rebuild-api\n");
  await utimes(join(dir, "requests", "aaaaaaaaaaaaaaaa.job"), at0400, at0400);
  await nightly.tick(at0400);
  await unlink(join(dir, "requests", "aaaaaaaaaaaaaaaa.job"));
  await nightly.tick(new Date("2026-11-30T04:20:00.000Z"));
  assert.deepEqual([nightly.view(at0400).state, await readdir(join(dir, "requests")), sent], ["waiting", ["0123456789abcdef.job"], []]);
});

test("a night the hub was locked down is missed as that, never as another chore running, and still says so after a restart", async () => {
  let down = true;
  const { nightly, sent, logs, store } = await setUp({ sendFails: () => down });
  pauseChoresWith(() => true);
  try {
    await nightly.tick(at0400);
    await nightly.tick(new Date("2026-11-30T05:00:10.000Z"));
  } finally {
    pauseChoresWith(undefined);
  }
  assert.deepEqual([nightly.view(at0400).state, nightly.view(at0400).missed, sent], ["missed", null, []]);
  assert.ok(logs.some((line) => line.message === "the nightly tests wait: the hub is locked down"));
  assert.ok(!logs.some((line) => line.message.includes("another chore")));
  const kept = readRun(JSON.stringify(store.saved.at(-1)));
  const again = await setUp({ store: memoryStore(kept) });
  await again.nightly.tick(new Date("2026-11-30T09:00:00.000Z"));
  assert.deepEqual(again.sent, [{ title: "Home Hub: last night's tests didn't run", message: "The tests didn't run: the hub was locked down.", tags: "test_tube" }]);
  down = false;
  await nightly.tick(new Date("2026-11-30T09:00:00.000Z"));
  assert.deepEqual(sent, again.sent);
});

test("a start time late in the evening keeps its whole hour past midnight, as the same night, and is missed if the runner's still busy then", async () => {
  const late = new Date("2026-11-30T23:30:10.000Z");
  const busy = async (dir: string) => {
    await writeFile(join(dir, "requests", "aaaaaaaaaaaaaaaa.job"), "rebuild-api\n");
    await utimes(join(dir, "requests", "aaaaaaaaaaaaaaaa.job"), late, late);
  };
  const missed = await setUp({ at: 23 * 60 + 30 });
  await busy(missed.dir);
  await missed.nightly.tick(late);
  await writeFile(join(missed.dir, "results", "bbbbbbbbbbbbbbbb.json"), JSON.stringify({ id: "bbbbbbbbbbbbbbbb", job: "rebuild-api", state: "running", startedAt: "2026-11-30T23:30:00Z", limitSeconds: 7200 }));
  await missed.nightly.tick(new Date("2026-12-01T00:20:00.000Z"));
  assert.deepEqual([missed.nightly.view(late).state, missed.sent], ["none", []]);
  const over = new Date("2026-12-01T00:30:10.000Z");
  await missed.nightly.tick(over);
  assert.deepEqual([missed.nightly.view(over).day, missed.nightly.view(over).fresh, missed.nightly.view(over).missed, missed.sent.length], ["2026-11-30", true, "busy", 1]);
  await missed.nightly.tick(new Date("2026-12-01T04:00:00.000Z"));
  assert.equal(missed.sent.length, 1);
  const asked = await setUp({ at: 23 * 60 + 30 });
  await busy(asked.dir);
  await asked.nightly.tick(late);
  await unlink(join(asked.dir, "requests", "aaaaaaaaaaaaaaaa.job"));
  await asked.nightly.tick(new Date("2026-12-01T00:10:00.000Z"));
  assert.deepEqual([asked.nightly.view(over).day, await readdir(join(asked.dir, "requests"))], ["2026-11-30", ["0123456789abcdef.job"]]);
});

test("a run that goes past its limit is missed as stopped, and a result that disappears is missed as lost", async () => {
  const one = await setUp();
  await one.nightly.tick(at0400);
  await one.running("0123456789abcdef");
  await one.nightly.tick(new Date("2026-11-30T04:30:00.000Z"));
  assert.equal(one.nightly.view(at0400).state, "running");
  await one.nightly.tick(new Date("2026-11-30T04:43:00.000Z"));
  assert.deepEqual([one.nightly.view(at0400).state, one.nightly.view(at0400).missed], ["missed", "stopped"]);
  const two = await setUp({ store: memoryStore({ day: "2026-11-30", id: "fedcba9876543210", state: "running", askedAt: at0400.toISOString(), endedAt: null, failed: [], timedOut: false, missed: null, told: false }) });
  await two.nightly.tick(later(at0400, 60_000));
  assert.deepEqual([two.nightly.view(at0400).state, two.nightly.view(at0400).missed], ["missed", "lost"]);
});

test("a restart keeps the night's run: it follows the saved id and never asks twice", async () => {
  const store = memoryStore({ day: "2026-11-30", id: "0123456789abcdef", state: "waiting", askedAt: at0400.toISOString(), endedAt: null, failed: [], timedOut: false, missed: null, told: false });
  const { dir, nightly, finish } = await setUp({ store });
  await finish("0123456789abcdef", 0, passing);
  await nightly.tick(later(at0400, 30_000));
  assert.deepEqual(await readdir(join(dir, "requests")), []);
  assert.equal(nightly.view(at0400).state, "passed");
});

test("fresh says whether the run is the last 04:00's: before 04:00 it's yesterday's, after it today's", async () => {
  const store = memoryStore({ day: "2026-11-29", id: "0123456789abcdef", state: "passed", askedAt: "2026-11-29T04:00:00.000Z", endedAt: "2026-11-29T04:10:00.000Z", failed: [], timedOut: false, missed: null, told: true });
  const { nightly } = await setUp({ store });
  assert.equal(nightly.view(new Date("2026-11-30T03:00:00.000Z")).fresh, true);
  assert.equal(nightly.view(new Date("2026-11-30T07:00:00.000Z")).fresh, false);
  assert.equal(nightly.view(new Date("2026-12-01T03:00:00.000Z")).fresh, false);
});

test("the saved run is read strictly, written through a copy, readable only by the API, and an unreadable one starts fresh", async () => {
  const dir = await folder();
  const path = join(dir, "nightly-tests.json");
  const store = createNightlyStore(path);
  assert.equal(await store.load(), "missing");
  const run: NightlyRun = { day: "2026-11-30", id: "0123456789abcdef", state: "failed", askedAt: at0400.toISOString(), endedAt: "2026-11-30T04:10:30Z", failed: ["jarvis"], timedOut: false, missed: null, told: true };
  await store.save(run);
  assert.deepEqual(await store.load(), run);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  for (const bad of [{ ...run, failed: ["rm -rf"] }, { ...run, id: "../x" }, { ...run, state: "odd" }, { ...run, missed: "why" }, { ...run, day: "today" }, { ...run, told: "yes" }]) assert.equal(readRun(JSON.stringify(bad)), null);
  assert.equal(readRun("{"), null);
  await writeFile(path, "not json");
  assert.equal(await store.load(), null);
});

test("logs hold ids, states and counts only", async () => {
  const { nightly, logs, finish } = await setUp();
  await nightly.tick(at0400);
  await finish("0123456789abcdef", 1, jarvisFails);
  await nightly.tick(later(at0400, 30_000));
  const text = JSON.stringify(logs);
  assert.ok(!/Jarvis|The API|failed\./.test(text), text);
  assert.deepEqual(logs.map((line) => line.message), ["the nightly tests at start", "the nightly tests were asked for", "the nightly tests ended", "the nightly tests' phone alert was sent"]);
});

test("GET /chores/nightly answers the view, never cached, and is a 404 saying how to switch it on without it", async () => {
  const view = { at: "04:00", day: "2026-11-30", fresh: true, state: "passed" as const, endedAt: "2026-11-30T04:10:30Z", failed: [], timedOut: false, missed: null };
  const app = Fastify();
  await app.register(nightlyRoutes, { prefix: "/chores", nightly: { load: async () => {}, tick: async () => {}, view: () => view } });
  const reply = await app.inject({ method: "GET", url: "/chores/nightly" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, view, "no-store"]);
  const off = Fastify();
  await off.register(nightlyRoutes, { prefix: "/chores" });
  const none = await off.inject({ method: "GET", url: "/chores/nightly" });
  assert.deepEqual([none.statusCode, none.json()], [404, nightlyOff]);
});

test("just after midnight last night's tests are still the fresh ones, the night after the clocks change too", async () => {
  const run = (day: string): NightlyRun => ({ day, id: "0123456789abcdef", state: "passed", askedAt: null, endedAt: null, failed: [], timedOut: false, missed: null, sent: true }) as unknown as NightlyRun;
  for (const [day, now] of [["2027-03-28", "2027-03-28T23:30:00.000Z"], ["2026-10-25", "2026-10-26T00:30:00.000Z"], ["2026-11-29", "2026-11-30T00:30:00.000Z"]]) {
    const { nightly } = await setUp({ store: memoryStore(run(day)) });
    assert.deepEqual([nightly.view(new Date(now)).day, nightly.view(new Date(now)).fresh], [day, true], now);
  }
});
