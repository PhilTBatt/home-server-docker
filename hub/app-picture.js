// @ts-check

export const stillAt = 3;
export const sharpMost = 2.4;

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

/**
 * @param {HTMLCanvasElement} canvas
 */
function paint(canvas) {
  const [wide, tall] = [canvas.clientWidth, canvas.clientHeight];
  const key = `${canvas.dataset.art} ${wide} ${tall}`;
  if (art === null || !(wide > 0) || !(tall > 0) || canvas.dataset.drawn === key) return;
  if (art.drawPicture(canvas, canvas.dataset.art ?? "", { t: stillAt, wide, tall, sharp: sharpNow() })) canvas.dataset.drawn = key;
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
  for (const canvas of /** @type {NodeListOf<HTMLCanvasElement>} */ (root.querySelectorAll("canvas.pic"))) if (canvas.closest("[hidden]") === null) waiting.add(canvas);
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
