import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isPageView, pageLongestMs } from "./wall-cards.js";
import { loopLine, minutesLeftText, pinLine, pinOf } from "./wall-pin.js";

const hubFolder = new URL(".", import.meta.url).pathname;

/**
 * @param {Record<string, unknown>} extra
 */
function viewWith(extra = {}) {
  return { pin: { id: "sky", how: "keep", by: "words", ageMs: 0, leftMs: null, ...extra } };
}

/**
 * @param {string} id
 * @param {number} shownMs
 * @param {boolean} here
 * @returns {import("./wall-cards.js").Opened}
 */
function opened(id, shownMs, here = false) {
  return { page: { id, title: id, by: "words", ageMs: 0, shownMs }, seenAt: 0, here };
}

test("the pin in the wall's view is checked before it's used", () => {
  assert.deepEqual(pinOf(viewWith()), { id: "sky", how: "keep", by: "words", ageMs: 0, leftMs: null });
  assert.equal(pinOf(viewWith({ how: "leave", leftMs: 60_000, leave: "nudge" }))?.leave, "nudge");
  assert.equal(pinOf({ pin: null }), null);
  assert.equal(pinOf({}), null);
  assert.equal(pinOf(null), null);
  for (const extra of [{ id: "Sky" }, { id: "" }, { id: 3 }, { how: "hold" }, { by: "wand" }, { ageMs: -1 }, { ageMs: Number.NaN }, { leftMs: "5" }, { leftMs: -1 }, { leave: "maybe" }]) assert.equal(pinOf(viewWith(extra)), null, JSON.stringify(extra));
});

test("the pinned line shows only on the pinned page, says how, and counts minutes that only change once a minute", () => {
  const keep = pinOf(viewWith());
  assert.deepEqual(pinLine(keep, opened("sky", pageLongestMs), 5_000), { text: "Kept up", how: "keep" });
  assert.equal(pinLine(keep, opened("weather", 120_000), 5_000), null, "another page opened here: no line");
  assert.equal(pinLine(keep, opened("sky", 120_000, true), 5_000), null, "a page the remote opened here isn't the hub's pin");
  assert.equal(pinLine(keep, null, 5_000), null);
  assert.equal(pinLine(null, opened("sky", 120_000), 5_000), null);
  const ten = pinOf(viewWith({ how: "for", leftMs: 600_000 }));
  assert.deepEqual(pinLine(ten, opened("sky", 600_000), 0), { text: "Kept up · 10 min left", how: "for" });
  assert.deepEqual(pinLine(ten, opened("sky", 600_000), 541_000), { text: "Kept up · a minute left", how: "for" });
  const nudge = pinOf(viewWith({ id: "train", how: "leave", leftMs: 900_000, leave: "nudge" }));
  assert.deepEqual(pinLine(nudge, opened("train", 900_000), 0), { text: "Up till you leave", how: "leave" });
  const fallback = pinOf(viewWith({ id: "train", how: "leave", leftMs: 1_800_000, leave: "fallback" }));
  assert.deepEqual(pinLine(fallback, opened("train", 1_800_000), 0), { text: "Up till you leave · 30 min left", how: "leave" });
  assert.deepEqual(["a minute left", "2 min left", "59 min left", "1 h left", "2 h 5 min left"], [30_000, 120_000, 3_540_000, 3_600_000, 7_500_000].map(minutesLeftText));
});

test("a kept page's length passes the wall's check up to 12 hours", () => {
  assert.equal(pageLongestMs, 12 * 3600_000);
  assert.ok(isPageView({ page: { id: "sky", title: "The night sky", by: "words", ageMs: 0, shownMs: pageLongestMs }, opens: 1, backs: 0, privateNow: [] }));
});

test("the pinned line is its own small sheet with its own prefix, in the top left corner, above the pages' own headings and clear of Jarvis, never under Jarvis's caption, and never in the pointer's reach", () => {
  const css = readFileSync(`${hubFolder}/wall-pin.css`, "utf8");
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  const wallJs = readFileSync(`${hubFolder}/wall.js`, "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-pin\.css">/);
  for (const name of css.match(/\.[a-z][a-z0-9-]*/g) ?? []) assert.ok(name.startsWith(".kp-") || ["resting", "ld-on"].includes(name.slice(1)), name);
  for (const sheet of ["wall.css", "wall-low-power.css", "wall-train.css", "wall-morning.css", "wall-sky.css"]) assert.equal(readFileSync(`${hubFolder}/${sheet}`, "utf8").includes("kp-"), false, sheet);
  assert.match(css, /\.kp-pin \{[^}]*top: 2px;\s*left: 30px;/);
  assert.doesNotMatch(css, /bottom:/);
  assert.match(css, /pointer-events: none;/);
  assert.match(css, /background: #000;/);
  assert.doesNotMatch(css, /animation|transition/, "nothing moves, so nothing to pause");
  assert.equal(wallJs.match(/showPin\(/g)?.length, 1, "one hook in the wall");
  assert.doesNotMatch(wallJs.slice(wallJs.indexOf("function targets("), wallJs.indexOf("function targets(") + 3000), /kp-/);
});

test("a looping slideshow says so in the same corner, with its speed, and a one-round show says nothing", () => {
  assert.deepEqual(loopLine({ show: { loop: true, gapSeconds: 30 } }), { text: "On a loop · every 30 s", how: "loop" });
  assert.deepEqual(loopLine({ show: { loop: true, gapSeconds: 120 } }), { text: "On a loop · every 2 min", how: "loop" });
  assert.deepEqual(loopLine({ show: { loop: true } }), { text: "On a loop", how: "loop" });
  for (const view of [{ show: { gapSeconds: 30 } }, { show: { loop: "yes", gapSeconds: 30 } }, { show: null }, {}, null]) assert.equal(loopLine(view), null, JSON.stringify(view));
});
