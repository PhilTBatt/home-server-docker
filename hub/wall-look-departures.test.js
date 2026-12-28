// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { board, look } from "./wall-look-departures.js";
import * as fixtures from "./wall-look-fixtures/departures.js";

/** @returns {any} */
function standIn() {
  /** @type {{ words: string, x: number, align: string, size: number }[]} */
  const texts = [];
  /** @type {any[]} */
  const cards = [];
  const wide = (/** @type {string} */ words, /** @type {number} */ size) => words.length * size * 0.56;
  return {
    texts, cards, scatter: 0, bare: false, wide,
    clip: (/** @type {string} */ words, /** @type {number} */ most, /** @type {number} */ size) => {
      let cut = words;
      while (wide(cut, size) > most && cut.length > 1) cut = cut.slice(0, -1);
      return cut;
    },
    card: (/** @type {any[]} */ ...all) => void cards.push(all),
    text: (/** @type {string} */ words, /** @type {number} */ x, /** @type {number} */ _y, /** @type {number} */ size, /** @type {string} */ _c, /** @type {number} */ _a, /** @type {string} */ align) => void texts.push({ words, x, align, size }),
    grain() {},
  };
}
/** @param {any} draw @returns {any} */
const frame = (draw) => ({ a: 1, draw });

test("every set's drawing is one it can draw, and anything else isn't", () => {
  for (const [name, page] of Object.entries(fixtures)) for (const tab of page.tabs) if (tab.body?.draw) assert.equal(look.fits(tab.id, tab.body.draw), true, `${name} ${tab.id}`);
  const good = fixtures.full.tabs[0].body.draw;
  for (const bad of [{}, { ...good, lines: null }, { ...good, lit: null }, { ...good, lines: [{ ...good.lines[0], plat: 3 }] }, { kind: "ask", quote: "x", list: [{}] }, { ...good, lines: Array(8).fill(good.lines[0]) }]) assert.equal(look.fits("departures", bad), false);
});

test("each row has its time, where to, platform and how it's running, and his is the only one lit", () => {
  const pen = standIn();
  look.paint(pen, frame(fixtures.full.tabs[0].body.draw));
  assert.equal(pen.cards.length, 7);
  assert.deepEqual(pen.cards.map((/** @type {any[]} */ one) => one[5].on), [false, false, true, false, false, false, false]);
  assert.deepEqual(pen.texts.slice(0, 4).map((/** @type {any} */ one) => one.words), ["18:27", "Port Example", "Plat 3", "On time"]);
});

test("long names, long platforms and very late trains never run into each other", () => {
  const pen = standIn();
  board(pen, fixtures.awkward.tabs[0].body.draw.lines, 0, 1);
  /** @type {any[][]} */
  const rows = [];
  for (const one of pen.texts) if (/^\d\d:\d\d$/.test(one.words)) rows.push([one]); else rows[rows.length - 1].push(one);
  for (const row of rows) {
    const edges = row.map((one) => {
      const w = pen.wide(one.words, one.size);
      return one.align === "right" ? [one.x - w, one.x] : one.align === "center" ? [one.x - w / 2, one.x + w / 2] : [one.x, one.x + w];
    });
    for (let i = 1; i < edges.length; i++) assert.ok(edges[i][0] > edges[i - 1][1], row.map((one) => one.words).join(" | "));
    assert.ok(edges[edges.length - 1][1] <= 1824);
  }
});

test("no platform leaves the platform out, nothing on the board is empty rows, and it stands still", () => {
  const pen = standIn();
  board(pen, [{ time: "18:30", to: "Northfield", plat: null, state: "On time", tone: "watch" }], -1, 1);
  assert.ok(!pen.texts.some((/** @type {any} */ one) => one.words.startsWith("Plat")));
  const bare = standIn();
  look.paint(bare, frame(fixtures.empty.tabs[0].body.draw));
  assert.equal(bare.texts.length, 0);
  assert.ok(bare.cards.length > 0);
  assert.equal(look.rests?.(frame(null)), true);
});

test("a replacement bus says Bus where a train says its platform", () => {
  const pen = standIn();
  board(pen, fixtures.withbuses.tabs[0].body.draw.lines, 1, 1);
  const words = pen.texts.map((/** @type {any} */ one) => one.words);
  assert.equal(words.filter((/** @type {string} */ one) => one === "Bus").length, 2);
  assert.deepEqual(words.filter((/** @type {string} */ one) => one.startsWith("Plat ")), ["Plat 3", "Plat 6", "Plat 9"]);
});
