import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createLogStore, drivesPersonal, logMostBytes, mostLogs } from "./log-store.js";
import { createRecorder, createSpread, createWallCheck, echoesMost, eventsMost, packOffVolts, pauseAfterMs, rowsMost, slopeOf, type DriveLog, type EventKind } from "./log.js";
import { createSession } from "./session.js";
import { times, type Echo, type Place, type RobotStop } from "./shared.js";

type Way = { who?: "Nunchuk" | "Jarvis" | "nobody"; go?: boolean; drive?: number; turn?: number; wheels?: number[]; stopped?: RobotStop | null; silent?: boolean; every?: number; hole?: boolean; sightMs?: number | null };

function rig(options: { wallMm?: number; real?: number } = {}) {
  let at = 5_000;
  let made = 0;
  const logs: DriveLog[] = [];
  const recorder = createRecorder({ now: () => at, date: () => new Date(Date.UTC(2026, 11, 27) + at), newId: () => (made += 1).toString(16).padStart(8, "0"), done: (log) => void logs.push(log) });
  const session = createSession({ now: () => at, turned: (_on, why) => (why === null ? undefined : recorder.end(why)) });
  const place: Place = { x: 0, y: 0, turn: 0 };
  let went = 0;
  let boot = "51d00c7a";
  let reports = 0;
  let sticks = 0;
  let ping = 0;
  let battery: number | null = null;
  const run = (ms: number, { who = "Nunchuk", go = true, drive = 0.5, turn = 0, wheels = go ? [0.5, 0.5] : [0, 0], stopped = null, silent = false, every = 50, hole = false, sightMs = null }: Way = {}) => {
    for (let gone = 0; gone < ms; gone += 50) {
      at += 50;
      const speed = ((wheels[0] ?? 0) + (wheels[1] ?? 0)) * 200;
      const step = (speed * 50) / 1000;
      place.turn = (place.turn + turn + 360) % 360;
      place.x += step * Math.sin((place.turn * Math.PI) / 180);
      place.y += step * Math.cos((place.turn * Math.PI) / 180);
      went += step * (options.real ?? 1);
      if (who !== "nobody") session.sticks(who === "Jarvis" ? "jarvis" : "nunchuk-1", who, { v: 1, boot: "9f3a1c2e", n: (sticks += 1), kind: who === "Jarvis" ? "controller" : "nunchuk", go, drive, slide: 0, spin: 0, buttons: 0 });
      ping += 1;
      const a = [-45, -30, -15, 0, 15, 30, 45][ping % 7] ?? 0;
      const sweep: Echo[] = options.wallMm === undefined ? [] : [{ a, mm: a === 0 && !hole ? Math.round(options.wallMm - went) : null }];
      if (!silent && at % every === 0) {
        session.robot("robot-1", "Robot", { v: 1, boot, n: (reports += 1), got: 0, pretend: false, wheels, stopped, sweep, at: { ...place }, battery });
        session.robotTold("robot-1");
      }
      session.tick();
      recorder.tick(session.look(), session.tallies(), sightMs);
    }
  };
  const restart = () => {
    boot = "51d00c7b";
    reports = 0;
    Object.assign(place, { x: 0, y: 0, turn: 0 });
  };
  const start = () => {
    session.start("real");
    run(200, { go: false });
  };
  const kinds = (log: DriveLog | undefined): EventKind[] => (log?.body.events ?? []).map((one) => one.kind);
  const nudge = (mm: number) => void (went += mm);
  const volts = (next: number | null) => void (battery = next);
  return { session, run, start, restart, nudge, volts, logs, kinds };
}

test("a drive is kept when drive mode goes off: how long, how far by its own count, how fast, and why it ended", () => {
  const { session, run, start, logs } = rig();
  start();
  run(4000);
  run(500, { go: false });
  session.stop("button");
  assert.equal(logs.length, 1);
  const { head, body } = logs[0] as DriveLog;
  assert.deepEqual([head.why, head.robot, head.pretend, head.wheels, head.top], ["button", "Robot", false, "two", 60]);
  assert.ok(Math.abs(head.guessed.distanceMm - 800) <= 15, String(head.guessed.distanceMm));
  assert.deepEqual([head.guessed.topMmS, head.guessed.turned], [200, 0]);
  assert.ok(head.measured.movingMs >= 3900 && head.measured.movingMs <= 4050, String(head.measured.movingMs));
  assert.equal(head.measured.back?.usual, 50);
  assert.equal(head.measured.reportsASecond, 20);
  assert.ok(body.rows.length >= 40 && body.rows.length <= 50, String(body.rows.length));
  assert.equal(body.rows.at(-1)?.[8], "let-go");
});

test("the lowest battery is the lowest it was with the pack on: a pack that's off or come loose reads about nothing, and isn't a low battery", () => {
  const least = (...readings: (number | null)[]) => {
    const { session, run, start, volts, logs } = rig();
    start();
    for (const one of readings) {
      volts(one);
      run(1000);
    }
    session.stop();
    return logs[0]?.head.measured.batteryLeast;
  };
  assert.equal(least(5.6, 4.9, 5.4), 4.9);
  assert.equal(least(5.6, 0, 0.3, 5.2), 5.2);
  assert.equal(least(5.6, packOffVolts), packOffVolts, "a pack that's nearly dead still counts");
  assert.equal(least(0, 0.1), null, "never on, so there's nothing to say");
  assert.equal(least(null, null), null);
});

test("a tap that hardly moved it isn't a drive, and nor is drive mode on with nobody driving", () => {
  const { session, run, start, logs } = rig();
  start();
  run(800);
  session.stop();
  start();
  run(20_000, { go: false });
  session.stop();
  assert.equal(logs.length, 0);
});

test("a long rest doesn't count as driving, and is noted", () => {
  const { session, run, start, logs, kinds } = rig();
  start();
  run(2000);
  run(60_000, { go: false });
  run(2000);
  session.stop();
  const { head, body } = logs[0] as DriveLog;
  assert.ok(head.lengthMs <= 4000 + pauseAfterMs + 200, String(head.lengthMs));
  assert.deepEqual(kinds(logs[0]).filter((one) => one === "pause"), ["pause"]);
  assert.ok(Number(body.events.find((one) => one.kind === "pause")?.value) > 58_500);
  assert.equal(head.guessed.topMmS, 200);
});

test("a go of Jarvis's is one drive with rests in it, however his hand goes quiet between moves, and none of it is time Phil was holding", () => {
  for (const [still, lateMs] of [["Jarvis", 0], ["nobody", times.sticksOldMs]] as const) {
    const { session, run, start, logs, kinds } = rig();
    start();
    run(100, { who: "Jarvis", go: false });
    for (let move = 0; move < 4; move += 1) {
      run(1000, { who: "Jarvis" });
      run(6000, { who: still, go: false });
    }
    session.stop();
    assert.equal(logs.length, 1, still);
    const { head, body } = logs[0] as DriveLog;
    assert.ok(Math.abs(head.measured.movingMs - 4 * (1000 + lateMs)) <= 200, String(head.measured.movingMs));
    assert.deepEqual([head.measured.himselfMs, head.measured.heldMs], [head.measured.movingMs, 0]);
    assert.ok(head.lengthMs <= 4 * (1000 + times.handOverMs + pauseAfterMs) + 300, String(head.lengthMs));
    assert.deepEqual([body.events[0], kinds(logs[0]).filter((one) => one === "driver").length, kinds(logs[0]).filter((one) => one === "go").length, kinds(logs[0]).filter((one) => one === "pause").length], [{ t: 0, kind: "driver", value: "Jarvis" }, 1, 4, 3]);
  }
});

test("two short moves of Jarvis's are kept once they come to a second, and one on its own isn't", () => {
  for (const [moves, kept] of [[1, 0], [2, 1]] as const) {
    const { session, run, start, logs } = rig();
    start();
    run(100, { who: "Jarvis", go: false });
    for (let move = 0; move < moves; move += 1) {
      run(700, { who: "Jarvis" });
      run(6000, { who: "Jarvis", go: false });
    }
    session.stop();
    assert.equal(logs.length, kept, String(moves));
  }
});

test("a drive Phil and Jarvis share says how much was Jarvis's and who had it when, and one of Phil's alone says nothing about him", () => {
  const { session, run, start, logs } = rig();
  start();
  run(3000);
  run(1000, { go: false });
  run(100, { who: "Jarvis", go: false });
  run(1500, { who: "Jarvis" });
  run(1000, { who: "Jarvis", go: false });
  run(2000);
  session.stop();
  start();
  run(2000);
  session.stop();
  const [both, his] = logs.map((one) => one.head.measured);
  assert.ok(both?.himselfMs !== undefined && Math.abs(both.himselfMs - 1500) <= 100, String(both?.himselfMs));
  assert.ok(Math.abs(both.heldMs - 5000) <= 100 && Math.abs(both.movingMs - 6500) <= 200, JSON.stringify(both));
  assert.deepEqual(logs[0]?.body.events.filter((one) => one.kind === "driver").map((one) => one.value), ["Nunchuk", "Jarvis", "Nunchuk"]);
  assert.equal(his !== undefined && "himselfMs" in his, false);
});

test("driving straight at a wall says how far it really goes for each metre it counts, and a turn, a wall that isn't there or a short run says nothing", () => {
  const share = (real: number, runs: ((run: ReturnType<typeof rig>["run"]) => void)[]) => {
    const one = rig({ wallMm: 3000, real });
    one.start();
    for (const go of runs) go(one.run);
    one.session.stop();
    return one.logs[0]?.head.wall ?? null;
  };
  const back = (run: ReturnType<typeof rig>["run"]) => run(5000, { drive: -0.5, wheels: [-0.5, -0.5] });
  const at = (run: ReturnType<typeof rig>["run"]) => run(5000);
  const straight = share(0.8, [at, back, at]);
  assert.ok(straight !== null && Math.abs(straight.share - 0.8) < 0.02 && straight.runs === 2, JSON.stringify(straight));
  assert.equal(share(1, [at, back, at])?.share, 1);
  assert.equal(share(0.8, [at]), null, "one run on its own proves nothing");
  assert.equal(share(0.8, [(run) => run(9000, { turn: 2 }), back, (run) => run(9000, { turn: 2 })]), null, "turning");
  assert.equal(share(0.8, [(run) => run(2400), (run) => run(300, { go: false }), (run) => run(2400)]), null, "too short");
  assert.equal(share(0.8, [back, at, back]), null, "going away from it, where nothing says it's the same wall");
  assert.equal(share(0.8, [(run) => run(5000, { hole: true }), back, (run) => run(5000, { hole: true })]), null, "nothing heard");
});

test("the delays, what was near, and what it lost are counted while it's driven", () => {
  const { session, run, start, logs, kinds } = rig({ wallMm: 1500 });
  start();
  run(2000, { sightMs: 100 });
  run(1000, { sightMs: 600 });
  run(300, { stopped: "near", wheels: [0, 0], sightMs: 100 });
  run(100, { go: false });
  run(1500, { sightMs: 100 });
  run(4000, { silent: true });
  session.stop();
  const { measured } = (logs[0] as DriveLog).head;
  assert.deepEqual([measured.nearStops, measured.lost, measured.sight?.usual, measured.sight?.worst], [1, 1, 100, 600]);
  assert.ok(measured.lateMs >= 950 && measured.lateMs <= 1050, String(measured.lateMs));
  assert.ok(measured.gapMs >= 3500, String(measured.gapMs));
  assert.ok(measured.nearestMm !== null && measured.nearestMm < 1500 && measured.nearestMm > 500, String(measured.nearestMm));
  assert.ok(measured.echoesHeard !== null && Math.abs(measured.echoesHeard - 0.14) < 0.03, String(measured.echoesHeard));
  assert.deepEqual(kinds(logs[0]).filter((one) => one === "late" || one === "clear"), ["late", "clear"]);
});

test("how long it takes to start and to stop is from the hub's order to its wheels, by the robot's own word", () => {
  const { session, run, start, logs } = rig();
  start();
  for (let time = 0; time < 3; time += 1) {
    run(200, { wheels: [0, 0] });
    run(1000);
    run(150, { go: false, wheels: [0.3, 0.3] });
    run(500, { go: false });
  }
  session.stop();
  const { starting, stopping } = (logs[0] as DriveLog).head.measured;
  assert.deepEqual([starting?.count, stopping?.count], [3, 3]);
  assert.deepEqual([starting?.usual, stopping?.usual], [200, 150]);
});

test("a wall run that jumps from one thing to another says nothing, and runs that don't agree say nothing", () => {
  const jumpy = rig({ wallMm: 3000 });
  jumpy.start();
  for (let time = 0; time < 2; time += 1) {
    jumpy.run(2000);
    jumpy.nudge(100);
    jumpy.run(3000);
    jumpy.run(5000, { drive: -0.5, wheels: [-0.5, -0.5] });
  }
  jumpy.session.stop();
  assert.equal(jumpy.logs[0]?.head.wall, null);
  const read = (shares: number[]) => {
    const check = createWallCheck();
    for (const share of shares) {
      check.straight({ x: 0, y: 0, turn: 0 }, true);
      for (let far = 0; far <= 1000; far += 100) check.heard({ x: 0, y: far }, 0, 2000 - far * share);
      check.straight({ x: 0, y: 1000, turn: 0 }, false);
    }
    return check.read();
  };
  assert.deepEqual([read([0.8, 1.1]), read([0.8, 0.82, 1.3]), read([0.7, 0.9, 0.91, 1.3])], [null, { share: 0.81, runs: 2 }, null]);
  const bent = createWallCheck();
  for (let time = 0; time < 2; time += 1) {
    for (let far = 0; far <= 1000; far += 100) {
      bent.straight({ x: 0, y: far, turn: far >= 500 ? 5 : 0 }, true);
      bent.heard({ x: 0, y: far }, 0, 2000 - far);
    }
    bent.straight({ x: 0, y: 1000, turn: 0 }, false);
  }
  assert.equal(bent.read(), null, "a run stops where it turns");
});

test("a slow or patchy signal doesn't make it look any faster", () => {
  const { session, run, start, logs } = rig();
  start();
  run(3000, { every: 150 });
  run(400, { silent: true });
  run(3000, { every: 150 });
  session.stop();
  const { head, body } = logs[0] as DriveLog;
  assert.ok(head.guessed.topMmS !== null && head.guessed.topMmS >= 190 && head.guessed.topMmS <= 210, String(head.guessed.topMmS));
  assert.ok(body.rows.every((row) => (row[4] ?? 0) <= 210));
  assert.ok(body.rows.slice(-10).every((row) => row[4] !== null));
});

test("holding without pushing isn't moving: it starts no drive, and its wait isn't counted as slow wheels", () => {
  const { session, run, start, logs } = rig();
  start();
  run(5000, { drive: 0, wheels: [0, 0] });
  session.stop();
  assert.equal(logs.length, 0);
  start();
  run(500, { wheels: [0, 0] });
  run(1000);
  run(100, { drive: 0 });
  run(1500, { drive: 0, wheels: [0, 0] });
  run(100, { wheels: [0, 0] });
  run(1000);
  session.stop();
  const { measured, guessed } = (logs[0] as DriveLog).head;
  assert.deepEqual([measured.starting, measured.stopping], [{ usual: 100, worst: 500, count: 2 }, { usual: 100, worst: 100, count: 1 }]);
  assert.ok(measured.movingMs <= 2700 && measured.heldMs >= 4000, JSON.stringify(measured));
  assert.ok((guessed.meanMmS ?? 0) > 150);
});

test("a stop the robot made by itself isn't timed as an order, and one lost signal is counted once however it's said", () => {
  const { session, run, start, logs, kinds } = rig();
  start();
  run(1500);
  run(200, { stopped: "near", wheels: [0.3, 0.3] });
  run(500, { stopped: "near", wheels: [0, 0] });
  run(1500);
  run(3000, { silent: true });
  run(200, { stopped: "quiet", wheels: [0, 0] });
  run(1000);
  run(100, { go: false, wheels: [0.3, 0.3] });
  run(1000, { go: false });
  run(500);
  session.stop();
  const { measured } = (logs[0] as DriveLog).head;
  assert.deepEqual([measured.stopping?.count, measured.nearStops, measured.lost], [1, 1, 1]);
  assert.equal(kinds(logs[0]).filter((one) => one === "driver").length, 1, "the same one picking it up again isn't somebody new");
});

test("a screen that's closed while its picture is late isn't a picture that caught up", () => {
  const { session, run, start, logs, kinds } = rig();
  start();
  run(1000, { sightMs: 600 });
  run(1000);
  session.stop();
  assert.deepEqual(kinds(logs[0]).filter((one) => one === "late" || one === "clear"), ["late"]);
});

test("going off to the pretend robot, or another robot answering, ends the drive there and never counts the time away", () => {
  const { session, run, start, logs } = rig();
  start();
  run(3000);
  session.start("pretend");
  run(60_000, { silent: true });
  session.start("real");
  run(200, { go: false });
  run(2000);
  session.stop();
  assert.deepEqual(logs.map((one) => [one.head.why, one.head.lengthMs < 3500]), [["robot changed", true], ["asked", true]]);
  let at = 0;
  const kept: DriveLog[] = [];
  const recorder = createRecorder({ now: () => at, done: (log) => void kept.push(log) });
  const other = createSession({ now: () => at });
  other.start("real");
  for (let step = 0; step < 60; step += 1) {
    at += 50;
    other.sticks("n", "N", { v: 1, boot: "9f3a1c2e", n: step + 1, kind: "nunchuk", go: step > 2, drive: 0.5, slide: 0, spin: 0, buttons: 0 });
    other.robot("robot-1", "One", { v: 1, boot: "51d00c7a", n: step + 1, got: 0, pretend: false, wheels: [0.5, 0.5], stopped: null, sweep: [], at: { x: 0, y: 0, turn: 0 }, battery: null });
    const look = other.look();
    recorder.tick(step < 40 || look.robot === null ? look : { ...look, robot: { ...look.robot, id: "robot-2", name: "Two" } }, other.tallies(), null);
  }
  assert.deepEqual(kept.map((one) => [one.head.robot, one.head.why]), [["One", "robot changed"]]);
});

test("the top speed changed while it's standing still is still in the drive's list of what happened", () => {
  const { session, run, start, logs, kinds } = rig();
  start();
  run(4000);
  run(30_000, { go: false });
  session.set({ ...session.setup(), top: 55 });
  run(1000, { go: false });
  run(3000);
  session.stop();
  assert.equal(kinds(logs[0]).filter((kind) => kind === "top").length, 1);
});

test("a robot that restarts ends that drive and starts the next, so no route jumps home", () => {
  const { session, run, start, restart, logs } = rig();
  start();
  run(4000);
  restart();
  run(2000);
  session.stop();
  assert.deepEqual(logs.map((one) => one.head.why), ["robot restarted", "asked"]);
  assert.ok(logs.every((one) => (one.head.guessed.topMmS ?? 0) <= 210), "a jump isn't speed");
});

test("a very long drive keeps the whole of it at fewer points, and its list of what happened stops at a limit and says so", () => {
  const { session, run, start, logs } = rig({ wallMm: 1_000_000 });
  start();
  for (let time = 0; time < 400; time += 1) {
    run(2000);
    run(100, { go: false });
  }
  session.stop();
  const { head, body } = logs[0] as DriveLog;
  assert.ok(body.rows.length <= rowsMost && body.rows.length > rowsMost / 3, String(body.rows.length));
  assert.ok(body.echoes.length <= echoesMost);
  assert.deepEqual([body.everyMs, body.events.length, body.eventsLeftOut > 0], [200, eventsMost, true]);
  assert.ok((body.rows.at(-1)?.[0] ?? 0) > head.lengthMs - 1000 && (body.rows[0]?.[0] ?? 9) < 200);
});

test("a spread is the middle one and the one that only one in twenty is worse than, and a slope needs points that differ", () => {
  const spread = createSpread();
  assert.equal(spread.read(), null);
  for (let one = 1; one <= 100; one += 1) spread.add(one);
  assert.deepEqual(spread.read(), { usual: 50, worst: 95, count: 100 });
  assert.equal(slopeOf([[1, 1]]), null);
  assert.equal(slopeOf([[1, 1], [1, 2]]), null);
  assert.deepEqual(slopeOf([[0, 10], [1, 8], [2, 6]]), { slope: -2, fit: 1 });
});

test("the store keeps the newest, reads them back after a restart, leaves out a damaged one, and lets one or all of them go", async (t) => {
  const { session, run, start, logs } = rig();
  start();
  run(2000);
  session.stop();
  const folder = join(await mkdtemp(join(tmpdir(), "drive-logs-")), "logs");
  t.after(() => rm(join(folder, ".."), { recursive: true, force: true }));
  const like = (index: number): DriveLog => {
    const log = structuredClone(logs[0] as DriveLog);
    return { ...log, head: { ...log.head, id: index.toString(16).padStart(8, "0"), started: new Date(index * 60_000).toISOString() } };
  };
  const store = createLogStore({ folder });
  assert.deepEqual(await store.list(), []);
  for (let index = 1; index <= mostLogs + 2; index += 1) await store.add(like(index));
  assert.equal((await readdir(folder)).length, mostLogs);
  const adding = store.add(like(mostLogs + 3));
  assert.equal((await store.list())[0]?.id, like(mostLogs + 3).head.id, "one that's still being saved is waited for, not left out");
  await adding;
  await store.remove(like(mostLogs + 3).head.id);
  await store.add(like(3));
  const bad: number[] = [];
  await writeFile(join(folder, "deadbeef.json"), "{}\n");
  const again = createLogStore({ folder, note: (count) => void bad.push(count) });
  const heads = await again.list();
  assert.deepEqual([heads.length, heads[0]?.id, heads.at(-1)?.id, bad], [mostLogs, like(mostLogs + 2).head.id, like(3).head.id, [1]]);
  assert.deepEqual(await again.get(like(5).head.id), like(5));
  assert.deepEqual([await again.remove(like(5).head.id), await again.remove(like(5).head.id), await again.get(like(5).head.id)], [true, false, null]);
  const personal = drivesPersonal(again, { forget: async () => {} }, { forget: async () => {} }, [folder]);
  assert.deepEqual([(await personal.count(new Date())).items, personal.shown?.()], [mostLogs - 1, true]);
  await personal.forget?.(new Date());
  assert.deepEqual([await again.list(), (await readdir(folder)).length, personal.shown?.()], [[], 0, false]);
});

test("the store: a drive Jarvis drove in keeps how much was his, one he didn't is written as it always was, and an odd one is left out", async (t) => {
  const { session, run, start, logs } = rig();
  start();
  run(2000);
  session.stop();
  start();
  run(100, { who: "Jarvis", go: false });
  run(2000, { who: "Jarvis" });
  session.stop();
  const folder = await mkdtemp(join(tmpdir(), "drive-logs-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const [plain, his] = logs as [DriveLog, DriveLog];
  const store = createLogStore({ folder });
  await store.add(plain);
  await store.add(his);
  const bad: number[] = [];
  await writeFile(join(folder, "0000beef.json"), `${JSON.stringify({ ...his.head, id: "0000beef", measured: { ...his.head.measured, himselfMs: "all" } })}\n${JSON.stringify(his.body)}\n`);
  await writeFile(join(folder, "0000feed.json"), `${JSON.stringify({ ...his.head, id: "0000feed", measured: { ...his.head.measured, herselfMs: 1 } })}\n${JSON.stringify(his.body)}\n`);
  const again = createLogStore({ folder, note: (count) => void bad.push(count) });
  assert.deepEqual([await again.list(), await again.get(his.head.id), bad], [[his.head, plain.head], his, [2]]);
  const always = ["back", "batteryLeast", "echoesHeard", "gapMs", "heldMs", "lateMs", "lost", "movingMs", "nearStops", "nearestMm", "picturesASecond", "reportsASecond", "sight", "starting", "stopping"];
  assert.deepEqual([Object.keys(plain.head.measured).sort(), Object.keys(his.head.measured).filter((name) => !always.includes(name)), plain.head.v, his.head.v], [always, ["himselfMs"], 1, 1]);
});

test("the store: the pretend robot's drives never push out the real one's, a clock put back never loses the newest, and one too big is refused", async (t) => {
  const { session, run, start, logs } = rig();
  start();
  run(2000);
  session.stop();
  const folder = await mkdtemp(join(tmpdir(), "drive-logs-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const like = (index: number, pretend: boolean): DriveLog => {
    const log = structuredClone(logs[0] as DriveLog);
    return { ...log, head: { ...log.head, pretend, id: index.toString(16).padStart(8, "0"), started: new Date(index * 60_000).toISOString() } };
  };
  const store = createLogStore({ folder });
  await store.add(like(1, false));
  for (let index = 1000; index < 1000 + mostLogs + 5; index += 1) await store.add(like(index, true));
  await store.add(like(2, true));
  const heads = await store.list();
  assert.deepEqual([heads.length, heads.filter((one) => !one.pretend).length, heads.some((one) => one.id === like(2, true).head.id)], [mostLogs + 1, 1, true]);
  const huge = like(3, false);
  huge.head.robot = "R".repeat(logMostBytes);
  await assert.rejects(store.add(huge), /too big/);
  assert.equal((await store.list()).length, mostLogs + 1);
});
