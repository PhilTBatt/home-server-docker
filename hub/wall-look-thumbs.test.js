// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { standInCanvas } from "./wall-look-canvas-rig.js";
import { lookPages } from "./wall-look-pages.js";
import { drawThumb, thumbs } from "./wall-look-thumbs.js";

test("every page a tile can open has its own small picture, and each one draws", () => {
  const without = Object.keys(lookPages).filter((id) => !["home", "night", "morning", "leave", "drive", "overnight", "standby", "talk", "phone"].includes(id) && thumbs[/** @type {keyof typeof thumbs} */ (id)] === undefined);
  assert.deepEqual(without, []);
  for (const id of Object.keys(thumbs)) {
    const { context } = standInCanvas();
    const canvas = /** @type {any} */ ({ width: 0, height: 0, getContext: () => context });
    assert.equal(drawThumb(canvas, id, { t: 3, wide: 270, tall: 118, sharp: 2, makeCanvas: () => /** @type {any} */ ({ width: 8, height: 8, getContext: () => standInCanvas().context }) }), true, id);
    assert.deepEqual([canvas.width, canvas.height], [540, 236], id);
  }
});

test("a page with no picture is left blank", () => {
  assert.equal(drawThumb(/** @type {any} */ ({ getContext: () => null }), "nowhere", { t: 0, wide: 10, tall: 10, makeCanvas: () => /** @type {any} */ (null) }), false);
});
