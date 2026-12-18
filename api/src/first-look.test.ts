import assert from "node:assert/strict";
import { test } from "node:test";
import { firstLookMs, lookFor } from "./first-look.js";

test("the start waits for a first look only so long: a quick one is waited for, a stuck one isn't, and one that fails says so", async () => {
  const said: string[] = [];
  let done = false;
  await lookFor(new Promise((resolve) => setTimeout(() => resolve(void (done = true)), 5)), 5_000, () => void said.push("failed"));
  assert.equal(done, true);
  const waited = await Promise.race([lookFor(new Promise(() => {}), 20, () => void said.push("failed")).then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), 3_000))]);
  assert.equal(waited, true);
  await lookFor(Promise.reject(new Error("no")), 5_000, () => void said.push("failed"));
  assert.deepEqual([said, firstLookMs], [["failed"], 3_000]);
});
