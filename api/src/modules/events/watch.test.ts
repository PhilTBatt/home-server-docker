import assert from "node:assert/strict";
import { test } from "node:test";
import type { BeszelContainer, BeszelRead } from "../beszel/types.js";
import type { KumaMonitor, KumaRead, MonitorState } from "../kuma/types.js";
import type { BackupState } from "../system/backup.js";
import { serverNodes } from "../wall/server-map.js";
import { checkFacts, type EventKind, type EventSink, type Facts } from "./feed.js";
import { backupChanged, containerChanges, monitorChanges, mostPerKind, notesArrived, startWatching, stillDown, unpostedNodes, upAtMostMs, watchEvery, type WatchLog } from "./watch.js";

const seenAt = "2026-11-30T07:00:00.000Z";
const box = (name: string, extra: Partial<BeszelContainer> = {}): BeszelContainer => ({ name, health: "none", status: "Up 3 hours", cpu: 3, memoryMB: 140, image: "example/image:1", seenAt, ...extra });
const always = serverNodes.filter((node) => node.container === "always").map((node) => node.id);
const sometimes = serverNodes.filter((node) => node.container === "sometimes").map((node) => node.id);
function beszelRead(containers: BeszelContainer[], state: "ok" | "failed" = "ok"): BeszelRead {
  return { source: { state, why: state === "ok" ? null : "Beszel can't reach its agent just now" }, host: null, containers: state === "ok" ? containers : [], dropped: 0, stale: 0 };
}
const posting = [...always, ...sometimes].filter((id) => !unpostedNodes.has(id));
const minuteApart = 60_000;
const allRunning = () => [...always, ...sometimes].map((id) => box(`docker-${id}-1`));
const monitor = (id: number, state: MonitorState): KumaMonitor => ({ id, name: `monitor ${id}`, group: "", type: "http", state, pingMs: null, uptime24: null, seenAt: null });
function kumaRead(states: MonitorState[], state: "ok" | "failed" = "ok"): KumaRead {
  return { source: { state, why: null }, title: null, monitors: states.map((one, index) => monitor(index + 1, one)), up: 0, down: 0, pending: 0, maintenance: 0, unknown: 0, incident: null, dropped: 0 };
}
const backup = (time: string | null, problem: string | null = null): BackupState => ({ lastRun: time === null ? null : { time, problem }, lastSuccess: null });

function catcher() {
  const posted: [EventKind, Facts | undefined, string | undefined][] = [];
  const feed: EventSink = { post: (kind, facts, at) => (posted.push([kind, facts, at?.toISOString()]), null) };
  return { posted, feed };
}

test("a backup posts when the last run's finish time changes, ok when it had no problem", () => {
  assert.equal(backupChanged(backup("2026-11-30T03:00:00Z"), backup("2026-11-30T03:00:00Z")), null);
  assert.equal(backupChanged(backup(null), backup(null)), null);
  assert.equal(backupChanged(backup("2026-11-30T03:00:00Z"), backup(null)), null);
  assert.deepEqual(backupChanged(backup("2026-11-29T03:00:00Z"), backup("2026-11-30T03:00:00Z")), { kind: "backup.ran", facts: { ok: true } });
  assert.deepEqual(backupChanged(backup(null), backup("2026-11-30T03:00:00Z", "restic failed")), { kind: "backup.ran", facts: { ok: false } });
  assert.deepEqual(backupChanged(backup("2026-11-29T03:00:00Z"), backup("2026-11-30T03:00:00Z", "no result recorded")), { kind: "backup.ran", facts: { ok: false } });
});

test("containers: started, stopped and unhealthy by the server map's node id, never Docker's name", () => {
  const before = beszelRead(allRunning().filter((one) => one.name !== "docker-jarvis-1"));
  const after = beszelRead([...allRunning().filter((one) => one.name !== "docker-sonarr-1" && one.name !== "docker-radarr-1"), box("docker-radarr-1", { health: "unhealthy" })]);
  assert.deepEqual(containerChanges(before, after, minuteApart), {
    posts: [
      { kind: "container.started", facts: { name: "jarvis" } },
      { kind: "container.stopped", facts: { name: "sonarr" } },
      { kind: "container.unhealthy", facts: { name: "radarr" } },
    ].sort((a, b) => serverNodes.findIndex((node) => node.id === a.facts.name) - serverNodes.findIndex((node) => node.id === b.facts.name)),
    dropped: 0,
  });
  for (const post of containerChanges(before, after, minuteApart).posts) assert.notEqual(checkFacts(post.kind, post.facts), null);
});

test("containers: a sometimes node stopping posts too, an unknown container doesn't, and nothing changes nothing", () => {
  const before = beszelRead([...allRunning(), box("unknown-thing")]);
  assert.deepEqual(containerChanges(before, before, minuteApart), { posts: [], dropped: 0 });
  const after = beszelRead(allRunning().filter((one) => one.name !== "docker-kokoro-1"));
  assert.deepEqual(containerChanges(before, after, minuteApart).posts, [{ kind: "container.stopped", facts: { name: "kokoro" } }]);
  const healthy = beszelRead(allRunning().map((one) => (one.name === "docker-api-1" ? { ...one, health: "unhealthy" as const } : one)));
  assert.deepEqual(containerChanges(healthy, healthy, minuteApart).posts, [], "still unhealthy isn't newly unhealthy");
  assert.deepEqual(containerChanges(healthy, before, minuteApart).posts, []);
  const twoOfOne = beszelRead([...allRunning(), box("docker-api-run-3f2a9c")]);
  assert.deepEqual(containerChanges(twoOfOne, beszelRead(allRunning()), minuteApart).posts, [], "a node still running in one container hasn't stopped");
});

test("containers: nothing when either read isn't ok, so Beszel coming back doesn't post a flood", () => {
  assert.deepEqual(containerChanges(beszelRead([], "failed"), beszelRead(allRunning()), minuteApart), { posts: [], dropped: 0 });
  assert.deepEqual(containerChanges(beszelRead(allRunning()), beszelRead([], "failed"), minuteApart), { posts: [], dropped: 0 });
});

test("containers: at most ten posts a kind per look, the rest dropped and counted", () => {
  const changes = containerChanges(beszelRead(allRunning()), beszelRead([]), minuteApart);
  assert.equal(changes.posts.length, mostPerKind);
  assert.ok(changes.posts.every((post) => post.kind === "container.stopped"));
  assert.equal(changes.dropped, posting.length - mostPerKind);
  assert.ok(posting.length > mostPerKind);
});

test("monitors: newly down and newly up again are counted; pending and maintenance don't count", () => {
  assert.deepEqual(monitorChanges(kumaRead(["up", "up", "down", "up"]), kumaRead(["down", "up", "up", "down"])), [
    { kind: "monitor.down", facts: { count: 2 } },
    { kind: "monitor.up", facts: { count: 1 } },
  ]);
  assert.deepEqual(monitorChanges(kumaRead(["up", "up"]), kumaRead(["pending", "maintenance"])), []);
  assert.deepEqual(monitorChanges(kumaRead(["maintenance", "pending"]), kumaRead(["up", "up"])), [], "never down, so not up again");
  assert.deepEqual(monitorChanges(kumaRead(["pending"]), kumaRead(["down"])), [{ kind: "monitor.down", facts: { count: 1 } }]);
  assert.deepEqual(monitorChanges(kumaRead(["down"]), kumaRead(["down"])), []);
  assert.deepEqual(monitorChanges(kumaRead(["up"]), kumaRead(["up", "down"])), [], "a new monitor is a baseline");
  assert.deepEqual(monitorChanges(kumaRead(["up"], "failed"), kumaRead(["down"])), []);
  assert.deepEqual(monitorChanges(kumaRead(["up"]), kumaRead(["down"], "failed")), []);
  const many = monitorChanges(kumaRead(Array<MonitorState>(1200).fill("up")), kumaRead(Array<MonitorState>(1200).fill("down")));
  assert.deepEqual(many, [{ kind: "monitor.down", facts: { count: 1000 } }]);
});

test("containers: one that restarted between looks, running both times but up for less than the time between, posts started", () => {
  const before = beszelRead(allRunning());
  const restartedAs = (status: string) => beszelRead(allRunning().map((one) => (one.name === "docker-sonarr-1" ? { ...one, status } : one)));
  const threeMinutes = 3 * 60_000;
  for (const status of ["Up 30 seconds", "Up Less than a second", "Up 2 minutes", "Up 1 second", "Up About a minute", "Up 2 minutes (healthy)"]) {
    assert.deepEqual(containerChanges(before, restartedAs(status), threeMinutes).posts, [{ kind: "container.started", facts: { name: "sonarr" } }], status);
  }
  for (const status of ["Up 3 minutes", "Up 4 minutes", "Up About an hour", "Up 2 hours", "Up 3 days", "Restarting (1) 5 seconds ago", "Up for a while", "", "Up 2 fortnights"]) {
    assert.deepEqual(containerChanges(before, restartedAs(status), threeMinutes).posts, [], status);
  }
  assert.deepEqual(containerChanges(before, restartedAs("Up 2 hours"), 3 * 3_600_000).posts, [{ kind: "container.started", facts: { name: "sonarr" } }]);
  assert.deepEqual(containerChanges(before, restartedAs("Up 30 seconds"), Number.NaN).posts, []);
});

test("reading Docker's up wording: the most it can mean, or nothing when it's wording the hub doesn't know", () => {
  assert.equal(upAtMostMs("Up Less than a second"), 1_000);
  assert.equal(upAtMostMs("Up 30 seconds"), 31_000);
  assert.equal(upAtMostMs("Up About a minute"), 120_000);
  assert.equal(upAtMostMs("Up 2 minutes"), 180_000);
  assert.equal(upAtMostMs("Up About an hour"), 7_200_000);
  assert.equal(upAtMostMs("Up 5 hours (unhealthy)"), 21_600_000);
  for (const status of ["Up 3 days", "Exited (0) 2 minutes ago", "Created", "up 2 minutes", "Up 99999 seconds", "Up -2 minutes"]) assert.equal(upAtMostMs(status), null, status);
});

test("containers: the mcp node never posts, since it runs only while a Claude Code session uses it, and a Kokoro to Piper swap posts a stop and a start", () => {
  assert.ok(sometimes.includes("mcp"));
  const withoutMcp = allRunning().filter((one) => one.name !== "docker-mcp-1");
  assert.deepEqual(containerChanges(beszelRead(withoutMcp), beszelRead(allRunning()), minuteApart).posts, []);
  assert.deepEqual(containerChanges(beszelRead(allRunning()), beszelRead(withoutMcp), minuteApart).posts, []);
  const restartedMcp = allRunning().map((one) => (one.name === "docker-mcp-1" ? { ...one, status: "Up 5 seconds" } : one));
  assert.deepEqual(containerChanges(beszelRead(allRunning()), beszelRead(restartedMcp), minuteApart).posts, []);
  const kokoro = allRunning().filter((one) => one.name !== "docker-piper-1");
  const piper = allRunning().filter((one) => one.name !== "docker-kokoro-1");
  assert.deepEqual(containerChanges(beszelRead(kokoro), beszelRead(piper), minuteApart).posts, [
    { kind: "container.stopped", facts: { name: "kokoro" } },
    { kind: "container.started", facts: { name: "piper" } },
  ]);
});

test("monitors: one that went down, then pending, then up counts as up again; down again while pending doesn't post twice", () => {
  const down = new Set([1]);
  assert.deepEqual(monitorChanges(kumaRead(["down"]), kumaRead(["pending"]), down), []);
  const stillThen = stillDown(down, kumaRead(["pending"]));
  assert.deepEqual([...stillThen], [1]);
  assert.deepEqual(monitorChanges(kumaRead(["pending"]), kumaRead(["up"]), stillThen), [{ kind: "monitor.up", facts: { count: 1 } }]);
  assert.deepEqual([...stillDown(stillThen, kumaRead(["up"]))], []);
  assert.deepEqual(monitorChanges(kumaRead(["pending"]), kumaRead(["down"]), stillThen), []);
  assert.deepEqual([...stillDown(new Set([1, 2]), kumaRead(["maintenance"]))], [1]);
});

test("notes: only an increase posts, as the count it went up by, capped at 1000", () => {
  assert.equal(notesArrived(3, 3), null);
  assert.equal(notesArrived(3, 1), null);
  assert.deepEqual(notesArrived(3, 4), { kind: "note.arrived", facts: { count: 1 } });
  assert.deepEqual(notesArrived(0, 5000), { kind: "note.arrived", facts: { count: 1000 } });
  assert.equal(notesArrived(Number.NaN, 4), null);
});

test("the intervals: backup 5 minutes, containers and monitors a minute, notes 2 minutes", () => {
  assert.deepEqual(watchEvery, { backup: 300_000, containers: 60_000, monitors: 60_000, notes: 120_000 });
});

function setUp(extra: { beszel?: boolean; kuma?: boolean; clock?: { at: number } } = {}) {
  const { posted, feed } = catcher();
  const logged: [string, Record<string, number | string>, string][] = [];
  const log: WatchLog = (level, fields, message) => logged.push([level, fields, message]);
  const reads = {
    backup: [backup("2026-11-29T03:00:00Z")] as (BackupState | Error)[],
    beszel: [beszelRead(allRunning())] as BeszelRead[],
    kuma: [kumaRead(["up", "up"])] as KumaRead[],
    notes: [2] as (number | Error)[],
  };
  const next = <T>(list: (T | Error)[]): Promise<T> => {
    const value = list.length > 1 ? list.shift() : list[0];
    return value instanceof Error ? Promise.reject(value) : Promise.resolve(value as T);
  };
  const watching = startWatching({
    feed,
    every: { backup: 3_600_000, containers: 3_600_000, monitors: 3_600_000, notes: 3_600_000 },
    readBackup: () => next(reads.backup),
    readBeszel: extra.beszel === false ? undefined : () => next(reads.beszel),
    readKuma: extra.kuma === false ? undefined : () => next(reads.kuma),
    countNotes: () => next(reads.notes),
    now: () => new Date(extra.clock?.at ?? Date.parse("2026-11-30T09:00:00.000Z")),
    log,
  });
  return { posted, logged, reads, watching };
}

async function lookAll(watching: ReturnType<typeof startWatching>) {
  for (const name of watching.names) await watching.look(name);
}

test("the first look is the baseline and never posts; changes after it post once each, at now", async () => {
  const { posted, reads, watching } = setUp();
  await lookAll(watching);
  assert.deepEqual(posted, []);
  reads.backup.push(backup("2026-11-30T03:00:00Z"));
  reads.beszel.push(beszelRead(allRunning().filter((one) => one.name !== "docker-sonarr-1")));
  reads.kuma.push(kumaRead(["down", "up"]));
  reads.notes.push(5);
  await lookAll(watching);
  await lookAll(watching);
  watching.stop();
  assert.deepEqual(posted.sort(), [
    ["backup.ran", { ok: true }, "2026-11-30T09:00:00.000Z"],
    ["container.stopped", { name: "sonarr" }, "2026-11-30T09:00:00.000Z"],
    ["monitor.down", { count: 1 }, "2026-11-30T09:00:00.000Z"],
    ["note.arrived", { count: 3 }, "2026-11-30T09:00:00.000Z"],
  ]);
});

test("after its source was unreadable a poller re-baselines instead of posting", async () => {
  const { posted, reads, watching } = setUp();
  await lookAll(watching);
  reads.beszel.push(beszelRead([], "failed"), beszelRead(allRunning().filter((one) => one.name !== "docker-sonarr-1")));
  reads.kuma.push(kumaRead([], "failed"), kumaRead(["down", "down"]));
  reads.notes.push(new Error("Couldn't read the brain inbox"), 9);
  reads.backup.push(new Error("EACCES /var/lib/home-hub/backup-last-run"), backup("2026-11-30T03:00:00Z"));
  await lookAll(watching);
  await lookAll(watching);
  await lookAll(watching);
  watching.stop();
  assert.deepEqual(posted, []);
});

test("errors are swallowed and logged with counts and fixed words only, once a streak", async () => {
  const { posted, logged, reads, watching } = setUp({ beszel: false, kuma: false });
  assert.deepEqual(watching.names, ["backup", "notes"]);
  await lookAll(watching);
  reads.notes.push(new Error("ENOENT /memory/inbox secret-looking"), new Error("again"), 4, 6);
  for (let i = 0; i < 5; i += 1) await watching.look("notes");
  watching.stop();
  assert.deepEqual(logged, [
    ["warn", { watch: "notes", failures: 1 }, "events watch couldn't read its source"],
    ["info", { watch: "notes", failures: 2 }, "events watch can read its source again"],
  ]);
  assert.deepEqual(posted.map((one) => one.slice(0, 2)), [["note.arrived", { count: 2 }]]);
  assert.ok(!JSON.stringify(logged).includes("inbox"));
});

test("dropped container posts are counted in the log", async () => {
  const { posted, logged, reads, watching } = setUp({ kuma: false });
  await lookAll(watching);
  reads.beszel.push(beszelRead([]));
  await watching.look("containers");
  await watching.look("containers");
  watching.stop();
  assert.equal(posted.length, mostPerKind);
  assert.deepEqual(logged, [["warn", { watch: "containers", dropped: posting.length - mostPerKind }, "events watch dropped posts past the most per look"]]);
});

test("the monitors poller remembers a monitor was down through pending until it's up, and forgets after its source was unreadable", async () => {
  const { posted, reads, watching } = setUp({ beszel: false });
  await watching.look("monitors");
  reads.kuma.push(kumaRead(["down", "up"]), kumaRead(["pending", "up"]), kumaRead(["up", "up"]), kumaRead(["down", "up"]), kumaRead([], "failed"), kumaRead(["pending", "up"]), kumaRead(["up", "up"]));
  for (let i = 0; i < 8; i += 1) await watching.look("monitors");
  watching.stop();
  assert.deepEqual(posted.map((one) => one.slice(0, 2)), [
    ["monitor.down", { count: 1 }],
    ["monitor.up", { count: 1 }],
    ["monitor.down", { count: 1 }],
  ]);
});

test("the containers poller passes the time since its last look, so a restart between looks posts started", async () => {
  const clock = { at: Date.parse("2026-11-30T09:00:00.000Z") };
  const { posted, reads, watching } = setUp({ kuma: false, clock });
  await watching.look("containers");
  const restarted = allRunning().map((one) => (one.name === "docker-sonarr-1" ? { ...one, status: "Up 2 minutes" } : one));
  reads.beszel.splice(0, reads.beszel.length, beszelRead(restarted));
  clock.at += 3 * 60_000;
  await watching.look("containers");
  clock.at += 60_000;
  await watching.look("containers");
  watching.stop();
  assert.deepEqual(posted, [["container.started", { name: "sonarr" }, "2026-11-30T09:03:00.000Z"]]);
});

test("without Beszel or Kuma readers those pollers don't run", async () => {
  const { watching } = setUp({ beszel: false, kuma: false });
  watching.stop();
  assert.deepEqual(watching.names, ["backup", "notes"]);
});

test("the timers run on their own, are unref'd, and stop() ends them", async (t) => {
  const { posted, feed } = catcher();
  let count = 0;
  let looks = 0;
  const made: ReturnType<typeof setInterval>[] = [];
  const realSetInterval = globalThis.setInterval;
  t.mock.method(globalThis, "setInterval", (...args: Parameters<typeof setInterval>) => {
    const timer = realSetInterval(...args);
    made.push(timer);
    return timer;
  });
  const watching = startWatching({
    feed,
    every: { backup: 5, notes: 5 },
    readBackup: () => Promise.resolve(backup(null)),
    countNotes: () => {
      looks += 1;
      count += 1;
      return Promise.resolve(count);
    },
  });
  t.mock.restoreAll();
  assert.equal(made.length, 2);
  assert.ok(made.every((timer) => !timer.hasRef()));
  for (let waited = 0; posted.length < 2 && waited < 2_000; waited += 10) await new Promise((resolve) => setTimeout(resolve, 10));
  watching.stop();
  const stoppedAt = looks;
  assert.ok(posted.length >= 2, String(posted.length));
  assert.ok(posted.every(([kind, facts]) => kind === "note.arrived" && facts?.count === 1));
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(looks, stoppedAt);
});

test("containers: Beszel going quiet, every row gone old, posts no stops, and coming back posts no starts", () => {
  const before = beszelRead(allRunning());
  const quiet: BeszelRead = { ...beszelRead([]), stale: allRunning().length };
  assert.deepEqual(containerChanges(before, quiet, minuteApart), { posts: [], dropped: 0 });
  assert.deepEqual(containerChanges(quiet, before, minuteApart), { posts: [], dropped: 0 });
});
