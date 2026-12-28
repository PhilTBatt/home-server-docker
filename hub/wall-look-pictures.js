// @ts-check
import { bareFill, ease, lookColours, lookTheme } from "./wall-look-pen.js";

/** @typedef {import("./wall-look-pen.js").Pen} Pen */
/** @typedef {{ image: HTMLImageElement | null, state: "loading" | "ready" | "none", at: number, used: number }} Kept */

export const mostPictures = 80;
export const againMs = 60_000;
const addressPattern = /^\/api\/[a-z0-9-]{2,24}(?:\/[A-Za-z0-9-]{1,80}){1,4}$/;
const tones = [["#1F6F8B", "#0B2A44"], ["#4A3A8C", "#120E2C"], ["#A85F2E", "#3A1B2E"], ["#8E3A56", "#2C0F2B"], ["#3F7A60", "#12302E"], ["#9A6A28", "#2A1D3F"], ["#32699A", "#101F3C"], ["#5F8238", "#17301F"]];

/** @param {unknown} address @returns {address is string} */
export function isPicture(address) {
  return typeof address === "string" && addressPattern.test(address);
}

/** @param {{ now?: () => number, make?: () => HTMLImageElement }} [parts] */
export function createPictures(parts = {}) {
  const now = parts.now ?? (() => Date.now());
  const make = parts.make ?? (() => new Image());
  /** @type {Map<string, Kept>} */
  const kept = new Map();

  const room = () => {
    while (kept.size > mostPictures) {
      const oldest = [...kept].reduce((a, b) => (b[1].used < a[1].used ? b : a));
      kept.delete(oldest[0]);
    }
  };

  /** @param {string} address @param {() => void} loaded @returns {Kept} */
  const start = (address, loaded) => {
    /** @type {Kept} */
    const one = { image: null, state: "loading", at: now(), used: now() };
    kept.set(address, one);
    room();
    try {
      const image = make();
      image.decoding = "async";
      image.onload = () => {
        one.image = image;
        one.state = image.naturalWidth > 0 && image.naturalHeight > 0 ? "ready" : "none";
        loaded();
      };
      image.onerror = () => {
        one.state = "none";
        loaded();
      };
      image.src = address;
    } catch {
      one.state = "none";
    }
    return one;
  };

  return {
    /** @param {unknown} address @param {() => void} loaded @returns {HTMLImageElement | null} */
    get(address, loaded) {
      if (!isPicture(address)) return null;
      let one = kept.get(address);
      if (one === undefined || (one.state === "none" && now() - one.at >= againMs)) one = start(address, loaded);
      one.used = now();
      return one.state === "ready" ? one.image : null;
    },
    size: () => kept.size,
  };
}

const pictures = createPictures();

/** @param {Pen} pen @param {unknown} address @returns {HTMLImageElement | null} */
export function pictureOf(pen, address) {
  return pictures.get(address, () => pen.again());
}

/** @param {string} title @returns {string[]} */
export function tonesOf(title) {
  let sum = 7;
  for (const one of title) sum = (sum * 31 + (one.codePointAt(0) ?? 0)) >>> 0;
  sum = Math.imul(sum ^ (sum >>> 15), 0x9e3779b1);
  return tones[((sum ^ (sum >>> 16)) >>> 0) % tones.length];
}

/** @type {WeakMap<HTMLImageElement, string[]>} */
const patches = new WeakMap();

/** @param {Pen} pen @param {HTMLImageElement} image @returns {string[]} */
function patchesOf(pen, image) {
  const had = patches.get(image);
  if (had !== undefined) return had;
  /** @type {string[]} */
  let got = [];
  try {
    const small = pen.makeCanvas(2, 3);
    const k = /** @type {CanvasRenderingContext2D} */ (small.getContext("2d"));
    k.imageSmoothingQuality = "high";
    k.drawImage(image, 0, 0, 2, 3);
    const { data } = k.getImageData(0, 0, 2, 3);
    got = Array.from({ length: 6 }, (_, i) => `#${[0, 1, 2].map((j) => data[i * 4 + j].toString(16).padStart(2, "0")).join("")}`);
  } catch {
    got = [];
  }
  patches.set(image, got);
  return got;
}

/** @param {Pen} pen @param {string[]} tones @returns {HTMLCanvasElement} */
export function plainCard(pen, tones) {
  return pen.keep(`card${tones.join("")}`, () => {
    const made = pen.makeCanvas(1, 64);
    const k = /** @type {CanvasRenderingContext2D} */ (made.getContext("2d"));
    for (let y = 0; y < 64; y++) {
      k.fillStyle = pen.blend(tones[0], tones[1], y / 63);
      k.fillRect(0, y, 1, 1);
    }
    return made;
  });
}

/** @param {Pen} pen @param {HTMLImageElement} image @param {number} x @param {number} y @param {number} w @param {number} h */
export function cover(pen, image, x, y, w, h) {
  const wide = image.naturalWidth, tall = image.naturalHeight;
  const scale = Math.max(w / wide, h / tall);
  const sw = w / scale, sh = h / scale;
  pen.k.drawImage(image, (wide - sw) / 2, (tall - sh) / 2, sw, sh, x, y, w, h);
}

/** @param {Pen} pen @param {HTMLImageElement | null} image @param {string[]} tones @param {(u: number, v: number) => number[]} at @param {number} seed @param {number} count */
export function pieces(pen, image, tones, at, seed, count) {
  if (pen.scatter <= 0.02) return;
  const seen = image === null ? [] : patchesOf(pen, image);
  for (let i = 0; i < 6; i++) {
    const u = (i % 2) / 2, v = Math.floor(i / 2) / 3;
    pen.grain([at(u, v), at(u + 0.5, v), at(u + 0.5, v + 1 / 3), at(u, v + 1 / 3)], seen[i] ?? tones[i < 3 ? 0 : 1], seed * 131 + i * 57, count / 6, pen.scatter, 1.4);
  }
}

/** @param {number} s @returns {number} */
export function wholeAt(s) {
  return s > 0.02 ? 1 - ease(s * 1.5) : 1;
}

/**
 * @param {Pen} pen @param {{ title: string, poster: string | null }} item @param {number} x @param {number} y @param {number} w @param {number} h @param {number} a
 * @param {{ skew?: number, words?: number, seed?: number }} [o]
 */
export function poster(pen, item, x, y, w, h, a, o = {}) {
  if (a <= 0.01) return;
  const skew = o.skew ?? 0;
  const squeeze = Math.sqrt(1 - skew * skew * 0.35);
  const k = pen.k;
  const image = pen.bare ? null : pictureOf(pen, item.poster);
  const tones = tonesOf(item.title);
  const whole = a * wholeAt(pen.scatter);
  if (whole > 0.01) {
    k.save();
    k.transform(squeeze, skew * 0.22, 0, 1, x, y);
    k.beginPath();
    k.rect(-w / 2, -h / 2, w, h);
    if (pen.bare) {
      k.globalAlpha = a;
      k.fillStyle = pen.laid(lookTheme.bg, lookColours.slab, bareFill);
      k.fill();
      k.strokeStyle = pen.colour("slab");
      k.lineWidth = 1.5;
      k.stroke();
      k.restore();
      k.globalAlpha = 1;
      return;
    }
    k.clip();
    k.globalAlpha = whole;
    if (image !== null) cover(pen, image, -w / 2, -h / 2, w, h);
    else {
      k.drawImage(plainCard(pen, tones), 0, 0, 1, 64, -w / 2, -h / 2, w, h);
      const size = o.words ?? 0;
      if (size > 0) {
        const lines = pen.wrap(item.title, w * 0.84, size, Math.max(1, Math.floor((h * 0.84) / (size * 1.16))), 700);
        k.font = pen.font(size, 700);
        k.textAlign = "left";
        k.textBaseline = "alphabetic";
        k.fillStyle = "#FFFFFF";
        lines.forEach((line, i) => k.fillText(line, -w * 0.42, h * 0.42 - (lines.length - 1 - i) * size * 1.16));
      }
    }
    k.restore();
    k.globalAlpha = 1;
  }
  pieces(pen, image, tones, (u, v) => [x + (u - 0.5) * w * squeeze, y + (v - 0.5) * h + (u - 0.5) * w * skew * 0.22], o.seed ?? 1, Math.min(1500, (w * h) / 34));
}
