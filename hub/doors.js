// @ts-check
import { icon } from "./icons.js";

/**
 * @typedef {import("./sections.js").Page} Page
 * @typedef {{ open: (page: string) => void, line: (page: Page) => { text: string, look: boolean } }} Deps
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
    const tile = box.classList.contains("section-tiles");
    box.replaceChildren(...pages.map((page) => {
      const door = /** @type {HTMLButtonElement} */ (made("button", tile ? "section-tile" : "row door"));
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
    if (page === undefined || line === null) continue;
    const says = deps.line(page);
    line.textContent = says.text;
    line.classList.toggle("look", says.look);
  }
}
