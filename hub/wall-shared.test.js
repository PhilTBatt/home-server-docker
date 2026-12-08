// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { hidden, hostPattern, isSharedPage, sharedLatestMost, sharedPrintMost, sharedView, sharedWhen } from "./wall-shared.js";

const now = Date.parse("2026-12-08T14:30:00.000Z");
const row = { title: "A clip for the printer", text: "the hinge one", host: "example.com", print: true, at: "2026-12-08T14:05:00.000Z" };
const page = { kind: "shared", total: 3, printTotal: 1, latest: [row, { title: null, text: "just some words", host: null, print: false, at: "2026-12-07T09:00:00.000Z" }, { title: null, text: null, host: "example.org", print: false, at: "2026-12-01T09:00:00.000Z" }], print: [row] };

test("the wall takes only a shared page of the hub's own shape: counts that add up, rows with words or a site name, and nothing with hidden characters or markup", () => {
  assert.equal(isSharedPage(page), true);
  assert.equal(isSharedPage({ kind: "shared", total: 0, printTotal: 0, latest: [], print: [] }), true);
  for (const odd of [null, [], { ...page, kind: "roadmap" }, { ...page, extra: 1 }, { ...page, total: 2 }, { ...page, printTotal: 0 }, { ...page, printTotal: 4 }, { ...page, total: -1 }, { ...page, latest: "none" }, { ...page, latest: Array.from({ length: sharedLatestMost + 1 }, () => row), total: 50 }, { ...page, print: Array.from({ length: sharedPrintMost + 1 }, () => row), printTotal: 20, total: 50 }, { ...page, print: [{ ...row, print: false }] }]) assert.equal(isSharedPage(odd), false, JSON.stringify(odd).slice(0, 80));
  for (const fine of [{ ...row, title: "Home > Printers > A1" }, { ...row, text: "I <3 this benchy" }, { ...row, title: "<b>bold</b>" }, { ...row, host: "192.168.1.10" }]) assert.equal(isSharedPage({ ...page, latest: [fine] }), true, "angle brackets are only ever drawn as text");
  for (const bad of [{ ...row, title: "a\u202eb" }, { ...row, text: "" }, { ...row, host: "example.com/path" }, { ...row, host: "https://example.com" }, { ...row, at: "today" }, { ...row, print: "yes" }, { ...row, link: "https://example.com/" }, { title: null, text: null, host: null, print: false, at: row.at }, { ...row, title: "t".repeat(121) }]) assert.equal(isSharedPage({ ...page, latest: [bad] }), false, JSON.stringify(bad).slice(0, 80));
});

test("each row shows its title, or its words or site when it has none, then the site and when it was shared; the to-print column is one line a row", () => {
  const view = sharedView(/** @type {import("./wall-shared.js").SharedPage} */ (page), now);
  assert.deepEqual([view.headline, view.sub, view.tone], ["3 things shared", "1 to print · use any app's share button and pick Home Hub to add more", "ok"]);
  assert.deepEqual(view.latest, [
    { title: "A clip for the printer", words: "the hinge one", meta: "example.com · today 14:05", print: true },
    { title: "just some words", words: "", meta: "7 Dec", print: false },
    { title: "example.org", words: "", meta: "1 Dec", print: false },
  ]);
  assert.deepEqual([view.printTitle, view.print, view.printNone, view.latestNone, view.latestMore, view.printMore], ["Things to print · 1", [{ title: "A clip for the printer", words: "", meta: "example.com · today 14:05", print: true }], "", "", "", ""]);
  const many = sharedView({ kind: "shared", total: 40, printTotal: 14, latest: Array.from({ length: 6 }, () => row), print: Array.from({ length: 10 }, () => row) }, now);
  assert.deepEqual([many.latestMore, many.printMore], ["and 34 more on your phone", "and 4 more on your phone"]);
  const none = sharedView({ kind: "shared", total: 0, printTotal: 0, latest: [], print: [] }, now);
  assert.deepEqual([none.headline, none.sub, none.tone, none.latestNone, none.printTitle], ["Nothing shared yet", "Use any app's share button and pick Home Hub", "quiet", "Nothing here yet", "Things to print"]);
  assert.match(none.printNone, /to print/);
  assert.equal(sharedWhen("2026-12-08T00:30:00.000Z", now), "today 00:30");
  assert.equal(sharedWhen("2026-07-01T23:30:00.000Z", Date.parse("2026-07-02T08:00:00.000Z")), "today 00:30", "the day is London's, an hour ahead in summer");
});

test("the wall draws the page from its own details, as text only, and hides it with the attribute", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-shared.css", import.meta.url), "utf8");
  assert.ok(detailPages.includes("shared"));
  assert.ok(pageGroups.every((group) => !group.ids.includes("shared")), "the flat map of maps has no room for a 13th tile in Around the house, so there it shows under Other; in folders it is in Extras");
  const show = wall.slice(wall.indexOf("function showShared("), wall.indexOf("function showRoadmap("));
  assert.match(show, /const got = open\?\.page\.id === "shared" \? detailsShown\(detail, "shared", Date\.now\(\)\) : null;/);
  assert.match(show, /if \(open === null \|\| !isSharedPage\(got\)\) return false;/);
  assert.doesNotMatch(show + wall.slice(wall.indexOf("function sharedRow("), wall.indexOf("function showShared(")), /innerHTML|href|<a/, "what was shared is drawn as words, never as markup or a link");
  assert.match(wall, /\nfullPages\.push\("sh-shown"\);\n/);
  assert.match(wall, /\|\| roadmapShown \|\| sharedShown \|\|/);
  assert.match(html, /<section id="shared" class="sh-page" aria-label="Shared things" hidden>/);
  assert.match(html, /<link rel="stylesheet" href="wall-shared\.css">/);
  for (const id of ["sh-by", "sh-headline", "sh-sub", "sh-latest", "sh-latest-none", "sh-latest-more", "sh-print-title", "sh-print", "sh-print-none", "sh-print-more", "sh-left"]) assert.ok(html.includes(`id="${id}"`) && show.includes(`byId("${id}")`), id);
  assert.match(css, /\.sh-page\[hidden\] \{\n  display: none;\n\}/);
  assert.match(css, /\.stage\.sh-shown > \.jarvis,/);
});

test("the wall refuses exactly what the hub never keeps: the same hidden characters and the same shape of site name, so one odd share can't blank the page", () => {
  const api = readFileSync(new URL("../api/src/modules/shared/shared.ts", import.meta.url), "utf8");
  assert.ok(api.includes(`export const sharedNeverHolds = /${hidden.source}/;`), "the hidden characters");
  assert.ok(api.includes(`export const sharedHostPattern = /${hostPattern.source}/i;`), "the site name");
  assert.match(api, /!sharedHostPattern\.test\(url\.hostname\) \|\| !sharedHostPattern\.test\(url\.hostname\.replace\(\/\^www\\\.\/, ""\)\)\) return null;/, "a link whose site the wall wouldn't name, with or without its www, isn't kept");
  assert.doesNotMatch(hidden.source, /[<>]/);
});
