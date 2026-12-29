// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { offline } from "./page-rig.js";
import { livePath } from "./robot-sign.js";
import { openWall } from "./wall-rig.js";
import { wallSignSays } from "./wall-robot-sign.js";

const told = (/** @type {number} */ n, /** @type {boolean} */ on) => ({ v: 1, n, on });
const read = (/** @type {string} */ name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");

/** @param {Record<string, unknown>} [picture] @param {any} [himself] */
async function wall(picture = { jarvisDrives: true }, himself = told(1, true)) {
  const state = { himself };
  const one = await openWall({ picture, replies: { [livePath]: () => state.himself } });
  await one.pass(1_000, 100);
  const sign = () => {
    const found = one.page.getElementById("rs-sign");
    return found === null ? null : found.hidden ? "" : found.textContent;
  };
  return { ...one, state, sign };
}

test("while Jarvis is looking the wall says so on whatever page is up, and stops when he's done", async () => {
  const one = await wall();
  assert.equal(one.sign(), wallSignSays);
  one.hub.open("sky", "The night sky");
  await one.pass(1_000, 100);
  assert.equal(one.sign(), wallSignSays);
  one.hub.back();
  one.state.himself = told(2, false);
  await one.pass(1_000, 100);
  assert.equal(one.sign(), "");
});

test("a hub that stops answering leaves the wall's sign up until it says he isn't looking", async () => {
  const one = await wall();
  one.state.himself = offline;
  await one.pass(20_000, 500);
  assert.equal(one.sign(), wallSignSays);
  one.state.himself = told(5, false);
  await one.pass(4_000, 100);
  assert.equal(one.sign(), "");
});

test("with the switch off the wall asks nothing about it and has nothing new on it", async () => {
  const one = await wall({});
  await one.pass(60_000, 1_000);
  assert.deepEqual([one.sign(), one.asks.filter((/** @type {any} */ ask) => ask.path.includes("himself"))], [null, []]);
});

test("the switch going off while he's looking takes the wall's sign down, and it asks no more", async () => {
  const one = await wall();
  assert.equal(one.sign(), wallSignSays);
  delete one.hub.picture.jarvisDrives;
  for (let turn = 0; turn < 30 && one.sign() !== ""; turn++) await one.pass(1_000, 100);
  assert.equal(one.sign(), "");
  const asked = () => one.asks.filter((/** @type {any} */ ask) => ask.path.includes("himself")).length;
  const before = asked();
  await one.pass(30_000, 1_000);
  assert.equal(asked(), before);
});

test("the wall's sign shows over the new look and the old, in the bottom left corner, and nothing on the wall can press it", () => {
  const css = read("wall-robot-sign.css");
  assert.match(read("wall.html"), /<link rel="stylesheet" href="wall-robot-sign\.css">/);
  assert.match(read("wall-look.css"), /#stage\.lk-on > :not\(#look\)[^{]*:not\(\.rs-sign\) \{\n {2}display: none !important;/);
  const rule = /^\.rs-sign \{([^}]*)\}/m.exec(css)?.[1] ?? "";
  for (const part of [/left: 32px;/, /bottom: 3px;/, /height: 26px;/, /pointer-events: none;/]) assert.match(rule, part);
  assert.ok(Number(/z-index: (\d+);/.exec(rule)?.[1]) > 60, "over the look, the lock and the remote's own marks");
  assert.ok(Number(/font: 700 (\d+)px/.exec(rule)?.[1]) * 1.5 >= 28, "as big as anything there is to read on the wall");
  assert.ok((3 + 26) * 1.5 <= 1080 - 1034, "under the wall's bottom row, which ends at 1034 of 1080");
  assert.match(css, /\.rs-sign\[hidden\] \{\n {2}display: none;\n\}/);
});
