import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rmdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cantDrive, controlsFor, firstControls, noSticks, type Controls } from "./controls.js";
import { createDrive, learnAgainEvery, mostGaits, mostScreens, quietMs, readSticks, restingBelow, type DriveParts, type Ended, type Screen, type ToScreen } from "./drive.js";
import type { EvolverTask } from "./evolver.js";
import { plain } from "./gait.js";
import { createKeptControls, readControlsFile } from "./kept-controls.js";
import type { Robot } from "./model.js";
import { walker } from "./test-kit.js";

const gait = plain;

function walking(): Robot {
  const robot = walker();
  return { ...robot, brain: { kind: "pattern", hz: 1.5, waves: robot.joints.map(() => ({ amp: 0.5, phase: 0, mid: 0 })) } };
}

const saved = (id = "0000000a", robot = walking(), rev = 1) => ({ id, name: "Walker", rev, robot });

function driving(more: Partial<DriveParts> = {}) {
  const clock = { at: 1_000_000 };
  const on = { up: true, shut: false };
  const tasks: EvolverTask[] = [];
  const ended: Ended[] = [];
  const ticks: (() => void)[] = [];
  let keys = 0;
  const drive = createDrive({
    up: () => on.up,
    shut: () => on.shut,
    task: async (task) => (tasks.push(task), null),
    ended: (why) => void ended.push(why),
    now: () => clock.at,
    every: (_ms, work) => {
      ticks.push(work);
      return () => void ticks.splice(ticks.indexOf(work), 1);
    },
    key: () => (++keys).toString(16).padStart(8, "0"),
    ...more,
  });
  const screenOf = () => {
    const heard: ToScreen[] = [];
    const seen = { heard, beats: 0, closed: false };
    const screen: Screen = { send: (message) => void heard.push(message), beat: () => void (seen.beats += 1), close: () => void (seen.closed = true) };
    return { ...seen, get closed() { return seen.closed; }, get beats() { return seen.beats; }, leave: drive.screen(screen) };
  };
  return { drive, clock, on, tasks, ended, ticks, tick: () => ticks.forEach((work) => work()), screenOf };
}

test("a robot is driven until it's stopped, the page is left, guests or a lockdown come, or nothing is pressed for three minutes, and each tells the screen why and lets the pad know", async () => {
  for (const [why, end] of [
    ["stopped", (rig: ReturnType<typeof driving>) => void rig.drive.stop("stopped")],
    ["left", (rig: ReturnType<typeof driving>) => void (rig.on.up = false)],
    ["shut", (rig: ReturnType<typeof driving>) => void (rig.on.shut = true)],
    ["quiet", (rig: ReturnType<typeof driving>) => void (rig.clock.at += quietMs)],
  ] as const) {
    const rig = driving();
    assert.equal(rig.drive.current(), null);
    rig.drive.start(saved(), null);
    const before = await rig.drive.ask(-1, () => undefined, 0);
    assert.equal(before.on, true);
    const screen = rig.screenOf();
    rig.tick();
    assert.equal(rig.drive.current()?.robot.name, "Walker", "nothing ends it by itself");
    end(rig);
    rig.tick();
    assert.equal(rig.drive.current(), null, why);
    assert.deepEqual([screen.heard.at(-1), screen.closed, rig.ended, rig.ticks.length], [{ end: why }, true, [why], 0], why);
    const after = await rig.drive.ask(before.rev, () => undefined, 1);
    assert.deepEqual([after.on, after.rev > before.rev], [false, true], "the pad's next ask answers at once");
  }
});

test("only a stick that's really pushed, a new press of A or the phone's own word keeps a drive open: a pad left on its side at rest doesn't", () => {
  const rig = driving();
  rig.drive.start(saved(), null);
  const wait = quietMs - 1000;
  rig.clock.at += wait;
  rig.drive.sticks([0, 0.5, 0, 0, 0, 0], 0);
  rig.clock.at += wait;
  assert.ok(rig.drive.current() !== null, "a push");
  rig.drive.sticks([...noSticks], 1);
  rig.clock.at += wait;
  assert.ok(rig.drive.current() !== null, "a press of A");
  rig.drive.moving();
  rig.clock.at += wait;
  assert.ok(rig.drive.current() !== null, "a pad in the browser");
  rig.drive.sticks([restingBelow, -restingBelow, 0, 0, 0, 0], 1);
  rig.clock.at += 1000;
  assert.equal(rig.drive.current(), null, "a stick resting off its middle, and the same count of A again, are nothing pressed");
});

test("while the wall's menu or a question of Jarvis's is over a drive the pad is told to rest, the robot stands still, and it's the robot's again when that's gone", async () => {
  let held = false;
  const rig = driving({ held: () => held });
  rig.drive.look();
  rig.drive.start(saved(), null);
  const screen = rig.screenOf();
  assert.equal(rig.drive.sticks([0, 1, 0, 0, 0, 0], 2).on, true);
  const waiting = rig.drive.ask(rig.drive.sticks([0, 1, 0, 0, 0, 0], 2).rev, () => undefined);
  held = true;
  rig.drive.look();
  assert.equal((await waiting).on, false, "a pad that's waiting hears it at once");
  const pushed = () => screen.heard.filter((one) => "s" in one);
  assert.deepEqual(pushed().at(-1), { s: noSticks, a: 2 });
  const before = pushed().length;
  assert.equal(rig.drive.sticks([1, 1, 0, 0, 0, 0], 2).on, false);
  assert.equal(pushed().length, before, "a push that was already on its way goes nowhere");
  rig.drive.sticks([1, 1, 0, 0, 0, 0], 3);
  assert.deepEqual(pushed().at(-1), { s: noSticks, a: 3 }, "an A that was is told while the screen's still leaving them out, so it can't put the robot back later");
  assert.notEqual(rig.drive.current(), null, "and the drive isn't over");
  held = false;
  rig.tick();
  assert.equal(rig.drive.sticks([0, 1, 0, 0, 0, 0], 3).on, true);
  assert.deepEqual(pushed().at(-1), { s: [0, 1, 0, 0, 0, 0], a: 3 });
  rig.drive.stop("stopped");
  held = true;
  rig.drive.look();
  held = false;
  rig.drive.start(saved(), null);
  assert.equal(rig.drive.sticks([0, 1, 0, 0, 0, 0], 2).on, true, "one started afterwards isn't left resting");
});

test("the sticks go to every screen that follows it, are answered with whether to go on, and are never kept: a screen that joins later is told none of them", () => {
  const rig = driving();
  assert.deepEqual(rig.drive.sticks([0, 1, 0, 0, 0, 0], 0), { on: false, every: 25, rev: 0 }, "with nothing driven they go nowhere");
  const { key } = rig.drive.start(saved(), null);
  const first = rig.screenOf();
  assert.deepEqual(first.heard, [{ drive: key }, { pad: "there" }, { controls: firstControls(walking()) }]);
  assert.equal(rig.drive.sticks([0, 1, 0, 0, 0, 0], 0).on, true);
  rig.drive.sticks([0.25, -1, 0, 0, 0.5, 1], 2);
  assert.deepEqual(first.heard.slice(3), [{ s: [0, 1, 0, 0, 0, 0], a: 0 }, { s: [0.25, -1, 0, 0, 0.5, 1], a: 2 }]);
  const late = rig.screenOf();
  assert.equal(late.heard.some((one) => "s" in one), false);
  first.leave();
  rig.drive.sticks([0, 0, 0, 0, 0, 0], 2);
  assert.equal(first.heard.length, 5, "one that's gone hears no more");
  for (let at = 0; at < 10; at += 1) rig.tick();
  assert.equal(late.beats, 1, "a line now and then, so nothing between them calls it dead");
  for (let at = 0; at < mostScreens; at += 1) rig.screenOf();
  assert.equal(late.closed, true, "the oldest screen makes way, so they can't pile up");
});

test("a pad's ask waits until something's driven, and one that's waiting is a pad that's there; hanging up or falling silent is a pad that's gone", async () => {
  const rig = driving();
  assert.equal(rig.drive.pad(), "none");
  let leave: () => void = () => undefined;
  const waiting = rig.drive.ask(0, (gone) => void (leave = gone), 5_000);
  rig.clock.at += 60_000;
  assert.equal(rig.drive.pad(), "there", "waiting on the hub is being there, however long it takes");
  rig.drive.start(saved(), null);
  const told = await waiting;
  assert.deepEqual([told.on, told.every, told.rev], [true, 25, 1]);
  const screen = rig.screenOf();
  assert.deepEqual(screen.heard[1], { pad: "there" });
  rig.clock.at += 2_000;
  rig.tick();
  assert.deepEqual(screen.heard.at(-1), { pad: "none" }, "nothing sent for a second and a half");
  rig.drive.sticks([...noSticks], 0);
  assert.deepEqual(screen.heard.slice(-2), [{ pad: "there" }, { s: noSticks, a: 0 }]);
  rig.drive.stop("stopped");
  const again = rig.drive.ask(2, (gone) => void (leave = gone), 5_000);
  leave();
  await again;
  assert.equal(rig.drive.pad(), "none", "a lead pulled out is known at once");
  rig.drive.pressed();
  assert.equal(rig.drive.pad(), "none", "its service can send sticks, it has already, so a press in a gap never says to install it again");
  const old = driving();
  old.drive.pressed();
  assert.equal(old.drive.pad(), "old", "a pad whose buttons arrive but never asks has a service from before this");
});

test("a robot with legs has its walk worked out once by the evolver for that robot as it is, and changing what moves it works it out again", async () => {
  const tasks: EvolverTask[] = [];
  const rig = driving({ task: async (task) => (tasks.push(task), { gait }) });
  const legs = saved();
  rig.drive.start(legs, null);
  const screen = rig.screenOf();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([tasks.length, tasks[0].kind, (tasks[0] as { walkers: boolean[] }).walkers], [1, "gait", [true, true]]);
  assert.deepEqual(screen.heard.at(-1), { gait });
  assert.deepEqual(rig.screenOf().heard.at(-1), { gait }, "a screen that joins later has it too");
  rig.drive.start(legs, null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tasks.length, 1, "kept while the hub's up");
  rig.drive.start({ ...legs, rev: 2 }, null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tasks.length, 2, "a robot that's changed is another robot");
  const other: Controls = { hipl: { to: "ry", flip: false } };
  rig.drive.controls("0000000a", other);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([tasks.length, (tasks[2] as { walkers: boolean[] }).walkers], [3, [false, true]]);
  const wheels = walking();
  wheels.joints = wheels.joints.map((joint) => ({ ...joint, kind: "spin", motor: "tt" }));
  rig.drive.start(saved("0000000b", wheels), null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tasks.length, 3, "wheels need no walk");
  for (let at = 0; at < mostGaits + 2; at += 1) rig.drive.start({ ...legs, rev: 10 + at }, null);
  await new Promise((resolve) => setImmediate(resolve));
  const had = tasks.length;
  rig.drive.start({ ...legs, rev: 10 }, null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(tasks.length, had + 1, "only so many are kept");
});

test("an evolver that doesn't answer, or answers with rubbish, leaves the robot driven by its own beat, and an answer for a drive that's over goes nowhere", async () => {
  for (const answer of [null, {}, { gait: { ...plain, left: { ...plain.left, beat: 9 } } }, { gait: "x" }]) {
    const rig = driving({ task: async () => answer });
    rig.drive.start(saved(), null);
    const screen = rig.screenOf();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual([rig.drive.current()?.gait, screen.heard.filter((one) => "gait" in one)], [null, [{ gait: null }]], `${JSON.stringify(answer)}: the screen is told not to wait`);
  }
  const answers: (Record<string, unknown> | null)[] = [null, null, { gait }];
  let asked = 0;
  const later = driving({ task: async () => answers[asked++] ?? null });
  later.drive.start(saved(), null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(later.screenOf().heard.at(-1), { gait: null }, "one that joins later is told too");
  const screenLater = later.screenOf();
  for (let at = 0; at < learnAgainEvery * 3; at += 1) {
    later.tick();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.deepEqual([asked, later.drive.current()?.gait, screenLater.heard.at(-1)], [3, gait, { gait }], "and it's asked again now and then until it's worked out: a run waits while Jarvis talks, and that's when he's just been asked");
  let answer: (value: Record<string, unknown>) => void = () => undefined;
  const slow = driving({ task: () => new Promise((resolve) => void (answer = resolve)) });
  slow.drive.start(saved(), null);
  const then = answer;
  slow.drive.start({ ...saved("0000000b"), name: "Next" }, null);
  const screen = slow.screenOf();
  then({ gait });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([slow.drive.current()?.gait, screen.heard.some((one) => "gait" in one)], [null, false]);
  const nextAnswer = answer;
  slow.drive.start({ ...saved(), rev: 5 }, null);
  const forBoth = answer;
  assert.notEqual(forBoth, nextAnswer);
  const told = slow.screenOf();
  slow.drive.controls("0000000a", { hipl: { to: "ry", flip: false } });
  assert.notEqual(answer, forBoth, "another set of legs walking is another question");
  forBoth({});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(told.heard.some((one) => "gait" in one), false, "nor is one that says it couldn't");
  slow.drive.controls("0000000a", null);
  const again = answer;
  slow.drive.controls("0000000a", { hipl: { to: "ry", flip: false } });
  again({ gait: { ...gait, ahead: { ...gait.ahead, beat: 0.5 } } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(slow.drive.current()?.gait, null, "an answer for legs that no longer all walk isn't used");
  answer({ gait });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(slow.drive.current()?.gait, gait);
  const broken = driving({ task: async () => Promise.reject(new Error("down")) });
  broken.drive.start(saved(), null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(broken.drive.current() !== null);
});

test("a change on the phone reaches the robot being driven and no other, and one that would leave nothing to drive waits for the next time", () => {
  const rig = driving();
  rig.drive.start(saved(), null);
  const screen = rig.screenOf();
  const next: Controls = { hipl: { to: "rx", flip: true }, hipr: { to: "walk", flip: false } };
  rig.drive.controls("0000000b", next);
  assert.equal(screen.heard.length, 3, "another robot's");
  rig.drive.controls("0000000a", next);
  assert.deepEqual([screen.heard.at(-1), rig.drive.current()?.controls], [{ controls: next }, next]);
  rig.drive.controls("0000000a", { hipl: { to: "none", flip: false }, hipr: { to: "none", flip: false } });
  assert.deepEqual(rig.drive.current()?.controls, next);
});

test("the sticks are six numbers in their range and a count of A, and nothing else is taken", () => {
  assert.deepEqual(readSticks({ s: [-1, 1, 0.5, -0.5, 0, 1], a: 3 }), { sticks: [-1, 1, 0.5, -0.5, 0, 1], again: 3, held: null });
  assert.equal(readSticks({ s: [0, 0, 0, 0, 0, 0], a: 0, b: 31 })?.held, 31);
  for (const b of [-1, 32, 0.5, "1", null, true]) assert.equal(readSticks({ s: [0, 0, 0, 0, 0, 0], a: 0, b }), null, JSON.stringify(b));
  for (const bad of [null, [], {}, { s: [0, 0, 0, 0, 0, 0] }, { s: [0, 0, 0, 0, 0], a: 0 }, { s: [0, 0, 0, 0, 0, 0, 0], a: 0 }, { s: [1.01, 0, 0, 0, 0, 0], a: 0 }, { s: [0, 0, 0, 0, -0.1, 0], a: 0 }, { s: [0, "1", 0, 0, 0, 0], a: 0 }, { s: [0, null, 0, 0, 0, 0], a: 0 }, { s: [0, 0, 0, 0, 0, 0], a: -1 }, { s: [0, 0, 0, 0, 0, 0], a: 1.5 }, { s: [0, 0, 0, 0, 0, 0], a: 0, name: "x" }]) assert.equal(readSticks(bad), null, JSON.stringify(bad));
});

test("what each robot's sticks do is kept in a file of its own that only the hub can read, survives a restart, and a damaged one starts again without stopping anything", async () => {
  const folder = await mkdtemp(join(tmpdir(), "robots-controls-"));
  const file = join(folder, "robots-controls.json");
  const kept = createKeptControls({ file });
  assert.equal(await kept.of("0000000a"), null);
  const own: Controls = { hipl: { to: "rx", flip: true } };
  await kept.set("0000000a", own);
  await kept.set("0000000b", { hipr: { to: "none", flip: false } });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await createKeptControls({ file }).of("0000000a"), own);
  await kept.set("0000000b", null);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { "0000000a": own });
  await kept.forget();
  assert.deepEqual([await kept.of("0000000a"), JSON.parse(await readFile(file, "utf8"))], [null, {}]);
  const notes: object[] = [];
  await writeFile(file, "{nope");
  assert.equal(await createKeptControls({ file, note: (facts) => void notes.push(facts) }).of("0000000a"), null);
  assert.deepEqual(notes, [{ event: "controls not read" }]);
  assert.equal(await readFile(`${file}.bad`, "utf8"), "{nope", "it's put to one side, so the next change to a stick doesn't write over it");
  const next = createKeptControls({ file });
  await next.set("0000000a", own);
  assert.deepEqual([JSON.parse(await readFile(file, "utf8")), await readFile(`${file}.bad`, "utf8")], [{ "0000000a": own }, "{nope"]);
  await next.forget();
  await assert.rejects(readFile(`${file}.bad`, "utf8"), "forgetting takes that with it");
  const shut = join(folder, "folder.json");
  await mkdir(shut);
  const closed = createKeptControls({ file: shut });
  assert.equal(await closed.of("0000000a"), null);
  await assert.rejects(closed.set("0000000a", own), /isn't written over/, "and one that can't be opened at all is left alone");
  await assert.rejects(closed.forget(), "and is never said to be forgotten");
  await rmdir(shut);
  await writeFile(shut, JSON.stringify({ "0000000a": own }));
  assert.deepEqual(await closed.of("0000000a"), own, "and read as soon as it can be, not remembered as empty");
  const stuck = join(folder, "stuck.json");
  await writeFile(stuck, "{nope");
  await mkdir(join(`${stuck}.bad`, "full"), { recursive: true });
  const unmoved = createKeptControls({ file: stuck });
  assert.equal(await unmoved.of("0000000a"), null);
  await assert.rejects(unmoved.set("0000000a", own), /isn't written over/, "nor is a damaged one that can't be put to one side");
  assert.equal(await readFile(stuck, "utf8"), "{nope");
  assert.deepEqual(readControlsFile(JSON.stringify({ "0000000a": own, nope: own, "0000000c": { hipl: { to: "fly", flip: true } } })), { whole: false, all: new Map([["0000000a", own]]) }, "only what reads whole is used");
});

test("a sticks file with one robot's part damaged keeps the others' and is put to one side whole, so the next change doesn't write over the damaged one", async () => {
  const folder = await mkdtemp(join(tmpdir(), "robots-controls-"));
  const file = join(folder, "robots-controls.json");
  const own: Controls = { hipl: { to: "rx", flip: true } };
  const damaged = JSON.stringify({ "0000000a": own, "0000000b": { hipl: { to: "rx", flip: "yes" } } });
  await writeFile(file, damaged);
  let told = 0;
  const kept = createKeptControls({ file, note: () => void (told += 1) });
  assert.deepEqual(await Promise.all([kept.of("0000000a"), kept.of("0000000b"), kept.of("0000000a")]), [own, null, own]);
  assert.equal(told, 1, "three asks at once are one read, so none finds the file half way to being put aside");
  assert.deepEqual([await readFile(`${file}.bad`, "utf8"), JSON.parse(await readFile(file, "utf8"))], [damaged, { "0000000a": own }]);
  await kept.set("0000000c", own);
  assert.deepEqual([await readFile(`${file}.bad`, "utf8"), JSON.parse(await readFile(file, "utf8"))], [damaged, { "0000000a": own, "0000000c": own }]);
  assert.deepEqual(await createKeptControls({ file }).of("0000000a"), own, "a restart finds nothing wrong");
  assert.equal(await readFile(`${file}.bad`, "utf8"), damaged);
});

test("what's kept for a motor the robot no longer has, or a way that motor can't move, is passed over and that motor is as it starts", () => {
  const robot = walking();
  assert.deepEqual(controlsFor(robot, { gone: { to: "rx", flip: true }, hipl: { to: "left", flip: true }, hipr: { to: "ry", flip: true } }), { hipl: { to: "walk", flip: false }, hipr: { to: "ry", flip: true } });
  assert.equal(cantDrive(robot, controlsFor(robot, null)), null);
});
