// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { look, spread, stemOf, sunAt } from "./wall-look-morning.js";
import * as fixtures from "./wall-look-fixtures/morning.js";
import * as overnight from "./wall-look-fixtures/overnight.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

test("every Good morning page in the fixtures is one the screen takes, with no label on another or outside the drawing", () => {
  for (const [name, page] of [...Object.entries(fixtures), ...Object.entries(overnight)]) {
    assert.ok(isLookPage(page), name);
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.ok(look.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      for (const t of [6, 20, 41, 63, 84, 105, 126]) {
        const { written } = drawn(look, page, tab.id, { t });
        assert.deepEqual([onTop(written), outsideArea(written)], [[], []], `${name} ${tab.id} at ${t}`);
      }
    }
  }
});

test("the sun is behind the hills until it's risen, and well above them an hour after", () => {
  assert.ok(sunAt(0) - 94 > 560 && sunAt(1) + 94 < 520 && sunAt(0.3) > sunAt(0.6));
  assert.equal(sunAt(9), sunAt(1));
});

test("one thing sits in the middle, six are spread, and neighbours never share a height", () => {
  assert.deepEqual([spread(1, 0), spread(6, 0), Math.round(spread(6, 5) * 100)], [0.5, 0.06, 94]);
  for (const n of [2, 3, 4, 5, 6]) for (let i = 1; i < n; i++) assert.ok(Math.abs(stemOf(i, n) - stemOf(i - 1, n)) >= 70, `${n} ${i}`);
});

test("a drawing it can't read is turned down, and the grey outline says nothing", () => {
  assert.equal(look.fits("today", { kind: "hills" }), false);
  assert.equal(look.fits("today", { kind: "hills", beads: Array(7).fill({ time: "", name: "", tone: "" }), cloud: 0, wet: 0, up: null }), false);
  assert.deepEqual(drawn(look, fixtures.full, "today", { a: -1 }).words, []);
});

test("changing tab keeps the hills up and swaps only what's on them, the old names gone before the new ones come", () => {
  const early = drawn(look, fixtures.full, "yourtrain", { from: "today", e: 0.2 }).words;
  const late = drawn(look, fixtures.full, "yourtrain", { from: "today", e: 0.9 }).words;
  assert.ok(early.includes("Stand-up") && !early.includes("Elmfield") && late.includes("Elmfield") && !late.includes("Stand-up"));
  for (const e of [0.2, 0.5, 0.8]) drawn(look, fixtures.full, "slept", { from: "yourtrain", e });
});
