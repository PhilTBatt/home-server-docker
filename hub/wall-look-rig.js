// @ts-check
import assert from "node:assert/strict";
import { Pen } from "./wall-look-pen.js";

/** @typedef {{ words: string, left: number, right: number, top: number, bottom: number, size: number }} Said */

export function pretend() {
  /** @type {Said[]} */
  const said = [];
  /** @type {string[]} */
  const strokes = [];
  /** @type {any} */
  const state = { font: "600 30px x", textAlign: "left", globalAlpha: 1, strokeStyle: "", fillStyle: "" };
  const size = () => Number(/(\d+)px/.exec(state.font)?.[1]);
  /** @type {any} */
  const context = new Proxy(state, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "measureText") return (/** @type {string} */ words) => ({ width: words.length * size() * 0.56 });
      if (key === "createRadialGradient") return () => ({ addColorStop() {} });
      if (key === "createImageData") return (/** @type {number} */ w, /** @type {number} */ h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (key === "stroke") return () => void strokes.push(state.strokeStyle);
      if (key === "fillText") return (/** @type {string} */ words, /** @type {number} */ x, /** @type {number} */ y) => {
        const wide = words.length * size() * 0.56;
        const left = state.textAlign === "center" ? x - wide / 2 : state.textAlign === "right" ? x - wide : x;
        if (state.globalAlpha > 0.02) said.push({ words, left, right: left + wide, top: y - size() * 0.42, bottom: y + size() * 0.42, size: size() });
      };
      return () => undefined;
    },
  });
  const pen = new Pen(context, (width, height) => /** @type {any} */ ({ width, height, getContext: () => context }));
  return { pen, said, strokes };
}

/** @param {any} page @param {string} tab @param {Partial<import("./wall-look-pen.js").LookFrame>} [more] @returns {import("./wall-look-pen.js").LookFrame} */
export function frame(page, tab, more = {}) {
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  return { t: 50, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: {}, body, page, flip: false, pick: null, still: true, spin: 0, look: null, ...more };
}

/** @param {import("./wall-look-pen.js").Look} drawing @param {[string, any][]} sets */
export function labelsFit(drawing, sets) {
  for (const [name, page] of sets) {
    for (const tab of page.tabs) {
      if (tab.body.draw === null || tab.body.state === "failed") continue;
      assert.ok(drawing.fits(tab.id, tab.body.draw), `${name} ${tab.id}`);
      for (const flip of tab.body.flip === undefined ? [false] : [false, true]) {
        const { pen, said } = pretend();
        drawing.paint(pen, frame(page, tab.id, { flip }));
        assert.ok(said.length > 0 || tab.body.draw.kind === "city", `${name} ${tab.id}`);
        said.forEach((one, i) => {
          assert.ok(one.size >= 28, `${name} ${tab.id}: ${one.words} is ${one.size}`);
          assert.ok(one.left >= 690 && one.right <= 1834 && one.top >= 175 && one.bottom <= 905, `${name} ${tab.id}: ${one.words} ${one.left} ${one.right} ${one.top} ${one.bottom}`);
          for (const other of said.slice(i + 1)) assert.ok(one.right <= other.left || other.right <= one.left || one.bottom <= other.top || other.bottom <= one.top, `${name} ${tab.id}: “${one.words}” is on “${other.words}”`);
        });
      }
    }
  }
}
