import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { begin, defaults, splitAt, stopBranch } from "./evolve.js";
import { createRunner, muchBetter, pingGapMs, restartedWhy, saveEveryMs, type Timer } from "./runner.js";
import { createRunStore, mostRuns, readRecord, RunsFull, summaryOfRun, viewOfRun, type RunRecord } from "./runs.js";
import { fakeEvolver, ids, walker } from "./test-kit.js";

const start = Date.parse("2026-12-24T03:00:00.000Z");

function record(id: string, until = 6, at: string | null = null): RunRecord {
  const when = new Date(start).toISOString();
  return { id, name: "Go far", robot: "0000000a", robotName: "Walker", base: walker(), parent: null, state: "running", why: null, until: { gen: until, at }, started: when, changed: when, perMinute: null, memory: null, pinged: null, run: begin(walker(), { ...defaults, size: 6 }) };
}

async function made(busy: () => boolean = () => false) {
  const folder = join(await mkdtemp(join(tmpdir(), "robots-runs-")), "runs");
  const runs = createRunStore({ folder, newId: ids() });
  const evolver = fakeEvolver();
  const clock = { at: start };
  const pings: string[] = [];
  const timers: { work: () => void; ms: number }[] = [];
  const timer: Timer = { every: (work, ms) => timers.push({ work, ms }), clear: () => void timers.splice(0) };
  const runner = createRunner({ runs, evolver, now: () => new Date(clock.at), busy, ping: (_title, message) => pings.push(message), timer });
  return { folder, runs, evolver, clock, pings, timers, runner };
}

test("a run starts on the evolver, is read back as it goes, saved, and ends with a ping when it reaches its generations", async () => {
  const { runs, evolver, clock, pings, timers, runner } = await made();
  assert.equal(await runner.start(record("00000001")), "started");
  assert.deepEqual([runner.active(), timers.length, timers[0]?.ms], ["00000001", 1, 2000]);
  evolver.step(2);
  clock.at += saveEveryMs;
  await runner.tick();
  const partway = await runs.get("00000001");
  assert.deepEqual([partway?.run.gen, partway?.state, partway?.perMinute, partway?.memory], [2, "running", 30, 300]);
  evolver.step(10);
  await runner.tick();
  const ended = await runs.get("00000001");
  assert.deepEqual([ended?.run.gen, ended?.state, runner.active(), timers.length, evolver.job], [6, "done", null, 0, null]);
  assert.equal(pings.length, 1);
  assert.match(pings[0] ?? "", /^Go far has finished its 6 generations: best \d+(\.\d+)? m\.$/);
});

test("it never starts a second run, and says the evolver is down without marking anything as going", async () => {
  const { runs, evolver, runner } = await made();
  evolver.down = true;
  assert.equal(await runner.start(record("00000001")), "down");
  assert.deepEqual([runner.active(), await runs.get("00000001")], [null, null]);
  evolver.down = false;
  assert.equal(await runner.start(record("00000001")), "started");
  assert.equal(await runner.start(record("00000002")), "busy");
});

test("while Jarvis is busy the evolver is paused, and carries on when he's done", async () => {
  let talking = true;
  const { evolver, runner } = await made(() => talking);
  await runner.start(record("00000001"));
  await runner.tick();
  assert.equal(evolver.job?.paused, true);
  await runner.tick();
  assert.equal(evolver.calls.filter((call) => call === "pause").length, 1, "asked once, not every tick");
  talking = false;
  await runner.tick();
  assert.deepEqual([evolver.job?.paused, runner.status().paused], [false, false]);
});

test("if the evolver restarts and forgets the run, it's started again from the last generation that was read", async () => {
  const { evolver, clock, runner } = await made();
  await runner.start(record("00000001", 20));
  evolver.step(3);
  clock.at += saveEveryMs;
  await runner.tick();
  evolver.lose();
  await runner.tick();
  assert.equal(evolver.calls.at(-1), "begin 00000001 3 20");
  assert.equal(evolver.job?.run?.gen, 3);
});

test("after the hub restarts, the run that was going carries on and any other is marked stopped, with nothing started that he didn't start", async () => {
  const { runs, evolver, timers, runner } = await made();
  await runs.put({ ...record("00000001"), state: "stopped" });
  await runs.put({ ...record("00000002"), started: new Date(start + 1000).toISOString() });
  await runs.put({ ...record("00000003"), started: new Date(start + 2000).toISOString() });
  await runner.resume();
  assert.deepEqual([runner.active(), timers.length], ["00000003", 1]);
  assert.deepEqual([(await runs.get("00000002"))?.state, (await runs.get("00000002"))?.why, (await runs.get("00000001"))?.state], ["stopped", restartedWhy, "stopped"]);
  await runner.tick();
  assert.equal(evolver.calls.at(-1), "begin 00000003 0 6");
  const idle = await made();
  await idle.runs.put({ ...record("00000001"), state: "done" });
  await idle.runner.resume();
  assert.deepEqual([idle.runner.active(), idle.timers.length, idle.evolver.calls], [null, 0, []]);
});

test("a run stops at the time he set, keeping what the evolver had got to", async () => {
  const { runs, evolver, clock, pings, runner } = await made();
  await runner.start(record("00000001", 500, new Date(start + 60_000).toISOString()));
  evolver.step(4);
  clock.at += 61_000;
  await runner.tick();
  const ended = await runs.get("00000001");
  assert.deepEqual([ended?.state, ended?.why, ended?.run.gen, runner.active()], ["done", "it reached the time you set", 4, null]);
  assert.match(pings[0] ?? "", /stopped at the time you set, after 4 generations/);
});

test("stopping keeps the last generation, and steering stops the evolver, changes the run and starts it again", async () => {
  const { runs, evolver, runner } = await made();
  await runner.start(record("00000001", 30));
  evolver.step(5);
  const steered = await runner.steer("00000001", (run) => stopBranch(run, 0));
  assert.ok(steered !== null && "record" in steered);
  assert.deepEqual([steered.record.run.gen, steered.record.run.branches[0]?.alive, evolver.job?.run?.gen, evolver.job?.run?.branches[0]?.alive], [5, false, 5, false]);
  const refused = await runner.steer("00000001", (run) => stopBranch(run, 0));
  assert.deepEqual(refused, { refused: "that can't be done to this run" });
  assert.equal(evolver.job?.done, null, "a refused change still leaves the run going");
  evolver.step(2);
  const stopped = await runner.stop("00000001");
  assert.deepEqual([stopped?.state, stopped?.run.gen, runner.active(), (await runs.get("00000001"))?.run.gen], ["stopped", 7, null, 7]);
  const later = await runner.steer("00000001", (run, base) => splitAt(run, base, run.nodes[0]?.id ?? ""));
  assert.ok(later !== null && "record" in later, "a stopped run can still be steered");
  assert.equal(evolver.job, null);
  assert.equal(await runner.steer("0000000f", (run) => run), null);
});

test("a much better robot pings once, not for every small gain and not twice in ten minutes", async () => {
  assert.deepEqual([muchBetter(1, 1.2), muchBetter(1, 1.25), muchBetter(0.01, 0.05), muchBetter(0.01, 0.07)], [false, true, false, true]);
  const { runs, evolver, clock, pings, runner } = await made();
  await runner.start(record("00000001", 400));
  evolver.step(1);
  await runner.tick();
  assert.equal(pings.length, 0, "the first score is where it starts from");
  const first = evolver.job?.run?.nodes.at(-1)?.score ?? 0;
  for (let at = 0; at < 80 && pings.length === 0; at += 1) {
    evolver.step(5);
    clock.at += pingGapMs + 1;
    await runner.tick();
  }
  assert.equal(pings.length, 1);
  assert.match(pings[0] ?? "", /^Go far found something much better at generation \d+: [\d.]+ m, up from [\d.]+ m\.$/);
  const kept = await runs.get("00000001");
  assert.ok((kept?.pinged ?? 0) >= first * 1.25);
});

test("a run's file is read strictly and the summary and view leave the working pools out", async () => {
  const { folder, runs } = await made();
  const one = record("00000001");
  await runs.put(one);
  assert.deepEqual(await readdir(folder), ["00000001.json"]);
  assert.notEqual(readRecord(JSON.parse(JSON.stringify(one))), null);
  for (const broken of [{ ...one, extra: 1 }, { ...one, state: "going" }, { ...one, until: { gen: 0, at: null } }, { ...one, base: { ...one.base, joints: [] } }]) assert.equal(readRecord(JSON.parse(JSON.stringify(broken))), null);
  assert.equal(JSON.stringify(viewOfRun(one)).includes('"pool"'), false);
  assert.deepEqual([summaryOfRun(one).goal, summaryOfRun(one).alive, summaryOfRun(one).best], ["far", 3, null]);
  for (let n = 2; n <= mostRuns; n += 1) await runs.put(record(n.toString(16).padStart(8, "0")));
  await assert.rejects(runs.put(record("000000ff")), RunsFull);
  assert.equal(await runs.forget(), mostRuns);
  assert.deepEqual(await readdir(folder), []);
});

test("a run the evolver holds paused after the hub restarts is let go again, since nothing else would", async () => {
  const { evolver, runner, runs } = await made();
  await runs.put(record("00000001"));
  await evolver.begin("00000001", walker(), record("00000001").run, 6);
  await evolver.pause(true);
  await runner.resume();
  await runner.tick();
  assert.equal(runner.status().paused, true, "it sees the evolver's own word for it");
  await runner.tick();
  assert.deepEqual([evolver.job?.paused, runner.status().paused], [false, false]);
});

test("a look at the evolver that comes back after the run was stopped changes nothing: the stopped run stays stopped on disk, and isn't started again by a rename or a restart", async () => {
  const { evolver, runner, runs } = await made();
  await runner.start(record("00000001"));
  evolver.step(2);
  const state = evolver.state.bind(evolver);
  let release: () => void = () => undefined;
  let reached: () => void = () => undefined;
  const waitingAtEvolver = new Promise<void>((resolve) => (reached = resolve));
  evolver.state = async (after) => {
    const seen = await state(after);
    reached();
    await new Promise<void>((resolve) => (release = resolve));
    return seen;
  };
  const ticking = runner.tick();
  await waitingAtEvolver;
  evolver.state = state;
  const stopped = await runner.stop("00000001");
  release();
  await ticking;
  assert.equal(stopped?.state, "stopped");
  assert.equal((await runner.rename("00000001", "Renamed"))?.state, "stopped");
  assert.equal((await runs.get("00000001"))?.state, "stopped");
  const calls = evolver.calls.length;
  await runner.resume();
  await runner.tick();
  assert.deepEqual([runner.active(), evolver.calls.slice(calls)], [null, []], "nothing starts by itself");
});

test("two starts at the same moment begin one run, and the other is told one's going", async () => {
  const { evolver, runner } = await made();
  const both = await Promise.all([runner.start(record("00000001")), runner.start(record("00000002"))]);
  assert.deepEqual(both, ["started", "busy"]);
  assert.deepEqual([runner.active(), evolver.job?.id, evolver.calls.filter((call) => call.startsWith("begin")).length], ["00000001", "00000001", 1]);
});

test("a stop that lands while a run is still being started sticks: it isn't going afterwards and nothing begins it again", async () => {
  const { evolver, runner, runs } = await made();
  const put = runs.put.bind(runs);
  await put(record("00000001"));
  let stopping: Promise<unknown> = Promise.resolve();
  let once = false;
  runs.put = async (one) => {
    if (!once) {
      once = true;
      stopping = runner.stop(one.id);
    }
    return put(one);
  };
  assert.equal(await runner.start(record("00000001")), "started");
  await stopping;
  const calls = evolver.calls.length;
  await runner.tick();
  assert.deepEqual([runner.active(), evolver.calls.slice(calls), (await runs.get("00000001"))?.state], [null, [], "stopped"]);
});
