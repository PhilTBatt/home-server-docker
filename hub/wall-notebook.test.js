// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isNotebookPage, notebookView, whenWords } from "./wall-notebook.js";

const entry = { id: "0123456789ab", kind: "print", title: "Case for the Pico", notes: "PLA, warped corner", at: "2026-11-30T21:14:00.000Z", photo: "0123456789abcdef", photos: 3 };
const page = { kind: "notebook", guest: false, count: 12, photos: 20, kinds: { board: 5, print: 4, simulation: 2, experiment: 1 }, entries: [entry, { ...entry, id: "0123456789ac", kind: "board", title: "Blink", notes: "", photo: null, photos: 0, at: "2026-11-29T09:00:00.000Z" }] };
const now = Date.parse("2026-11-30T22:00:00.000Z");

test("the page is read strictly, as the hub's wall/notebook.ts shapes it", () => {
  assert.equal(isNotebookPage(page), true);
  for (const bad of [null, { ...page, kind: "projects" }, { ...page, guest: "no" }, { ...page, kinds: { board: 1 } }, { ...page, entries: Array(9).fill(entry) }, { ...page, entries: [{ ...entry, photo: "../x" }] }, { ...page, entries: [{ ...entry, notes: "a".repeat(141) }] }, { ...page, entries: [{ ...entry, photos: 7 }] }]) assert.equal(isNotebookPage(bad), false, JSON.stringify(bad).slice(0, 60));
});

test("each card has its kind, when, title, notes, first photo from the hub's address and how many more", () => {
  const view = notebookView(/** @type {any} */ (page), now);
  assert.equal(view.counts, "12 entries · 5 boards · 4 prints · 2 simulations · 1 experiment · 20 photos");
  assert.deepEqual(view.cards[0], { id: "0123456789ab", kind: "print", kindWord: "Print", when: "Today 21:14", title: "Case for the Pico", notes: "PLA, warped corner", photo: "/api/notebook/photos/0123456789abcdef", more: "+2" });
  assert.deepEqual([view.cards[1]?.when, view.cards[1]?.photo, view.cards[1]?.more], ["Yesterday 09:00", null, ""]);
  assert.match(view.note, /^The newest 2\. /);
  assert.equal(view.empty, "");
});

test("guests see the counts only, and an empty notebook says how to start", () => {
  const guest = notebookView(/** @type {any} */ ({ ...page, guest: true, entries: [] }), now);
  assert.deepEqual([guest.cards, guest.empty], [[], "The lab notebook is private while guests are here."]);
  const empty = notebookView(/** @type {any} */ ({ ...page, count: 0, photos: 0, kinds: { board: 0, print: 0, simulation: 0, experiment: 0 }, entries: [] }), now);
  assert.equal(empty.counts, "Nothing logged yet");
  assert.match(empty.empty, /with Add a note, in the Log on the phone's Workshop page\.$/);
});

test("older days are dated, with the year only when it isn't this year", () => {
  assert.equal(whenWords("2026-11-20T09:00:00.000Z", now), "Fri 20 Nov");
  assert.equal(whenWords("2025-11-20T09:00:00.000Z", now), "Thu 20 Nov 2025");
});

test("the page's section is on the wall, hidden, and every class it uses has the nbw- prefix and is in wall.css only", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<section id="notebook" class="nbw-page" aria-label="Your lab notebook" hidden>/);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const tsx = readFileSync(new URL("./src/wall-notebook-view.tsx", import.meta.url), "utf8");
  for (const name of new Set([...tsx.matchAll(/nbw-[a-z-]+/g)].map((match) => match[0]))) assert.match(css, new RegExp(`\\.${name}\\b`), name);
  const phone = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.doesNotMatch(phone, /\.nbw-/);
  assert.doesNotMatch(css, /\.nb-[a-z]/, "the phone's nb- classes stay on the phone");
});
