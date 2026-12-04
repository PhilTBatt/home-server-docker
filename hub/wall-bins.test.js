// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { binColour, binsKeys, binsShown, binsView, isBinsCard } from "./wall-bins.js";

/** @type {import("./wall-bins.js").BinsCard} */
const fromTheApi = { key: "2026-12-08", title: "Bins out tonight", bins: ["Black bin", "Green bin"], line: "The black and green bins go out tonight for tomorrow's collection.", note: null };
const quiet = { opened: false, resting: false, bedtime: false, busy: false };

test("the API's own card, pasted from api/src/modules/bins/collections.test.ts, is accepted with exactly its five keys", () => {
  assert.ok(isBinsCard(fromTheApi));
  assert.deepEqual(Object.keys(fromTheApi), binsKeys);
  assert.ok(isBinsCard({ ...fromTheApi, note: "Christmas: check leeds.gov.uk." }));
});

test("anything else is refused: missing or extra keys, an odd date, no bins or too many, words too long or with control or direction characters", () => {
  for (const odd of [null, [], {}, { ...fromTheApi, extra: 1 }, { ...fromTheApi, key: "tomorrow" }, { ...fromTheApi, bins: [] }, { ...fromTheApi, bins: ["a", "b", "c", "d", "e"] }, { ...fromTheApi, bins: ["x".repeat(25)] }, { ...fromTheApi, bins: ["a\u202eb"] }, { ...fromTheApi, title: "a\nb" }, { ...fromTheApi, note: 5 }, { ...fromTheApi, note: "x".repeat(81) }]) assert.equal(isBinsCard(odd), false, JSON.stringify(odd));
});

test("the card shows only on the main wall at rest: never with a page open, resting, at bedtime or while something else has the wall", () => {
  assert.ok(binsShown({ bins: fromTheApi, ...quiet }));
  assert.equal(binsShown({ bins: undefined, ...quiet }), false);
  for (const key of ["opened", "resting", "bedtime", "busy"]) assert.equal(binsShown({ bins: fromTheApi, ...quiet, [key]: true }), false, key);
});

test("each bin gets its colour class, an unknown one a plain one, and the view keeps the note", () => {
  assert.deepEqual(["Black bin", "Green bin", "Brown bin", "Food bin", "Purple bin"].map(binColour), ["black", "green", "brown", "food", "other"]);
  assert.deepEqual(binsView({ ...fromTheApi, note: "n" }), { title: "Bins out tonight", bins: ["Black bin", "Green bin"], note: "n" });
  assert.equal(binsView(fromTheApi).note, "");
});

test("the wall has the card hidden, its own stylesheet with bins-card- names only, sits at the top so the bottom stays clear for Jarvis's caption, and nothing on it can be pointed at", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<section id="bins-card" class="bins-card" aria-label="Bins out tonight" hidden>/);
  assert.ok(html.includes('<link rel="stylesheet" href="wall-bins.css">'));
  const css = readFileSync(new URL("./wall-bins.css", import.meta.url), "utf8");
  const classes = [...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]);
  assert.ok(classes.length > 0 && classes.every((name) => name.startsWith("bins-card")), classes.join(" "));
  const box = css.slice(css.indexOf(".bins-card {"), css.indexOf("}", css.indexOf(".bins-card {")));
  assert.match(box, /top: \d+px/);
  assert.ok(!/bottom:/.test(box), "anchored to the top, never the caption's bottom");
  assert.ok(!/animation|transition/.test(css), "nothing moves, so nothing needs pausing");
  const wallCss = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  assert.ok(!/\.bins-card/.test(wallCss), "no clash with the main wall's styles");
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const targets = wall.slice(wall.indexOf("function targets("), wall.indexOf("function targets(") + 3000);
  assert.ok(!targets.includes("bins"));
});
