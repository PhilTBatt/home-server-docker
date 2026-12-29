// @ts-check
import { Pen } from "../wall-look-pen.js";

/** @typedef {{ words: string, box: [number, number, number, number] }} Written */

/** @param {import("../wall-look-pen.js").Look} look @param {any} page @param {string} tab @param {Partial<import("../wall-look-pen.js").LookFrame>} [more] @returns {{ written: Written[], words: string[], spots: import("../wall-look-pen.js").LookSpot[] }} */
export function drawn(look, page, tab, more = {}) {
  /** @type {Written[]} */
  const written = [];
  let size = 0;
  /** @type {any} */
  const kept = { font: "", textAlign: "left" };
  const wide = (/** @type {string} */ words) => [...words].length * size * 0.56;
  /** @type {any} */
  const context = new Proxy(kept, {
    get(_, name) {
      if (name === "measureText") return (/** @type {string} */ words) => ({ width: wide(words) });
      if (name === "createRadialGradient" || name === "createLinearGradient") return () => ({ addColorStop() {} });
      if (name === "createImageData") return () => ({ data: { buffer: new ArrayBuffer(1920 * 1080 * 4) } });
      if (name === "fillText") return (/** @type {string} */ words, /** @type {number} */ x, /** @type {number} */ y) => {
        const w = wide(words);
        const start = kept.textAlign === "center" ? x - w / 2 : kept.textAlign === "right" ? x - w : x;
        written.push({ words, box: [start, y - size / 2, start + w, y + size / 2] });
      };
      return name in kept ? kept[name] : () => undefined;
    },
    set(_, name, value) {
      kept[name] = value;
      if (name === "font") size = Number(/([\d.]+)px/.exec(value)?.[1]);
      return true;
    },
  });
  const pen = new Pen(context, () => /** @type {any} */ ({ getContext: () => context }));
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  const f = { t: 6, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: Object.fromEntries(page.tabs.map((/** @type {any} */ one) => [one.id, one.body?.draw ?? null])), body, page, flip: false, pick: null, still: true, spin: 0, look: null, ...more };
  if (more.a === -1) look.bare?.(pen, { ...f, a: 1 });
  else look.paint(pen, f);
  return { written, words: written.map((one) => one.words), spots: look.spots?.(f) ?? [] };
}

/** @param {Written[]} written @returns {string[]} */
export function onTop(written) {
  /** @type {string[]} */
  const found = [];
  written.forEach((one, i) => {
    for (const two of written.slice(i + 1)) {
      const across = Math.min(one.box[2], two.box[2]) - Math.max(one.box[0], two.box[0]);
      const down = Math.min(one.box[3], two.box[3]) - Math.max(one.box[1], two.box[1]);
      if (across > 2 && down > 2) found.push(`${one.words} / ${two.words}`);
    }
  });
  return found;
}

/** @param {Written[]} written @returns {string[]} */
export function outsideArea(written) {
  return written.filter(({ box: [x, y, X, Y] }) => x < 690 || y < 175 || X > 1830 || Y > 912).map((one) => one.words);
}
