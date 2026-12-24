import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createEventFeed, createEventStore, type EventKind, type Facts } from "../events/feed.js";
import { createLastNight, nightItemsShown, type LastNightSources } from "./last-night.js";
import type { ChoreResult } from "../chores/chores.js";
import type { NightlyView } from "../chores/nightly.js";

type Happened = [string, EventKind, Facts?];
const iso = (text: string) => new Date(`2026-12-${text}:00.000Z`);
const bed: Happened = ["21T23:10", "mode.switched", { to: "bedtime", from: "normal", by: "voice" }];
const up: Happened = ["22T07:01", "morning.up", { by: "voice" }];

async function night(happened: Happened[], more: Partial<LastNightSources> = {}, now = "22T07:05", reach: "room" | "home" | "owner" = "home") {
  const state = { at: iso("21T12:00") };
  const folder = join(await mkdtemp(join(tmpdir(), "night-")), "events");
  const feed = createEventFeed({ store: createEventStore(folder, { keepYesterday: true }), now: () => state.at });
  await feed.load();
  for (const [when, kind, facts] of happened) {
    state.at = iso(when);
    assert.ok(feed.post(kind, facts ?? {}, state.at), kind);
  }
  state.at = iso(now);
  return createLastNight({ events: feed, watchingApps: true, ...more })(state.at, reach);
}

const nightly = (state: NightlyView["state"], more: Partial<NightlyView> = {}): NightlyView => ({ at: iso("22T07:05").toISOString(), day: "2026-12-22", fresh: true, state, endedAt: iso("22T04:06").toISOString(), failed: [], timedOut: false, missed: null, ...more });
const chore = (started: string, ended: string, exit = 0): ChoreResult => ({ id: "x", state: "done", job: null, exit, timedOut: false, seconds: 1, startedAt: iso(started).toISOString(), endedAt: iso(ended).toISOString(), limitSeconds: null, why: null, output: [] });

test("a stop and the start after it are one line with both times, and one with no start is still down and comes first", async () => {
  const read = await night([bed, ["22T02:10", "container.stopped", { name: "jellyfin" }], ["22T02:14", "container.started", { name: "jellyfin" }], ["22T03:00", "container.stopped", { name: "qbittorrent" }], up]);
  assert.deepEqual(read.items.map((item) => [item.tone, item.what]), [["bad", "qBittorrent stopped at 03:00 and isn\u2019t back"], ["watch", "Jellyfin was down 02:10 to 02:14"]]);
  assert.deepEqual([read.big, read.needs, read.sub], ["1 thing to look at", 1, "qBittorrent stopped at 03:00 and isn\u2019t back. Jellyfin was down 02:10 to 02:14."]);
});

test("the night starts at bedtime, or nine, and ends when he's up, so the evening and the day are left out", async () => {
  const evening: Happened = ["21T22:00", "container.stopped", { name: "sonarr" }];
  const later: Happened = ["22T08:00", "container.stopped", { name: "radarr" }];
  const asleep = await night([evening, bed, up, later], {}, "22T15:00");
  assert.deepEqual([asleep.items, asleep.from, asleep.until], [[], "23:10", "07:01"]);
  const noBed = await night([evening, later], {}, "22T08:30");
  assert.deepEqual([noBed.from, noBed.items.length], ["21:00", 2]);
  const after = await night([["21T22:00", "backup.ran", { ok: true }], ["22T01:00", "backup.ran", { ok: false }]], {}, "22T01:30");
  assert.equal(after.items.length, 2);
  assert.equal((await night([later, ["22T13:00", "container.stopped", { name: "seerr" }]], {}, "22T18:00")).until, "12:00");
});

test("yesterday's part is still there when the hub restarted in the night", async () => {
  const state = { at: iso("21T23:20") };
  const folder = join(await mkdtemp(join(tmpdir(), "night-")), "events");
  const store = createEventStore(folder, { keepYesterday: true });
  let saved = (): void => undefined;
  const written = new Promise<void>((done) => (saved = done));
  const make = () => createEventFeed({ store: { ...store, append: (day, line) => store.append(day, line).finally(saved) }, now: () => state.at });
  const first = make();
  await first.load();
  first.post("backup.ran", { ok: false });
  await written;
  state.at = iso("22T03:00");
  const second = make();
  await second.load();
  const read = await createLastNight({ events: second, watchingApps: true })(iso("22T07:00"), "home");
  assert.deepEqual(read.items.map((item) => item.what), ["The backup failed at 23:20"]);
  const plain = createEventFeed({ store: createEventStore(folder), now: () => state.at });
  await plain.load();
  assert.deepEqual(plain.previous(0, "owner"), [], "with no wall and no diary nothing of yesterday is read");
});

test("an app that stopped to be updated is an update, not a fall, and a failed one is said", async () => {
  const events: Happened[] = [bed, ["22T03:00", "container.stopped", { name: "jellyfin" }], ["22T03:02", "container.started", { name: "jellyfin" }]];
  const good = await night(events, { updates: async () => [{ service: "jellyfin", result: chore("22T02:59", "22T03:02") }] });
  assert.deepEqual(good.items.map((item) => item.what), ["Jellyfin was updated"]);
  assert.equal(good.big, "All quiet");
  const bad = await night([bed], { updates: async () => [{ service: "jellyfin", result: chore("22T02:59", "22T03:02", 1) }, { service: "seerr", result: chore("20T02:59", "20T03:02") }] });
  assert.deepEqual(bad.items.map((item) => [item.tone, item.what]), [["bad", "Jellyfin couldn\u2019t be updated"]]);
});

test("everything going down together is one line, and an app that keeps falling over says how often", async () => {
  const all = ["jellyfin", "sonarr", "radarr"].flatMap((name): Happened[] => [["22T04:00", "container.stopped", { name }], ["22T04:03", "container.started", { name }]]);
  assert.deepEqual((await night([bed, ...all])).items.map((item) => item.what), ["3 apps went down and came back"]);
  const flaky = (["22T01:00", "22T02:00"] as const).flatMap((when): Happened[] => [[when, "container.stopped", { name: "sonarr" }], [when.replace(":00", ":01"), "container.started", { name: "sonarr" }]]);
  assert.deepEqual((await night([bed, ...flaky])).items.map((item) => item.what), ["Sonarr fell over twice but got back up"]);
});

test("prints, the update, tests, Claude's work, parcels and held alerts are all told, five lines at most", async () => {
  const read = await night([bed, ["22T01:20", "print.finished", { minutes: 200 }], ["22T03:02", "backup.ran", { ok: true }], ["22T05:00", "deal.found", { count: 2 }], up], {
    nightly: () => nightly("passed"),
    prints: () => [{ seq: 1, kind: "finished", name: "Twisted lampshade", minutes: 200, at: iso("22T01:19").toISOString() }],
    batches: async () => [{ name: null, first: 610, last: 622, at: iso("22T02:00").toISOString() }, { name: null, first: 600, last: 609, at: iso("19T02:00").toISOString() }],
    claude: async () => ({ patchesMade: 3 }) as never,
    parcels: async () => 1,
    released: () => ({ count: 2, at: iso("22T07:01").toISOString() }),
    past: () => [{ at: iso("22T02:00").toISOString(), temp: 1, sky: "snow", rainMm: 1 }],
  });
  assert.deepEqual(read.items.map((item) => item.what), ["Claude finished 3 things", "An update went in, patches 610 to 622", "Twisted lampshade finished at 01:20", "It snowed", "2 deals turned up"]);
  assert.deepEqual([read.items.length, read.more, read.big], [nightItemsShown, 2, "All quiet"]);
  assert.deepEqual(read.rows, [["I held back", "2 alerts"], ["Parcels today", "1"], ["Tests", "passed at 04:06"]]);
});

test("only what the wall may see is told, and a source that fails is left out rather than guessed", async () => {
  const happened: Happened[] = [bed, ["22T01:00", "session.waiting", { name: "secret-thing" }], ["22T02:00", "backup.ran", { ok: false }], up];
  const more: Partial<LastNightSources> = { nightly: () => nightly("failed", { failed: ["api"] }), prints: () => { throw new Error("no"); }, updates: async () => { throw new Error("no"); }, parcels: async () => 2, holding: () => 4 };
  const room = await night(happened, more, "22T07:05", "room");
  assert.deepEqual([room.items, room.rows], [[], []]);
  const home = await night(happened, more);
  assert.deepEqual(home.items.map((item) => item.what), ["The tests failed in the hub", "The backup failed at 02:00"]);
  assert.doesNotMatch(JSON.stringify(home), /secret/);
});

test("a quiet night says so, and says less when nothing was watching the apps", async () => {
  assert.equal((await night([bed, up])).sub, "Nothing fell over.");
  assert.equal((await night([bed, up], { watchingApps: false })).sub, "Nothing happened that I know of.");
  assert.deepEqual((await night([bed, ["22T02:00", "monitor.down", { count: 1 }], ["22T02:05", "monitor.up", { count: 1 }]])).items, []);
  assert.deepEqual((await night([bed, ["22T02:00", "monitor.down", { count: 1 }], ["22T03:12", "sound.heard", { label: "alarm" }]])).items.map((item) => item.what), ["I heard an alarm at 03:12", "A check has been failing since 02:00"]);
});
