// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { phoneLabelRows } from "./house-card.js";
import { fixture, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";
import { gridHeight, gridWidth } from "./wall-house.js";

const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");

/**
 * @param {string} rule
 * @param {string} [inside]
 * @returns {string}
 */
function ruleOf(rule, inside = style) {
  const at = inside.indexOf(`${rule} {`);
  assert.notEqual(at, -1, rule);
  return inside.slice(at, inside.indexOf("}", at));
}

test("on a phone 320 px wide Home's name, the mode and its two buttons fit on one line, and so do four views with long names", () => {
  const narrow = /@media \(max-width: 345px\) \{\n([^]*?)\n\}/.exec(style)?.[1] ?? "";
  assert.ok(style.indexOf("@media (max-width: 345px)") > style.indexOf("\n.mode-pill {") && style.indexOf("@media (max-width: 345px)") > style.indexOf("\n.quick {"), "it comes after what it changes");
  const px = (/** @type {string} */ rule, /** @type {string} */ what) => Number(new RegExp(`${what}: (?:0 )?(\\d+)px`).exec(rule)?.[1]);
  assert.match(ruleOf("  .mode-pill::after", narrow), /display: none;/);
  const longestMode = 58;
  const name = 90;
  const used = name + longestMode + 2 * px(ruleOf("  .mode-pill", narrow), "padding") + 2 + 2 * px(ruleOf("\n.round"), "width") + 2 * px(ruleOf("  .quick", narrow), "gap");
  assert.ok(320 - 2 * 16 - used >= 8, `${320 - 2 * 16 - used} px left between the name and the mode`);
  const segment = ruleOf("  .segments .segment", narrow);
  assert.match(segment, /padding: 0 2px;/);
  const size = Number(/font-size: ([\d.]+)rem;/.exec(segment)?.[1]);
  assert.ok(size * 16 >= 12);
  const listsWordsAtFull = 258;
  assert.ok((listsWordsAtFull * size) / 0.9 + 4 * 4 + 3 * 2 + 2 * 3 + 2 <= 320 - 2 * 16 - 4 * 3, "with 3 px to spare for each: Reminders, Countdowns, Lists and Watching");
});

test("a container's name on Updates is never broken in the middle of a word", () => {
  assert.match(ruleOf(".updates-list li > span"), /overflow-wrap: break-word;/);
});

test("a device near the bottom of the house map has its name over it, where the plan's edge doesn't cut it off", async () => {
  const house = fixture("wall-house", "page")();
  const at = (/** @type {number} */ y) => ({ ...house.placed[0], id: `aaaaaaaaaa${String(y).padStart(2, "0")}`, y });
  const rows = [0, gridHeight - phoneLabelRows - 1, gridHeight - phoneLabelRows, gridHeight - 1];
  const page = await openPage({ features: { devices: true, houseMap: true }, replies: { ...pageReplies(), "/api/house-map": { ...house, placed: rows.map(at) } } });
  await page.open("house/map");
  const labels = page.byId("house-map-plan").querySelectorAll(".hc-label");
  assert.deepEqual(labels.map((/** @type {any} */ one) => one.classList.contains("hc-up")), [false, false, true, true]);
  const below = Number(/top: (\d+)px;/.exec(ruleOf(".hc-label"))?.[1]) + 16;
  const planAt320 = 320 - 2 * 16 - 2 * 15;
  assert.ok((phoneLabelRows + 0.5) * (planAt320 / gridWidth) >= below, "the last row with its name under it has room for it");
  assert.match(ruleOf(".hc-label.hc-up"), /top: auto;\s*bottom: 11px;/);
});
