// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { draftFrom, entryFrom, photoSize } from "./notebook.js";

const entry = { id: "0123456789ab", kind: "board", title: "Blink board", notes: "Dim LED", at: "2026-11-30T21:14:00.000Z", photos: ["0123456789abcdef"], sentAt: null };

test("an entry is read strictly, in the API's own shape", () => {
  assert.deepEqual(entryFrom(entry), entry);
  for (const bad of [null, [], { ...entry, kind: "song" }, { ...entry, photos: ["../x"] }, { ...entry, id: "x" }, { ...entry, sentAt: "not a time" }, { ...entry, notes: "n".repeat(4001) }]) assert.equal(entryFrom(bad), null, JSON.stringify(bad).slice(0, 80));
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

test("what's logged by hand has no page of its own, and its photos are posted as JPEGs only", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /page-notebook|notebook-card/);
  assert.match(html, /id="view-workshop-log"[^]*<dialog id="notebook-sheet"[^]*<dialog id="worklog-sheet"/);
  assert.match(html, /<input id="notebook-photos" type="file" accept="image\/\*" multiple>/);
  const tab = readFileSync(new URL("./notebook-tab.js", import.meta.url), "utf8");
  assert.match(tab, /canvas\.toBlob\(done, "image\/jpeg", photoQuality\)/, "every photo is drawn again on a canvas, which leaves its Exif behind");
  assert.match(tab, /"Content-Type": "image\/jpeg"/);
  assert.doesNotMatch(tab, /innerHTML|createObjectURL/, "words go in as text, and no blob: address, which the policy doesn't allow");
});
