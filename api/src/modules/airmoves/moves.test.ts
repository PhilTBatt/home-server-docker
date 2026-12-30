import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { MoveRef, RunDone } from "../gadgets/moves.js";
import { answerMs, createAirMoves, doesNothing, drivingSaid, enoughSaid, fullSaid, lessonMs, mostMoves, mostTakes, needs, noneSaid, notKeptSaid, readDoes, readDrawn, readName, shortSaid, unsureSaid, wordsOf, type AirDoes, type From } from "./moves.js";
import { drawnShape, type ShapeName } from "./test-shapes.js";

const lights: MoveRef = { move: "lights-switch" };

async function hub(more: Partial<AirDoes> = {}) {
  const file = more.file ?? join(await mkdtemp(join(tmpdir(), "air-")), "in", "air-moves.json");
  const ran: string[] = [], told: string[] = [];
  const state = { at: 1000, driving: false, done: { ok: true, said: "Lights off" } as RunDone };
  const air = createAirMoves({ file, now: () => state.at, driving: () => state.driving, tell: (words) => void told.push(words), title: (page) => (page === "weather" ? "Weather" : undefined), run: async (ref, from, name) => (ran.push(`${ref.move} ${from.id} ${name}`), state.done), ...more });
  await air.load();
  let n = 0;
  const draw = (name: ShapeName, goes: number, from: From = "nunchuk") => air.drawn({ who: from, id: `${from}-1`, name: from }, { boot: "0a1b2c3d", n: (n += 1), from, every: 20, felt: drawnShape(name, { goes }) });
  const teach = async (id: string, name: ShapeName, from: From = "nunchuk") => {
    air.lesson(id, true);
    for (let goes = 1; goes <= needs; goes += 1) await draw(name, goes, from);
    air.lesson(id, false);
  };
  return { air, file, ran, told, state, draw, teach };
}

test("five goes teach a move, nothing runs in the lesson, and then drawing it runs what was picked", async () => {
  const it = await hub();
  assert.equal(await it.air.add("Circle", lights), "done");
  assert.equal((await it.draw("circle", 9)).said, noneSaid);
  assert.equal(it.air.lesson("m1", true), "done");
  const said = [];
  for (let goes = 1; goes <= needs; goes += 1) said.push((await it.draw("circle", goes)).said);
  assert.deepEqual(said, ["Got it. 4 more", "Got it. 3 more", "Got it. 2 more", "Got it. 1 more", enoughSaid]);
  assert.equal(it.told.at(-1), `Circle: ${enoughSaid}`);
  assert.deepEqual([it.ran, it.air.view().lesson?.taken, it.air.view().moves[0]?.ready, it.air.view().moves[0]?.shape?.length], [[], needs, true, 24]);
  it.air.lesson("m1", false);
  assert.deepEqual(await it.draw("circle", 8), { did: "ran", ok: true, said: "Circle: Lights off", move: "m1" });
  assert.deepEqual(it.ran, ["lights-switch nunchuk-1 Circle"]);
  assert.deepEqual([(await it.draw("zigzag", 8)).did, it.told.at(-1), it.air.view().last?.said], ["unsure", unsureSaid, unsureSaid]);
  assert.equal(it.ran.length, 1);
});

test("a glove or a sensor in the room learns the same move its own way, and one's recordings are never used for another", async () => {
  const it = await hub();
  await it.air.add("Circle", lights);
  await it.teach("m1", "circle");
  assert.equal((await it.draw("circle", 8, "hand")).said, noneSaid);
  await it.teach("m1", "slash", "hand");
  assert.deepEqual(it.air.view().moves[0]?.takes, { nunchuk: needs, hand: needs });
  assert.deepEqual([(await it.draw("slash", 8, "hand")).move, (await it.draw("slash", 8)).move, (await it.draw("circle", 8)).move, (await it.draw("circle", 8, "hand")).move], ["m1", null, "m1", null]);
  assert.deepEqual(it.ran, ["lights-switch hand-1 Circle", "lights-switch nunchuk-1 Circle"]);
});

test("a move sent twice runs once and is answered the same, even while the first is still running", async () => {
  let done: (said: RunDone) => void = () => undefined;
  let runs = 0;
  const it = await hub({ run: () => ((runs += 1), new Promise((then) => (done = then))) });
  await it.air.add("Circle", lights);
  await it.teach("m1", "circle");
  const who = { who: "a", id: "a", name: "a" };
  const move = { boot: "0a1b2c3d", n: 50, from: "nunchuk" as const, every: 20, felt: drawnShape("circle", { goes: 9 }) };
  const both = [it.air.drawn(who, move), it.air.drawn(who, move)];
  await new Promise(setImmediate);
  done({ ok: true, said: "Lights off" });
  const [first, second] = await Promise.all(both);
  assert.deepEqual([runs, second], [1, first]);
  void it.air.drawn(who, { ...move, boot: "ffffffff" });
  await new Promise(setImmediate);
  assert.equal(runs, 2);
  done({ ok: true, said: "" });
});

test("a slow one is answered before it's done, so the Nunchuk isn't kept waiting, and how it went is there after", async () => {
  let done: (said: RunDone) => void = () => undefined;
  const it = await hub({ run: () => new Promise((then) => (done = then)) });
  await it.air.add("Circle", { move: "music-next" });
  await it.teach("m1", "circle");
  const from = Date.now();
  const first = await it.draw("circle", 8);
  assert.ok(Date.now() - from < answerMs + 400);
  assert.deepEqual([first.did, first.ok, first.move], ["ran", true, "m1"]);
  done({ ok: false, why: "failed", said: "Spotify didn't answer" });
  await new Promise(setImmediate);
  assert.deepEqual([it.air.view().last?.did, it.air.view().last?.said], ["failed", "Circle: Spotify didn't answer"]);
});

test("driving, a twitch, a move with nothing picked and one that fails each say so and run nothing more", async () => {
  const it = await hub();
  await it.air.add("Circle", null);
  await it.teach("m1", "circle");
  assert.deepEqual([(await it.draw("circle", 8)).said, it.told.at(-1), it.ran], ["Circle: does nothing yet", "Circle: does nothing yet", []]);
  await it.air.change("m1", { does: lights });
  it.state.driving = true;
  assert.deepEqual([(await it.draw("circle", 8)).said, it.told.at(-1), it.ran], [drivingSaid, drivingSaid, []]);
  it.state.driving = false;
  const twitch = await it.air.drawn({ who: "x", id: "x", name: "x" }, { boot: "0a1b2c3d", n: 1, from: "nunchuk", every: 20, felt: [[1, 1, 1]] });
  assert.deepEqual([twitch.did, twitch.said, it.ran], ["short", shortSaid, []]);
  it.state.done = { ok: false, why: "failed", said: "The lights didn't answer" };
  assert.deepEqual(await it.draw("circle", 8), { did: "failed", ok: false, said: "Circle: The lights didn't answer", move: "m1" });
});

test("a lesson ends by itself two minutes after the last thing drawn, and when there's no more room", async () => {
  const it = await hub();
  await it.air.add("Circle", lights);
  it.air.lesson("m1", true);
  it.state.at += lessonMs - 1;
  await it.draw("circle", 1);
  it.state.at += lessonMs - 1;
  assert.equal(it.air.view().lesson?.taken, 1);
  it.state.at += 1;
  assert.equal(it.air.view().lesson, null);
  await it.draw("circle", 2);
  assert.deepEqual(it.air.view().moves[0]?.takes, { nunchuk: 1 });
  it.air.lesson("m1", true);
  for (let goes = 2; goes <= mostTakes; goes += 1) await it.draw("circle", goes);
  assert.deepEqual([it.air.view().lesson, it.air.view().moves[0]?.takes, it.air.lesson("m1", true)], [null, { nunchuk: mostTakes }, "done"]);
  assert.equal((await it.draw("circle", 1)).said, fullSaid);
  assert.deepEqual([(await it.draw("circle", 1, "glove")).did, it.air.view().moves[0]?.takes], ["taught", { nunchuk: mostTakes, glove: 1 }]);
  for (const from of ["glove", "hand"] as const) for (let goes = 1; goes <= mostTakes; goes += 1) await it.draw("circle", goes, from);
  it.air.lesson("m1", true);
  for (let goes = 1; goes <= mostTakes; goes += 1) await it.draw("circle", goes, "hand");
  assert.equal(it.air.lesson("m1", true), "full");
  assert.equal(await it.air.forget("m1", "last"), "done");
  assert.deepEqual(it.air.view().moves[0]?.takes, { nunchuk: mostTakes, glove: mostTakes, hand: mostTakes - 1 });
  assert.equal(await it.air.forget("m1", "all"), "done");
  assert.deepEqual([it.air.view().moves[0]?.takes, it.air.view().moves[0]?.shape, it.air.view().moves[0]?.ready], [{}, null, false]);
});

test("moves are kept in a file only the hub can read, and come back after a restart", async () => {
  const it = await hub();
  await it.air.add("Circle", { move: "open-page", with: "weather" });
  await it.teach("m1", "circle");
  assert.equal((await stat(it.file)).mode & 0o777, 0o600);
  const again = await hub({ file: it.file });
  assert.deepEqual([again.air.view().moves, again.air.view().moves[0]?.words], [it.air.view().moves, "Open a page: Weather"]);
  assert.equal((await again.draw("circle", 9)).move, "m1");
});

test("a damaged file is left alone: no moves, and none can be added over it", async () => {
  const it = await hub();
  await it.air.add("Circle", lights);
  const notes: string[] = [];
  for (const bad of ["{ not json", '{"v":2,"moves":[]}', '{"v":1,"moves":[{"id":"m1","name":"Circle","does":null,"takes":[{"from":"nunchuk","felt":[[1,2,300]]}]}]}']) {
    await writeFile(it.file, bad);
    const again = await hub({ file: it.file, note: (line) => void notes.push(line) });
    assert.deepEqual([again.air.view().moves, again.air.view().damaged, await again.air.add("Slash", null), await readFile(it.file, "utf8")], [[], true, "not saved", bad]);
  }
  assert.equal(notes.length, 3);
});

test("a recording that can't be saved isn't counted, and nothing changes when a save fails", async () => {
  let broken = false;
  const it = await hub({ save: async () => (broken ? Promise.reject(new Error("full")) : undefined) });
  await it.air.add("Circle", lights);
  it.air.lesson("m1", true);
  broken = true;
  assert.deepEqual([(await it.draw("circle", 1)).said, it.air.view().moves[0]?.takes, await it.air.remove("m1"), it.air.view().moves.length], [notKeptSaid, {}, "not saved", 1]);
});

test("names are one each and there's room for twelve", async () => {
  const it = await hub();
  for (let at = 1; at <= mostMoves; at += 1) assert.equal(await it.air.add(`Move ${String(at)}`, null), "done");
  assert.deepEqual([await it.air.add("One more", null), await it.air.change("m2", { name: "move 1" }), await it.air.change("m2", { name: "MOVE 2" }), await it.air.change("m99", { name: "Gone" })], ["full", "name taken", "done", "unknown"]);
  assert.deepEqual([await it.air.remove("m2"), await it.air.add("move 1", null), await it.air.add("One more", null), it.air.lesson("m2", true)], ["done", "name taken", "done", "unknown"]);
});

test("two moves drawn the same way are named as alike", async () => {
  const it = await hub();
  await it.air.add("Circle", null);
  await it.air.add("Ring", null);
  await it.teach("m1", "circle");
  await it.teach("m2", "circle");
  assert.deepEqual(it.air.view().alike, [["m1", "m2"]]);
});

test("what a gadget may send, what a move may be called and what it may do", () => {
  const good = { v: 1, boot: "0a1b2c3d", n: 1, from: "nunchuk", every: 20, felt: [[1, -127, 127]] };
  assert.deepEqual(readDrawn(good), { boot: "0a1b2c3d", n: 1, from: "nunchuk", every: 20, felt: [[1, -127, 127]] });
  for (const bad of [null, [], { ...good, v: 2 }, { ...good, more: 1 }, { ...good, boot: "0A1B2C3D" }, { ...good, n: -1 }, { ...good, n: 1.5 }, { ...good, from: "foot" }, { ...good, every: 9 }, { ...good, every: 51 }, { ...good, felt: [[1, 2]] }, { ...good, felt: [[1, 2, 128]] }, { ...good, felt: [[1, 2, 0.5]] }, { ...good, felt: Array.from({ length: 201 }, () => [0, 0, 0]) }]) assert.equal(readDrawn(bad), null, JSON.stringify(bad)?.slice(0, 80));
  assert.deepEqual([readName("  Big   circle "), readName(""), readName("x".repeat(24)), readName("x".repeat(25)), readName(4)], ["Big circle", null, "x".repeat(24), null, null]);
  assert.deepEqual([readDoes(null), readDoes(lights), readDoes({ move: "talk" }), readDoes({ move: "front-door" }), readDoes("lights-switch")], [null, lights, undefined, undefined, undefined]);
  assert.deepEqual([wordsOf(null, () => undefined), wordsOf(lights, () => undefined).length > 0], [doesNothing, true]);
});
