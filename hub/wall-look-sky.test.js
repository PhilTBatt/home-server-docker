// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { drawMoon, faceSize, isMoon, newFace, rowsAtOnce, seaAt, shadeFace, sunFrom, workFace } from "./wall-look-moon.js";
import { Pen } from "./wall-look-pen.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";
import * as fixtures from "./wall-look-fixtures/sky.js";
import { freeSpot, inside, linesOn, look, middle, moonSpot, place, shareInside, smoothed, turned, viewFor, viewOf } from "./wall-look-sky.js";

/** @returns {{ pen: Pen, words: string[], pictures: number[], calls: () => number }} */
function standIn() {
  /** @type {string[]} */
  const words = [];
  /** @type {number[]} */
  const pictures = [];
  let calls = 0;
  /** @returns {any} */
  const context = () => new Proxy({}, {
    get: (_all, name) => {
      if (name === "measureText") return (/** @type {string} */ text) => ({ width: text.length * 17 });
      if (name === "createImageData") return (/** @type {number} */ w, /** @type {number} */ h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (name === "createRadialGradient") return () => ({ addColorStop() {} });
      if (name === "fillText") return (/** @type {string} */ text) => void words.push(text);
      if (name === "drawImage") return (/** @type {any} */ picture) => void pictures.push(picture.width);
      return () => void (calls += 1);
    },
    set: () => true,
  });
  const pen = new Pen(context(), (wide, tall) => /** @type {any} */ ({ width: wide, height: tall, getContext: context }));
  return { pen, words, pictures, calls: () => calls };
}

/** @param {any} page @param {string} id @param {any} [more] @returns {any} */
const frame = (page, id, more = {}) => ({ t: 6, tab: id, from: id, e: 1, a: 1, draw: page.tabs.find((/** @type {any} */ tab) => tab.id === id).body.draw, draws: {}, body: page.tabs[0].body, page, flip: false, pick: null, still: true, spin: 0, look: null, ...more });

test("east is on the left looking south, the horizon is level, and higher in the sky is higher on the screen", () => {
  const view = { facing: 180, reach: 940, foot: 806 };
  const spots = [90, 135, 180, 225, 270].map((az) => place(view, az, 0));
  for (const spot of spots) assert.ok(spot !== null && Math.abs(spot.y - 806) < 1e-9);
  assert.equal(spots[2]?.x, middle);
  assert.ok((spots[1]?.x ?? 0) < middle && (spots[3]?.x ?? 0) > middle);
  assert.ok((place(view, 180, 60)?.y ?? 999) < (place(view, 180, 20)?.y ?? 0));
  assert.equal(place(view, 0, 0), null, "right behind him");
  assert.deepEqual([turned(350, 10), turned(10, 350), turned(180, 180)], [20, -20, 0]);
});

test("the view turns and sizes itself so the pick is whole, the moon and the planets are in, and a pass that's coming fits", () => {
  for (const [name, page] of Object.entries(fixtures).filter(([name]) => name !== "failed")) {
    const draw = frame(page, "sky").draw;
    const view = viewOf(draw);
    assert.equal(view, viewOf(draw), "worked out once for each answer");
    assert.notEqual(moonSpot(view, draw.moon), null, `${name}: the moon`);
    for (const one of draw.planets) assert.ok(inside(place(view, one.az, one.alt)), `${name}: ${one.name}`);
    const main = draw.figures.find((/** @type {any} */ one) => one.id === draw.main);
    if (main !== undefined) assert.equal(shareInside(linesOn(view, main)), 1, `${name}: ${main.name}`);
    if (draw.pass?.leads === true) for (const [az, alt] of draw.pass.path) assert.ok(inside(place(view, az, alt)), `${az} ${alt}`);
  }
  const alone = viewFor({ facing: 180, groups: [{ worth: 9, spots: [[170, 30], [190, 45]] }] });
  assert.deepEqual([alone.facing, alone.reach], [180, 900], "with nothing else to fit it's close up");
  const behind = viewFor({ facing: 180, groups: [{ worth: 9, spots: [[115, 30], [245, 30]] }, { worth: 2, spots: [[0, 5]] }] });
  assert.equal(behind.facing, 180, "what can't be fitted beside it is left out");
});

test("the moon is there and named when it isn't up: at the rooftops, saying when", () => {
  for (const [page, words] of /** @type {const} */ ([[fixtures.leads, "The moon"], [fixtures.gone, "The moon, gone at 20:44"]])) {
    const { written } = drawn(look, page, "sky");
    assert.ok(written.some((one) => one.words === words), `${words} in ${written.map((one) => one.words).join()}`);
  }
  const view = { facing: 180, reach: 500, foot: 806 };
  assert.ok((moonSpot(view, { az: 120, alt: 0 })?.y ?? 999) < 770, "high enough to show over the roofs");
  assert.equal(moonSpot(view, { az: 0, alt: 5 }), null);
  assert.equal(moonSpot(view, null), null);
});

test("nothing written on the sky sits on anything else, and it all stays inside the drawing", () => {
  for (const [name, page] of Object.entries(fixtures).filter(([name]) => name !== "failed")) {
    const { written } = drawn(look, page, "sky");
    assert.deepEqual([onTop(written), outsideArea(written)], [[], []], name);
    for (const one of frame(page, "sky").draw.planets) assert.ok(written.some((word) => word.words === one.name), `${name}: ${one.name}`);
  }
});

test("a name goes in the first free place, never on another and never off the drawing", () => {
  assert.deepEqual(freeSpot([[800, 300, 900, 340]], [[850, 310, 950, 350], [910, 310, 990, 350]]), [910, 310, 990, 350]);
  assert.equal(freeSpot([], [[600, 300, 720, 340], [1800, 300, 1900, 340], [800, 780, 900, 820]]), null);
});

test("a path given in whole degrees is smoothed, and keeps its two ends", () => {
  const steps = [[0, 0], [10, 10], [20, 0], [30, 10], [40, 0]];
  const after = smoothed(steps, 14);
  assert.deepEqual([after[0], after[4]], [[0, 0], [40, 0]]);
  assert.ok(Math.abs(after[2][1] - after[1][1]) < 1);
});

test("every tab of every set draws, says its names, and takes nothing it can't read", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    for (const tab of page.tabs) {
      if (tab.body.draw === null) continue;
      assert.equal(look.fits(tab.id, tab.body.draw), true, `${name} ${tab.id}`);
      const { pen, words } = standIn();
      look.paint(pen, frame(page, tab.id));
      assert.ok(words.length > 0, `${name} ${tab.id}`);
      assert.ok(!words.some((word) => /undefined|NaN|null/.test(word)), words.join());
    }
  }
  const { pen, words } = standIn();
  look.paint(pen, frame(fixtures.full, "sky"));
  for (const word of ["Orion", "Betelgeuse", "Rigel", "The moon", "Jupiter", "Mars", "Space station, 05:10", "SW"]) assert.ok(words.includes(word), `${word} in ${words.join()}`);
  const coming = standIn();
  look.paint(coming.pen, frame(fixtures.leads, "sky"));
  assert.ok(coming.words.includes("18:12"));
  const good = frame(fixtures.full, "sky").draw;
  for (const bad of [{ ...good, stars: [[1, 2, 3]] }, { ...good, facing: null }, { ...good, moon: { az: 1, alt: 2 } }, { ...good, pass: { path: "x" } }, { ...good, kind: "moon" }, {}]) assert.equal(look.fits("sky", bad), false);
  assert.equal(look.fits("moon", good), false);
});

test("the week marks the full moon's night and starts at Tonight", () => {
  const { pen, words } = standIn();
  look.paint(pen, frame(fixtures.full, "moon"));
  assert.deepEqual(words, fixtures.full.tabs[1].body.draw.nights.map((/** @type {any} */ night) => night.day));
  assert.equal(words[0], "Tonight");
});

test("the moon has its dark seas where they are, its rays, and is lit from the side the sun's on", () => {
  assert.ok(seaAt(-18, 34) > 0.6 && seaAt(18, 27) > 0.6 && seaAt(10, -70) < 0.1);
  const face = newFace(64);
  assert.equal(workFace(face, 0, 0, 20), false);
  assert.equal(workFace(face, 0, 0, 64), true);
  const shade = (/** @type {number} */ lit, /** @type {number} */ angle) => {
    const out = new Uint8ClampedArray(64 * 64 * 4);
    shadeFace(face, sunFrom(lit, angle), out);
    return (/** @type {number} */ x, /** @type {number} */ y) => out[(y * 64 + x) * 4];
  };
  const half = shade(0.5, 90);
  assert.ok(half(54, 32) > 90 && half(10, 32) < 30, "right side lit");
  const old = shade(0.5, 270);
  assert.ok(old(10, 32) > 90 && old(54, 32) < 30);
  const below = shade(0.2, 180);
  assert.ok(below(32, 61) > below(32, 4) + 30);
  const full = shade(1, 0);
  assert.ok(full(10, 32) > 90 && full(54, 32) > 90);
  assert.equal(shade(0.5, 90)(0, 0), 0);
});

test("the moon's face is worked out a few rows at a time, once, and then only shaded again when the light moves", () => {
  const { pen, pictures } = standIn();
  const moon = { lit: 0.8, tilt: 100, face: 10 };
  let asked = 0;
  pen.again = () => void asked++;
  for (let i = 0; i < Math.ceil(faceSize / rowsAtOnce) - 1; i++) drawMoon(pen, 1250, 440, 200, moon, 1);
  assert.equal(pictures.length, 0);
  drawMoon(pen, 1250, 440, 200, moon, 1);
  assert.deepEqual(pictures, [faceSize]);
  assert.equal(asked, Math.ceil(faceSize / rowsAtOnce) - 1, "it asks for its next go, so a wall standing still gets its moon too, and stops asking once it's there");
  drawMoon(pen, 1250, 440, 50, { ...moon, lit: 0.3 }, 1);
  assert.equal(pictures.length, 2);
  const slow = standIn();
  for (let i = 0; i < Math.ceil(faceSize / rowsAtOnce) - 1; i++) look.paint(slow.pen, frame(fixtures.full, "moon", { still: false }));
  assert.ok(!slow.pictures.includes(faceSize), "eight moons on the page still only do one go's work a frame");
  look.paint(slow.pen, frame(fixtures.full, "moon", { still: false }));
  assert.equal(slow.pictures.filter((one) => one === faceSize).length, 8);
  for (const bad of [null, {}, { lit: 2, tilt: 0, face: 0 }, { lit: 0.5, tilt: NaN, face: 0 }]) assert.equal(isMoon(/** @type {any} */ (bad)), false);
});

test("when it can't be read there's only an outline, with no stars, lights or names", () => {
  const { pen, words } = standIn();
  pen.bare = true;
  look.bare?.(pen, frame(fixtures.full, "sky"));
  look.bare?.(pen, frame(fixtures.full, "moon"));
  assert.deepEqual(words, []);
});
