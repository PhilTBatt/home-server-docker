// @ts-check
import { Pen } from "./wall-look-pen.js";

/** @typedef {{ words: string, x: number, y: number, size: number }} Written */

/** @returns {{ pen: Pen, written: Written[], pictures: any[] }} */
export function paper() {
  /** @type {Written[]} */
  const written = [];
  /** @type {any[]} */
  const pictures = [];
  let font = 30;
  const gradient = { addColorStop() {} };
  /** @type {any} */
  const context = new Proxy({ globalAlpha: 1 }, {
    get(target, key) {
      if (key === "measureText") return (/** @type {string} */ words) => ({ width: words.length * font * 0.56 });
      if (key === "fillText") return (/** @type {string} */ words, /** @type {number} */ x, /** @type {number} */ y) => void written.push({ words, x, y, size: font });
      if (key === "drawImage") return (/** @type {any} */ shot, /** @type {number[]} */ ...at) => void pictures.push({ shot, at });
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => gradient;
      if (key === "createImageData") return (/** @type {number} */ w, /** @type {number} */ h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (key === "roundRect") return () => undefined;
      return key in target ? /** @type {any} */ (target)[key] : () => undefined;
    },
    set(target, key, value) {
      if (key === "font") font = Number(/(\d+)px/.exec(String(value))?.[1] ?? 30);
      /** @type {any} */ (target)[key] = value;
      return true;
    },
  });
  const pen = new Pen(context, () => /** @type {any} */ ({ getContext: () => context }));
  return { pen, written, pictures };
}

/** @param {any} page @param {string} tab @param {any} [more] @returns {any} */
export function frameOf(page, tab, more = {}) {
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  return { t: 6, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: {}, body, page, flip: false, pick: null, still: true, spin: 0, look: null, ...more };
}
