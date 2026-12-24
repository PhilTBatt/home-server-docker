import assert from "node:assert/strict";
import { test } from "node:test";
import { createBenchLook, freshSeqMs, homeLook, looksASecond, phoneTurnsMs, readLook } from "./look.js";

test("a look is taken only in exactly its shape", () => {
  assert.deepEqual(readLook({ seq: 1, yaw: 360, pitch: 40, zoom: 1.5 }), { seq: 1, yaw: 0, pitch: 40, zoom: 1.5 });
  assert.deepEqual(readLook({ reset: true }), { reset: true });
  assert.deepEqual(readLook({ step: "plate" }), { step: "plate" });
  for (const wrong of [null, [], {}, { seq: 1 }, { seq: -1, yaw: 0, pitch: 40, zoom: 1 }, { seq: 1.5, yaw: 0, pitch: 40, zoom: 1 }, { seq: 1, yaw: 361, pitch: 40, zoom: 1 }, { seq: 1, yaw: 0, pitch: 4, zoom: 1 }, { seq: 1, yaw: 0, pitch: 40, zoom: 3.1 }, { seq: 1, yaw: Number.NaN, pitch: 40, zoom: 1 }, { seq: 1, yaw: 0, pitch: 40, zoom: 1, name: "x" }, { reset: false }, { reset: true, seq: 1 }, { step: "over" }]) assert.ok("refused" in readLook(wrong), JSON.stringify(wrong));
});

test("the newest turn wins, a late one is dropped, a phone that starts its count again is taken once the old one is stale, and too many are refused", () => {
  const look = createBenchLook(() => 0);
  assert.deepEqual(look.turn({ seq: 5, yaw: 10, pitch: 30, zoom: 1 }, 1_000), { rev: 1, kept: true });
  assert.deepEqual(look.turn({ seq: 4, yaw: 90, pitch: 30, zoom: 1 }, 1_100), { rev: 1, kept: false });
  assert.deepEqual([look.view().yaw, look.phoneTurns(1_100), look.phoneTurns(1_000 + phoneTurnsMs)], [10, true, false]);
  assert.deepEqual(look.turn({ seq: 0, yaw: 20, pitch: 30, zoom: 1 }, 1_000 + freshSeqMs), { rev: 2, kept: true });
  for (let one = 1; one < looksASecond; one += 1) assert.notEqual(look.turn({ seq: one, yaw: one, pitch: 30, zoom: 1 }, 4_000), "busy");
  assert.equal(look.turn({ seq: 99, yaw: 1, pitch: 30, zoom: 1 }, 4_500), "busy");
  assert.notEqual(look.turn({ seq: 99, yaw: 1, pitch: 30, zoom: 1 }, 5_100), "busy");
});

test("Jarvis's words turn it by steps inside the limits, and straightening puts it back", () => {
  const look = createBenchLook(() => 0);
  look.step("left");
  assert.equal(look.view().yaw, 315);
  look.step("round");
  assert.equal(look.view().yaw, 135);
  for (let one = 0; one < 9; one += 1) look.step("up");
  assert.equal(look.view().pitch, 85);
  for (let one = 0; one < 9; one += 1) look.step("out");
  assert.equal(look.view().zoom, 0.5);
  assert.equal(look.phoneTurns(Date.now()), false, "his words aren't the phone turning it");
  look.reset();
  const { yaw, pitch, zoom } = look.view();
  assert.deepEqual({ yaw, pitch, zoom }, homeLook);
});

test("the wall waits for a turn or a step change, whichever is first, and stops waiting when the screen goes", async () => {
  let key = 3;
  const look = createBenchLook(() => key);
  const never = new AbortController().signal;
  assert.deepEqual((await look.wait(-1, 5_000, never)).rev, 3, "a first ask is answered at once");
  const turned = look.wait(3, 5_000, never);
  look.turn({ seq: 1, yaw: 5, pitch: 30, zoom: 1 }, Date.now());
  assert.deepEqual([(await turned).yaw, (await turned).rev], [5, 4]);
  const stepped = look.wait(4, 5_000, never);
  key = 4;
  look.stir();
  assert.deepEqual([(await stepped).key, (await stepped).rev], [4, 5]);
  const gone = new AbortController();
  const left = look.wait(5, 60_000, gone.signal);
  gone.abort();
  assert.equal((await left).rev, 5);
  assert.equal((await look.wait(5, 5, never)).rev, 5, "with nothing new it answers when the wait is up");
});
