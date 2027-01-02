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

/** @param {any} page @param {string} tab @param {Record<string, any>} [more] @returns {any} */
const resting = (page, tab, more = {}) => {
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  return { t: 6, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: Object.fromEntries(page.tabs.map((/** @type {any} */ one) => [one.id, one.body?.draw ?? null])), body, page, flip: false, pick: null, still: false, spin: 0, look: null, ...more };
};

/** @param {any} page @param {string} tab @param {Record<string, any>} [more] @returns {string[]} */
const strays = (page, tab, more = {}) => {
  const box = look.moves?.(resting(page, tab, more));
  if (box === null || box === undefined) return [];
  const first = drawn(look, page, tab, { t: 0, still: false, ...more }).written;
  return [2.6, 5.2, 7.9, 10.5, 13.1, 15.7, 18.3].flatMap((t) => drawn(look, page, tab, { t, still: false, ...more }).written.flatMap((one, i) => {
    const was = first[i]?.box ?? [0, 0, 0, 0];
    const same = one.box.every((value, at) => value === was[at]);
    const held = [one.box, was].every(([x, y, X, Y]) => x >= box[0] && y >= box[1] && X <= box[2] && Y <= box[3]);
    return same || held ? [] : [`${one.words} at ${t}`];
  }));
};

/** @param {number[] | null | undefined} box @returns {boolean} */
const clearOfRing = (box) => box === null || box === undefined || box[2] <= box[0] || box[0] >= 193 + 96 || box[1] >= 123 + 96;

test("at rest the week holds still, and the hours say the sky is all that moves: the house, its sun, the stars and what falls", () => {
  assert.deepEqual(look.moves?.(resting(fixtures.full, "week")), [0, 0, 0, 0]);
  assert.deepEqual(look.moves?.(resting(fixtures.full, "weather")), [980, 47, 1520, 652]);
  assert.deepEqual(look.moves?.(resting(fixtures.full, "tonight")), [960, 47, 1520, 652]);
  assert.deepEqual(look.moves?.(resting(fixtures.snowy, "tonight")), [752, 47, 1783, 652]);
  const plain = { cloud: 1, wet: 0, hours: [] };
  const page = { ...fixtures.full, tabs: [{ ...fixtures.full.tabs[0], body: { ...fixtures.full.tabs[0].body, draw: plain } }] };
  assert.deepEqual(look.moves?.(resting(page, "weather")), [980, 47, 1520, 652]);
  assert.deepEqual(look.moves?.(resting(page, "weather", { draw: { ...plain, cloud: 0.5, sun: true } })), [980, 47, 1520, 652]);
  assert.deepEqual(look.moves?.(resting(page, "weather", { draw: { ...plain, cloud: 0, night: true } })), [752, 47, 1783, 652]);
  assert.deepEqual(look.moves?.(resting(page, "weather", { draw: { ...plain, wet: 0.4 } })), [960, 47, 1520, 652]);
  assert.deepEqual(look.moves?.(resting(page, "weather", { spin: 0.4 })), [988, 52, 1512, 648]);
  assert.equal(look.moves?.(resting(page, "weather", { draw: null })), null);
});

test("no weather in the fixtures has a box that touches the ring, and no hour's words move", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(clearOfRing(look.moves?.(resting(page, tab.id))), `${name} ${tab.id}`);
      assert.deepEqual(strays(page, tab.id), [], `${name} ${tab.id}`);
    }
  }
});
