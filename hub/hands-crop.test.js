// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { cropFor, cropHands, cropLeast, cutOff, greyOf, handPixels, knucklesToHand, heatHigh, heatOf, heatWide, hottest, levelFor, measureHand, outSides, outSize, sameHand, spanPixels, squareAround, tileLevels, tileStarts, tilesOf, toPicture, wholeBox, wholeMost } from "./hands-crop.js";
import { applyLevels, applyTint, greyLabel, greyStore, levelTable, needsPixels, prepareGrey, prepareOff, prepareRecipe, recipeFor, tintTable } from "./hands-prepare.js";
import { readFileSync } from "node:fs";
import { openPose } from "./hands-glyph.js";

const hd = { width: 1280, height: 720 };

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} size
 * @param {{ width: number, height: number }} picture
 * @returns {import("./hands-crop.js").Point[]}
 */
function handAt(cx, cy, size, picture) {
  return openPose.map(([x, y]) => [(cx + (x - 0.5) * size) / picture.width, (cy + (y - 0.53) * size) / picture.height, 0]);
}

test("a crop is a square about four hands wide around the hand, kept inside the picture", () => {
  assert.equal(cropHands, 4);
  assert.deepEqual(cropFor({ cx: 640, cy: 360, size: 50 }, hd), { x: 540, y: 260, w: 200, h: 200 });
  assert.deepEqual(cropFor({ cx: 10, cy: 700, size: 50 }, hd), { x: 0, y: 520, w: 200, h: 200 }, "a hand in a corner slides the square in rather than shrinking it");
  assert.deepEqual(cropFor({ cx: 640, cy: 360, size: 400 }, hd), { x: 280, y: 0, w: 720, h: 720 }, "a near hand gets the biggest square the picture has");
  assert.deepEqual(cropFor({ cx: 640, cy: 360, size: 10 }, hd), { x: 592, y: 312, w: cropLeast, h: cropLeast }, "and a speck never gets a crop too small to scale up");
  assert.deepEqual(cropFor({ cx: 640, cy: 360, size: 50 }, hd, 2), { x: 440, y: 160, w: 400, h: 400 }, "a hand just lost gets a wider look");
  for (const [cx, cy, side] of [[-500, -500, 300], [5000, 5000, 300], [640, 360, 5000], [0, 0, 0]]) {
    const box = squareAround(cx, cy, side, hd);
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= hd.width && box.y + box.h <= hd.height && box.w === box.h && Number.isInteger(box.x) && Number.isInteger(box.w), JSON.stringify(box));
  }
  assert.deepEqual(squareAround(100, 100, 500, { width: 80, height: 60 }), { x: 20, y: 0, w: 60, h: 60 }, "a tiny picture still gets a square that fits");
});

test("a hand's centre and size come from its points, and a fist still measures as a whole hand", () => {
  const open = measureHand(handAt(400, 300, 100, hd), hd);
  assert.ok(Math.abs(open.cx - 396.5) < 1 && Math.abs(open.cy - 300) < 1, JSON.stringify(open));
  assert.ok(open.size > 80 && open.size < 100, String(open.size));
  const fist = handAt(400, 300, 100, hd).map((point, at) => (at === 0 || at === 9 ? point : /** @type {import("./hands-crop.js").Point} */ ([(400 + (at % 5)) / hd.width, (300 + (at % 3)) / hd.height, 0])));
  assert.ok(measureHand(fist, hd).size > 80, "the palm's length stands in when the fingers are tucked away");
  assert.ok(Math.abs(spanPixels(handAt(400, 300, 100, hd), hd) - 84) < 1, "wrist to middle fingertip, in pixels");
  const open1 = handAt(400, 300, 100, hd);
  const across = Math.hypot((open1[17][0] - open1[5][0]) * hd.width, (open1[17][1] - open1[5][1]) * hd.height);
  assert.ok(Math.abs(handPixels(open1, hd) - Math.max(84, 90.3, across * knucklesToHand)) < 0.01, "an open hand's size is the most of its span, its palm's length and its knuckles' width");
  assert.ok(handPixels(open1, hd) < 84 * 1.2, "which is about its span");
  assert.ok(handPixels(fist, hd) > 80 && spanPixels(fist, hd) < 50, "and a fist keeps its size though its span collapses");
  const tipped = fist.map((point, at) => (at === 9 ? /** @type {import("./hands-crop.js").Point} */ ([fist[0][0], fist[0][1] - 20 / hd.height, 0]) : point));
  const knuckles = open1.map((point, at) => (at === 5 || at === 17 ? point : tipped[at]));
  assert.ok(handPixels(knuckles, hd) > 80, "even when the closed hand tips and its palm looks short: the knuckles keep their width");
  assert.ok(handPixels(tipped, hd) < 50);
});

test("points found in a crop are mapped back to shares of the whole picture, depth included", () => {
  const box = { x: 540, y: 260, w: 200, h: 200 };
  assert.deepEqual(toPicture([0, 0, 0], box, hd), [540 / 1280, 260 / 720, 0]);
  assert.deepEqual(toPicture([1, 1, 0], box, hd), [740 / 1280, 460 / 720, 0]);
  assert.deepEqual(toPicture([0.5, 0.5, -0.32], box, hd), [0.5, 0.5, -0.05], "depth is in the same units as x, so it shrinks with the crop's width");
  assert.deepEqual(toPicture([1.2, -0.1, 0], box, hd), [780 / 1280, 240 / 720, 0], "a point outside the crop lands outside it in the picture too");
  assert.deepEqual(toPicture([0.25, 0.75, 0.1], wholeBox(hd), hd), [0.25, 0.75, 0.1], "the whole picture maps to itself");
});

test("a crop is drawn at one of a few fixed sizes, never smaller than the tracker's own input, and the whole picture is shrunk", () => {
  assert.deepEqual(outSides, [192, 256, 384, 512]);
  assert.deepEqual(outSize({ x: 0, y: 0, w: 96, h: 96 }), { width: 192, height: 192 }, "a far hand is scaled up");
  assert.deepEqual(outSize({ x: 0, y: 0, w: 200, h: 200 }), { width: 256, height: 256 });
  assert.deepEqual(outSize({ x: 0, y: 0, w: 720, h: 720 }), { width: 512, height: 512 });
  assert.deepEqual(outSize(wholeBox(hd)), { width: wholeMost, height: 360 });
  assert.deepEqual(outSize(wholeBox({ width: 320, height: 240 })), { width: 320, height: 240 }, "a small picture is never blown up");
});

test("the search tiles cover the whole picture with overlap, at two sizes", () => {
  assert.deepEqual(tileStarts(720, 360), [0, 180, 360]);
  assert.deepEqual(tileStarts(100, 200), [0]);
  const [big, small] = tileLevels(hd);
  assert.deepEqual([big.length, big[0].w, small.length, small[0].w], [15, 360, 66, 180]);
  for (const tiles of [big, small, tilesOf({ width: 1920, height: 1080 }, 540), tilesOf({ width: 480, height: 640 }, 240)]) {
    const picture = tiles === big || tiles === small ? hd : tiles[0].w === 540 ? { width: 1920, height: 1080 } : { width: 480, height: 640 };
    for (const tile of tiles) assert.ok(tile.x >= 0 && tile.y >= 0 && tile.x + tile.w <= picture.width && tile.y + tile.h <= picture.height, JSON.stringify(tile));
    for (let y = 0; y < picture.height; y += 7) {
      for (let x = 0; x < picture.width; x += 7) assert.ok(tiles.some((tile) => x >= tile.x && x < tile.x + tile.w && y >= tile.y && y < tile.y + tile.h), `${x},${y} is covered`);
    }
    const side = tiles[0].w;
    for (let y = side / 6; y < picture.height - side / 6; y += 31) {
      for (let x = side / 6; x < picture.width - side / 6; x += 31) {
        assert.ok(tiles.some((tile) => x - side / 6 >= tile.x && x + side / 6 <= tile.x + tile.w && y - side / 6 >= tile.y && y + side / 6 <= tile.y + tile.h), `a hand a third of a tile wide at ${x},${y} sits whole inside some tile`);
      }
    }
  }
});

test("the size of hand to expect picks which tiles are searched first", () => {
  assert.equal(levelFor(hd, 0), -1, "nothing known: the whole picture first");
  assert.equal(levelFor(hd, 150), -1, "a near hand is found in the whole picture");
  assert.equal(levelFor(hd, 50), 0);
  assert.equal(levelFor(hd, 20), 1);
});

test("two finds of the same hand are told apart from two hands side by side", () => {
  assert.equal(sameHand({ cx: 100, cy: 100, size: 80 }, { cx: 130, cy: 110, size: 70 }), true);
  assert.equal(sameHand({ cx: 100, cy: 100, size: 80 }, { cx: 200, cy: 100, size: 80 }), false);
});

test("a hand with a point outside the picture counts as cut off", () => {
  assert.equal(cutOff(handAt(640, 360, 100, hd)), false);
  assert.equal(cutOff(handAt(20, 360, 100, hd)), true);
  assert.equal(cutOff(handAt(640, 700, 100, hd)), true);
});

test("the search looks first where something just moved", () => {
  const grey = greyOf(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 80, 80, 80, 255]));
  assert.deepEqual([...grey], [255, 0, 80]);
  const still = new Uint8Array(heatWide * heatHigh).fill(100);
  assert.equal(heatOf(null, still).some((one) => one === 1), false, "the first picture has nothing to compare with");
  assert.equal(heatOf(still, still).some((one) => one === 1), false);
  const moved = new Uint8Array(still);
  for (const [x, y] of [[50, 5], [51, 5], [50, 6], [51, 6]]) moved[y * heatWide + x] = 180;
  const heat = heatOf(still, moved);
  assert.equal(heat.reduce((sum, one) => sum + one, 0), 4);
  const cycle = [wholeBox(hd), ...tileLevels(hd).flat()];
  const picked = hottest(cycle, heat, hd);
  assert.ok(picked > 0, "never the whole picture");
  const tile = cycle[picked];
  assert.ok(tile.x <= 1000 && tile.x + tile.w >= 1040 && tile.y <= 100 && tile.y + tile.h >= 140, JSON.stringify(tile));
  assert.equal(tile.w, 180, "the smallest tile that holds the movement is the hottest");
  assert.notEqual(hottest(cycle, heat, hd, (index) => index === picked), picked, "a tile just tried is passed over");
  assert.equal(hottest(cycle, heatOf(still, still), hd), -1, "nothing moved: nothing picked");
  const speck = new Uint8Array(still);
  speck[0] = 200;
  assert.equal(hottest(cycle, heatOf(still, speck), hd), -1, "one flickering dot isn't movement");
});

test("the step that can clean up a picture before the tracker is switched off until a recipe is given", () => {
  assert.equal(prepareRecipe, prepareOff);
  assert.deepEqual(prepareOff, { filter: "none", low: 0, high: 255, gamma: 1 });
  assert.equal(needsPixels(prepareOff), false);
  assert.equal(needsPixels({ ...prepareOff, gamma: 1.4 }), true);
  const same = levelTable(prepareOff);
  for (let value = 0; value < 256; value += 1) assert.equal(same[value], value);
  const stretched = levelTable({ filter: "none", low: 50, high: 150, gamma: 1 });
  assert.deepEqual([stretched[0], stretched[50], stretched[100], stretched[150], stretched[255]], [0, 0, 128, 255, 255]);
  const lifted = levelTable({ filter: "none", low: 0, high: 255, gamma: 2 });
  assert.ok(lifted[64] > 120 && lifted[64] < 135 && lifted[0] === 0 && lifted[255] === 255);
  assert.equal(levelTable({ filter: "none", low: 300, high: -5, gamma: 0 })[255], 255, "a silly recipe still gives a table");
  const pixels = new Uint8ClampedArray([50, 100, 150, 77, 0, 255, 100, 200]);
  applyLevels(pixels, stretched);
  assert.deepEqual([...pixels], [0, 128, 255, 77, 0, 255, 128, 200], "colours change, the see-through channel doesn't");
});

test("the help for a grey camera is off unless ticked, and off leaves a colour picture exactly as it was", () => {
  assert.equal(recipeFor(false), prepareOff);
  assert.equal(needsPixels(recipeFor(false)), false, "off never reads the picture back at all");
  assert.equal(recipeFor(true), prepareGrey);
  assert.deepEqual(prepareGrey, { ...prepareOff, tint: true });
  assert.equal(needsPixels(prepareGrey), true);
  assert.equal(greyStore, "hands-grey");
  const page = readFileSync(new URL("./hands.html", import.meta.url), "utf8");
  assert.ok(page.includes(`<label id="hn-grey-row" class="hn-tick" for="hn-grey"><input id="hn-grey" type="checkbox"> ${greyLabel}</label>`), "the tick-box is on the page, unticked");
  assert.equal(greyLabel, "Help with a grey (night-vision) camera");
  const script = readFileSync(new URL("./hands.js", import.meta.url), "utf8");
  assert.match(script, /greyTick\.checked = stored\(greyStore\) === "yes";/);
  assert.match(script, /startTracker\(\{ grey: greyTick\.checked \}\)/);
  const core = readFileSync(new URL("./src/hands-core.ts", import.meta.url), "utf8");
  assert.match(core, /if \(needsPixels\(recipe\)\) \{/, "the picture is only read back when a recipe asks");
  assert.match(core, /right: recipe\.tint === true \? palmRight\(points\) : hand\?\.categoryName === "Right"/, "the tracker's own left and right is kept unless the grey help is on");
});

test("the skin tint is the lab's table: 256 shades of grey, each to a warm colour by its formula", () => {
  const table = tintTable();
  assert.equal(table.length, 768);
  for (let value = 0; value < 256; value += 1) {
    const share = value / 255;
    assert.deepEqual([table[value * 3], table[value * 3 + 1], table[value * 3 + 2]], [Math.round(255 * share ** 0.75), Math.round(255 * 0.8 * share), Math.round(255 * 0.66 * share ** 1.25)], String(value));
  }
  assert.deepEqual([...table.slice(0, 3)], [0, 0, 0]);
  assert.deepEqual([...table.slice(3, 6)], [4, 1, 0]);
  assert.deepEqual([...table.slice(64 * 3, 64 * 3 + 3)], [90, 51, 30]);
  assert.deepEqual([...table.slice(128 * 3, 128 * 3 + 3)], [152, 102, 71]);
  assert.deepEqual([...table.slice(255 * 3)], [255, 204, 168]);
  for (let value = 1; value < 256; value += 1) assert.ok(table[value * 3] >= table[value * 3 - 3] && table[value * 3 + 1] >= table[value * 3 - 2] && table[value * 3 + 2] >= table[value * 3 - 1], "brighter grey never comes out darker");
});

test("the tint goes by each dot's brightness and leaves the see-through channel alone", () => {
  const table = tintTable();
  const pixels = new Uint8ClampedArray([128, 128, 128, 77, 0, 0, 0, 255, 255, 255, 255, 9, 255, 0, 0, 255, 0, 255, 0, 255]);
  applyTint(pixels, table);
  assert.deepEqual([...pixels.slice(0, 4)], [152, 102, 71, 77]);
  assert.deepEqual([...pixels.slice(4, 8)], [0, 0, 0, 255]);
  assert.deepEqual([...pixels.slice(8, 12)], [255, 204, 168, 9]);
  assert.deepEqual([...pixels.slice(12, 16)], [...table.slice(76 * 3, 76 * 3 + 3), 255], "pure red is as bright as grey 76");
  assert.deepEqual([...pixels.slice(16, 20)], [...table.slice(150 * 3, 150 * 3 + 3), 255], "pure green is as bright as grey 150");
});
