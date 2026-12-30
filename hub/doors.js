// @ts-check
import { picTile, sayOn } from "./pic-tile.js";
import { pictureIn } from "./app-picture.js";
import { firstBit, pictures, shortNames, toneOf } from "./place-map.js";
import { icon } from "./icons.js";
import { inside } from "./sections.js";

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
 * @param {Page} page
 * @returns {string[]}
 */
export function rowOf(page) {
  const behind = inside(page.id);
  return behind.length > 1 && behind.every((one) => one.file !== undefined) ? behind.map((one) => pictures[one.id] ?? "folder") : [];
}

/**
 * @param {Page} page
 * @param {string} place
 * @param {() => void} press
 * @returns {HTMLButtonElement}
 */
function pictured(page, place, press) {
  const row = rowOf(page);
  const tile = picTile({ page: page.id, name: place === "studios" ? (shortNames[page.id] ?? page.name) : page.name, art: row[0] ?? pictures[page.id] ?? "folder", tone: toneOf(page.id), press });
  if (row.length === 0) return tile;
  const all = made("span", "ws-row");
  all.append(...row.map(pictureIn));
  tile.classList.add("ws-wide");
  tile.replaceChildren(all, /** @type {HTMLElement} */ (tile.querySelector(".pic-words")));
  return tile;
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
    const inPictures = box.classList.contains("pic-tiles");
    box.replaceChildren(...pages.map((page) => {
      if (inPictures) return pictured(page, box.dataset.doors ?? "", () => deps.open(page.id));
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
      sayOn(/** @type {HTMLElement} */ (one), says.live ? firstBit(says.text) : one.classList.contains("ws-wide") ? page.about : deps.brief(page.id), says.look);
      continue;
    }
    if (line === null) continue;
    line.textContent = says.text;
    line.classList.toggle("look", says.look);
  }
}
