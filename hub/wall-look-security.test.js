// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import * as security from "./wall-look-fixtures/security.js";
import { frame, labelsFit, pretend } from "./wall-rig-look.js";
import { look as walls, standing, wallSize, wallTones } from "./wall-look-security.js";

test("every made-up page is one the wall takes, and no label sits on another", () => {
  for (const [name, page] of Object.entries(security)) assert.ok(isLookPage(page), name);
  labelsFit(walls, Object.entries(security));
});

test("a wall nobody could check is grey outlines, a missing one is mostly gaps, and none of them is green", () => {
  const { pen, strokes } = pretend();
  walls.paint(pen, frame(security.failed, "backup"));
  assert.ok(!strokes.slice(0, 4).includes(pen.colour("watch")));
  assert.equal(wallTones.unknown, "stone");
  assert.ok(Object.entries(wallTones).every(([state, tone]) => (tone === "watch") === (state === "up")));
  const left = Array.from({ length: 20 }, (_, i) => standing("down", i)).filter(Boolean).length;
  assert.equal(left, 8);
  assert.ok(Array.from({ length: 20 }, (_, i) => standing("up", i)).every(Boolean));
  assert.equal(walls.fits("security", { walls: [], on: null }), false);
});

test("what couldn't be read draws as bare outlines, and the page never needs to move", () => {
  const { pen, strokes, said } = pretend();
  pen.bare = true;
  walls.bare?.(pen, { ...frame(security.full, "security"), draw: null });
  assert.ok(strokes.length > 0);
  assert.deepEqual(said, []);
  assert.equal(walls.rests?.(frame(security.full, "security")), true);
});

test("the rings of walls stand clear of each other, even with the picked one at its tallest", () => {
  const rings = [0, 1, 2].map((place) => wallSize(place).r);
  assert.ok(rings.every((r, i) => i === 0 || rings[i - 1] - r === 100), rings.join(" "));
});
