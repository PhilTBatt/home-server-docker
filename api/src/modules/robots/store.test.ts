import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { challengeOf, type Challenge } from "./challenges.js";
import { createRobotStore, mostRobots, ranked, readRobotsFile, RobotsFileBad, RobotsFull, Stale, triesEach } from "./store.js";
import { ids, walker } from "./test-kit.js";

const at = new Date("2026-12-24T03:00:00.000Z");

async function made() {
  const file = join(await mkdtemp(join(tmpdir(), "robots-store-")), "robots.json");
  return { file, store: createRobotStore({ file, newId: ids() }) };
}

test("a saved robot is kept with a rev that goes up, opened when it's added, copied under a new name and removed", async () => {
  const { file, store } = await made();
  const first = await store.add("Walker", walker(), at);
  assert.deepEqual([first.id, first.rev, (await store.list()).open], ["00000001", 1, "00000001"]);
  const saved = await store.save(first.id, { name: "Walker two" }, 1, at);
  assert.deepEqual([saved?.rev, saved?.name], [2, "Walker two"]);
  await assert.rejects(store.save(first.id, { name: "Late" }, 1, at), Stale);
  const copy = await store.copy(first.id, at);
  assert.equal(copy?.name, "Copy of Walker two");
  assert.deepEqual((await store.things()).map((one) => one.name), ["Walker two", "Copy of Walker two"]);
  assert.equal(await store.remove(first.id), true);
  assert.deepEqual([(await store.list()).open, await store.get(first.id), await store.remove(first.id)], [null, null, false]);
  assert.notEqual(readRobotsFile(await readFile(file, "utf8")), null);
});

test("the file is read strictly: one wrong key, a robot the model refuses or an open id that isn't there and nothing is changed", async () => {
  const { file, store } = await made();
  await store.add("Walker", walker(), at);
  const good = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
  for (const broken of [{ ...good, extra: 1 }, { ...good, open: "ffffffff" }, { ...good, robots: [{ ...(good.robots as object[])[0], robot: { v: 2 } }] }]) {
    await writeFile(file, JSON.stringify(broken));
    const again = createRobotStore({ file });
    assert.deepEqual((await again.list()).robots, []);
    await assert.rejects(again.things(), RobotsFileBad, "a project is told they can't be read, not that they've gone");
    await assert.rejects(again.add("New", walker(), at), RobotsFileBad);
    assert.equal(await readFile(file, "utf8"), JSON.stringify(broken));
  }
});

test("at most thirty robots are kept", async () => {
  const { store } = await made();
  for (let n = 0; n < mostRobots; n += 1) await store.add(`Robot ${n}`, walker(), at);
  await assert.rejects(store.add("One more", walker(), at), RobotsFull);
});

test("a challenge keeps its ten best tries, best first, the right way round for the challenge", async () => {
  const { store } = await made();
  const sprint = challengeOf("sprint") as Challenge;
  for (let n = 0; n < triesEach + 2; n += 1) await store.addTry({ challenge: "sprint", who: n % 2 === 0 ? "you" : "evolver", name: "Walker", score: 10 - n * 0.5, facts: "", at: at.toISOString(), robot: walker() });
  const slow = await store.addTry({ challenge: "sprint", who: "you", name: "Walker", score: 99, facts: "", at: at.toISOString(), robot: walker() });
  assert.equal(slow?.place, -1, "a try that doesn't make the ten isn't kept");
  const board = ranked(await store.tries(), sprint);
  assert.equal(board.length, triesEach);
  assert.deepEqual([board[0]?.score, board[triesEach - 1]?.score], [4.5, 9], "less is better for a sprint");
  await store.addTry({ challenge: "push", who: "you", name: "Walker", score: 3, facts: "", at: at.toISOString(), robot: walker() });
  const best = await store.addTry({ challenge: "push", who: "you", name: "Walker", score: 7, facts: "", at: at.toISOString(), robot: walker() });
  assert.equal(best?.place, 0, "more is better for staying up");
  assert.equal(await store.forget(), 12);
  assert.deepEqual([(await store.list()).robots, await store.tries()], [[], []]);
});
