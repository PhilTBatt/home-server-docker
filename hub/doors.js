// @ts-check
import { picTile, sayOn } from "./pic-tile.js";
import { firstBit, pictures, toneOf } from "./place-map.js";
import { icon } from "./icons.js";

/**
 * @typedef {import("./sections.js").Page} Page
 * @typedef {{ open: (page: string) => void, line: (page: Page) => { text: string, look: boolean, live: boolean }, brief: (page: string) => string }} Deps
 */

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function made(tag, name, text = "") {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  return element;
}

/**
 * @param {HTMLElement} box
 * @param {Page[]} pages
 * @param {Deps} deps
 */
export function drawDoors(box, pages, deps) {
  const wrap = /** @type {HTMLElement} */ (box.closest(".doors-group") ?? box);
  wrap.hidden = pages.length === 0;
  const drawn = [...box.children].map((one) => /** @type {HTMLElement} */ (one).dataset.page).join(" ");
  if (drawn !== pages.map((page) => page.id).join(" ")) {
    const pictured = box.classList.contains("pic-tiles");
    box.replaceChildren(...pages.map((page) => {
      if (pictured) return picTile({ page: page.id, name: page.name, art: pictures[page.id] ?? "folder", tone: toneOf(page.id), press: () => deps.open(page.id) });
      const door = /** @type {HTMLButtonElement} */ (made("button", "row door"));
      door.type = "button";
      door.dataset.page = page.id;
      const picture = made("span", `door-icon tone-${page.tone}`);
      picture.append(icon(page.icon));
      const words = made("span", "row-words");
      words.append(made("span", "door-name", page.name), made("span", "row-sub door-line"));
      door.append(picture, words);
      door.addEventListener("click", () => deps.open(page.id));
      return door;
    }));
  }
  for (const one of box.children) {
    const page = pages.find((each) => each.id === /** @type {HTMLElement} */ (one).dataset.page);
    const line = /** @type {HTMLElement | null} */ (one.querySelector(".door-line"));
    if (page === undefined) continue;
    const says = deps.line(page);
    if (one.classList.contains("pic-tile")) {
      sayOn(/** @type {HTMLElement} */ (one), says.live ? firstBit(says.text) : deps.brief(page.id), says.look);
      continue;
    }
    if (line === null) continue;
    line.textContent = says.text;
    line.classList.toggle("look", says.look);
  }
}
