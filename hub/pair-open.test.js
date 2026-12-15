// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { pairOpenLine, pairOpenSeconds, pairRefusedCount, readPairOpen } from "./pair-open.js";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");

test("what the hub says about pairing is read strictly, and anything else is nothing", () => {
  assert.deepEqual(readPairOpen({ open: true, seconds: 300, refused: 0 }), { open: true, seconds: 300, refused: 0 });
  assert.deepEqual(readPairOpen({ open: false, seconds: 0, refused: 7 }), { open: false, seconds: 0, refused: 7 });
  assert.deepEqual(readPairOpen({ open: true, seconds: 0, refused: 0 }), { open: false, seconds: 0, refused: 0 }, "open with no time left is closed");
  for (const bad of [null, "open", [], {}, { open: "yes", seconds: 1, refused: 0 }, { open: true, seconds: -1, refused: 0 }, { open: true, seconds: 1.5, refused: 0 }, { open: true, seconds: 1, refused: "3" }, { open: true, seconds: 1, refused: -1 }]) assert.equal(readPairOpen(bad), null, JSON.stringify(bad));
});

test("the line says whether pairing is open and for how long, and what to do next", () => {
  assert.equal(pairOpenLine(0), "Pairing is closed. Tap Pair a screen first, and the screen shows a code within a few seconds.");
  assert.equal(pairOpenLine(300), "Pairing is open for 5 more minutes. Type the code the screen shows.");
  assert.equal(pairOpenLine(61), "Pairing is open for 2 more minutes. Type the code the screen shows.");
  assert.equal(pairOpenLine(60), "Pairing is open for less than a minute more. Type the code the screen shows.");
  assert.equal(pairOpenSeconds(10_000, 4_001), 6);
  assert.equal(pairOpenSeconds(10_000, 10_000), 0);
  assert.equal(pairOpenSeconds(10_000, 99_000), 0);
});

test("asks refused while closed are shown as a number, and not at all when there are none", () => {
  assert.equal(pairRefusedCount(0), "");
  assert.match(pairRefusedCount(1), /while pairing was closed once since/);
  assert.match(pairRefusedCount(1234), /while pairing was closed 1,234 times since/);
});

test("the button lives in the Pair a screen card, hidden until the hub says the setting is on, and the page asks nothing about it otherwise", () => {
  const card = /<section id="pair-screen" class="card" hidden>([^]*?)<\/section>/.exec(html)?.[1] ?? "";
  assert.match(card, /<div id="pair-open" hidden>\n\s*<button id="pair-open-button" type="button">Pair a screen<\/button>\n\s*<p id="pair-open-status" aria-live="polite"><\/p>\n\s*<p id="pair-open-refused" hidden><\/p>\n\s*<\/div>\n\s*<form id="pair-form">/);
  assert.equal(html.match(/id="pair-open/g)?.length, 4);
  assert.match(app, /pairOpenBox\.hidden = features\.wall !== true \|\| features\.pairWindow !== true;\n\s*if \(!pairOpenBox\.hidden\) void loadPairOpen\(\);/);
  assert.equal(app.match(/\/api\/wall\/pair\/open/g)?.length, 1, "one place asks, inside loadPairOpen");
  assert.deepEqual(app.match(/.*loadPairOpen\(.*/g)?.map((line) => line.trim()), ["if (!pairOpenBox.hidden) void loadPairOpen();", "async function loadPairOpen(method = \"GET\") {", "await loadPairOpen(\"POST\");", "if (!pairOpenBox.hidden) void loadPairOpen();"], "asked only when the box is shown, or by its own button");
});
