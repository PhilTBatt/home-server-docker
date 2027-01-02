// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { acrossOf, layOut, look } from "./wall-look-deals.js";
import * as sets from "./wall-look-fixtures/dealwatch.js";
import { frameOf, paper } from "./wall-look-paper.js";
import { isLookPage } from "./wall-look.js";

test("every made-up page is one the wall takes, and every drawing on it can be drawn with nothing under 28 and nothing off the side", () => {
  for (const [name, page] of Object.entries(sets)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      const draw = tab.body.draw;
      if (draw === null) continue;
      assert.equal(look.fits(tab.id, draw), true, `${name} ${tab.id}`);
      const picks = [null, ...Object.keys(draw.ones ?? {}).slice(0, 12)];
      for (const pick of picks) for (const a of [1, 0.4]) {
        const { pen, written } = paper();
        look.paint(pen, frameOf(page, tab.id, { pick, a }));
        assert.ok(written.length > 0, `${name} ${tab.id} ${pick}`);
        for (const one of written) assert.ok(one.size >= 28 && one.y >= 180 && one.y <= 900 && one.x >= 690 && one.x <= 1830, `${name} ${tab.id} ${JSON.stringify(one)}`);
      }
    }
  }
});

test("a dot sits left of the line only when it's under his price, and none covers another in a list of 42", () => {
  assert.ok(acrossOf(5) < acrossOf(0) && acrossOf(-5) > acrossOf(0));
  assert.deepEqual([acrossOf(-50), acrossOf(-400), acrossOf(50), acrossOf(400)], [acrossOf(-50), acrossOf(-50), acrossOf(50), acrossOf(50)]);
  assert.ok(acrossOf(50) >= 670 && acrossOf(-50) <= 1800);
  const { rows } = layOut(/** @type {any} */ (sets.full.tabs[1].body.draw));
  for (const row of rows) for (const one of row.dots) for (const other of row.dots) if (one !== other) assert.ok(Math.hypot(one.x - other.x, one.y - other.y) >= one.r + other.r - 1, `${one.key} ${other.key}`);
});

test("all of 150 are there to point at, and the parked ones say how many there are when they don't all fit", () => {
  const { rows, parked } = layOut(/** @type {any} */ (sets.lots.tabs[1].body.draw));
  assert.deepEqual([rows.reduce((sum, row) => sum + row.dots.length, 0), parked.reduce((sum, spot) => sum + spot.count, 0)], [120, 30]);
  for (const row of rows) for (const one of row.dots) assert.ok(one.y > 200 && one.y < 745);
  const spots = look.spots?.(frameOf(sets.lots, "everydeal")) ?? [];
  assert.ok(spots.length >= 140 && new Set(spots.map((spot) => spot.key)).size === spots.length);
});

test("pointing at one opens it, pointing again puts the list back, and one opened by voice isn't a list", () => {
  const spots = look.spots?.(frameOf(sets.full, "dealwatch")) ?? [];
  assert.deepEqual([spots.length, spots[0]], [6, { key: "deal-pla", pick: "pla", box: [700, 190, 1824, 294] }]);
  const back = look.spots?.(frameOf(sets.full, "dealwatch", { pick: "pla" })) ?? [];
  assert.deepEqual([back.length, back[0].pick], [1, "pla"]);
  assert.deepEqual(look.spots?.(frameOf(sets.single, "onedeal")), []);
  const { pen, written } = paper();
  look.paint(pen, frameOf(sets.full, "dealwatch", { pick: "pla" }));
  const words = written.map((one) => one.words);
  assert.ok(words.includes("Your price") && words.includes("cheapest right now") && !words.some((one) => /was|usually|lowest|history/i.test(one)), words.join());
});

test("a price found yesterday is drawn with when, and one from an older hub is still drawn", () => {
  const draw = /** @type {any} */ (sets.full.tabs[0].body.draw);
  const old = { ...draw.ones.pla, when: "cheapest at 18:20 yesterday" };
  const page = /** @type {any} */ ({ ...sets.full, tabs: [{ ...sets.full.tabs[0], body: { ...sets.full.tabs[0].body, draw: { ...draw, ones: { ...draw.ones, pla: old } } } }] });
  assert.equal(look.fits("dealwatch", page.tabs[0].body.draw), true);
  const { pen, written } = paper();
  look.paint(pen, frameOf(page, "dealwatch", { pick: "pla" }));
  const words = written.map((one) => one.words);
  assert.deepEqual([words.includes("cheapest at 18:20 yesterday"), words.includes("cheapest right now")], [true, false]);
  assert.equal(look.fits("dealwatch", { ...draw, ones: { pla: { ...old, when: 5 } } }), false);
});

test("a drawing it doesn't know is refused, never half drawn", () => {
  const good = /** @type {any} */ (sets.full.tabs[0].body.draw);
  for (const bad of [{}, { ...good, rows: [] }, { ...good, rows: [{ key: "a" }] }, { ...good, ones: null }, { ...good, ones: { a: { name: "a" } } }, { kind: "one", one: null }, { ...sets.full.tabs[1].body.draw, groups: [{ name: "x", dots: [{ key: 5 }] }] }]) assert.equal(look.fits("dealwatch", /** @type {any} */ (bad)), false, JSON.stringify(bad).slice(0, 60));
});

test("at rest the list of every deal is drawn again as far as its big glow reaches, so nothing is cut at an edge, and nothing on a page that stands still", () => {
  let lists = 0;
  for (const [name, page] of Object.entries(sets)) {
    for (const tab of page.tabs) {
      const draw = tab.body.draw;
      if (draw === null) {
        assert.equal(look.moves?.(frameOf(page, tab.id, { still: false })), null, `${name} ${tab.id}`);
        continue;
      }
      const box = look.moves?.(frameOf(page, tab.id, { still: false }));
      const dots = draw.kind === "all" ? layOut(draw).rows.flatMap((row) => row.dots) : [];
      if (dots.length === 0) {
        assert.deepEqual(box, [0, 0, 0, 0], `${name} ${tab.id}`);
        continue;
      }
      lists += 1;
      assert.deepEqual(box, [560, 0, 1850, 960], `${name} ${tab.id}`);
      for (const one of dots) assert.ok(one.x - one.r * 3 - 8 >= 560 && one.x <= 1824 && one.y - 2 - one.r * 3 - 8 >= 0 && one.y + 2 + one.r * 3 + 8 <= 960, `${name} ${tab.id} ${one.key}`);
      for (const pick of Object.keys(draw.ones ?? {}).slice(0, 3)) assert.deepEqual(look.moves?.(frameOf(page, tab.id, { still: false, pick })), [0, 0, 0, 0], `${name} ${tab.id} ${pick}`);
    }
  }
  assert.ok(lists >= 5);
  assert.equal(look.moves?.(frameOf(sets.full, "everydeal", { still: false, draw: { kind: "else" } })), null);
});
