// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBenchTurn, readTurn, turnAgainMs } from "./wall-bench-turn.js";

const settle = async () => {
  for (let one = 0; one < 30; one += 1) await Promise.resolve();
};

function rig() {
  /** @type {{ address: string, answer: (status: number, body: unknown) => void, signal: AbortSignal }[]} */
  const asks = [];
  /** @type {{ run: () => void, ms: number }[]} */
  const waits = [];
  const told = { turned: 0, stepped: 0 };
  const turn = createBenchTurn({
    ask: (address, signal) => new Promise((resolve) => asks.push({ address, signal, answer: (status, body) => resolve({ status, body }) })),
    wait: (run, ms) => void waits.push({ run, ms }),
    turned: () => void (told.turned += 1),
    stepped: () => void (told.stepped += 1),
  });
  return { asks, waits, told, turn };
}

test("while the workbench is up the wall keeps one ask open, takes each turn, and hears a new step at once", async () => {
  const { asks, told, turn } = rig();
  turn.open(true);
  turn.open(true);
  assert.deepEqual(asks.map((one) => one.address), ["/api/wall/bench/look?after=-1"]);
  asks[0].answer(200, { rev: 4, key: 2, yaw: 10, pitch: 40, zoom: 1 });
  await settle();
  assert.deepEqual([turn.turn(), told, asks[1].address], [{ yaw: 10, pitch: 40, zoom: 1 }, { turned: 1, stepped: 0 }, "/api/wall/bench/look?after=4"]);
  const same = turn.turn();
  asks[1].answer(200, { rev: 5, key: 3, yaw: 10, pitch: 40, zoom: 1 });
  await settle();
  assert.deepEqual([told, turn.turn() === same], [{ turned: 1, stepped: 1 }, true]);
});

test("it stops with the page, and a hub that can't answer is asked again after a wait, never in a tight loop", async () => {
  const { asks, waits, turn } = rig();
  turn.open(true);
  asks[0].answer(423, { error: "locked" });
  await settle();
  assert.deepEqual([asks.length, waits.map((one) => one.ms)], [1, [turnAgainMs]]);
  waits[0].run();
  await settle();
  assert.equal(asks.length, 2);
  turn.open(false);
  assert.deepEqual([asks[1].signal.aborted, turn.turn()], [true, null]);
  asks[1].answer(200, { rev: 9, key: 1, yaw: 10, pitch: 40, zoom: 1 });
  await settle();
  assert.deepEqual([asks.length, turn.turn()], [2, null], "an answer that comes late is dropped");
});

test("a turn is read only in its shape and inside the limits", () => {
  const good = { rev: 1, key: 1, yaw: 10, pitch: 40, zoom: 1 };
  assert.deepEqual(readTurn(good), good);
  for (const wrong of [null, {}, { ...good, yaw: 360 }, { ...good, pitch: 90 }, { ...good, zoom: 9 }, { ...good, zoom: "1" }]) assert.equal(readTurn(wrong), null);
});

test("the wall hands a tapped step to the walk-through by its place on the bar, only from a phone, and follows the turn only while the workbench is up", () => {
  const wall = readFileSync(new URL("./wall-look-wall.js", import.meta.url), "utf8");
  assert.match(wall, /const step = show\.now\(\)\?\.tabs\.indexOf\(tab\) \?\? -1;\n\s+if \(parts\.touching && step >= 0\) parts\.post\(stepPath, \{ to: "step", step \}\);/);
  assert.ok(wall.includes('benchTurn.open(moment === "page" && page?.id === "bench");') && wall.includes("benchTurn.open(false);"));
});
