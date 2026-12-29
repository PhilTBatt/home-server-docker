import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createKeptBest } from "./kept.js";
import { bothTaken, createMaze, keepEveryMs, mazeNotUp, playingShownMs, readSay, unheardMs, unusedMs } from "./maze.js";

function table(best: number | null = null) {
  const state = { at: 1_000_000, open: 1 as number | null, best, guest: false, kept: [] as number[], seed: 0 };
  const maze = createMaze({
    now: () => state.at,
    open: () => state.open,
    keep: (_at, until) => void state.kept.push(until),
    guest: () => state.guest,
    seed: () => ++state.seed,
    best: { now: () => state.best, beat: (ms) => state.best !== null && ms >= state.best ? false : ((state.best = ms), true) },
  });
  return { state, maze, wait: (ms: number) => void (state.at += ms) };
}

test("one marble while one Nunchuk's in use, and Z on a second makes it a race in one new maze", () => {
  const { maze, wait } = table();
  maze.hold("a", 1, 0);
  assert.deepEqual([maze.view().round, maze.view().holds], [null, []], "holding one starts nothing");
  assert.equal(maze.tap("a").ok, true);
  maze.hold("b", 1, 1);
  maze.hold("a", 0.5, -2);
  assert.deepEqual([maze.view().round, maze.view().holds], [{ n: 1, seed: 1, ageMs: 0, slots: [1] }, [{ slot: 1, x: 0.5, y: -1, heardMs: 0 }]], "the other one's only lying there");
  wait(300);
  maze.tap("b");
  assert.deepEqual([maze.view().round?.n, maze.view().round?.slots], [2, [1, 2]]);
  wait(300);
  maze.tap("a");
  assert.equal(maze.view().round?.n, 2, "both pressing Z at once is one new maze");
  wait(2_000);
  maze.tap("a");
  assert.equal(maze.view().round?.n, 3);
  assert.deepEqual(maze.tap("c"), { ok: false, why: "nothing there", said: bothTaken });
});

test("nothing counts while another page is up, and the page shutting forgets who was playing", () => {
  const { state, maze } = table();
  maze.tap("a");
  state.open = null;
  assert.deepEqual(maze.tap("a"), { ok: false, why: "nothing there", said: mazeNotUp });
  assert.equal(maze.up(), false);
  state.open = 2;
  maze.hold("a", 1, 1);
  assert.deepEqual([maze.view().round, maze.view().holds], [null, []]);
});

test("the second drops out when it's gone quiet or been left lying still, and somebody by himself never does", () => {
  const quiet = table();
  quiet.maze.tap("a");
  quiet.maze.tap("b");
  quiet.wait(unheardMs);
  quiet.maze.hold("a", 0.5, 0);
  assert.deepEqual([quiet.maze.view().holds.map((one) => one.slot), quiet.maze.view().round?.slots], [[1], [1]]);
  quiet.wait(unusedMs * 2);
  assert.equal(quiet.maze.view().holds.length, 1);
  const still = table();
  still.maze.tap("a");
  still.maze.tap("b");
  for (let gone = 0; gone <= unusedMs; gone += 1_000) {
    still.wait(1_000);
    still.maze.hold("a", gone % 2_000 === 0 ? 0.5 : -0.5, 0);
    still.maze.hold("b", 0.01 * (gone % 3_000 === 0 ? 1 : -1), 0);
  }
  assert.deepEqual(still.maze.view().holds.map((one) => one.slot), [1]);
});

test("the page is kept up only by somebody playing, not by one lying on the table", () => {
  const { state, maze, wait } = table();
  maze.tap("a");
  assert.deepEqual(state.kept, [state.at + playingShownMs]);
  wait(keepEveryMs);
  maze.hold("a", 0.02, 0.02);
  assert.equal(state.kept.length, 1);
  maze.hold("a", 0.4, 0);
  maze.hold("a", -0.4, 0);
  assert.equal(state.kept.length, 2, "and it's asked for at most every few seconds");
});

test("the first one home wins that maze and no other, in a time it can really have taken, and a better one is kept, but never a guest's", () => {
  const { state, maze, wait } = table(9_000);
  maze.tap("a");
  maze.tap("b");
  wait(8_000);
  const { n } = maze.view().round ?? assert.fail();
  for (const wrong of [{ done: n - 1, slot: 1, ms: 5_000 }, { done: n, slot: 1, ms: 900 }, { done: n, slot: 1, ms: 9_500 }]) assert.equal(maze.say(wrong), false, JSON.stringify(wrong));
  assert.equal(maze.say({ done: n, slot: 2, ms: 7_000 }), true);
  assert.deepEqual([maze.view().won, maze.view().best], [{ slot: 2, ms: 7_000, best: true }, 7_000]);
  assert.equal(maze.say({ done: n, slot: 1, ms: 6_000 }), false);
  maze.tap("a");
  assert.equal(maze.view().won, null);
  wait(6_000);
  state.guest = true;
  assert.equal(maze.say({ done: n + 1, slot: 1, ms: 5_000 }), true);
  assert.deepEqual([maze.view().won, state.best], [{ slot: 1, ms: 5_000, best: false }, 7_000]);
});

test("a laptop's keys play as a marble too, and asking to start the same maze twice starts one", () => {
  const { maze } = table();
  assert.equal(maze.say({ start: 0 }), true);
  assert.equal(maze.say({ start: 0 }), false);
  assert.deepEqual([maze.view().round?.n, maze.view().holds], [1, [{ slot: 1, x: 0, y: 0, heardMs: 0, keys: true }]]);
});

test("what a page may say has an exact shape", () => {
  assert.deepEqual([readSay("start:0"), readSay("done:3:2:21400")], [{ start: 0 }, { done: 3, slot: 2, ms: 21_400 }]);
  for (const text of ["", "start", "start:-1", "done:1:3:5000", "done:1:1:5e3", "done:1:1:5000:1", "stop:1"]) assert.equal(readSay(text), null, text);
});

test("somebody waiting is told at once when a hold changes, and not when it's the same", async () => {
  const { maze } = table();
  maze.tap("a");
  const { seq } = maze.view();
  let told = false;
  const waiting = maze.waitForChange(seq, 5_000, new AbortController().signal).then(() => (told = true));
  maze.hold("a", 0, 0);
  await new Promise((done) => setImmediate(done));
  assert.equal(told, false);
  maze.hold("a", 0.3, 0);
  await waiting;
});

test("the best time is there after a restart, only a better one replaces it, and a file that can't be read starts with none and says so", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "maze-")), "maze.json");
  const first = createKeptBest({ file });
  await first.load();
  assert.deepEqual([first.now(), first.beat(20_000), first.beat(21_000), first.beat(19_000)], [null, true, false, true]);
  await first.settled();
  assert.equal(await readFile(file, "utf8"), '{"bestMs":19000}\n');
  const again = createKeptBest({ file });
  await again.load();
  assert.equal(again.now(), 19_000);
  for (const text of ["{ broken", '{"bestMs":5}', '{"bestMs":20000,"who":"me"}', `{"bestMs":20000${" ".repeat(200)}}`]) {
    await writeFile(file, text);
    const lines: string[] = [];
    const damaged = createKeptBest({ file, note: (line) => lines.push(line) });
    await damaged.load();
    assert.deepEqual([damaged.now(), lines.length], [null, 1], text);
  }
  const lines: string[] = [];
  const full = createKeptBest({ file, save: async () => Promise.reject(new Error("full")), note: (line) => lines.push(line) });
  assert.equal(full.beat(18_000), true);
  await full.settled();
  assert.deepEqual([full.now(), lines.length], [18_000, 1]);
});
