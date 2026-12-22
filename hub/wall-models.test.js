// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { detailEvery, detailPages, phoneEveryMs } from "./wall-cards.js";
import { isModelsPage, modelsCardsMost, modelsView } from "./wall-models.js";

const card = { source: "printables", title: "Cable clip v3", author: "maker_one", licence: "CC BY-NC", likes: 1240, downloads: 15300, minutes: 95, grams: 12, picture: "0123456789abcdef0123456789abcdef" };
const page = { kind: "models", guest: false, query: "cable clip", cards: [card, { source: "makerworld", title: "Snap cable clip", author: null, licence: "see its page", likes: null, downloads: null, minutes: null, grams: null, picture: null }], more: 3, notes: ["Thingiverse put a bot check in front of its API, so the hub leaves it alone"] };

test("the page's details are taken only in their exact shape: no link, no outside address, no hidden character gets through", () => {
  assert.equal(isModelsPage(page), true);
  assert.equal(isModelsPage({ kind: "models", guest: true, query: null, cards: [], more: 0, notes: [] }), true);
  for (const bad of [null, {}, { ...page, kind: "shared" }, { ...page, link: "https://example.com" }, { ...page, cards: [{ ...card, link: "https://example.com" }] }, { ...page, cards: [{ ...card, picture: "https://example.com/a.png" }] }, { ...page, cards: [{ ...card, title: "a\u202eb" }] }, { ...page, cards: [{ ...card, source: "elsewhere" }] }, { ...page, cards: [{ ...card, likes: -2 }] }, { ...page, cards: Array.from({ length: modelsCardsMost + 1 }, () => card) }, { ...page, query: null }, { ...page, more: -1 }, { ...page, notes: ["a", "b", "c"] }, { ...page, guest: "no" }]) assert.equal(isModelsPage(bad), false, JSON.stringify(bad)?.slice(0, 100));
});

test("the view says what was searched, how many came back and each card's author, licence and source, with gaps left out", () => {
  const view = modelsView(/** @type {any} */ (page));
  assert.deepEqual([view.headline, view.sub, view.tone, view.note], ["Models for “cable clip”", "5 found, the first 2 here and the rest on your phone", "ok", "Thingiverse put a bot check in front of its API, so the hub leaves it alone"]);
  assert.deepEqual(view.cards, [
    { title: "Cable clip v3", by: "By maker_one", licence: "CC BY-NC", source: "Printables", facts: "1.2k likes · 15k downloads · 1 h 35 min · 12 g", picture: "/api/models/pictures/0123456789abcdef0123456789abcdef", letter: "P" },
    { title: "Snap cable clip", by: "Author not given", licence: "see its page", source: "MakerWorld", facts: "", picture: null, letter: "M" },
  ]);
  assert.deepEqual([modelsView(/** @type {any} */ ({ ...page, cards: [], more: 0 })).sub, modelsView(/** @type {any} */ ({ ...page, cards: [], more: 0 })).tone], ["Nothing found", "quiet"]);
  assert.equal(modelsView(/** @type {any} */ ({ ...page, more: 0 })).sub, "2 found");
  assert.deepEqual([modelsView({ kind: "models", guest: false, query: null, cards: [], more: 0, notes: [] }).headline, modelsView({ kind: "models", guest: true, query: null, cards: [], more: 0, notes: [] }).headline], ["No search yet", "Hidden in guest mode"]);
});

test("the wall reads the page's details, quickly so a search by voice shows up, draws them as text and has no controls or links", () => {
  assert.ok(detailPages.includes("models"));
  assert.equal(detailEvery("models"), phoneEveryMs);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const section = /<section id="models"[^]*?<\/section>/.exec(html)?.[0] ?? "";
  assert.match(section, /id="mdl-cards"/);
  assert.doesNotMatch(section, /<button|<a |<input/);
  assert.match(html, /<link rel="stylesheet" href="wall-models\.css">/);
  const css = readFileSync(new URL("./wall-models.css", import.meta.url), "utf8");
  assert.match(css, /body\.low-power \.mdl-page \{\n {2}animation: none;/);
  const script = readFileSync(new URL("./wall-models.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|https?:\/\//);
});
