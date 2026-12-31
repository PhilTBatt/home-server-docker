import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createChores } from "../chores/chores.js";
import type { Status } from "../system/alerts.js";
import { isUseJob } from "./jobs.js";
import { diskSide, measuredApps, memorySide, restName, type Side } from "./parts.js";
import { mostApps, mostMemoryBytes, readDiskUse, readMemoryUse, type DiskUse } from "./read.js";
import { createServerUse, oldRunnerMostMs, oldRunnerMs, useWhys, wallMostMs } from "./use.js";

const mb = 1024 ** 2;
const start = Date.parse("2026-12-31T12:00:00Z");
const status: Status = { uptimeSeconds: 1, memoryTotalMB: 7_800, memoryAvailableMB: 2_800, diskTotalGB: 460, diskAvailableGB: 300 };
const stamp = (at: number) => new Date(at).toISOString().replace(/\.\d{3}Z$/, "Z");
const memory = (at: number, apps: [string, number][] = [["kokoro", 900 * mb]]) => ({ at: stamp(at), apps: apps.map(([name, bytes]) => ({ name, bytes })) });
const disk = (at: number, more: Partial<DiskUse> = {}): DiskUse => ({ at: stamp(at), images: 20_000 * mb, oldImages: 3_000 * mb, buildLeftovers: 9_000 * mb, volumes: null, folders: [], missed: [], ...more });
const addsUp = (side: Side) => assert.equal(side.parts.reduce((sum, part) => sum + part.mb, side.freeMB), side.totalMB);

test("a file is read only when it's whole, small, from the last day and as the runner writes it", () => {
  const now = new Date(start);
  const hour = 60 * 60_000;
  assert.ok(readMemoryUse(JSON.stringify(memory(start)), now) && readMemoryUse(JSON.stringify(memory(start - 23 * hour)), now));
  assert.ok(readDiskUse(JSON.stringify(disk(start)), now));
  const bad: unknown[] = [memory(start - 25 * hour), memory(start + hour), { ...memory(start), at: "today" }, memory(start, []), memory(start, [["../x", 1]]), memory(start, [["a", -1]]), memory(start, [["a", 1.5]]), memory(start, [["a", 1], ["a", 2]]), memory(start, Array.from({ length: mostApps + 1 }, (_, i) => [`a${i}`, 1])), { ...memory(start), apps: [null] }, [], null, "x"];
  for (const one of bad) assert.equal(readMemoryUse(JSON.stringify(one), now), null, JSON.stringify(one).slice(0, 80));
  assert.equal(readMemoryUse(`${JSON.stringify(memory(start))}${" ".repeat(mostMemoryBytes)}`, now), null);
  assert.equal(readMemoryUse('{"at":', now), null);
  const badDisk: unknown[] = [{ ...disk(start), missed: undefined }, disk(start, { missed: ["../films"] }), disk(start - 25 * hour), disk(start, { images: -1 }), { ...disk(start), volumes: undefined }, { ...disk(start), folders: {} }, disk(start, { folders: [{ id: "../films", bytes: 1, whole: true }] }), { ...disk(start), folders: [{ id: "films", bytes: 1 }] }, disk(start, { folders: [{ id: "films", bytes: 1, whole: true }, { id: "films", bytes: 1, whole: true }] })];
  for (const one of badDisk) assert.equal(readDiskUse(JSON.stringify(one), now), null, JSON.stringify(one).slice(0, 80));
});

test("memory is the four biggest apps by the hub's names, the others, then the rest, and it all adds up", () => {
  const use = memory(start, [["kokoro", 920 * mb], ["docker-jarvis-run-0a1b2c3d4e5f", 500 * mb], ["docker-jarvis-run-1a1b2c3d4e5f", 100 * mb], ["openscad", 400 * mb], ["api", 300 * mb], ["caddy", 40 * mb], ["kuma", 90 * mb], ["tiny", 10]]);
  const side = memorySide(use, status);
  assert.deepEqual(side.parts.map((part) => [part.id, part.name, part.mb]), [["kokoro", "Kokoro", 920], ["jarvis", "Jarvis", 600], ["openscad", "openscad", 400], ["api", "The hub", 300], ["others", "2 more", 130], ["rest", restName, 2_650]]);
  assert.deepEqual(side.parts[4].inside, [{ name: "Uptime Kuma", mb: 90 }, { name: "Caddy", mb: 40 }]);
  assert.deepEqual([side.at, side.totalMB, side.freeMB, side.alertMB], [stamp(start), 7_800, 2_800, 780]);
  addsUp(side);
  assert.equal(measuredApps(use).length, 6);
});

test("apps counted at more than what's in use keep their own sizes and leave nothing for the rest", () => {
  const side = memorySide(memory(start, [["kokoro", 5_100 * mb]]), status);
  assert.deepEqual(side.parts.map((part) => part.mb), [5_100, 0]);
  assert.equal(side.freeMB, 2_800);
});

test("disk is in plain groups, biggest first with the rest last, an unread folder makes its part at least that, and it all adds up", () => {
  const folder = (id: string, size: number, whole = true) => ({ id, bytes: size * mb, whole });
  const side = diskSide(disk(start, { volumes: 50 * mb, folders: [folder("films", 40_000), folder("shows", 30_000, false), folder("downloads", 0), folder("app-jellyfin", 700), folder("app-kuma", 100), folder("app-hub", 600), folder("app-new", 30), folder("app-caddy", 20), folder("app-beszel", 60), folder("unheard-of", 500)] }), status);
  assert.deepEqual(side.parts.map((part) => [part.id, part.mb, part.atLeast]), [["films", 70_000, true], ["apps", 20_000, false], ["builds", 12_000, false], ["data", 1_560, false], ["rest", 160 * 1024 - 103_560, false]]);
  assert.deepEqual(side.parts[2].inside, [{ name: "Build leftovers", mb: 9_000 }, { name: "Old images", mb: 3_000 }]);
  assert.deepEqual(side.parts[3].inside, [{ name: "Jellyfin", mb: 700 }, { name: "The hub", mb: 600 }, { name: "Uptime Kuma", mb: 100 }, { name: "Beszel", mb: 60 }, { name: "Docker’s own storage", mb: 50 }, { name: "The rest", mb: 50 }]);
  assert.deepEqual([side.totalMB, side.alertMB], [460 * 1024, 47_104]);
  addsUp(side);
  assert.deepEqual(diskSide(disk(start, { images: null, oldImages: null, buildLeftovers: null }), status).parts.map((part) => part.id), ["rest"]);
});

test("a part with something that couldn't be measured is at least that, whichever thing it was", () => {
  const folders = [{ id: "shows", bytes: 100 * mb, whole: true }, { id: "downloads", bytes: 100 * mb, whole: true }, { id: "app-kuma", bytes: 100 * mb, whole: true }];
  const partly = (missed: string[]) => diskSide(disk(start, { folders, missed }), status).parts.filter((part) => part.atLeast).map((part) => part.id);
  assert.deepEqual(partly([]), []);
  for (const [missed, part] of [["films", "films"], ["downloads", "downloads"], ["images", "apps"], ["oldImages", "builds"], ["buildLeftovers", "builds"], ["volumes", "data"], ["app-jellyfin", "data"]]) assert.deepEqual(partly([missed]), [part], missed);
});

async function server(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "use-"));
  const requests = join(dir, "requests"), results = join(dir, "results");
  await mkdir(requests);
  await mkdir(results);
  t.after(() => rm(dir, { recursive: true, force: true }));
  const state = { at: start, guest: false, locked: false, ran: [] as string[], runs: true, answer: (_job: string): object => ({ state: "done", exit: 0 }), wakes: [] as (() => void)[] };
  const put = (what: "memory" | "disk", value: unknown) => writeFile(join(results, `${what}-use.json`), JSON.stringify(value));
  async function runner() {
    for (const name of await readdir(requests)) {
      const id = name.slice(0, 16);
      const job = (await readFile(join(requests, name), "utf8")).trim();
      state.ran.push(job);
      await rm(join(requests, name));
      const answer = state.answer(job);
      if ("exit" in answer && answer.exit === 0) await put(job === "memory-use" ? "memory" : "disk", job === "memory-use" ? memory(state.at) : disk(state.at));
      await writeFile(join(results, `${id}.json`), JSON.stringify({ id, job, ...answer }));
    }
  }
  const chores = createChores({ dir, jobs: isUseJob });
  const request: typeof chores.request = async (job, now) => {
    const asked = await chores.request(job, now);
    if ("id" in asked) await utimes(join(requests, `${asked.id}.job`), now, now);
    return asked;
  };
  const use = createServerUse({
    chores: { ...chores, request },
    results,
    status: async () => status,
    guest: () => state.guest,
    locked: () => state.locked,
    now: () => new Date(state.at),
    sleep: async () => {
      if (state.runs) await runner();
      else await new Promise<void>((done) => void state.wakes.push(done));
    },
  });
  return { use, state, put, dir, requests, results };
}

test("the first look asks for both, one at a time, answers without waiting, and later looks ask only for what's old", async (t) => {
  const { use, state } = await server(t);
  const first = await use.view();
  assert.deepEqual(first, { memory: null, disk: null, measuring: { memory: true, disk: true }, why: { memory: null, disk: null } });
  await use.settled();
  assert.deepEqual(state.ran, ["memory-use", "disk-use"]);
  const next = await use.view();
  assert.ok(next.memory && next.disk);
  assert.deepEqual([next.measuring, next.why], [{ memory: false, disk: false }, { memory: null, disk: null }]);
  state.at += 2 * 60_000;
  assert.deepEqual((await use.view()).measuring, { memory: false, disk: false });
  state.at += 1_000;
  const old = await use.view();
  assert.deepEqual([old.measuring, old.memory?.at], [{ memory: true, disk: false }, stamp(start)]);
  await use.settled();
  state.at = start + 60 * 60_000 + 1_000;
  assert.deepEqual((await use.view()).measuring, { memory: true, disk: true });
  await use.settled();
  assert.deepEqual(state.ran.slice(2), ["memory-use", "memory-use", "disk-use"]);
});

test("pages asking at once make one request, and the wall's own look asks for memory only", async (t) => {
  const { use, state } = await server(t);
  const looks = await Promise.all([use.apps(), use.apps(), use.apps()]);
  assert.deepEqual(looks[0], { apps: null, measuring: true });
  await use.settled();
  assert.deepEqual(state.ran, ["memory-use"]);
  assert.deepEqual(await use.apps(), { apps: [{ id: "kokoro", name: "Kokoro", mb: 900 }], measuring: false });
  await Promise.all([use.measure("disk"), use.measure("disk"), use.view()]);
  await use.settled();
  assert.deepEqual(state.ran, ["memory-use", "disk-use"]);
});

test("a press asks at once, unless it was measured in the last 20 seconds", async (t) => {
  const { use, state, put } = await server(t);
  await put("memory", memory(start));
  state.at = start + 19_000;
  assert.equal((await use.measure("memory")).measuring.memory, false);
  state.at = start + 20_000;
  assert.deepEqual((await use.measure("memory")).measuring, { memory: true, disk: false });
  await use.settled();
  assert.deepEqual(state.ran, ["memory-use"]);
});

test("a chore of the owner's comes first: nothing is queued behind it, and the next look a minute on asks again", async (t) => {
  const { use, state, put, dir, requests, results } = await server(t);
  await put("disk", disk(start));
  const running = JSON.stringify({ id: "00000000000000aa", job: "run-tests", state: "running", startedAt: stamp(start), limitSeconds: 2400 });
  await writeFile(join(results, "00000000000000aa.json"), running);
  await use.view();
  await use.settled();
  assert.deepEqual(await readdir(requests), []);
  assert.deepEqual([(await use.view()).measuring.memory, (await use.view()).why.memory], [false, useWhys.busy]);
  await rm(join(results, "00000000000000aa.json"));
  state.at += 60_000;
  state.runs = false;
  await use.view();
  for (let tries = 0; state.wakes.length === 0; tries++) {
    assert.ok(tries < 2_000, "the measurement never waited");
    await new Promise((done) => setTimeout(done, 5));
  }
  assert.ok("id" in (await createChores({ dir }).request("rebuild-api", new Date(state.at))));
  state.wakes[0]();
  await use.settled();
  assert.equal((await use.view()).why.memory, useWhys.busy, "a waiting measurement made way");
  assert.equal((await readdir(requests)).length, 1);
});

test("an old runner is asked every ten minutes at most, or as soon as Measure again is pressed, and one that couldn't measure says so and keeps what was there", async (t) => {
  const { use, state, put } = await server(t);
  state.answer = () => ({ state: "refused", why: "that job isn't on the runner's list" });
  await use.view();
  await use.settled();
  assert.deepEqual(state.ran, ["memory-use"], "the disk isn't tried on a runner that's just said no");
  const { why, measuring } = await use.view();
  assert.deepEqual([why, measuring], [{ memory: useWhys.notSetUp, disk: useWhys.notSetUp }, { memory: false, disk: false }]);
  await use.settled();
  assert.equal(state.ran.length, 1);
  assert.equal((await use.measure("disk")).measuring.disk, true);
  await use.settled();
  assert.deepEqual(state.ran.splice(1), ["disk-use"]);
  state.at += 10 * 60_000;
  state.answer = (job) => ({ state: "done", exit: job === "memory-use" ? 1 : 0 });
  await put("memory", memory(start));
  await use.view();
  await use.settled();
  const view = await use.view();
  assert.deepEqual([view.memory?.at, view.why, view.measuring.memory], [stamp(start), { memory: useWhys.memory, disk: null }, false]);
  assert.deepEqual(state.ran.slice(1), ["memory-use", "disk-use"]);
});

test("an old runner left as it is gets asked less and less, so its refusals don't push other jobs' results out", async (t) => {
  const { use, state } = await server(t);
  state.answer = () => ({ state: "refused", why: "that job isn't on the runner's list" });
  const day = 24 * 60 * 60_000;
  for (const until = state.at + day; state.at < until; state.at += oldRunnerMs) {
    await use.view();
    await use.settled();
  }
  assert.ok(state.ran.length <= 10, String(state.ran.length));
  state.at += oldRunnerMostMs;
  const before = state.ran.length;
  await use.view();
  await use.settled();
  assert.equal(state.ran.length, before + 1, "never given up on");
});

test("the wall never names apps from a measure that's over ten minutes old", async (t) => {
  const { use, put } = await server(t);
  await put("memory", memory(start - wallMostMs));
  assert.equal((await use.apps()).apps?.length, 1);
  await put("memory", memory(start - wallMostMs - 1000));
  assert.equal((await use.apps()).apps, null);
  await use.settled();
});

test("a disk that was only partly measured says so", async (t) => {
  const { use, put } = await server(t);
  await put("memory", memory(start));
  await put("disk", disk(start, { missed: ["films"] }));
  assert.deepEqual((await use.view()).why, { memory: null, disk: useWhys.part });
});

test("nothing is asked in lockdown or with guests here, also when it starts between the two", async (t) => {
  const { use, state } = await server(t);
  for (const [key, why] of [["locked", useWhys.locked], ["guest", useWhys.guest]] as const) {
    state[key] = true;
    for (const ask of [use.view, () => use.measure("memory")]) assert.deepEqual(await ask(), { memory: null, disk: null, measuring: { memory: false, disk: false }, why: { memory: why, disk: why } });
    assert.equal((await use.apps()).measuring, false);
    state[key] = false;
  }
  assert.deepEqual(state.ran, []);
  state.answer = () => ((state.locked = true), { state: "done", exit: 0 });
  await use.view();
  await use.settled();
  assert.deepEqual(state.ran, ["memory-use"]);
});

test("parts that come to more than what's in use are said to", async (t) => {
  const { use, put } = await server(t);
  await put("memory", memory(start, [["kokoro", 5_100 * mb]]));
  await put("disk", disk(start));
  assert.deepEqual((await use.view()).why, { memory: useWhys.over, disk: null });
});
