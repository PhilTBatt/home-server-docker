// @ts-check
import { pictureIn } from "./app-picture.js";

/**
 * @typedef {{ page: string, name: string, art: string, tone: string, line?: string, away?: string | null, press: () => void }} PicTile
 */

/**
 * @param {PicTile} what
 * @returns {HTMLButtonElement}
 */
export function picTile({ page, name, art, tone, line = "", away = null, press }) {
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = away === null ? "pic-tile" : "pic-tile is-away";
  tile.dataset.page = page;
  tile.style.setProperty("--tone", tone);
  if (away !== null) tile.style.setProperty("--away", away);
  const words = document.createElement("span");
  words.className = "pic-words";
  const title = document.createElement("span");
  title.className = name.length > 13 ? "pic-name is-long" : "pic-name";
  title.textContent = name;
  const under = document.createElement("span");
  under.className = "pic-line";
  under.textContent = line;
  words.append(title, " ", under);
  tile.append(pictureIn(art), words);
  tile.addEventListener("click", press);
  return tile;
}

/**
 * @param {HTMLElement} tile
 * @param {string} line
 * @param {boolean} [bad]
 */
export function sayOn(tile, line, bad = false) {
  const under = /** @type {HTMLElement} */ (tile.querySelector(".pic-line"));
  if (under.textContent !== line) under.textContent = line;
  tile.classList.toggle("is-bad", bad);
}
