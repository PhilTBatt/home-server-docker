// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { hourHeight, look, namesOnRight } from "./wall-look-games.js";
import { lookPages } from "./wall-look-pages.js";
import { isLookPage } from "./wall-look.js";
import * as fixtures from "./wall-look-fixtures/games.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

/** @type {Record<string, any>} */
const sets = fixtures;

test("every games page the hub could send is one the screen takes, and no words land on others or off the edge", () => {
  assert.equal(typeof lookPages.games, "function");
  for (const [name, page] of Object.entries(sets)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const written = drawn(look, page, tab.id).written.filter((one) => one.words !== tab.body.draw.value);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("a very long day still fits, everything else keeps its scale, and the games' names move out of a tall Monday's way", () => {
  const [week] = sets.full.tabs, [monday] = sets.monday.tabs;
  assert.equal(hourHeight(week.body.draw.days), 1.15);
  assert.ok(Math.abs(hourHeight(monday.body.draw.days) * 11 - 5.2) < 1e-9);
  const packed = Array.from({ length: 7 }, () => ({ name: "Mon", label: "9 h", parts: [9], best: false, ahead: false }));
  assert.ok(Math.abs(hourHeight(packed) * 9 - 4.2) < 1e-9, "tall at both ends, it's shorter so the names have somewhere to go");
  assert.deepEqual([namesOnRight(week.body.draw.days), namesOnRight(monday.body.draw.days)], [false, true]);
});

test("a day with nothing played has its name and no number, and with no bedtime set there's no ring's words", () => {
  const { words } = drawn(look, sets.full, "games");
  assert.deepEqual(words.filter((one) => /\sh$/.test(one)), ["1 h", "2 h", "3 h", "4½ h", "2 h", "2 h"]);
  assert.ok(words.includes("Wed"));
  assert.deepEqual(drawn(look, sets.nobed, "gamenow").words, ["0", "minutes"]);
});

test("a drawing with the wrong things in it isn't drawn, and one that can't be read has no words", () => {
  for (const draw of [{}, { look: "days", days: [], games: [] }, { look: "split", total: "1 h", rows: [] }, { look: "split", total: "1 h", rows: [{ name: "a", label: "b", tone: "media", share: 0 }] }, { look: "now", value: 48, unit: "minutes", share: null, label: "" }]) assert.equal(look.fits("games", draw), false, JSON.stringify(draw));
  assert.deepEqual(drawn(look, sets.failed, "games", { a: -1 }).words, []);
});

test("at rest only the swaying week, the motes in the bands and the cloud are drawn again, in a box that holds them for any data", () => {
  /** @param {any} page @param {string} tab @param {any} [more] @returns {any} */
  const box = (page, tab, more = {}) => look.moves?.(/** @type {any} */ ({ t: 6, tab, from: tab, e: 1, a: 1, draw: page.tabs.find((/** @type {any} */ one) => one.id === tab).body.draw, spin: 0, flip: false, pick: null, still: false, look: null, ...more }));
  assert.deepEqual(box(sets.full, "gamenow"), [884, 149, 1616, 920]);
  assert.deepEqual(box(sets.full, "whichgames").map(Math.round), [850, 237, 1500, 834]);
  assert.deepEqual(box(sets.full, "games").map(Math.round), [759, 324, 1751, 875]);
  assert.deepEqual(box(sets.monday, "games").map(Math.round), [759, 176, 1751, 875], "the games' names on the right are inside it whole, never cut by its edge");
  assert.equal(box(sets.full, "games", { draw: null }), null);
  for (const [name, page] of Object.entries(sets)) {
    for (const tab of page.tabs) {
      const { draw } = tab.body;
      if (draw === null) continue;
      for (const spin of [0, 0.7, -2]) {
        const [x0, y0, x1, y1] = box(page, tab.id, { spin });
        assert.ok(x0 >= 289 && y0 >= 0 && x1 <= 1920 && y1 <= 1080 && x1 > x0 && y1 > y0, `${name} ${tab.id} ${[x0, y0, x1, y1]}`);
        if (draw.look !== "days") continue;
        for (let t = 0; t < 24; t += 0.7) {
          for (const one of drawn(look, page, tab.id, { t, spin, still: false }).written.filter((each) => draw.days.some((/** @type {any} */ day) => day.name === each.words || day.label === each.words))) assert.ok(one.box[0] >= x0 + 8 && one.box[1] >= y0 + 8 && one.box[2] <= x1 - 8 && one.box[3] <= y1 - 8, `${name} ${one.words} at ${t}: ${one.box} in ${[x0, y0, x1, y1]}`);
        }
      }
    }
  }
  const [wide] = box(sets.full, "games"), [wider] = box({ tabs: [{ id: "games", body: { draw: { ...sets.full.tabs[0].body.draw, days: sets.full.tabs[0].body.draw.days.map((/** @type {any} */ day) => ({ ...day, name: "Wednesday the first" })) } } }] }, "games");
  assert.ok(wider < wide - 200, "longer names widen the box");
  const many = { ...sets.monday.tabs[0].body.draw, games: Array.from({ length: 16 }, (_, i) => ({ name: `Game ${i}`, tone: "media" })) };
  assert.equal(box({ tabs: [{ id: "games", body: { draw: many } }] }, "games")[3], 218 + 15 * 50);
  const lopsided = { look: "split", total: "9 h", rows: [0.96, 0.01, 0.01, 0.01, 0.01].map((share) => ({ name: "a", label: "b", tone: "media", share })) };
  const [, top, , bottom] = box({ tabs: [{ id: "whichgames", body: { draw: lopsided } }] }, "whichgames");
  assert.ok(top < 150 && bottom > 765, `a band squeezed past its slot is still inside: ${top} ${bottom}`);
});
