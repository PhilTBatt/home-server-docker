// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PageDocument } from "./page-dom.js";
import { likelyRain, pictureOf } from "./tile-pictures.js";

const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
Object.assign(globalThis, { document: new PageDocument("<body></body>", {}) });

/**
 * @param {import("./tile-pictures.js").Picture} picture
 * @returns {{ tag: string, class: string, [name: string]: string }[]}
 */
function parts(picture) {
  return [.../** @type {any} */ (pictureOf(picture)).children].map((one) => ({ tag: one.tagName.toLowerCase(), class: one.getAttribute("class") ?? "", ...Object.fromEntries([...one.attributes]) }));
}

/** @type {Record<string, import("./tile-pictures.js").Picture>} */
const each = {
  ring: { draw: "ring", share: 0.8, words: "12", under: "min" },
  day: { draw: "day", spans: [{ from: 0.2, to: 0.4, ink: "blue" }], now: 0.1 },
  dots: { draw: "dots", dots: [{ at: 0.5, ink: "mint" }, { at: 0.6, ink: "purple" }], now: 0.7 },
  rain: { draw: "rain", chances: [100, 40, 39, 0, null, 5, 60, 80, 90] },
  bins: { draw: "bins", colours: ["black", "green", "brown", "food", "other"] },
  steps: { draw: "steps", step: 2 },
  bar: { draw: "bar", share: 0.5 },
};

test("every picture is drawn from attributes alone, hidden from a screen reader, with colours that style.css has", () => {
  for (const [name, picture] of Object.entries(each)) {
    const svg = /** @type {any} */ (pictureOf(picture));
    assert.equal(svg.getAttribute("aria-hidden"), "true", name);
    for (const one of [svg, ...svg.children]) {
      assert.equal(one.getAttribute("style"), null, name);
      for (const each of (one.getAttribute("class") ?? "").split(" ").filter((/** @type {string} */ part) => /^(ink|line|bin|picture)-/.test(part))) assert.ok(style.includes(`.${each} {`) || style.includes(`.${each},`), `no .${each}`);
    }
  }
});

test("a picture never draws outside its box, however odd its numbers are", () => {
  for (const odd of [-3, 0, 0.5, 1, 7, Number.NaN]) {
    for (const picture of /** @type {import("./tile-pictures.js").Picture[]} */ ([{ draw: "day", spans: [{ from: odd, to: odd, ink: "blue" }, { from: odd, to: 0.4, ink: "blue" }], now: odd }, { draw: "dots", dots: [{ at: odd, ink: "mint" }], now: odd }, { draw: "bar", share: odd }, { draw: "rain", chances: [odd * 100] }])) {
      const [, , wide, high] = (/** @type {any} */ (pictureOf(picture)).getAttribute("viewBox") ?? "").split(" ").map(Number);
      for (const one of parts(picture)) {
        const left = one.tag === "circle" ? Number(one.cx) - Number(one.r) : Number(one.x);
        const right = one.tag === "circle" ? Number(one.cx) + Number(one.r) : left + Number(one.width);
        const top = one.tag === "circle" ? Number(one.cy) - Number(one.r) : Number(one.y);
        const foot = one.tag === "circle" ? Number(one.cy) + Number(one.r) : top + Number(one.height);
        assert.ok(left >= 0 && right <= wide + 0.01 && top >= 0 && foot <= high + 0.01 && right > left, `${JSON.stringify(picture)} draws ${JSON.stringify(one)}`);
      }
    }
  }
});

test("the ring fills as the time to leave comes closer, and the rain's bars stand out from a likely chance", () => {
  const arc = (/** @type {number} */ share) => Number((parts({ draw: "ring", share, words: "", under: "" })[1]["stroke-dasharray"] ?? "").split(" ")[0]);
  assert.deepEqual([arc(0), arc(0.5) > arc(0.2), Math.round(arc(1)), arc(4) === arc(1)], [0, true, 163, true]);
  const bars = parts(each.rain);
  assert.equal(bars.length, 8);
  assert.deepEqual(bars.map((one) => one.class === "ink-blue"), [true, true, false, false, false, false, true, true]);
  assert.equal(likelyRain, 40);
  assert.ok(Number(bars[0].height) === 28 && Number(bars[3].height) === 3);
});

test("a parcel's line is full as far as it's got", () => {
  const filled = (/** @type {number} */ step) => parts({ draw: "steps", step }).filter((one) => one.tag === "circle").map((one) => one.class === "ink-mint");
  assert.deepEqual([filled(1), filled(2), filled(3)], [[true, false, false], [true, true, false], [true, true, true]]);
  const lines = (/** @type {number} */ step) => parts({ draw: "steps", step }).filter((one) => one.tag === "rect" && one.class === "ink-mint").map((one) => Number(one.width));
  assert.deepEqual([lines(1), lines(2), lines(3)], [[], [68], [136]]);
});

test("there's a bin for each one that goes out, in its colour", () => {
  assert.deepEqual(parts(each.bins).map((one) => one.class), ["bin-black", "bin-black bin-lid", "bin-green", "bin-green bin-lid", "bin-brown", "bin-brown bin-lid", "bin-food", "bin-food bin-lid", "bin-other", "bin-other bin-lid"]);
});
