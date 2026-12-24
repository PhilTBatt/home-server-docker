// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { degrees, look, scaleFor } from "./wall-look-weather.js";
import * as fixtures from "./wall-look-fixtures/weather.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

test("every weather page in the fixtures is one the screen takes, and what it draws fits with no label on another", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written } = drawn(look, page, tab.id);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("a chance is written only where the hub sent one, and an hour with no temperature has none", () => {
  const { words } = drawn(look, fixtures.full, "weather");
  assert.deepEqual(words.filter((one) => one.endsWith("%")), ["70%", "88%", "62%", "26%"]);
  assert.equal(drawn(look, fixtures.snowy, "tonight").words.filter((one) => one.endsWith("°")).length, 11);
});

test("a day with nothing known about it is only its name", () => {
  const { words } = drawn(look, fixtures.snowy, "week");
  assert.deepEqual(words.slice(words.indexOf("Fri"), words.indexOf("Sat")), ["Fri"]);
  assert.ok(words.includes("Rain"));
});

test("a drawing it can't read is turned down, and the grey outline says nothing", () => {
  assert.equal(look.fits("weather", { hours: "no" }), false);
  assert.equal(look.fits("weather", { cloud: 1, wet: 0, hours: [{ hour: "18", temp: "4", rain: null }] }), false);
  assert.equal(look.fits("week", { days: [], on: null }), false);
  for (const tab of ["weather", "week"]) assert.deepEqual(drawn(look, fixtures.full, tab, { a: -1 }).words.filter((one) => one !== ""), []);
});

test("the line keeps inside its band from minus forty to forty, and a flat day is a flat line", () => {
  const yOf = scaleFor([-40, 40], 100, 200, 14);
  assert.deepEqual([yOf(-40), yOf(40)], [200, 100]);
  assert.equal(scaleFor([5, 5], 100, 200, 14)(5), 150);
  assert.deepEqual([degrees(-3), degrees(0)], ["−3°", "0°"]);
});
