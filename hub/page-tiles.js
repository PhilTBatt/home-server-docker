// @ts-check
import { icon } from "./icons.js";

/**
 * @typedef {object} PageTile
 * @property {string} id
 * @property {string} name
 * @property {string} line
 * @property {string} icon
 * @property {number} [share]
 * @property {boolean} [marked]
 * @property {(Node | string)[]} inside
 */

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function made(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/**
 * @param {HTMLElement} box
 * @param {PageTile[]} tiles
 * @param {Set<string>} opened
 * @param {boolean} found
 */
export function drawTiles(box, tiles, opened, found) {
  const focused = /** @type {HTMLElement | null} */ (document.activeElement);
  const within = focused !== null && box.contains(focused);
  const held = focused?.closest?.("[data-at]")?.getAttribute("data-at") ?? null;
  /** @type {HTMLElement[]} */
  const drawn = [];
  /** @type {HTMLElement[]} */
  let under = [];
  tiles.forEach((tile, at) => {
    const panel = document.createElement("section");
    panel.className = "page-panel";
    panel.id = `${box.id}-${tile.id}`;
    const words = document.createElement(found ? "h2" : "span");
    words.className = "page-tile-words";
    words.append(made("span", "page-tile-name", tile.name), made("span", "page-tile-line", tile.line));
    if (found) {
      const top = document.createElement("div");
      top.className = "page-found";
      top.append(icon(tile.icon), words);
      panel.append(top, ...tile.inside);
      drawn.push(panel);
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = tile.marked === true ? "page-tile is-marked" : "page-tile";
    button.dataset.at = `tile ${tile.id}`;
    button.setAttribute("aria-controls", panel.id);
    const show = () => {
      panel.hidden = !opened.has(tile.id);
      button.setAttribute("aria-expanded", String(!panel.hidden));
    };
    button.append(icon(tile.icon), words);
    if (tile.share !== undefined) {
      const bar = made("span", "page-tile-bar", "");
      const full = made("span", "", "");
      full.style.width = `${Math.round(tile.share * 100)}%`;
      bar.append(full);
      button.append(bar);
    }
    button.addEventListener("click", () => {
      if (!opened.delete(tile.id)) opened.add(tile.id);
      show();
    });
    panel.setAttribute("aria-label", tile.name);
    panel.append(...tile.inside);
    show();
    drawn.push(button);
    under.push(panel);
    if (at % 2 === 1 || at === tiles.length - 1) {
      drawn.push(...under);
      under = [];
    }
  });
  box.replaceChildren(...drawn);
  if (!within) return;
  const next = box.contains(focused) ? focused : /** @type {HTMLElement[]} */ ([...box.querySelectorAll("[data-at]")]).find((one) => one.getAttribute("data-at") === held);
  next?.focus({ preventScroll: true });
}
