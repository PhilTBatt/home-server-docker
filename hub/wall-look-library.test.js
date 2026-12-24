// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { look, places, seats, seatX } from "./wall-look-library.js";
import { createPictures, isPicture, mostPictures, tonesOf } from "./wall-look-pictures.js";
import { lookPages } from "./wall-look-pages.js";
import { isLookPage } from "./wall-look.js";
import * as fixtures from "./wall-look-fixtures/library.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

/** @type {Record<string, any>} */
const sets = fixtures;

test("every library page the hub could send is one the screen takes, and no words land on others or off the edge", () => {
  for (const [name, page] of Object.entries(sets)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const written = drawn(look, page, tab.id).written.filter((one) => one.box[0] > 200);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("a drawing with nothing in it, or the wrong things, isn't drawn", () => {
  for (const draw of [{}, { look: "posters", posters: [] }, { look: "posters", posters: [{ key: "a", title: 5, poster: null }] }, { look: "list", rows: [{ key: "a", title: "a", poster: null }] }, { look: "rows", rows: [{ name: "Films" }] }, { look: "rows", rows: [] }]) assert.equal(look.fits("library", draw), false, JSON.stringify(draw));
});

test("the first poster is in the middle, or the one he pointed at, with the rest either side and at most seven up", () => {
  /** @param {number} n */
  const some = (n) => Array.from({ length: n }, (_, i) => ({ key: `p${i}`, title: `T${i}`, poster: null }));
  assert.deepEqual(seats(some(1), null).map((seat) => seat.off), [0]);
  assert.equal(seats(some(5), "p3").at(-1)?.item.key, "p3");
  assert.equal(seats(some(40), null).length, 7);
  assert.deepEqual(seats(some(7), null).map((seat) => seat.off).sort((a, b) => a - b), [-3, -2, -1, 0, 1, 2, 3]);
  assert.ok(seatX(-3) > 700 && seatX(3) < 1824);
});

test("each poster beside the middle one can be pointed at, inside the picture, without one covering another", () => {
  for (const tab of ["library", "media", "everything"]) {
    const { spots } = drawn(look, sets.full, tab);
    assert.equal(spots.length, tab === "library" ? 5 : tab === "media" ? 6 : 14);
    for (const { box, pick } of spots) {
      assert.ok(box[0] >= 690 && box[2] <= 1860 && box[1] >= 180 && box[3] <= 900, tab);
      assert.ok(typeof pick === "string" && pick in sets.full.tabs.find((/** @type {any} */ one) => one.id === tab).body.draw.picks, `${tab} ${pick}`);
    }
    spots.forEach((one, i) => spots.slice(i + 1).forEach((two) => assert.ok(one.box[2] <= two.box[0] || two.box[2] <= one.box[0] || one.box[3] <= two.box[1] || two.box[3] <= one.box[1], tab)));
  }
  assert.equal(places([{ name: "a", posters: Array.from({ length: 40 }, (_, i) => ({ key: `${i}`, title: "", poster: null })) }]).length, 7);
});

test("with no poster the card has its title on it, and a tab that can't be read is an outline with no words", () => {
  assert.ok(drawn(look, sets.plain, "library").words.includes("Ocean") || drawn(look, sets.plain, "library").words.includes("Ocean Documentary"));
  for (const tab of ["library", "downloads", "everything"]) assert.deepEqual(drawn(look, sets.failed, tab, { a: -1 }).words, []);
  assert.equal(tonesOf("A film")[0], tonesOf("A film")[0]);
  const seen = (/** @type {string[]} */ titles) => titles.reduce((all, title) => all.set(tonesOf(title)[0], (all.get(tonesOf(title)[0]) ?? 0) + 1), /** @type {Map<string, number>} */ (new Map()));
  const many = seen(Array.from({ length: 400 }, (_, i) => `Film ${i}`));
  assert.ok(many.size >= 6 && Math.max(...many.values()) < 80, "the colours are shared out");
  assert.ok(Math.max(...seen(sets.plain.tabs.flatMap((/** @type {any} */ tab) => (tab.body.draw?.posters ?? []).map((/** @type {any} */ one) => one.title))).values()) <= 5, "and a shelf isn't all one colour");
});

test("a picture is only ever one of the hub's own addresses", () => {
  assert.ok(isPicture(`/api/library/poster/jellyfin-item-${"a".repeat(32)}`));
  assert.ok(isPicture("/api/media/poster/radarr-movie-4"));
  for (const bad of [null, 5, "", "https://example.org/x.jpg", "//example.org/x", "/api/library/poster/../../x", "/api/library/poster/a?b=c", "data:image/png;base64,AA", "/other/x"]) assert.equal(isPicture(bad), false, String(bad));
});

test("a picture is asked for once, drawn when it's here, tried again a minute after it fails, and the oldest are let go", () => {
  let at = 0;
  /** @type {any[]} */
  const made = [];
  const pictures = createPictures({ now: () => at, make: () => { const one = { naturalWidth: 10, naturalHeight: 10 }; made.push(one); return /** @type {any} */ (one); } });
  let told = 0;
  const ask = (/** @type {string} */ name) => pictures.get(`/api/media/poster/${name}`, () => told++);
  assert.equal(ask("one"), null);
  assert.equal(ask("one"), null);
  assert.equal(made.length, 1);
  made[0].onload();
  assert.deepEqual([ask("one") === made[0], told], [true, 1]);
  ask("two");
  made[1].onerror();
  assert.deepEqual([ask("two"), made.length, told], [null, 2, 2]);
  at = 60_000;
  ask("two");
  assert.equal(made.length, 3);
  assert.equal(pictures.get("https://example.org/x", () => told++), null);
  assert.equal(made.length, 3, "an address that isn't the hub's is never even asked for");
  for (let i = 0; i < 100; i++) ask(`more-${i}`);
  assert.equal(pictures.size(), mostPictures);
});

test("the library is one of the pages the wall can draw, and it stays still once it's drawn", () => {
  assert.equal(typeof lookPages.library, "function");
  assert.equal(look.rests?.(/** @type {any} */ ({})), true);
});
