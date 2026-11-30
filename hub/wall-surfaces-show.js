// @ts-check
import { matrixFor } from "./wall-fit.js";
import { mostSurfaces, readSurfaces, surfaceHeight, surfacesKey, surfaceName, surfaceWidth, writeSurfaces } from "./wall-surfaces.js";

/**
 * @typedef {import("./wall-surfaces.js").Surface} Surface
 * @typedef {import("./wall-surfaces.js").SurfaceView} SurfaceView
 * @typedef {{ box: HTMLElement, title: HTMLElement, big: HTMLElement, small: HTMLElement, matrix: string }} SurfaceParts
 */

/** @type {{ parts: SurfaceParts[], kinds: string, screen: string, saved: Surface[], unsaved: string | null, bar: HTMLElement | null, barKey: string }} */
const shown = { parts: [], kinds: "", screen: "", saved: [], unsaved: null, bar: null, barKey: "" };

/**
 * @param {string} tag
 * @param {string} className
 * @returns {HTMLElement}
 */
function made(tag, className) {
  const one = document.createElement(tag);
  one.className = className;
  return one;
}

/**
 * @param {HTMLElement} element
 * @param {string} text
 */
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

/**
 * @returns {Surface[]}
 */
export function savedSurfaces() {
  const screen = `${window.innerWidth}x${window.innerHeight}`;
  if (screen === shown.screen) return shown.saved;
  shown.screen = screen;
  /** @type {string | null} */
  let text = null;
  try {
    text = window.localStorage.getItem(surfacesKey);
  } catch {
    text = null;
  }
  const kept = readSurfaces(text, window.innerWidth, window.innerHeight);
  shown.saved = kept.length > 0 || text !== null ? kept : readSurfaces(shown.unsaved, window.innerWidth, window.innerHeight);
  return shown.saved;
}

/**
 * @param {Surface[]} surfaces
 */
export function keepSurfaces(surfaces) {
  const text = writeSurfaces(surfaces, window.innerWidth, window.innerHeight);
  try {
    window.localStorage.setItem(surfacesKey, text);
    shown.unsaved = null;
  } catch {
    shown.unsaved = text;
  }
  shown.screen = "";
}

/**
 * @param {Element} after
 * @param {Surface[]} surfaces
 * @param {(SurfaceView | null)[]} views
 * @param {number} editing
 */
export function showSurfaces(after, surfaces, views, editing) {
  const kinds = surfaces.map((surface) => surface.kind).join(",");
  if (kinds !== shown.kinds) {
    shown.parts.forEach((part) => part.box.remove());
    shown.kinds = kinds;
    let before = after;
    shown.parts = surfaces.map((surface, i) => {
      const box = made("div", `sf-surface sf-${surface.kind}`);
      box.setAttribute("aria-hidden", "true");
      const number = made("span", "sf-number");
      number.textContent = String(i + 2);
      const title = made("span", "sf-title");
      const big = made("span", "sf-big");
      const small = made("span", "sf-small");
      box.append(number, title, big, small);
      before.after(box);
      before = box;
      return { box, title, big, small, matrix: "" };
    });
  }
  shown.parts.forEach((part, i) => {
    const surface = surfaces[i];
    const view = views[i] ?? null;
    const matrix = surface === undefined ? null : matrixFor(surface.corners, surfaceWidth, surfaceHeight);
    part.box.hidden = view === null || matrix === null;
    part.box.classList.toggle("sf-editing", editing === i);
    if (matrix !== null && matrix !== part.matrix) {
      part.matrix = matrix;
      part.box.style.transform = matrix;
    }
    if (view === null) return;
    setText(part.title, view.title);
    setText(part.big, view.big);
    setText(part.small, view.small);
  });
}

/**
 * @param {Element} before
 * @param {Surface[]} surfaces
 * @param {number} target
 * @param {{ pick(target: number): void, add(kind: import("./wall-surfaces.js").SurfaceKind): void, remove(): void }} handlers
 */
export function showSurfaceBar(before, surfaces, target, handlers) {
  if (shown.bar === null) {
    shown.bar = made("div", "sf-bar");
    before.before(shown.bar);
  }
  const bar = shown.bar;
  bar.hidden = false;
  const key = `${surfaces.map((surface) => surface.kind).join(",")}:${target}`;
  if (key === shown.barKey) return;
  shown.barKey = key;
  /**
   * @param {string} words
   * @param {() => void} press
   * @param {boolean} [on]
   */
  const button = (words, press, on = false) => {
    const one = /** @type {HTMLButtonElement} */ (made("button", on ? "sf-on" : ""));
    one.type = "button";
    one.textContent = words;
    one.addEventListener("click", press);
    return one;
  };
  const picks = [-1, ...surfaces.map((_, i) => i)].map((at) => button(surfaceName(surfaces, at), () => handlers.pick(at), at === target));
  const adds = surfaces.length >= mostSurfaces ? [] : [button("Add a clock", () => handlers.add("clock")), button("Add a card", () => handlers.add("card"))];
  const removes = target < 0 ? [] : [button(`Remove ${target + 2}`, () => handlers.remove())];
  bar.replaceChildren(...picks, ...adds, ...removes);
}

export function hideSurfaceBar() {
  if (shown.bar !== null) shown.bar.hidden = true;
  shown.barKey = "";
}

export function dropSurfaces() {
  if (shown.parts.length === 0) return;
  shown.parts.forEach((part) => part.box.remove());
  shown.parts = [];
  shown.kinds = "";
}
