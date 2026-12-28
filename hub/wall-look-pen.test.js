// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { groundPools, keptGlowFrom, keptGlowPixels, lookColours, lookTall, lookTheme, lookWide, Pen } from "./wall-look-pen.js";
import { standInCanvas } from "./wall-look-canvas-rig.js";
import { lookFiles } from "./wall-look-pages.js";
import { nothingThere } from "./wall-look-things.js";

/** @typedef {{ alpha: number, image: any, to: number[] }} Drawn */

function painted() {
  /** @type {Drawn[]} */
  const drawn = [];
  /** @type {{ width: number, height: number, stretched: number }[]} */
  const made = [];
  /** @param {Drawn[]} list @param {any} canvas */
  const contextOf = (list, canvas) => /** @type {any} */ ({
    globalAlpha: 1,
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    fillRect: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    translate: () => undefined,
    scale: () => undefined,
    drawImage(/** @type {any} */ image, /** @type {number[]} */ ...to) {
      list.push({ alpha: this.globalAlpha, image, to });
      if (canvas !== null) canvas.stretched++;
    },
  });
  const pen = new Pen(contextOf(drawn, null), (width, height) => {
    /** @type {any} */
    const canvas = { width, height, stretched: 0 };
    const context = contextOf([], canvas);
    canvas.getContext = () => context;
    made.push(canvas);
    return canvas;
  });
  const since = (/** @type {() => void} */ run) => {
    drawn.length = 0;
    run();
    return [...drawn];
  };
  return { pen, made, since };
}

/** @param {Drawn[]} drawn @param {(image: any) => number} colour @param {number} under */
function seen(drawn, colour, under) {
  return drawn.reduce((sum, one) => sum * (1 - one.alpha) + colour(one.image) * one.alpha, under);
}

test("a big glow that stays where it is is stretched once, kept at its own size and only copied after that, in the same place", () => {
  const { pen, since } = painted();
  const lamp = () => pen.lamp(1010.5, 630, 504, "jarvis", 0.22);
  const [first] = since(lamp);
  assert.deepEqual([first.image.width, first.to], [64, [506.5, 126, 1008, 1008]], "the first time nobody knows it'll be there again");
  const [second] = since(lamp);
  assert.deepEqual([second.image.width, second.image.height, second.to, second.alpha], [1009, 1008, [506, 126], 0.22]);
  assert.equal(second.image.stretched, 1);
  const [tenth] = Array.from({ length: 8 }, () => since(lamp)[0]).slice(-1);
  assert.deepEqual([tenth.image, tenth.image.stretched], [second.image, 1], "never stretched again");
  assert.equal(since(() => pen.lamp(1010.5, 630, 504, "bad", 0.22))[0].image.width, 64, "another colour is another glow");
});

test("a small glow and one that moves are drawn as they were, and nothing is kept for them", () => {
  const { pen, made, since } = painted();
  for (let i = 0; i < 6; i++) assert.equal(since(() => pen.lamp(300, 300, keptGlowFrom - 1, "jarvis", 0.5))[0].to.length, 4);
  for (let i = 0; i < 60; i++) assert.equal(since(() => pen.lamp(900 + i, 500, 400, "jarvis", 0.5))[0].to.length, 4);
  assert.equal(made.filter((one) => one.width > 64).length, 0);
  assert.ok(pen.glowsAsked.size <= 24, String(pen.glowsAsked.size));
});

test("the glows kept never hold more than their share of memory: the one used longest ago goes, and one too big is never kept", () => {
  const { pen, since } = painted();
  const twice = (/** @type {number} */ x, /** @type {number} */ r) => {
    pen.lamp(x, 500, r, "jarvis", 0.5);
    return since(() => pen.lamp(x, 500, r, "jarvis", 0.5))[0];
  };
  const kept = Array.from({ length: 9 }, (_, i) => twice(900 + i, 450).image);
  const held = [...pen.glows.values()];
  assert.ok(held.reduce((sum, one) => sum + one.size, 0) <= keptGlowPixels && held.length >= 5, String(held.length));
  assert.deepEqual([kept[0].width, kept.at(-1).width], [0, 900], "what's let go gives its memory back");
  const oldest = held[0].canvas;
  assert.equal(since(() => pen.lamp(909 - held.length, 500, 450, "jarvis", 0.5))[0].image, oldest);
  twice(950, 450);
  assert.deepEqual([oldest.width, held[1].canvas.width], [900, 0], "one still in use isn't the one that goes");
  assert.equal(twice(900, 1200).to.length, 4);
});

test("a change of background blends two that are ready, never stretching the small ones again for each picture, and is the same blend", () => {
  const { pen, made, since } = painted();
  const level = (/** @type {any} */ image) => (image === pen.floors.find((one) => one.tone === "next")?.canvas ? 200 : 40);
  since(() => pen.ground("jarvis", "jarvis", 1));
  assert.deepEqual(since(() => pen.ground("jarvis", "next", 0)).map((one) => [one.image.width, one.alpha]), [[lookWide, 1]], "nothing of the new one shows yet, so it isn't made in the first picture of a change");
  for (const share of [0.1, 0.4, 0.9]) {
    const drawn = since(() => pen.ground("jarvis", "next", share));
    assert.deepEqual(drawn.map((one) => [one.image.width, one.image.height, one.to]), [[lookWide, lookTall, [0, 0]], [lookWide, lookTall, [0, 0]]]);
    assert.ok(Math.abs(seen(drawn, level, 0) - (40 + 160 * share)) < 1e-6);
    for (const veil of [0.3, 0.8, 1]) assert.ok(Math.abs(seen(since(() => pen.veil(veil)), level, 100) - (100 * (1 - veil) + (40 + 160 * share) * veil)) < 1e-6, `${share} ${veil}`);
  }
  assert.deepEqual(since(() => pen.ground("jarvis", "next", 1)).map((one) => one.alpha), [1]);
  assert.ok(Math.abs(seen(since(() => pen.veil(0.5)), level, 100) - 150) < 1e-6);
  const whole = () => made.filter((one) => one.width === lookWide);
  assert.deepEqual(whole().map((one) => one.stretched), [1, 1]);
  for (const [from, to] of [["next", "bad"], ["bad", "field"], ["field", "next"]]) for (const share of [0.2, 0.6, 1]) pen.ground(from, to, share);
  assert.equal(whole().length, 2, "never more than two of them, however many pages are gone through");
  assert.equal(whole().reduce((sum, one) => sum + one.stretched, 0), 5);
  assert.deepEqual(pen.floors.map((one) => one.tone), ["next", "field"]);
});

/** @param {string} colour @returns {number} */
function bright(colour) {
  const parts = colour.startsWith("#") ? [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)) : (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  return parts.reduce((sum, one) => sum + one, 0);
}

test("a drawing that can't be read has nothing in it darker than the wall behind it, on any page and any tab, so nothing in it is a black hole", async () => {
  const { context } = standInCanvas();
  /** @type {string[]} */
  const holes = [];
  let filled = 0;
  let where = "";
  context.fill = () => {
    if (typeof context.fillStyle !== "string" || context.globalAlpha < 0.05) return;
    filled++;
    if (bright(context.fillStyle) < bright(lookTheme.bg)) holes.push(`${where}: ${context.fillStyle}`);
  };
  const pen = new Pen(context, () => /** @type {any} */ ({ getContext: () => standInCanvas().context }));
  const ids = Object.keys(lookFiles).filter((id) => !lookFiles[id].includes("/dist/"));
  assert.ok(ids.length > 20);
  for (const id of ids) {
    const { look } = await import(lookFiles[id]);
    /** @type {Record<string, any>} */
    const made = await import(`./wall-look-fixtures/${id}.js`).catch(() => ({}));
    const pages = Object.values(made).flatMap((one) => (Array.isArray(one?.tabs) ? [one] : Array.isArray(one?.home?.tabs) ? [one.home] : []));
    for (const page of pages.length === 0 ? [{ tabs: [{ id, body: { draw: null, tone: "stone", state: "failed" } }] }] : pages) {
      for (const tab of page.tabs) {
        where = `${id} ${tab.id}`;
        pen.bare = true;
        const draws = Object.fromEntries(page.tabs.map((/** @type {any} */ one) => [one.id, null]));
        const f = { t: 6, tab: tab.id, from: tab.id, e: 1, a: 1, draw: null, draws, body: tab.body ?? { draw: null, tone: "stone" }, page, flip: false, pick: null, still: true, spin: 0, look: null };
        if (look.bare === undefined) nothingThere(pen, 0, 1);
        else look.bare(pen, f);
      }
    }
  }
  assert.ok(filled > 200, String(filled));
  assert.deepEqual([...new Set(holes)], []);
});

test("lockdown and pairing stand on the same ground as every page, worked out from the pen's own", () => {
  const css = readFileSync(new URL("./wall-look.css", import.meta.url), "utf8");
  const plain = (/** @type {number} */ value, places = 2) => String(Number(value.toFixed(places)));
  const rgb = (/** @type {string} */ hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
  for (const tone of [lookColours.media, lookColours.jarvis]) {
    const ground = groundPools(tone).reverse().map(([x, y, r, sq, hex, a]) => `    radial-gradient(${plain(r / 19.2)}% ${plain((r * sq) / 10.8)}% at ${plain(x / 19.2)}% ${plain(y / 10.8)}%, rgba(${rgb(hex)}, ${a}), rgba(${rgb(hex)}, ${plain(a * 0.4, 3)}) 50%, rgba(${rgb(hex)}, 0))`);
    assert.ok(css.includes(`--lk-ground:\n${ground.join(",\n")};`), tone);
  }
  assert.ok(css.includes(`background-color: ${lookTheme.bg.toLowerCase()};`));
});
