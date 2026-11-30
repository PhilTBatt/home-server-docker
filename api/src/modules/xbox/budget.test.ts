import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBudget, hourMs, readStamps } from "./budget.js";
import { openXblLimitPerHour, xboxPerHour } from "./settings.js";

test("the shared budget is 120 calls an hour, always under OpenXBL's free 150", () => {
  assert.equal(xboxPerHour, 120);
  assert.equal(openXblLimitPerHour, 150);
  assert.equal(createBudget().perHour, 120);
  assert.equal(createBudget({ perHour: 500 }).perHour, 149);
  assert.equal(createBudget({ perHour: 0 }).perHour, 1);
});

test("it counts calls over the last hour, refuses past the limit and frees them as they age", () => {
  let now = 10 * hourMs;
  const budget = createBudget({ perHour: 3, now: () => now });
  assert.deepEqual([budget.take(), budget.take(), budget.take(), budget.take()], [true, true, true, false]);
  assert.deepEqual([budget.used(), budget.left()], [3, 0]);
  now += hourMs - 1;
  assert.equal(budget.take(), false);
  now += 1;
  assert.deepEqual([budget.left(), budget.take(), budget.used()], [3, true, 1]);
});

test("it's kept on disk, mode 600 in a 700 folder, so a restart doesn't hand out a fresh hour", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "b102budget-")), "xbox");
  const file = join(folder, "budget.json");
  let now = 5 * hourMs;
  const first = createBudget({ perHour: 2, file, now: () => now });
  await first.load();
  first.take();
  first.take();
  for (let i = 0; i < 20 && (await stat(file).catch(() => null)) === null; i++) await new Promise((done) => setTimeout(done, 10));
  await new Promise((done) => setTimeout(done, 30));
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await stat(folder)).mode & 0o777, 0o700);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { stamps: [now, now] });
  const second = createBudget({ perHour: 2, file, now: () => now });
  await second.load();
  assert.equal(second.take(), false);
  now += hourMs;
  assert.equal(second.take(), true);
});

test("a bad, huge or missing file just means a fresh count, and odd stamps are dropped", async () => {
  const folder = await mkdtemp(join(tmpdir(), "b102budget-"));
  const now = 5 * hourMs;
  for (const text of ["not json", JSON.stringify({ stamps: "x" }), "[]", `{"stamps":[${"1,".repeat(40_000)}1]}`]) {
    const file = join(folder, "budget.json");
    await writeFile(file, text);
    const budget = createBudget({ perHour: 2, file, now: () => now });
    await budget.load();
    assert.equal(budget.used(), 0, text.slice(0, 20));
  }
  const missing = createBudget({ perHour: 2, file: join(folder, "none", "budget.json"), now: () => now });
  await missing.load();
  assert.equal(missing.used(), 0);
  assert.deepEqual(readStamps({ stamps: [now - hourMs, now - 1, now + 1, 1.5, "2", now] }, now, 5), [now - 1, now]);
});
