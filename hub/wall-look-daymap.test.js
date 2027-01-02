// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { along, labelSeats, landOf, look, partOf, rounded } from "./wall-look-daymap.js";
import * as fixtures from "./wall-look-fixtures/daymap.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

/** @param {number} most */
const roll = (most) => {
  let seed = 7;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return (seed / 2147483648) * most;
  };
};

test("every Your day page in the fixtures is one the screen takes, and no label sits on another or outside the drawing", () => {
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

test("the map writes his saved names and nothing else, on every tab that shares it", () => {
  for (const tab of ["stopa", "stopb", "stopd"]) assert.deepEqual(drawn(look, fixtures.full, tab).words.sort(), ["Bakehouse", "Home", "Millbank Pitches", "The office"], tab);
});

test("six places keep their names apart wherever they fall, two in the same spot included", () => {
  const across = roll(1), names = ["Stonebridge Works…", "Millbank Community", "Lakeside Climbing…", "Elmfield Allotment", "Home", "The Old Mill Yard"];
  for (let i = 0; i < 40; i++) {
    const spots = names.map((name) => ({ name, x: 720 + across() * 1000, y: 330 + across() * 440 }));
    if (i % 4 === 0) spots[1] = { ...spots[0], name: names[1] };
    const seats = labelSeats(spots);
    seats.forEach(([x, y], a) => {
      const half = (/** @type {string} */ name) => name.length * 9;
      assert.ok(x - half(names[a]) >= 690 && x + half(names[a]) <= 1830 && y >= 200 && y <= 900);
      seats.slice(a + 1).forEach(([X, Y], b) => assert.ok(Math.abs(y - Y) >= 32 || Math.abs(x - X) >= half(names[a]) + half(names[a + 1 + b]), `${names[a]} over ${names[a + 1 + b]}`));
    });
  }
});

test("the way he went is only smoothed: it starts and ends where it did and never leaves the land", () => {
  const way = [[0, 0], [1000, 0], [1000, 560], [0, 560]];
  const soft = rounded(way.map(landOf));
  assert.deepEqual([soft[0], soft[soft.length - 1]], [landOf([0, 0]), landOf([0, 560])]);
  assert.ok(soft.every(([x, y]) => x >= 0 && x <= 100 && y >= 0 && y <= 60));
  /** @type {any} */
  const piece = { q: [[0, 0], [10, 0], [20, 0]], ends: [0, 10, 20] };
  assert.deepEqual([partOf(piece, 0.25), partOf(piece, 1).length], [[[0, 0], [5, 0]], 3]);
  assert.deepEqual([along(1, 0), along(2, 1)], [0.5, 0.94]);
});

test("half way between two bits of the day it draws both ends without breaking, and a drawing it can't read is turned down", () => {
  for (const [from, tab] of [["stopa", "stopb"], ["stopd", "today"], ["today", "goodnight"]]) for (const e of [0.2, 0.5, 0.8]) assert.equal(drawn(look, fixtures.full, tab, { from, e }).words.length > 0, e !== 0.5 || tab === "stopb");
  assert.equal(look.fits("stopa", { kind: "map" }), false);
  assert.equal(look.fits("stopa", { kind: "streets", upto: 1 }), false);
  assert.equal(look.fits("goodnight", { kind: "night", out: [{ time: "09:30" }], in: [] }), false);
  assert.deepEqual(drawn(look, fixtures.failed, "stopa", { a: -1 }).words, []);
});

/** @param {any} page @param {string} tab @param {Record<string, any>} [more] @returns {any} */
const resting = (page, tab, more = {}) => {
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  return { t: 6, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: Object.fromEntries(page.tabs.map((/** @type {any} */ one) => [one.id, one.body?.draw ?? null])), body, page, flip: false, pick: null, still: false, spin: 0, look: null, ...more };
};

test("at rest the map moves only inside the drawing, and only once it's known every line of it is in there; the hills move across the whole screen, and the night could be anywhere", () => {
  const page = structuredClone(fixtures.full);
  assert.equal(look.moves?.(resting(page, "stopd")), null, "before the map has been laid out once there's no saying where its lines are");
  assert.deepEqual(look.moves?.(resting(page, "stopa")), [0, 0, 0, 0], "on the train, with no place lit, nothing moves");
  for (const [name, set] of Object.entries({ full: page, one: structuredClone(fixtures.one), longnames: structuredClone(fixtures.longnames), empty: structuredClone(fixtures.empty) })) {
    for (const tab of set.tabs.filter((/** @type {any} */ one) => one.body.draw?.kind === "map" && one.body.draw.at !== null)) {
      drawn(look, set, tab.id);
      assert.deepEqual(look.moves?.(resting(set, tab.id)), [670, 160, 1860, 920], `${name} ${tab.id}`);
    }
  }
  const far = structuredClone(fixtures.full);
  far.tabs.find((/** @type {any} */ one) => one.body.draw?.map !== undefined).body.draw.map.pieces[0].p[0] = [-4000, 280];
  drawn(look, far, "stopb");
  assert.equal(look.moves?.(resting(far, "stopb")), null, "a way that runs off the drawing is drawn whole");
  for (const tab of ["today", "stopa"]) assert.deepEqual(look.moves?.(resting(tab === "today" ? fixtures.full : fixtures.nomap, tab)), [0, 395, 1920, 1080], tab);
  assert.equal(look.moves?.(resting(fixtures.full, "goodnight")), null);
  assert.equal(look.moves?.(resting(fixtures.failed, "stopa")), null);
});
