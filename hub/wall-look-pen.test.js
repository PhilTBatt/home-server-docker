// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { groundPools, keptGlowFrom, keptGlowPixels, lookColours, lookTall, lookTheme, lookWide, Pen } from "./wall-look-pen.js";
import { standInCanvas } from "./wall-look-canvas-rig.js";
import { lookFiles } from "./wall-look-pages.js";
import { nothingThere } from "./wall-look-things.js";

/** @typedef {{ alpha: number, image: any, to: number[], at: number[] }} Drawn */

const unmoved = [1, 0, 0, 1, 0, 0];

/** @param {number} [wide] @param {number} [tall] */
function painted(wide = lookWide, tall = lookTall) {
  /** @type {Drawn[]} */
  const drawn = [];
  /** @type {{ width: number, height: number, stretched: number, drawn: Drawn[] }[]} */
  const made = [];
  let moved = 0;
  let asked = 0;
  /** @param {Drawn[]} list @param {any} canvas */
  const contextOf = (list, canvas) => /** @type {any} */ ({
    globalAlpha: 1,
    at: unmoved,
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    fillRect: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    translate: () => undefined,
    scale: () => undefined,
    setTransform(/** @type {number[]} */ ...to) {
      this.at = to;
      if (canvas === null) moved++;
    },
    getTransform() {
      const [a, b, c, d, e, f] = this.at;
      if (canvas === null) asked++;
      return { a, b, c, d, e, f };
    },
    drawImage(/** @type {any} */ image, /** @type {number[]} */ ...to) {
      list.push({ alpha: this.globalAlpha, image, to, at: this.at });
      if (canvas !== null) canvas.stretched++;
    },
  });
  const main = Object.assign(contextOf(drawn, null), { canvas: { width: wide, height: tall } });
  const pen = new Pen(main, (width, height) => {
    /** @type {any} */
    const canvas = { width, height, stretched: 0, drawn: [] };
    const context = contextOf(canvas.drawn, canvas);
    canvas.getContext = () => context;
    made.push(canvas);
    return canvas;
  });
  const since = (/** @type {() => void} */ run) => {
    drawn.length = 0;
    run();
    return [...drawn];
  };
  return { pen, made, since, main, other: () => contextOf(drawn, null), moved: () => moved, asked: () => asked };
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

const fit = { s: 0.75, x: -60.5, y: -20.25 };
const home = [fit.s, 0, 0, fit.s, fit.x, fit.y];

test("a pen that was never fitted draws the ground, the veil and a kept glow just as it did, and never moves the picture or asks where it stands", () => {
  const { pen, made, since, main, moved, asked } = painted();
  assert.deepEqual([pen.fitted, pen.fits(), pen.main === main], [{ s: 1, x: 0, y: 0 }, false, true]);
  assert.equal(pen.fit(1, 0, 0), false, "told the fit it already has, nothing has changed");
  pen.ground("jarvis", "next", 0.4);
  pen.veil(0.5);
  pen.lamp(1010.5, 630, 504, "jarvis", 0.22);
  const kept = since(() => pen.lamp(1010.5, 630, 504, "jarvis", 0.22))[0].image;
  const floors = pen.floors.map((one) => one.canvas);
  assert.equal(pen.fit(1, 0, 0), false);
  assert.deepEqual([pen.floors.map((one) => one.canvas), kept.width, pen.glows.size], [floors, 1009, 1], "and nothing made is let go");
  assert.deepEqual(since(() => pen.ground("jarvis", "next", 0.4)).map((one) => [one.image.width, one.image.height, one.to, one.alpha]), [[lookWide, lookTall, [0, 0], 1], [lookWide, lookTall, [0, 0], 0.4]]);
  assert.deepEqual(since(() => pen.veil(0.5)).map((one) => [one.image.width, one.to]), [[lookWide, [0, 0]], [lookWide, [0, 0]]]);
  assert.deepEqual(since(() => pen.lamp(1010.5, 630, 504, "jarvis", 0.22)).map((one) => [one.image, one.to]), [[kept, [506, 126]]]);
  assert.deepEqual(since(() => pen.lamp(300, 300, keptGlowFrom - 1, "jarvis", 0.5))[0].to, [300 - keptGlowFrom + 1, 300 - keptGlowFrom + 1, (keptGlowFrom - 1) * 2, (keptGlowFrom - 1) * 2]);
  assert.deepEqual([moved(), asked(), main.at], [0, 0, unmoved]);
  assert.deepEqual(made.filter((one) => one.width === lookWide).map((one) => [one.height, one.drawn.map((each) => each.at)]), [[lookTall, [unmoved]], [lookTall, [unmoved]]], "its floors are the drawing's own size, with nothing moved inside them");
  assert.equal(pen.atHome(), true);
  pen.home();
  assert.deepEqual([moved(), main.at], [1, unmoved], "and its home is where the picture already was");
});

test("a fit says whether it changed anything, and a change lets go of the floors and glows made for the old one", () => {
  const { pen, since } = painted(1280, 720);
  const lamp = () => since(() => pen.lamp(1010.5, 630, 504, "jarvis", 0.22))[0].image;
  const fill = () => {
    pen.ground("jarvis", "next", 0.4);
    lamp();
    pen.lamp(700, 400, 300, "bad", 0.5);
    return lamp();
  };
  const plain = fill();
  assert.deepEqual([plain.width, pen.floors.length, pen.glows.size, pen.glowsAsked.size], [1009, 2, 1, 1]);
  assert.equal(pen.fit(fit.s, fit.x, fit.y), true);
  assert.deepEqual([pen.fitted, pen.fits()], [fit, true]);
  assert.deepEqual([plain.width, pen.floors, pen.glows.size, pen.glowsAsked.size], [0, [], 0, 0], "what was kept gives its memory back");
  const fitted = fill();
  assert.deepEqual([fitted.width, pen.floors.length, pen.glows.size, pen.glowsAsked.size], [757, 2, 1, 1]);
  assert.equal(pen.fit(fit.s, fit.x, fit.y), false, "the same fit again");
  assert.deepEqual([fitted.width, pen.floors.length, pen.glows.size, pen.glowsAsked.size], [757, 2, 1, 1], "keeps everything");
  for (const [s, x, y] of [[0.5, fit.x, fit.y], [0.5, 3, fit.y], [0.5, 3, 4]]) {
    fill();
    assert.equal(pen.fit(s, x, y), true, `${s} ${x} ${y}`);
    assert.deepEqual([pen.fitted, pen.floors, pen.glows.size, pen.glowsAsked.size], [{ s, x, y }, [], 0, 0], `${s} ${x} ${y}`);
    assert.equal(pen.fit(s, x, y), false, `${s} ${x} ${y}`);
  }
  for (const [s, x, y] of [[1, 5, 0], [1, 0, 5], [0.5, 0, 0]]) {
    pen.fit(s, x, y);
    assert.equal(pen.fits(), true, `${s} ${x} ${y}`);
  }
  assert.equal(pen.fit(1, 0, 0), true, "back to none is a change too");
  assert.equal(pen.fits(), false);
});

test("home puts the screen's own picture back to its fit, whatever's being drawn on, and a pen drawing somewhere else isn't fitted there", () => {
  const { pen, main, other } = painted(1280, 720);
  pen.fit(fit.s, fit.x, fit.y);
  assert.deepEqual(main.at, unmoved, "fitting alone moves nothing");
  pen.home();
  assert.deepEqual(main.at, home);
  main.setTransform(2, 0, 0, 2, 7, 9);
  const aside = other();
  pen.k = aside;
  assert.equal(pen.fits(), false);
  pen.home();
  assert.deepEqual([main.at, aside.at], [home, unmoved], "it's the screen's picture that goes home, never the one lent");
  pen.k = main;
  assert.equal(pen.fits(), true);
});

test("the picture is at home within a thousandth of its fit, and never when it's turned, another size or somewhere else", () => {
  const { pen, main, other } = painted(1280, 720);
  pen.fit(fit.s, fit.x, fit.y);
  assert.equal(pen.atHome(), false, "not before it's been sent there");
  pen.home();
  assert.equal(pen.atHome(), true);
  for (const i of [0, 3, 4, 5]) {
    for (const [off, still] of /** @type {[number, boolean][]} */ ([[0.0009, true], [-0.0009, true], [0.0011, false], [-0.0011, false], [0.5, false]])) {
      main.setTransform(...home.map((one, at) => (at === i ? one + off : one)));
      assert.equal(pen.atHome(), still, `${i} ${off}`);
    }
  }
  for (const i of [1, 2]) {
    for (const off of [1e-9, -1e-9, 0.3]) {
      main.setTransform(...home.map((one, at) => (at === i ? off : one)));
      assert.equal(pen.atHome(), false, `${i} ${off}`);
    }
  }
  main.setTransform(1, 0, 0, 1, 0, 0);
  assert.equal(pen.atHome(), false);
  pen.home();
  const aside = other();
  pen.k = aside;
  assert.equal(pen.atHome(), false, "it's asked of what's being drawn on");
  aside.setTransform(...home);
  assert.equal(pen.atHome(), true);
});

test("fitted, the ground is made once at the screen's own size with the fit inside it, laid dot for dot, and the picture is put back to its fit after", () => {
  const { pen, made, since, main } = painted(1280, 720);
  pen.fit(fit.s, fit.x, fit.y);
  pen.home();
  const level = (/** @type {any} */ image) => (image === pen.floors.find((one) => one.tone === "next")?.canvas ? 200 : 40);
  const laid = (/** @type {Drawn[]} */ drawn) => drawn.map((one) => [one.image.width, one.image.height, one.to, one.at, one.alpha]);
  assert.deepEqual(laid(since(() => pen.ground("jarvis", "jarvis", 1))), [[1280, 720, [0, 0], unmoved, 1]]);
  assert.deepEqual(main.at, home);
  assert.deepEqual(made.filter((one) => one.width === 1280).map((one) => one.drawn.map((each) => [each.to, each.at])), [[[[0, 0, lookWide, lookTall], home]]], "the whole drawing's ground, brought down to the screen by the fit");
  assert.deepEqual(laid(since(() => pen.ground("jarvis", "next", 0))), [[1280, 720, [0, 0], unmoved, 1]]);
  assert.deepEqual(main.at, home);
  for (const share of [0.1, 0.4, 0.9]) {
    const drawn = since(() => pen.ground("jarvis", "next", share));
    assert.deepEqual(laid(drawn), [[1280, 720, [0, 0], unmoved, 1], [1280, 720, [0, 0], unmoved, share]]);
    assert.ok(Math.abs(seen(drawn, level, 0) - (40 + 160 * share)) < 1e-6);
    assert.deepEqual(main.at, home, String(share));
    for (const veil of [0.3, 0.8, 1]) {
      const over = since(() => pen.veil(veil));
      assert.deepEqual(over.map((one) => [one.image.width, one.to, one.at]), [[1280, [0, 0], unmoved], [1280, [0, 0], unmoved]], `${share} ${veil}`);
      assert.ok(Math.abs(seen(over, level, 100) - (100 * (1 - veil) + (40 + 160 * share) * veil)) < 1e-6, `${share} ${veil}`);
      assert.deepEqual(main.at, home, `${share} ${veil}`);
    }
  }
  assert.deepEqual(laid(since(() => pen.ground("jarvis", "next", 1))), [[1280, 720, [0, 0], unmoved, 1]]);
  assert.deepEqual(main.at, home);
  for (const [from, to] of [["next", "bad"], ["bad", "field"], ["field", "next"]]) for (const share of [0.2, 0.6, 1]) pen.ground(from, to, share);
  const whole = made.filter((one) => one.width === 1280);
  assert.deepEqual([whole.length, whole.reduce((sum, one) => sum + one.stretched, 0), made.some((one) => one.width === lookWide)], [2, 5, false], "still never more than two, and none at the drawing's size");
  assert.ok(whole.every((one) => one.drawn.every((each) => String(each.at) === String(home) && String(each.to) === String([0, 0, lookWide, lookTall]))));
});

test("fitted, a veil laid while the picture's away from home goes down over the same ground, stretched back to where it is, and leaves the picture where it was", () => {
  const { pen, since, main, other } = painted(1280, 720);
  pen.fit(fit.s, fit.x, fit.y);
  pen.home();
  pen.ground("jarvis", "next", 0.4);
  const back = [-fit.x / fit.s, -fit.y / fit.s, 1280 / fit.s, 720 / fit.s];
  const turned = [1.5, 0, 0, 1.5, 40, 0];
  main.setTransform(...turned);
  assert.deepEqual(since(() => pen.veil(0.5)).map((one) => [one.image.width, one.to, one.at]), [[1280, back, turned], [1280, back, turned]]);
  assert.deepEqual(main.at, turned);
  pen.home();
  const aside = other();
  pen.k = aside;
  assert.deepEqual(since(() => pen.veil(1)).map((one) => [one.image.width, one.to, one.at]), [[1280, back, unmoved], [1280, back, unmoved]], "and the same on a picture lent to it");
  assert.deepEqual([aside.at, main.at], [unmoved, home]);
});

test("fitted, a big glow that stays is kept at the size the screen shows it and copied dot for dot, apart from the one kept for a picture away from home", () => {
  const { pen, since, main } = painted(1280, 720);
  pen.fit(fit.s, fit.x, fit.y);
  pen.home();
  const lamp = () => since(() => pen.lamp(1010.5, 630, 504, "jarvis", 0.22));
  const [first] = lamp();
  assert.deepEqual([first.image.width, first.to, first.at], [64, [506.5, 126, 1008, 1008], home], "the first time it's stretched through the fit like anything else");
  const [second] = lamp();
  assert.deepEqual([second.image.width, second.image.height, second.to, second.at, second.alpha], [757, 757, [319, 74], unmoved, 0.22]);
  assert.deepEqual(second.image.drawn.map((/** @type {Drawn} */ one) => [one.image.width, one.to]), [[64, [0.375, 0.25, 756, 756]]]);
  assert.deepEqual(main.at, home, "and the picture goes back to its fit");
  const [tenth] = Array.from({ length: 8 }, () => lamp()[0]).slice(-1);
  assert.deepEqual([tenth.image, tenth.image.stretched, tenth.at, main.at], [second.image, 1, unmoved, home]);
  const small = since(() => pen.lamp(300, 300, keptGlowFrom - 1, "jarvis", 0.5));
  assert.deepEqual(small.map((one) => [one.image.width, one.to.length, one.at]), [[64, 4, home]], "a small one is drawn through the fit each time");
  const turned = [1.5, 0, 0, 1.5, 40, 0];
  main.setTransform(...turned);
  assert.deepEqual(lamp().map((one) => [one.image.width, one.to, one.at]), [[64, [506.5, 126, 1008, 1008], turned]]);
  const [away] = lamp();
  assert.deepEqual([away.image.width, away.image.height, away.to, away.at, main.at], [1009, 1008, [506, 126], turned, turned], "kept at the drawing's own size, and the picture left alone");
  assert.equal(pen.glows.size, 2);
  pen.home();
  assert.equal(lamp()[0].image, second.image, "each is still there for its own");
  assert.equal(pen.fit(1, 0, 0), true);
  assert.deepEqual([second.image.width, away.image.width, pen.glows.size], [0, 0, 0]);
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
