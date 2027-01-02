// @ts-check
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { drawPicture, drawings } from "./app-thumbs.js";
import { drawPictures, fetchArt, madeTiles } from "./app-picture.js";
import { againMs, finishedSeams } from "./finished.js";
import { noteGoes } from "./app-leads.js";
import { artOfTab } from "./app-tops.js";
import { standInCanvas } from "./wall-look-canvas-rig.js";

const canvas = () => /** @type {any} */ ({ width: 0, height: 0, getContext: () => standInCanvas().context });

test("every picture draws at a phone's sharpness, and the names other pages use for one are all there", () => {
  /** @type {any} */ (globalThis).document = { createElement: canvas };
  for (const id of Object.keys(drawings)) {
    const one = canvas();
    assert.equal(drawPicture(one, id, { t: 3, wide: 160, tall: 90, sharp: 2 }), true, id);
    assert.deepEqual([one.width, one.height], [320, 180], id);
  }
  for (const id of [...Object.values(noteGoes).map((one) => one.art), ...Object.values(artOfTab), "rain", "sun", "cloud", "lampon", "lampoff", "serverbad"]) assert.ok(id in drawings, id);
  assert.equal(drawPicture(canvas(), "nowhere", { t: 0, wide: 160, tall: 90 }), false);
  assert.equal(drawPicture(canvas(), "train", { t: 0, wide: 6, tall: 90 }), false, "no room to draw in");
  delete (/** @type {any} */ (globalThis).document);
});

test("a tile's picture is drawn once, and again only when what it shows or its size changes, one a frame", async () => {
  let drawn = 0;
  /** @type {(() => void)[]} */
  const frames = [];
  const glass = /** @type {any} */ (globalThis);
  Object.assign(glass, { requestAnimationFrame: (/** @type {() => void} */ step) => frames.push(step), window: { devicePixelRatio: 2 }, document: { createElement: canvas } });
  const tile = (/** @type {string} */ art, /** @type {number} */ clientWidth) => ({ clientWidth, clientHeight: 90, width: 0, height: 0, dataset: /** @type {Record<string, string>} */ ({ art }), closest: () => null, getContext: () => ((drawn += 1), standInCanvas().context) });
  const tiles = [tile("train", 160), tile("home", 160), tile("server", 0)];
  const root = /** @type {any} */ ({ querySelectorAll: () => tiles });
  const draw = async () => {
    drawPictures(root);
    await fetchArt();
    await Promise.resolve();
    let count = 0;
    while (frames.length > 0) {
      frames.shift()?.();
      count += 1;
    }
    return count;
  };
  assert.deepEqual([await draw(), drawn], [3, 2]);
  await draw();
  assert.equal(drawn, 2);
  tiles[1].clientWidth = 200;
  tiles[0].dataset.art = "rain";
  await draw();
  assert.equal(drawn, 4);
  for (const name of ["requestAnimationFrame", "window", "document"]) delete glass[name];
});

test("Drive mode and Bench light are finished pictures, drawn when they've come, with the drawing there if they can't", async () => {
  /** @type {(() => void)[]} */
  const frames = [];
  /** @type {any[]} */
  const asked = [];
  const time = { now: 0 };
  for (const address of Object.values(madeTiles)) assert.ok(existsSync(new URL(`.${address}`, import.meta.url)), address);
  const glass = /** @type {any} */ (globalThis);
  Object.assign(glass, { requestAnimationFrame: (/** @type {() => void} */ step) => frames.push(step), window: { devicePixelRatio: 2 }, document: { createElement: canvas } });
  finishedSeams({ shot: () => {
    const shot = { naturalWidth: 312, naturalHeight: 216, src: "", onload: null, onerror: null };
    asked.push(shot);
    return shot;
  }, now: () => time.now, later: () => undefined });
  const tile = (/** @type {string} */ art) => {
    const on = standInCanvas();
    return { clientWidth: 100, clientHeight: 66, width: 0, height: 0, dataset: /** @type {Record<string, string>} */ ({ art }), closest: () => null, getContext: () => on.context, on };
  };
  const tiles = [tile("rover"), tile("benchlight"), tile("lampon")];
  const run = () => {
    while (frames.length > 0) frames.shift()?.();
  };
  drawPictures(/** @type {any} */ ({ querySelectorAll: () => tiles }));
  await fetchArt();
  await Promise.resolve();
  run();
  assert.deepEqual([asked.map((one) => one.src), tiles.map((one) => one.dataset.drawn !== undefined)], [Object.values(madeTiles), [false, false, true]], "Home's lamp keeps its own drawing");
  asked[0].onload();
  asked[1].onerror();
  await Promise.resolve();
  await Promise.resolve();
  run();
  assert.deepEqual(tiles.map((one) => one.dataset.drawn !== undefined), [true, true, true]);
  assert.deepEqual([tiles[0].on.calls.drawImage, tiles[0].on.calls.fill, tiles[0].width, tiles[0].height], [1, undefined, 200, 132]);
  assert.ok((tiles[1].on.calls.fill ?? 0) > 0, "drawn by hand");
  const byHand = tiles[1].on.calls.drawImage ?? 0;
  time.now += againMs;
  drawPictures(/** @type {any} */ ({ querySelectorAll: () => tiles }));
  await Promise.resolve();
  await Promise.resolve();
  run();
  asked[2].onload();
  await Promise.resolve();
  await Promise.resolve();
  run();
  assert.deepEqual([asked.length, tiles[0].on.calls.drawImage, tiles[1].on.calls.drawImage - byHand], [3, 1, 1], "the picture takes its drawing's place when it comes after all");
  finishedSeams();
  for (const name of ["requestAnimationFrame", "window", "document"]) delete glass[name];
});
