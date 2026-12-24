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
