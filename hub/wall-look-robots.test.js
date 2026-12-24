// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { bottom, grownTo, growSeconds, holdSeconds, left, look, mostLanes, mostNodes, placeOf, right, scoreAt, sinceSeen, top } from "./wall-look-robots.js";
import { lookPages } from "./wall-look-pages.js";
import { facing, isLookPlace } from "./wall-look-places.js";
import { isLookPage } from "./wall-look.js";
import * as fixtures from "./wall-look-fixtures/robots.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

/** @type {Record<string, any>} */
const sets = fixtures;
const family = sets.going.tabs[0].body.draw;

test("every robots page the hub could send is one the screen takes, drawn in the new look in either look, and no words land on others or off the edge", () => {
  assert.equal(typeof lookPages.robots, "function");
  assert.ok(isLookPlace("robots"));
  assert.deepEqual([facing({ id: "robots", tab: "robots" }, { look: "new", none: false }), facing({ id: "robots", tab: "robots" }, { look: "old", none: false })], [{ look: true, id: "robots" }, { look: true, id: "robots" }], "there was never an old drawing, so the old look shows this one too");
  for (const [name, page] of Object.entries(sets)) {
    assert.ok(isLookPage(page), name);
    const draw = page.tabs[0].body.draw;
    if (draw === null) continue;
    assert.ok(look.fits("robots", draw), name);
    for (const t of [0, 3, growSeconds, growSeconds + holdSeconds - 1]) {
      const { written } = drawn(look, structuredClone(page), "robots", { t, still: false });
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} at ${t}`);
    }
  }
});

test("the tree grows a generation at a time, holds when it's whole, starts again, and stands whole on a screen that's been stepped down to a still picture", () => {
  assert.deepEqual([grownTo(family, 0, false), grownTo(family, growSeconds / 2, false), grownTo(family, growSeconds, false), grownTo(family, growSeconds + holdSeconds - 0.1, false), grownTo(family, growSeconds + holdSeconds, false)], [0, 20, 40, 40, 0]);
  assert.equal(grownTo(family, 1, true), 40);
  assert.equal(grownTo({ ...family, upto: 12 }, growSeconds, false), 12, "asked for generation 12, it stops there");
  const draw = structuredClone(family);
  assert.deepEqual([sinceSeen(draw, 10), sinceSeen(draw, 13), sinceSeen(draw, 2)], [0, 3, 0]);
  const page = structuredClone(sets.going);
  assert.deepEqual(drawn(look, page, "robots", { t: 100, still: false }).words, ["Generation 0", "0.14 m"], "it starts from the first generation when the page comes up, whatever the clock says");
  assert.deepEqual(drawn(look, page, "robots", { t: 100 + growSeconds, still: false }).words, ["Generation 40", family.scores.at(-1)[1]]);
  assert.deepEqual(drawn(look, structuredClone(sets.upto), "robots", { t: 5, still: true }).words, ["Generation 12", scoreAt(family, 12)]);
  assert.deepEqual([look.rests?.(/** @type {any} */ ({ draw: family, still: false })), look.rests?.(/** @type {any} */ ({ draw: family, still: true }))], [false, true]);
});

test("every dot sits inside the drawing, later generations further right, a better score higher in its own lane, and the score shown is the best one's at that generation", () => {
  for (const name of ["going", "first", "long"]) {
    const draw = sets[name].tabs[0].body.draw;
    for (const node of draw.nodes) {
      const [x, y] = placeOf(draw, node);
      assert.ok(x >= left && x <= right && y >= top && y <= bottom, `${name} ${JSON.stringify(node)}`);
    }
  }
  assert.ok(placeOf(family, [10, 0, -1, 0.5, 0])[0] < placeOf(family, [20, 0, -1, 0.5, 0])[0]);
  assert.ok(placeOf(family, [10, 1, -1, 0.9, 0])[1] < placeOf(family, [10, 1, -1, 0.2, 0])[1]);
  assert.ok(placeOf(family, [10, 0, -1, 0, 0])[1] < placeOf(family, [10, 1, -1, 1, 0])[1], "lanes never cross");
  assert.deepEqual([scoreAt(family, 0), scoreAt(family, 40), scoreAt({ ...family, scores: [[5, "1 m"]] }, 3), scoreAt({ ...family, scores: [[5, "1 m"], [9, "2 m"]] }, 8)], ["0.14 m", family.scores.at(-1)[1], "", "1 m"]);
});

test("a drawing that isn't a family tree, or is bigger than the wall draws, isn't drawn", () => {
  const bad = [{}, { ...family, look: "tree" }, { ...family, gens: 0 }, { ...family, upto: 41 }, { ...family, lanes: mostLanes + 1 }, { ...family, nodes: [] }, { ...family, nodes: Array.from({ length: mostNodes + 1 }, () => [0, 0, -1, 1, 0]) }, { ...family, nodes: [[0, 0, 0, 1, 0]] }, { ...family, nodes: [[0, 3, -1, 1, 0]] }, { ...family, nodes: [[0, 0, -1, 1.2, 0]] }, { ...family, nodes: [[0, 0, -1, 1, 2]] }, { ...family, nodes: [[41, 0, -1, 1, 0]] }, { ...family, scores: [[0, 5]] }, { ...family, scores: [[0, "x".repeat(25)]] }];
  for (const draw of bad) assert.equal(look.fits("robots", draw), false, JSON.stringify(draw).slice(0, 80));
  assert.deepEqual(drawn(look, sets.going, "robots", { a: -1 }).words, []);
});
