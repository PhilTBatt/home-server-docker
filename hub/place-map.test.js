// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { drawings } from "./app-thumbs.js";
import { featuresOf } from "./page-replies.js";
import { aways, awayOn, briefs, colours, firstBit, pagesIn, pictures, toneOf, wallPages } from "./place-map.js";
import { cardRules, isTab, pageOf, pages, tabIds } from "./sections.js";
import { thumbs } from "./wall-look-thumbs.js";

const all = featuresOf("all");

test("every page has a picture that's been drawn and a line for when nothing live is known, and every place a colour of its own", () => {
  const drawn = new Set([...Object.keys(thumbs), ...Object.keys(drawings)]);
  for (const page of pages) {
    if (page.place !== "security") assert.ok(briefs[page.id]?.length > 0, page.id);
    assert.ok(drawn.has(pictures[page.id]), `${page.id}: ${pictures[page.id]}`);
  }
  assert.deepEqual(Object.keys(colours), tabIds);
  assert.equal(new Set(Object.values(colours)).size, tabIds.length);
  assert.equal(toneOf("lists"), colours.day);
});

test("every page is in a place's own tiles, or a page that's in one, so nothing can only be reached by its address", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const page of pages.filter((one) => !isTab(one.id))) {
    assert.ok(html.includes(`data-doors="${page.place}"`), page.id);
    assert.equal(pageOf(page.place)?.tab, page.tab, page.id);
  }
  for (const tab of tabIds) for (const page of pagesIn(tab, all)) assert.equal(page.place, tab);
});

test("the pages the wall leads for are ones both of them have", () => {
  const look = readFileSync(new URL("./wall-look-pages.js", import.meta.url), "utf8");
  for (const [page, wall] of Object.entries(wallPages)) {
    assert.notEqual(pageOf(page), null, page);
    assert.match(look, new RegExp(`\\b${wall}\\b`), wall);
  }
});

test("the tile that goes to another place is there only while what it opens is", () => {
  for (const [tab, away] of Object.entries(aways)) {
    const id = /** @type {import("./sections.js").TabId} */ (tab);
    assert.notEqual(pageOf(away.route.page)?.tab, tab === "jarvis" ? "" : tab, tab);
    assert.equal(awayOn(id, all), away, tab);
    assert.equal(awayOn(id, all, new Set(Object.keys(cardRules))), null, tab);
  }
  assert.equal(awayOn("home", all), null);
});

test("a tile says the first part of a longer line", () => {
  assert.equal(firstBit("Not locked down \u00b7 3 logins"), "Not locked down");
  assert.equal(firstBit("All good."), "All good");
});
