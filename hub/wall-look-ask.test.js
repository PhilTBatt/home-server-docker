// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { look, typed } from "./wall-look-ask.js";
import * as fixtures from "./wall-look-fixtures/ask.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

test("every page of Ask Jarvis is one the screen takes, and what it draws fits with no label on another and no phrase cut short", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written, words } = drawn(look, page, tab.id);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
      assert.deepEqual(words.filter((one) => one.includes("…")), [], `${name} ${tab.id}`);
      const all = words.join(" ");
      for (const tile of tab.body.draw.tiles) assert.ok(all.includes(tile.say), tile.say);
    }
  }
});

test("the words at the top are marked as an example, type themselves once, and are whole when nothing moves", () => {
  assert.deepEqual([typed("Show me", 0, false), typed("Show me", 0.25, false), typed("Show me", 60, false), typed("Show me", 0, true)], ["", "Show", "Show me", "Show me"]);
  for (const page of [fixtures.full, fixtures.guest, fixtures.quiet]) assert.ok(drawn(look, page, "ask").words.includes("for example"));
  const { words } = drawn(look, fixtures.full, "doit", { still: false, t: 5, a: 0.5 });
  assert.ok(!words.includes("Turn the desk lamp down"));
});

test("each picture opens its own page when it's touched, each line is his to do by its own name, and nothing can be touched while he isn't running", () => {
  const { spots } = drawn(look, fixtures.full, "ask");
  assert.deepEqual(spots.map((spot) => spot.open), ["weather", "weather", "server", "printer", "train", "calendar", "sky"], "the words at the top go where the first picture does");
  assert.ok(spots.every(({ box: [x, y, X, Y] }) => x >= 700 && X <= 1824 && y >= 180 && Y <= 900));
  const { spots: jobs } = drawn(look, fixtures.full, "doit");
  assert.deepEqual(jobs.map((spot) => [spot.key, spot.open, spot.say?.id, spot.say?.words]), [["ask-top", undefined, "light-down", "Turn the desk lamp down"], ["ask-film-lights", undefined, "film-lights", "Film lights, please"], ["ask-quiet-music", undefined, "quiet-music", "Play something quiet"], ["ask-remind-me", undefined, "remind-me", "Remind me at nine to lock up"], ["ask-pause-print", undefined, "pause-print", "Pause the print"], ["ask-restart-app", undefined, "restart-app", "Restart Jellyfin"], ["ask-wall-on-tv", undefined, "wall-on-tv", "Put the wall on the big TV"]]);
  assert.ok(jobs.every(({ box: [x, y, X, Y] }) => x >= 700 && X <= 1824 && y >= 180 && Y <= 900));
  assert.deepEqual(drawn(look, fixtures.quiet, "doit").spots, []);
  assert.deepEqual(drawn(look, fixtures.quiet, "ask").spots, []);
});

test("a drawing it can't read is turned down, and the grey outline says nothing", () => {
  const good = /** @type {any} */ (fixtures.full.tabs[0].body.draw);
  for (const bad of [{}, { ...good, tiles: [] }, { ...good, tiles: [...good.tiles, good.tiles[0]] }, { ...good, tiles: [{ ...good.tiles[0], thing: "cannon" }] }, { ...good, example: null }, { ...good, tiles: [{ ...good.tiles[0], open: 3 }] }, { ...good, top: "Say this" }, { ...good, tiles: [{ ...good.tiles[0], ask: "delete everything" }] }]) assert.equal(look.fits("ask", bad), false);
  assert.deepEqual(drawn(look, fixtures.full, "ask", { a: -1 }).words, []);
});

test("at rest only the top line and the tiles with a little model are drawn again, and nothing when he's not listening and no model sways", () => {
  const f = (/** @type {any} */ draw) => /** @type {any} */ ({ t: 6, tab: "ask", from: "ask", e: 1, a: 1, draw, spin: 0, flip: false, pick: null, still: false, look: null });
  const boxOf = (/** @type {any} */ page, /** @type {string} */ id) => look.moves?.(f(page.tabs.find((/** @type {any} */ tab) => tab.id === id).body.draw));
  assert.deepEqual(boxOf(fixtures.full, "ask"), [688, 166, 1920, 888]);
  assert.deepEqual(boxOf(fixtures.full, "doit"), [688, 166, 1920, 322]);
  assert.deepEqual(boxOf(fixtures.few, "ask"), [688, 166, 1920, 602]);
  assert.deepEqual(boxOf(fixtures.quiet, "ask"), [688, 166, 1920, 888]);
  assert.deepEqual(boxOf(fixtures.quiet, "doit"), [0, 0, 0, 0]);
  const good = /** @type {any} */ (fixtures.full.tabs[1].body.draw);
  assert.deepEqual(look.moves?.(f({ ...good, tiles: [{ ...good.tiles[0], thing: "moon" }, { ...good.tiles[0], thing: "record" }] })), [688, 166, 1920, 322]);
  assert.deepEqual(look.moves?.(f({ ...good, tiles: [good.tiles[0], { ...good.tiles[0], thing: "train" }, good.tiles[0], good.tiles[0]] })), [688, 166, 1920, 602]);
  assert.equal(look.moves?.(f(null)), null);
  assert.equal(look.moves?.(f({ kind: "other" })), null);
});
