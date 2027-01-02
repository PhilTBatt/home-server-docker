import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import type { Problem } from "./alerts.js";
import type { DoctorSources } from "./doctor.js";
import { answered, currentProblems, doctorWarm, hiddenExpiry, parseReconnects, system } from "./routes.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };

function buildApp(features = allOn, backupDir = join(tmpdir(), "no-such-backup-status-here")) {
  const app = Fastify();
  app.register(system, { prefix: "/system", features, backupDir });
  return app;
}

test("parseReconnects returns nothing for an empty log", () => {
  assert.deepEqual(parseReconnects(""), { total: 0, recent: [] });
});

test("parseReconnects splits each line into a time and a message", () => {
  const text = "2026-11-11T21:22:20+00:00 Hub 192.168.1.1 not answering, reconnecting wlp2s0\n";
  assert.deepEqual(parseReconnects(text), {
    total: 1,
    recent: [
      {
        time: "2026-11-11T21:22:20+00:00",
        message: "Hub 192.168.1.1 not answering, reconnecting wlp2s0",
      },
    ],
  });
});

test("parseReconnects puts the newest entry first", () => {
  const text = "2026-11-11T01:00:00+00:00 first\n2026-11-11T02:00:00+00:00 second\n";
  const result = parseReconnects(text);
  assert.equal(result.total, 2);
  assert.deepEqual(
    result.recent.map((r) => r.message),
    ["second", "first"],
  );
});

test("parseReconnects ignores blank lines", () => {
  const text = "\n2026-11-11T01:00:00+00:00 first\n\n\n2026-11-11T02:00:00+00:00 second\n\n";
  assert.equal(parseReconnects(text).total, 2);
});

test("parseReconnects counts every entry but returns only the newest 20", () => {
  const lines = Array.from({ length: 25 }, (_, i) => `2026-11-11T00:00:${String(i).padStart(2, "0")}+00:00 entry ${i + 1}`);
  const result = parseReconnects(lines.join("\n") + "\n");
  assert.equal(result.total, 25);
  assert.equal(result.recent.length, 20);
  assert.equal(result.recent[0]?.message, "entry 25");
  assert.equal(result.recent[19]?.message, "entry 6");
});

test("wifi-reconnects answers with an empty list when the log file doesn't exist", async () => {
  const response = await buildApp().inject({ method: "GET", url: "/system/wifi-reconnects" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { total: 0, recent: [] });
});

test("status returns five sensible numbers", async () => {
  const response = await buildApp().inject({ method: "GET", url: "/system/status" });
  assert.equal(response.statusCode, 200);
  const status = response.json();
  assert.deepEqual(Object.keys(status).sort(), [
    "diskAvailableGB",
    "diskTotalGB",
    "memoryAvailableMB",
    "memoryTotalMB",
    "uptimeSeconds",
  ]);
  for (const value of Object.values(status)) {
    assert.equal(typeof value, "number");
    assert.ok(Number.isInteger(value));
    assert.ok((value as number) >= 0);
  }
  assert.ok(status.memoryTotalMB > 0);
  assert.ok(status.memoryAvailableMB <= status.memoryTotalMB);
  assert.ok(status.diskTotalGB > 0);
  assert.ok(status.diskAvailableGB <= status.diskTotalGB);
});

test("alerts returns ok and a list of problems that agree with each other", async () => {
  const response = await buildApp().inject({ method: "GET", url: "/system/alerts" });
  assert.equal(response.statusCode, 200);
  const alerts = response.json();
  assert.deepEqual(Object.keys(alerts).sort(), ["ok", "problems"]);
  assert.equal(typeof alerts.ok, "boolean");
  assert.ok(Array.isArray(alerts.problems));
  assert.equal(alerts.ok, alerts.problems.length === 0);
  for (const problem of alerts.problems) {
    assert.ok(["disk-low", "memory-low", "wifi-reconnects", "backup-failed"].includes(problem.code));
    assert.equal(typeof problem.message, "string");
  }
});

test("alerts reports no Wi-Fi problem when the log file doesn't exist", async () => {
  const response = await buildApp().inject({ method: "GET", url: "/system/alerts" });
  const codes = response.json().problems.map((p: { code: string }) => p.code);
  assert.equal(codes.includes("wifi-reconnects"), false);
});

test("currentProblems returns a list of problems with known codes", async () => {
  const problems = await currentProblems(join(tmpdir(), "no-such-backup-status-here"));
  assert.ok(Array.isArray(problems));
  for (const problem of problems) {
    assert.ok(["disk-low", "memory-low", "wifi-reconnects", "backup-failed"].includes(problem.code));
  }
});

test("currentProblems agrees with the alerts route", async () => {
  const response = await buildApp().inject({ method: "GET", url: "/system/alerts" });
  const fromRoute = response.json().problems.map((p: { code: string }) => p.code);
  const direct = (await currentProblems(join(tmpdir(), "no-such-backup-status-here"))).map((p) => p.code);
  assert.deepEqual(direct, fromRoute);
});

test("features returns the switches it's given", async () => {
  const allOnResponse = await buildApp().inject({ method: "GET", url: "/system/features" });
  assert.equal(allOnResponse.statusCode, 200);
  assert.deepEqual(allOnResponse.json(), { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true });
  const mixed = { alerts: false, heartbeat: true, dailySummary: false, memoryInbox: false, memoryUpload: false, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: false, events: false, morning: false, switches: false };
  const mixedResponse = await buildApp(mixed).inject({ method: "GET", url: "/system/features" });
  assert.deepEqual(mixedResponse.json(), mixed);
});

test("features never includes any other settings", async () => {
  const response = await buildApp().inject({ method: "GET", url: "/system/features" });
  assert.deepEqual(Object.keys(response.json()), ["alerts", "heartbeat", "dailySummary", "memoryInbox", "memoryUpload", "deals", "findPhone", "trains", "trainAlerts", "expiryAlerts", "watchers", "catchUp", "modes", "reminders", "chores", "sessions", "spotify", "talk", "wall", "projector", "events", "morning", "switches"]);
});

test("backup says never run when there's no status yet", async () => {
  const response = await buildApp().inject({ method: "GET", url: "/system/backup" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { lastRun: null, lastSuccess: null });
});

test("with BACKUP_EXPECTED on, backup adds the days allowed and whether one is missing", async () => {
  const app = Fastify();
  app.register(system, { prefix: "/system", features: allOn, backupDir: join(tmpdir(), "no-such-backup-status-here"), backupStaleDays: 2, now: () => new Date("2026-11-30T12:00:00Z") });
  const response = await app.inject({ method: "GET", url: "/system/backup" });
  assert.deepEqual(response.json(), { lastRun: null, lastSuccess: null, expected: { staleDays: 2, missing: true } });
});

test("backup answers with the last run and the last success", async () => {
  const dir = await mkdtemp(join(tmpdir(), "backup-"));
  await writeFile(join(dir, "backup-last-run"), "2026-11-15T03:31:12Z ok\n");
  await writeFile(join(dir, "backup-last-success"), "2026-11-15T03:31:10Z\n");
  const response = await buildApp(allOn, dir).inject({ method: "GET", url: "/system/backup" });
  await rm(dir, { recursive: true, force: true });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), {
    lastRun: { time: "2026-11-15T03:31:12Z", problem: null },
    lastSuccess: "2026-11-15T03:31:10Z",
  });
});

test("alerts include a failed last backup", async () => {
  const dir = await mkdtemp(join(tmpdir(), "backup-"));
  await writeFile(join(dir, "backup-last-run"), "2026-11-16T03:30:05Z couldn't open the backup repository\n");
  const response = await buildApp(allOn, dir).inject({ method: "GET", url: "/system/alerts" });
  await rm(dir, { recursive: true, force: true });
  const problems = response.json().problems;
  assert.ok(problems.some((p: { code: string; message: string }) => p.code === "backup-failed" && p.message === "The last backup failed: couldn't open the backup repository."));
});

test("an unreadable backup status doesn't stop the alerts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "backup-"));
  await mkdir(join(dir, "backup-last-run"));
  const response = await buildApp(allOn, dir).inject({ method: "GET", url: "/system/alerts" });
  await rm(dir, { recursive: true, force: true });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().problems.some((p: { code: string }) => p.code === "backup-failed"), false);
});

const noBackups = join(tmpdir(), "no-such-backup-status-here");
const dealProblem: Problem = { code: "deals-source", message: "The deal watcher can't check its searches: eBay refused the keys." };
const listProblem: Problem = { code: "deals-list", message: "The deal watcher's search list has a problem: search 1 (ram): switch must be on or off." };

test("currentProblems adds the problems it's handed after the server's own, in the order given", async () => {
  const own = await currentProblems(noBackups);
  const all = await currentProblems(noBackups, [dealProblem, listProblem]);
  assert.deepEqual(all, [...own, dealProblem, listProblem]);
});

test("currentProblems with nothing extra is just the server's own", async () => {
  assert.deepEqual(await currentProblems(noBackups, []), await currentProblems(noBackups));
  assert.deepEqual(await currentProblems(noBackups, undefined), await currentProblems(noBackups));
});

test("currentProblems leaves the list it was handed unchanged", async () => {
  const extra = [dealProblem];
  await currentProblems(noBackups, extra);
  assert.deepEqual(extra, [dealProblem]);
});

test("the alerts route includes problems from elsewhere, and isn't ok while there are any", async () => {
  const app = Fastify();
  app.register(system, { prefix: "/system", features: allOn, backupDir: noBackups, moreProblems: () => [dealProblem] });
  const response = await app.inject({ method: "GET", url: "/system/alerts" });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().ok, false);
  assert.deepEqual(response.json().problems.at(-1), dealProblem);
});

test("the alerts route asks for those problems afresh each time", async () => {
  let current: Problem[] = [dealProblem];
  const app = Fastify();
  app.register(system, { prefix: "/system", features: allOn, backupDir: noBackups, moreProblems: () => current });
  const before = (await app.inject({ method: "GET", url: "/system/alerts" })).json().problems.length;
  current = [];
  const after = (await app.inject({ method: "GET", url: "/system/alerts" })).json().problems.length;
  assert.equal(before - after, 1);
});

test("only the alerts route asks for those problems", async () => {
  let asked = 0;
  const app = Fastify();
  app.register(system, {
    prefix: "/system",
    features: allOn,
    backupDir: noBackups,
    moreProblems: () => {
      asked += 1;
      return [];
    },
  });
  for (const url of ["/system/status", "/system/features", "/system/backup", "/system/wifi-reconnects"]) await app.inject({ method: "GET", url });
  assert.equal(asked, 0);
  await app.inject({ method: "GET", url: "/system/alerts" });
  assert.equal(asked, 1);
});
function doctorApp(features: Features, doctor?: DoctorSources, moreProblems?: () => Problem[]) {
  const app = Fastify();
  app.register(system, { prefix: "/system", features, backupDir: join(tmpdir(), "no-such-backup-status-here"), moreProblems, doctor, now: () => new Date("2026-11-26T12:00:00Z") });
  return app;
}

const fakeDoctor: DoctorSources = {
  downloads: async () => [],
  library: async () => ({ movies: 1, series: 2, episodes: 3 }),
  inbox: async () => 4,
  trains: async () => ({}),
  expiries: async () => [],
};

test("doctor answers with an overall state, a summary in plain words, the time and every check", async () => {
  const response = await doctorApp(allOn, fakeDoctor).inject({ method: "GET", url: "/system/doctor" });
  assert.equal(response.statusCode, 200);
  const report = response.json();
  assert.deepEqual(Object.keys(report), ["state", "summary", "checkedAt", "checks"]);
  assert.equal(report.checkedAt, "2026-11-26T12:00:00.000Z");
  assert.deepEqual(report.checks.map((check: { name: string }) => check.name), ["Disk", "Memory", "Wi-Fi", "Backups", "Heartbeat", "Phone alerts", "qBittorrent", "Jellyfin", "Brain inbox", "Deal watcher", "Train times", "Expiry list", "Watchers"]);
  for (const check of report.checks) {
    assert.deepEqual(Object.keys(check), ["name", "state", "detail", "next"]);
    assert.ok(["ok", "warn", "problem", "off"].includes(check.state));
    assert.equal(check.next === null, check.state === "ok" || check.state === "off" || check.name === "Disk", check.name);
  }
  assert.equal(report.checks.find((check: { name: string }) => check.name === "Brain inbox").detail, "4 notes waiting.");
  assert.equal(report.checks.find((check: { name: string }) => check.name === "Backups").state, "off");
});

test("with guests here the phone's doctor says something is due, never what it is", async () => {
  const doctor: DoctorSources = { ...fakeDoctor, expiries: async () => [{ name: "Spotify sign-in", date: "2026-11-29", note: "Renew it", daysLeft: 3, overdue: false }] };
  const expiryIn = async (guest: boolean) => {
    const app = Fastify();
    app.register(system, { prefix: "/system", features: allOn, backupDir: join(tmpdir(), "no-such-backup-status-here"), doctor, guest: () => guest });
    const report = (await app.inject({ method: "GET", url: "/system/doctor" })).json();
    return [report.checks.find((check: { name: string }) => check.name === "Expiry list").detail, JSON.stringify(report).includes("Spotify sign-in")];
  };
  assert.deepEqual(await expiryIn(false), ["Spotify sign-in expires in 3 days.", true]);
  assert.deepEqual(await expiryIn(true), ["Something on the expiring list expires in 3 days.", false]);
});

test("doctor uses the same problems as the alerts, including the deal watcher's and the expiry list's", async () => {
  const more = () => [{ code: "deals-source", message: "The deal watcher can't check its searches: eBay refused." }, { code: "expiry-state", message: "The expiry checker couldn't save." }] as Problem[];
  const report = (await doctorApp(allOn, fakeDoctor, more).inject({ method: "GET", url: "/system/doctor" })).json();
  const byName = Object.fromEntries(report.checks.map((check: { name: string; state: string; detail: string }) => [check.name, check]));
  assert.deepEqual([byName["Deal watcher"].state, byName["Deal watcher"].detail], ["problem", "The deal watcher can't check its searches: eBay refused."]);
  assert.deepEqual([byName["Expiry list"].state, byName["Expiry list"].detail], ["problem", "The expiry checker couldn't save."]);
  assert.equal(report.state, "problem");
});

test("doctor says it isn't set up when it's given nothing to look at", async () => {
  const response = await doctorApp(allOn).inject({ method: "GET", url: "/system/doctor" });
  assert.deepEqual([response.statusCode, response.json()], [404, { error: "The server doctor isn't set up" }]);
});

test("the Wi-Fi alert counts every drop of the day, past the newest 20", async () => {
  const line = (hoursAgo: number) => `${new Date(Date.now() - hoursAgo * 3_600_000).toISOString()} Hub not answering, reconnecting wlan0`;
  const log = [...Array.from({ length: 4 }, () => line(30)), ...Array.from({ length: 26 }, (_, i) => line(20 - i / 2))].join("\n") + "\n";
  const problem = (await currentProblems(noBackups, [], async () => log)).find((one) => one.code === "wifi-reconnects");
  assert.equal(problem?.message, "Wi-Fi reconnected 26 times in the last 24 hours.");
});

function warmDoctor(t: TestContext, guest: () => boolean = () => false, more: Partial<DoctorSources> = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.parse("2026-11-26T12:00:00Z") });
  const asked = { runs: 0 };
  const doctor: DoctorSources = {
    ...fakeDoctor,
    inbox: async () => (asked.runs += 1),
    expiries: async () => [{ name: "Spotify sign-in", date: "2026-11-29", note: "Renew it", daysLeft: 3, overdue: false }],
    ...more,
  };
  const app = Fastify();
  app.register(system, { prefix: "/system", features: allOn, backupDir: join(tmpdir(), "no-such-backup-status-here"), doctor, guest });
  t.after(() => app.close());
  const ask = async () => {
    const report = (await app.inject({ method: "GET", url: "/system/doctor" })).json();
    const detail = (name: string) => report.checks.find((check: { name: string }) => check.name === name).detail as string;
    return { inbox: detail("Brain inbox"), expiry: detail("Expiry list"), checkedAt: report.checkedAt as string };
  };
  const settled = async () => {
    for (let turn = 0; turn < 20; turn += 1) await new Promise((done) => setImmediate(done));
  };
  return { asked, ask, settled, pass: (ms: number) => t.mock.timers.tick(ms) };
}

test("two asks of the doctor within ten seconds get one report: the checks run once", async (t) => {
  const { asked, ask, pass } = warmDoctor(t);
  const first = await ask();
  pass(doctorWarm.goodMs - 1);
  const second = await ask();
  assert.deepEqual(second, first);
  assert.deepEqual([first.inbox, first.checkedAt, asked.runs], ["1 note waiting.", "2026-11-26T12:00:00.000Z", 1]);
});

test("the phone and the wall asking the doctor at the same moment share one run of the checks", async (t) => {
  const { asked, ask } = warmDoctor(t);
  const reports = await Promise.all([ask(), ask(), ask()]);
  assert.deepEqual(reports.map((report) => report.inbox), ["1 note waiting.", "1 note waiting.", "1 note waiting."]);
  assert.equal(asked.runs, 1);
});

test("a doctor's report ten seconds old is made again, with the time it was made", async (t) => {
  const { asked, ask, pass } = warmDoctor(t);
  await ask();
  pass(doctorWarm.goodMs);
  assert.deepEqual([await ask(), asked.runs], [{ inbox: "2 notes waiting.", expiry: "Spotify sign-in expires in 3 days.", checkedAt: "2026-11-26T12:00:10.000Z" }, 2]);
});

test("the doctor runs once more on its own just before a page's next ask a minute on, which gets a report four seconds old without waiting", async (t) => {
  const { asked, ask, settled, pass } = warmDoctor(t);
  await ask();
  pass(doctorWarm.everyMs - doctorWarm.leadMs - 1);
  await settled();
  assert.equal(asked.runs, 1, "not before its time");
  pass(1);
  await settled();
  assert.equal(asked.runs, 2, "run with nobody asking");
  pass(doctorWarm.leadMs);
  assert.deepEqual([await ask(), asked.runs], [{ inbox: "2 notes waiting.", expiry: "Spotify sign-in expires in 3 days.", checkedAt: "2026-11-26T12:00:56.000Z" }, 2]);
});

test("once nobody is asking, the doctor runs once more and then not again", async (t) => {
  const { asked, ask, settled, pass } = warmDoctor(t);
  await ask();
  pass(10 * 60_000);
  await settled();
  assert.equal(asked.runs, 2);
  pass(24 * 60 * 60_000);
  await settled();
  assert.equal(asked.runs, 2);
});

test("a guest's doctor is run afresh every time with the names hidden, and is never the report kept for Phil, who never gets the guest's", async (t) => {
  let guest = false;
  const { asked, ask } = warmDoctor(t, () => guest);
  assert.deepEqual(await ask(), { inbox: "1 note waiting.", expiry: "Spotify sign-in expires in 3 days.", checkedAt: "2026-11-26T12:00:00.000Z" });
  guest = true;
  assert.deepEqual(await ask(), { inbox: "2 notes waiting.", expiry: `${hiddenExpiry} expires in 3 days.`, checkedAt: "2026-11-26T12:00:00.000Z" });
  assert.deepEqual(await ask(), { inbox: "3 notes waiting.", expiry: `${hiddenExpiry} expires in 3 days.`, checkedAt: "2026-11-26T12:00:00.000Z" });
  guest = false;
  assert.deepEqual(await ask(), { inbox: "1 note waiting.", expiry: "Spotify sign-in expires in 3 days.", checkedAt: "2026-11-26T12:00:00.000Z" });
  assert.equal(asked.runs, 3);
});

test("a guest asking first leaves nothing kept: Phil's first ask runs the checks with the names in", async (t) => {
  let guest = true;
  const { asked, ask, settled, pass } = warmDoctor(t, () => guest);
  assert.equal((await ask()).expiry, `${hiddenExpiry} expires in 3 days.`);
  pass(10 * 60_000);
  await settled();
  assert.equal(asked.runs, 1, "a guest's ask never sets the doctor running on its own");
  guest = false;
  assert.deepEqual([(await ask()).expiry, asked.runs], ["Spotify sign-in expires in 3 days.", 2]);
  assert.deepEqual([(await ask()).expiry, asked.runs], ["Spotify sign-in expires in 3 days.", 2]);
});

test("when guests arrive the report kept for Phil is never handed to them, however new it is", async (t) => {
  let guest = false;
  const { asked, ask, pass } = warmDoctor(t, () => guest);
  await ask();
  pass(1);
  guest = true;
  const shown = await ask();
  assert.deepEqual([shown.expiry, shown.inbox, asked.runs], [`${hiddenExpiry} expires in 3 days.`, "2 notes waiting.", 2]);
});

const never = new AbortController().signal;

test("answered says the report is whole while every source that was asked has answered, and hands each answer on untouched", async () => {
  const at = new Date("2026-11-26T12:00:00Z");
  const seen: unknown[] = [];
  const expiring = [{ name: "Spotify sign-in", date: "2026-11-29", note: "Renew it", daysLeft: 3, overdue: false }];
  const { sources, whole } = answered({
    ...fakeDoctor,
    downloads: async (signal) => (seen.push(signal), ["one"]),
    expiries: async (now) => (seen.push(now), expiring),
    backupExpected: 3,
    waitMs: 50,
  });
  assert.equal(whole(), true, "with nothing asked yet there is nothing missing");
  assert.deepEqual(await sources.downloads(never), ["one"]);
  assert.deepEqual(await sources.library(never), { movies: 1, series: 2, episodes: 3 });
  assert.equal(await sources.inbox(), 4);
  assert.deepEqual(await sources.trains(), {});
  assert.equal(await sources.expiries?.(at), expiring);
  assert.deepEqual(seen, [never, at], "each source is asked with what it was handed");
  assert.equal(whole(), true);
  assert.deepEqual([sources.backupExpected, sources.waitMs], [3, 50], "what isn't a source to ask is passed along as it was");
});

test("answered stops calling the report whole once any one source throws, still throws that error on, and never goes back to whole", async () => {
  const refuse = async (): Promise<never> => {
    throw new Error("the board refused");
  };
  const broken: [string, Partial<DoctorSources>, (sources: DoctorSources) => Promise<unknown>][] = [
    ["downloads", { downloads: refuse }, (sources) => sources.downloads(never)],
    ["library", { library: refuse }, (sources) => sources.library(never)],
    ["inbox", { inbox: refuse }, (sources) => sources.inbox()],
    ["trains", { trains: refuse }, (sources) => sources.trains()],
    ["expiries", { expiries: refuse }, (sources) => sources.expiries?.(new Date()) ?? Promise.resolve()],
  ];
  for (const [name, over, ask] of broken) {
    const { sources, whole } = answered({ ...fakeDoctor, ...over });
    assert.equal(await sources.inbox().catch(() => "threw"), name === "inbox" ? "threw" : 4, name);
    assert.equal(whole(), name !== "inbox", name);
    await assert.rejects(ask(sources), /the board refused/, name);
    assert.equal(whole(), false, name);
    if (name !== "library") assert.deepEqual(await sources.library(never), { movies: 1, series: 2, episodes: 3 }, name);
    assert.equal(whole(), false, `${name}: a later good answer doesn't make up for it`);
  }
});

test("answered doesn't call the report whole while a source it asked has yet to answer", async () => {
  let answer: (value: number) => void = () => undefined;
  const { sources, whole } = answered({ ...fakeDoctor, inbox: () => new Promise<number>((done) => (answer = done)) });
  const waiting = sources.inbox();
  assert.equal(whole(), false);
  answer(7);
  assert.equal(await waiting, 7);
  assert.equal(whole(), true);
});

test("answered wraps the expiry list only when there is one, and each call keeps its own count", async () => {
  const { expiries: _none, ...bare } = fakeDoctor;
  const without = answered(bare);
  assert.equal("expiries" in without.sources, false);
  assert.equal(without.sources.expiries, undefined);
  assert.notEqual(answered(fakeDoctor).sources.expiries, undefined);
  const first = answered({ ...fakeDoctor, inbox: async () => Promise.reject(new Error("no inbox")) });
  await assert.rejects(first.sources.inbox(), /no inbox/);
  assert.deepEqual([first.whole(), without.whole(), answered(fakeDoctor).whole()], [false, true, true]);
});

function countedDoctor(t: TestContext, fails: () => boolean = () => false) {
  const asks = { downloads: 0, library: 0, inbox: 0, trains: 0, expiries: 0 };
  const kit = warmDoctor(t, () => false, {
    downloads: async () => ((asks.downloads += 1), []),
    library: async () => {
      asks.library += 1;
      if (fails()) throw new Error("Jellyfin isn't answering");
      return { movies: 1, series: 2, episodes: 3 };
    },
    inbox: async () => (asks.inbox += 1),
    trains: async () => ((asks.trains += 1), {}),
    expiries: async () => ((asks.expiries += 1), []),
  });
  return { ...kit, asks };
}

test("when every source answers the doctor, a second ask within ten seconds asks none of them again", async (t) => {
  const { asks, ask, pass } = countedDoctor(t);
  const first = await ask();
  assert.deepEqual(asks, { downloads: 1, library: 1, inbox: 1, trains: 1, expiries: 1 });
  pass(doctorWarm.goodMs - 1);
  assert.deepEqual(await ask(), first);
  assert.deepEqual(asks, { downloads: 1, library: 1, inbox: 1, trains: 1, expiries: 1 });
});

test("when one source throws, the doctor's report still goes out but isn't kept: a second ask within ten seconds asks every source again", async (t) => {
  let down = true;
  const { asks, ask, pass } = countedDoctor(t, () => down);
  const first = await ask();
  assert.equal(first.inbox, "1 note waiting.", "the sources that did answer are in the report");
  assert.deepEqual(asks, { downloads: 1, library: 1, inbox: 1, trains: 1, expiries: 1 });
  pass(1);
  assert.equal((await ask()).inbox, "2 notes waiting.");
  assert.deepEqual(asks, { downloads: 2, library: 2, inbox: 2, trains: 2, expiries: 2 });
  down = false;
  pass(1);
  assert.equal((await ask()).inbox, "3 notes waiting.");
  pass(doctorWarm.goodMs - 1);
  assert.equal((await ask()).inbox, "3 notes waiting.", "once every source answers again the report is kept as usual");
  assert.deepEqual(asks, { downloads: 3, library: 3, inbox: 3, trains: 3, expiries: 3 });
});

test("when lockdown comes on the doctor's kept report is forgotten: the next ask within ten seconds runs the checks again, without the trains", async (t) => {
  let locked = false;
  const trains = { asks: 0 };
  const { asked, ask, pass } = warmDoctor(t, () => false, { locked: () => locked, trains: async () => ((trains.asks += 1), {}) });
  assert.equal((await ask()).inbox, "1 note waiting.");
  pass(1);
  assert.equal((await ask()).inbox, "1 note waiting.");
  assert.deepEqual([asked.runs, trains.asks], [1, 1]);
  locked = true;
  pass(1);
  assert.equal((await ask()).inbox, "2 notes waiting.");
  assert.deepEqual([asked.runs, trains.asks], [2, 1], "run again, and this time the trains aren't asked");
  pass(doctorWarm.goodMs - 1);
  assert.equal((await ask()).inbox, "2 notes waiting.", "the report made under lockdown is kept while lockdown lasts");
  assert.equal(asked.runs, 2);
});

test("when lockdown lifts the report made under it is forgotten too: the next ask within ten seconds runs the checks again, trains and all", async (t) => {
  let locked = true;
  const trains = { asks: 0 };
  const { asked, ask, pass } = warmDoctor(t, () => false, { locked: () => locked, trains: async () => ((trains.asks += 1), {}) });
  assert.equal((await ask()).inbox, "1 note waiting.");
  pass(1);
  assert.equal((await ask()).inbox, "1 note waiting.");
  assert.deepEqual([asked.runs, trains.asks], [1, 0]);
  locked = false;
  pass(1);
  assert.equal((await ask()).inbox, "2 notes waiting.");
  assert.deepEqual([asked.runs, trains.asks], [2, 1]);
  pass(1);
  assert.equal((await ask()).inbox, "2 notes waiting.");
  assert.equal(asked.runs, 2);
});
