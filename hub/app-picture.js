// @ts-check
import { finished, within } from "./finished.js";

export const stillAt = 3;
export const sharpMost = 2.4;
/** @type {Readonly<Record<string, string>>} */
export const madeTiles = { rover: "/pictures/tile-drive.webp", benchlight: "/pictures/tile-benchlight.webp" };
const edge = 3;

/** @typedef {typeof import("./app-thumbs.js")} Art */

/** @type {Art | null} */
let art = null;
/** @type {Promise<Art | null> | null} */
let coming = null;
/** @type {Set<HTMLCanvasElement>} */
const waiting = new Set();
let running = false;

/** @returns {Promise<Art | null>} */
export function fetchArt() {
  coming ??= import("./app-thumbs.js").then((got) => (art = got)).catch(() => {
    coming = null;
    return null;
  });
  return coming;
}

/**
 * @param {number} wide
 * @param {number} tall
 * @returns {HTMLCanvasElement}
 */
export const canvasOf = (wide, tall) => Object.assign(document.createElement("canvas"), { width: wide, height: tall });

/** @returns {number} */
export const sharpNow = () => Math.min(sharpMost, Math.max(1, window.devicePixelRatio || 1));

/** @type {WeakMap<HTMLCanvasElement, () => void>} */
const agains = new WeakMap();

/** @param {HTMLCanvasElement} canvas @returns {() => void} */
function drawAgain(canvas) {
  const again = agains.get(canvas) ?? (() => drawSoon([canvas]));
  agains.set(canvas, again);
  return again;
}

/**
 * @param {HTMLCanvasElement} canvas
 */
function paint(canvas) {
  const [wide, tall] = [canvas.clientWidth, canvas.clientHeight];
  const key = `${canvas.dataset.art} ${wide} ${tall}`;
  if (art === null || !(wide > 0) || !(tall > 0) || canvas.dataset.drawn === key) return;
  let drawn = key;
  const made = madeTiles[canvas.dataset.art ?? ""];
  if (made !== undefined) {
    const { state, shots } = finished([made], drawAgain(canvas));
    if (state === "waiting") return;
    if (state === "ready") {
      const k = canvas.getContext("2d");
      if (k === null) return;
      const sharp = sharpNow();
      Object.assign(canvas, { width: Math.round(wide * sharp), height: Math.round(tall * sharp) });
      const box = within(shots[0], edge, edge, wide - 2 * edge, tall - 2 * edge);
      k.setTransform(sharp, 0, 0, sharp, 0, 0);
      k.drawImage(/** @type {any} */ (shots[0]), box.x, box.y, box.w, box.h);
      canvas.dataset.drawn = key;
      return;
    }
    drawn = `${key} drawn`;
    if (canvas.dataset.drawn === drawn) return;
  }
  if (art.drawPicture(canvas, canvas.dataset.art ?? "", { t: stillAt, wide, tall, sharp: sharpNow() })) canvas.dataset.drawn = drawn;
}

function step() {
  for (const canvas of waiting) {
    waiting.delete(canvas);
    paint(canvas);
    if (canvas.clientWidth > 0) break;
  }
  if (waiting.size > 0) requestAnimationFrame(step);
  else running = false;
}

/**
 * @param {ParentNode} root
 */
export function drawPictures(root) {
  if (typeof requestAnimationFrame !== "function") return;
  drawSoon(/** @type {NodeListOf<HTMLCanvasElement>} */ (root.querySelectorAll("canvas.pic")));
}

/** @param {Iterable<HTMLCanvasElement>} canvases */
function drawSoon(canvases) {
  for (const canvas of canvases) if (canvas.closest("[hidden]") === null) waiting.add(canvas);
  if (waiting.size === 0) return;
  void fetchArt().then(() => {
    if (running || waiting.size === 0) return;
    running = true;
    requestAnimationFrame(step);
  });
}

/**
 * @param {string} id
 * @returns {HTMLCanvasElement}
 */
export function pictureIn(id) {
  const canvas = document.createElement("canvas");
  canvas.className = "pic";
  canvas.dataset.art = id;
  canvas.setAttribute("aria-hidden", "true");
  return canvas;
}
