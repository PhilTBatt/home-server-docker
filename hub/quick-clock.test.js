// @ts-check
import { quickNow } from "./quick-clock.js";
import assert from "node:assert/strict";
import { hrtime } from "node:process";
import test from "node:test";

const wait = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));

test("a long wait is over at once, and every clock the page can read says it was long", async () => {
  const [began, date, made, now, page] = [hrtime.bigint(), Date.now(), new Date().getTime(), quickNow(), performance.now()];
  await wait(60_000);
  assert.ok(hrtime.bigint() - began < 5_000_000_000n);
  for (const [then, later] of [[date, Date.now()], [made, new Date().getTime()], [now, quickNow()], [page, performance.now()]]) assert.ok(later - then >= 59_990, `${later - then}`);
  assert.equal(new Date("2026-12-14T08:05:00.000Z").getTime(), Date.parse("2026-12-14T08:05:00.000Z"));
  assert.ok(new Date() instanceof Date);
});

test("timers run in the order they're due, the first set first when two are due together, with what each promised done before the next", async () => {
  /** @type {string[]} */
  const ran = [];
  setTimeout(() => ran.push("late"), 5_000);
  setTimeout(async () => {
    ran.push("soon");
    await new Promise((done) => setImmediate(done));
    ran.push("after soon");
  }, 1_000);
  setTimeout((/** @type {string} */ word) => ran.push(word), 3_000, "middle");
  const never = setTimeout(() => ran.push("never"), 2_000);
  setTimeout(() => clearTimeout(never), 1_500);
  await wait(6_000);
  assert.deepEqual(ran, ["soon", "after soon", "middle", "late"]);
});

test("something that happens over and over does it as often as it should, until it's stopped, even from inside itself", async () => {
  let [outside, inside] = [0, 0];
  const one = setInterval(() => (outside += 1), 1_000);
  const other = setInterval(() => (inside += 1) === 2 && clearInterval(other), 1_000);
  await wait(4_500);
  clearInterval(one);
  await wait(4_500);
  assert.deepEqual([outside, inside], [4, 2]);
});
