// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { countsLine, dayLabel, draftFrom, entryFrom, entryView, foundFrom, listFrom, photoSize, timeline } from "./notebook.js";
import { cardOn } from "./sections.js";

const entry = { id: "0123456789ab", kind: "board", title: "Blink board", notes: "Dim LED", at: "2026-11-30T21:14:00.000Z", photos: ["0123456789abcdef"], sentAt: null };
const list = { count: 1, photos: 1, kinds: { board: 1, print: 0, simulation: 0, experiment: 0 }, brain: true, entries: [entry], more: 0 };

test("the list and the search are read strictly, in the API's own shape", () => {
  assert.deepEqual(listFrom(list), list);
  assert.deepEqual(foundFrom({ words: ["blink"], matches: [entry], more: 0 }), { words: ["blink"], matches: [entry], more: 0 });
  for (const bad of [null, [], { ...list, count: -1 }, { ...list, brain: "yes" }, { ...list, kinds: { board: 1 } }, { ...list, entries: [{ ...entry, kind: "song" }] }, { ...list, entries: [{ ...entry, photos: ["../x"] }] }, { ...list, entries: [{ ...entry, id: "x" }] }]) assert.equal(listFrom(bad), null, JSON.stringify(bad).slice(0, 80));
  assert.equal(entryFrom({ ...entry, sentAt: "not a time" }), null);
  assert.equal(foundFrom({ words: [1], matches: [], more: 0 }), null);
});

test("each entry shows its kind, London time, notes, photos from the hub's own address and whether it's in the brain", () => {
  assert.deepEqual(entryView(/** @type {any} */ (entry)), { id: "0123456789ab", kind: "Board", title: "Blink board", time: "21:14", notes: "Dim LED", photos: ["/api/notebook/photos/0123456789abcdef"], sent: "" });
  assert.equal(entryView(/** @type {any} */ ({ ...entry, sentAt: "2026-11-30T22:00:00.000Z" })).sent, "In the brain's inbox");
  assert.equal(entryView(/** @type {any} */ ({ ...entry, at: "2026-07-01T23:30:00.000Z" })).time, "00:30", "British summer time");
});

test("the timeline groups by London day, newest first, as today, yesterday or a date", () => {
  const now = new Date("2026-11-30T22:00:00.000Z");
  const days = timeline(/** @type {any} */ ([entry, { ...entry, id: "0123456789ac", at: "2026-11-30T09:00:00.000Z" }, { ...entry, id: "0123456789ad", at: "2026-11-29T09:00:00.000Z" }, { ...entry, id: "0123456789ae", at: "2026-11-20T09:00:00.000Z" }, { ...entry, id: "0123456789af", at: "2025-11-20T09:00:00.000Z" }]), now);
  assert.deepEqual(days.map((day) => [day.label, day.entries.length]), [["Today", 2], ["Yesterday", 1], ["Fri 20 Nov", 1], ["Thu 20 Nov 2025", 1]]);
  assert.equal(dayLabel("2026-11-30", new Date("2026-12-01T00:30:00.000Z")), "Yesterday");
});

test("a new entry needs a kind and a title; notes are optional", () => {
  assert.deepEqual(draftFrom("print", "  Case ", " PLA\r\nwarped "), { body: { kind: "print", title: "Case", notes: "PLA\nwarped" } });
  assert.match(/** @type {{ problem: string }} */ (draftFrom("song", "x", "")).problem, /Pick what it is/);
  assert.match(/** @type {{ problem: string }} */ (draftFrom("board", "  ", "")).problem, /title/);
  assert.match(/** @type {{ problem: string }} */ (draftFrom("board", "a".repeat(81), "")).problem, /80/);
  assert.match(/** @type {{ problem: string }} */ (draftFrom("board", "x", "a".repeat(4001))).problem, /4000/);
});

test("photos are made at most 1600 pixels on the long side before they leave the phone, never larger", () => {
  assert.deepEqual(photoSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(photoSize(3000, 4000), { width: 1200, height: 1600 });
  assert.deepEqual(photoSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(photoSize(0, 600), { width: 0, height: 0 });
});

test("the counts line", () => {
  assert.equal(countsLine(/** @type {any} */ ({ ...list, count: 0, photos: 0, kinds: { board: 0, print: 0, simulation: 0, experiment: 0 } })), "Nothing logged yet.");
  assert.equal(countsLine(/** @type {any} */ ({ ...list, count: 3, photos: 1, kinds: { board: 1, print: 2, simulation: 0, experiment: 0 } })), "3 entries: 1 board, 2 prints. 1 photo.");
});

test("the notebook is a page of its own, there only while the hub says it's on, and posts photos as JPEGs only", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /<div id="page-notebook" class="tab" hidden>/);
  assert.equal(cardOn("notebook-card", {}), false);
  assert.equal(cardOn("notebook-card", { labNotebook: true }), true);
  assert.match(html, /<input id="notebook-photos" type="file" accept="image\/\*" multiple>/);
  const tab = readFileSync(new URL("./notebook-tab.js", import.meta.url), "utf8");
  assert.match(tab, /canvas\.toBlob\(done, "image\/jpeg", photoQuality\)/, "every photo is drawn again on a canvas, which leaves its Exif behind");
  assert.match(tab, /"Content-Type": "image\/jpeg"/);
  assert.doesNotMatch(tab, /innerHTML|createObjectURL/, "words go in as text, and no blob: address, which the policy doesn't allow");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /notebookTab\.show\(features\.labNotebook === true\)/);
});
