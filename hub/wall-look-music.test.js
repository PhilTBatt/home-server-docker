// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { cardAt, clock, look, progressNow, sinceSeen } from "./wall-look-music.js";
import { lookPages } from "./wall-look-pages.js";
import { isLookPage } from "./wall-look.js";
import * as fixtures from "./wall-look-fixtures/music.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

/** @type {Record<string, any>} */
const sets = fixtures;

test("every music page the hub could send is one the screen takes, and no words land on others or off the edge", () => {
  assert.equal(typeof lookPages.music, "function");
  for (const [name, page] of Object.entries(sets)) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      const { written } = drawn(look, page, tab.id);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id}`);
    }
  }
});

test("the bar counts on by itself between reads, stops at the end of the song, and never moves while it's paused", () => {
  const song = { letters: "", title: "", cover: null, progressMs: 89_000, durationMs: 215_000, playing: true };
  assert.deepEqual([progressNow(song, 0), progressNow(song, 6), progressNow(song, 900), progressNow({ ...song, playing: false }, 60), progressNow({ ...song, progressMs: null }, 6)], [89_000, 95_000, 215_000, 89_000, null]);
  assert.deepEqual([clock(89_000), clock(215_999), clock(3_725_000)], ["1:29", "3:35", "1:02:05"]);
  const draw = {};
  assert.deepEqual([sinceSeen(draw, 10), sinceSeen(draw, 14), sinceSeen(draw, 2)], [0, 4, 0], "the clock going back to nought at the end of a day starts again");
  const page = structuredClone(sets.full);
  drawn(look, page, "upnext", { t: 100 });
  assert.ok(drawn(look, page, "music", { t: 105, draws: { music: page.tabs[0].body.draw } }).words.includes("1:34"), "counted from when it was read, whichever tab was up");
});

test("a song with no cover gets its own letters, never a picture, and one with no length has no bar", () => {
  assert.ok(drawn(look, sets.plain, "music").words.includes("MA"));
  assert.deepEqual(drawn(look, sets.long, "music").words, ["TE"]);
});

test("the queue is six cards at most, each showing its song above the one in front", () => {
  const { words } = drawn(look, { ...sets.full, tabs: [sets.full.tabs[0], { ...sets.full.tabs[1], body: { ...sets.full.tabs[1].body, draw: { look: "queue", songs: Array.from({ length: 40 }, (_, i) => ({ title: `T${i}`, by: `B${i}`, length: "3:00" })) } } }] }, "upnext");
  assert.deepEqual(words.filter((one) => one.startsWith("T")), ["T5", "T4", "T3", "T2", "T1", "T0"]);
  for (let j = 0; j < 5; j++) assert.ok(cardAt(j, 6).y - cardAt(j + 1, 6).y >= 90);
  assert.ok(cardAt(5, 6).y >= 180);
});

test("it only moves while something's playing, and the wrong things aren't drawn", () => {
  const f = (/** @type {any} */ page, /** @type {number} */ i) => /** @type {any} */ ({ draw: page.tabs[i].body.draw });
  assert.deepEqual([look.rests?.(f(sets.full, 0)), look.rests?.(f(sets.paused, 0)), look.rests?.(f(sets.full, 1))], [false, true, true]);
  for (const draw of [{}, { look: "queue", songs: [] }, { look: "queue", songs: [{ title: "a" }] }, { ...sets.full.tabs[0].body.draw, progressMs: "9" }, { ...sets.full.tabs[0].body.draw, cover: 4 }]) assert.equal(look.fits("music", draw), false, JSON.stringify(draw));
  for (const tab of ["music", "upnext"]) assert.deepEqual(drawn(look, sets.noqueue, tab, { a: -1 }).words, []);
});

test("at rest a playing record draws again only its rings and its counting bar, and nothing at all when paused or on the queue", () => {
  const f = (/** @type {any} */ draw) => /** @type {any} */ ({ t: 6, tab: "music", from: "music", e: 1, a: 1, draw, spin: 0, flip: false, pick: null, still: false, look: null });
  const record = sets.full.tabs[0].body.draw;
  assert.deepEqual(look.moves?.(f(record)), [868 - clock(record.durationMs).length * 32, 118, 1632, 904]);
  assert.deepEqual(look.moves?.(f(sets.podcast.tabs[0].body.draw)), [868 - 7 * 32, 118, 1632, 904]);
  assert.deepEqual(look.moves?.(f({ ...record, durationMs: null })), [868, 118, 1632, 904]);
  assert.deepEqual(look.moves?.(f({ ...record, progressMs: null })), [868, 118, 1632, 882]);
  assert.deepEqual(look.moves?.(f(sets.paused.tabs[0].body.draw)), [0, 0, 0, 0]);
  assert.deepEqual(look.moves?.(f(sets.full.tabs[1].body.draw)), [0, 0, 0, 0]);
  assert.equal(look.moves?.(f(null)), null);
  const times = drawn(look, sets.full, "music").written.filter((one) => /^\d+:\d\d$/.test(one.words));
  const [x0, y0, x1, y1] = /** @type {number[]} */ (look.moves?.(f(record)));
  assert.equal(times.length, 2);
  assert.ok(times[0].box[0] >= x0 + 8 && times[0].box[1] >= y0 + 8 && times[0].box[2] <= x1 && times[0].box[3] <= y1 - 8, JSON.stringify(times[0]));
});
