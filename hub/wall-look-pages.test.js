// @ts-check
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { handClock } from "./wall-look-canvas-rig.js";
import { aheadMs, lookFiles, lookPages, readAhead } from "./wall-look-pages.js";

const settled = () => new Promise((resolve) => setImmediate(resolve));

/** @param {{ fails?: string }} [options] */
function reading(options = {}) {
  const clock = handClock();
  /** @type {string[]} */
  const got = [];
  const may = { be: true };
  const pages = ["one", "two", "three"].map((id) => async () => {
    got.push(id);
    if (id === options.fails) throw new Error("no answer");
  });
  readAhead({ pages, later: clock.later, may: () => may.be });
  const pass = async () => {
    clock.pass(aheadMs + 16);
    await settled();
  };
  return { clock, got, may, pass };
}

test("every page's drawing is fetched ahead, one at a time, then it stops for good", async () => {
  const { clock, got, pass } = reading();
  assert.deepEqual(got, [], "the page that's up comes first");
  for (const so of [["one"], ["one", "two"], ["one", "two", "three"]]) {
    await pass();
    assert.deepEqual(got, so);
  }
  for (let i = 0; i < 4; i++) await pass();
  assert.deepEqual([got.length, clock.waiting()], [3, 0]);
});

test("it waits while a page is changing or the wall isn't up, and carries on after", async () => {
  const { got, may, pass } = reading();
  may.be = false;
  for (let i = 0; i < 5; i++) await pass();
  assert.deepEqual(got, []);
  may.be = true;
  await pass();
  assert.deepEqual(got, ["one"]);
});

test("when one won't come it stops asking, so a poor connection isn't given more to do and each page is asked for as it's opened", async () => {
  const { clock, got, pass } = reading({ fails: "two" });
  for (let i = 0; i < 6; i++) await pass();
  assert.deepEqual([got, clock.waiting()], [["one", "two"], 0]);
});

test("each drawing the wall names is a file that's there", () => {
  assert.deepEqual(Object.keys(lookPages), Object.keys(lookFiles));
  for (const file of Object.values(lookFiles)) if (!file.startsWith("./dist/")) assert.ok(existsSync(new URL(file, import.meta.url)), file);
});
