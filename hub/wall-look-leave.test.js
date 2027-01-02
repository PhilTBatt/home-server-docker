// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { look, plainWay, pointOn, wayOnto } from "./wall-look-leave.js";
import * as fixtures from "./wall-look-fixtures/leave.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

test("every Leave now page in the fixtures is one the screen takes, with no label on another or outside the drawing", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written } = drawn(look, page, tab.id);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("the ring says the minutes, one minute as one, and Go when it's time", () => {
  assert.deepEqual([drawn(look, fixtures.full, "howlong").words, drawn(look, fixtures.longnames, "howlong").words, drawn(look, fixtures.train, "howlong").words], [["16", "minutes"], ["1", "minute"], ["Go"]]);
});

test("the way he went always starts at home and ends at the end, whichever way it ran and however far it wandered", () => {
  const [start, stop] = [plainWay()[0], plainWay().at(-1) ?? [0, 0]].map((p) => p.map(Math.round));
  for (const shape of [[[0, 0], [500, 280], [1000, 560]], [[952, 512], [700, 48], [300, 500], [48, 48]], [[500, 48], [40, 300], [960, 300], [500, 512]]]) {
    const way = wayOnto(shape) ?? [];
    assert.deepEqual([way[0].map(Math.round), way[way.length - 1].map(Math.round)], [start, stop]);
    assert.ok(way.every(([x, y]) => x >= 700 && x <= 1824 && y >= 180 && y <= 900), JSON.stringify(way));
  }
  assert.equal(wayOnto([[500, 280], [900, 48], [510, 290]]), null, "a loop back to the start has no way to show");
  assert.deepEqual(pointOn([[0, 0], [10, 0], [10, 10]], [0, 10, 20], 15), [10, 5]);
});

test("the pitch, the marker and the station are only drawn when asked for, and anything else is turned down", () => {
  const draw = fixtures.full.tabs[1].body.draw;
  for (const end of ["football", "marker", "train"]) assert.equal(look.fits("theway", { ...draw, end }), true, end);
  assert.equal(look.fits("theway", { ...draw, end: "party" }), false);
  assert.equal(look.fits("theway", { ...draw, shape: [["a", 1]] }), false);
  assert.equal(look.fits("howlong", { kind: "ring", minutes: 16, share: 2 }), false);
});

/** @param {any} page @param {string} tab @param {Record<string, any>} [more] @returns {any} */
const resting = (page, tab, more = {}) => {
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  return { t: 6, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: Object.fromEntries(page.tabs.map((/** @type {any} */ one) => [one.id, one.body?.draw ?? null])), body, page, flip: false, pick: null, still: false, spin: 0, look: null, ...more };
};

test("at rest the ring only moves when it's time to go, and the way moves over its two ends and, with a real way, along it", () => {
  assert.deepEqual(look.moves?.(resting(fixtures.full, "howlong")), [0, 0, 0, 0]);
  assert.deepEqual(look.moves?.(resting(fixtures.longnames, "howlong")), [0, 0, 0, 0]);
  assert.deepEqual(look.moves?.(resting(fixtures.train, "howlong")), [880, 175, 1620, 915]);
  for (const [name, page] of Object.entries(fixtures)) {
    const draw = page.tabs[1].body.draw;
    const box = look.moves?.(resting(page, "theway")) ?? [0, 0, 0, 0];
    assert.deepEqual(box, draw.shape === null ? [680, 165, 1810, 835] : [670, 165, 1810, 945], name);
    const way = draw.shape === null ? null : wayOnto(draw.shape);
    assert.ok((way ?? []).every(([x, y]) => x - 86 >= box[0] && x + 86 <= box[2] && y - 86 >= box[1] && y + 86 <= box[3]), name);
  }
  for (const shape of [[[0, 0], [500, 280], [1000, 560]], [[952, 512], [700, 48], [300, 500], [48, 48]], [[500, 48], [40, 300], [960, 300], [500, 512]], [[0, 0], [-400, 900], [1400, -700], [1000, 560]]]) {
    assert.ok((wayOnto(shape) ?? []).every(([x, y]) => x - 86 >= 670 && x + 86 <= 1810 && y - 86 >= 165 && y + 86 <= 945), JSON.stringify(shape));
  }
  assert.equal(look.moves?.(resting({ tabs: [{ id: "howlong", body: { draw: null } }] }, "howlong")), null);
});
