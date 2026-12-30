// @ts-check
import { binsTile } from "./bins-card.js";
import { calendarTile } from "./calendar-card.js";
import { countdownsTile } from "./countdowns-card.js";
import { deliveriesTile } from "./deliveries-card.js";
import { weatherTile } from "./here-card.js";
import { icon } from "./icons.js";
import { keptLine } from "./kept.js";
import { mailTile } from "./mail-card.js";
import { rollIn } from "./motion.js";
import { inboxTile } from "./phone-inbox-card.js";
import { sayTile } from "./phrases-card.js";
import { remindersTile } from "./reminder-tags.js";
import { laidOut, pages, tiles as everyTile } from "./sections.js";
import { pictureOf } from "./tile-pictures.js";
import { tileSeen } from "./tile-reads.js";
import { dayTile } from "./today.js";
import { trainTile } from "./train-rows.js";

/**
 * @typedef {import("./sections.js").Tile} Tile
 * @typedef {{ is: "big", text: string, unit: string }} BigPart
 * @typedef {{ is: "title" | "bright" | "line" | "words" | "look" | "time", text: string }} TextPart
 * @typedef {{ is: "pill", text: string, late: boolean }} PillPart
 * @typedef {{ is: "picture", picture: import("./tile-pictures.js").Picture, beside?: string }} PicturePart
 * @typedef {{ is: "quiet", text: string, chip: string }} QuietPart
 * @typedef {BigPart | TextPart | PillPart | PicturePart | QuietPart} Part
 */

/** @type {Record<string, (read: any, now: number) => Part[]>} */
export const faces = {
  train: trainTile,
  reminders: (read, now) => remindersTile(read.reminders, new Date(now), read.aside),
  calendar: calendarTile,
  weather: weatherTile,
  bins: binsTile,
  inbox: inboxTile,
  deliveries: deliveriesTile,
  countdowns: countdownsTile,
  email: mailTile,
  say: sayTile,
  today: (read, now) => dayTile(read, /** @type {string | null} */ (tileSeen("playtime-card")?.read ?? null), now),
};

/**
 * @param {string} name
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function made(name, text = "") {
  const element = document.createElement("span");
  element.className = name;
  element.textContent = text;
  return element;
}

/**
 * @param {Part} part
 * @returns {HTMLElement}
 */
function drawn(part) {
  if (part.is === "big") {
    const row = made("tile-figure");
    row.append(made("tile-big", part.text), ...(part.unit === "" ? [] : [" ", made("tile-unit", part.unit)]));
    return row;
  }
  if (part.is === "pill") return made(part.late ? "pill late" : "pill", part.text);
  if (part.is === "quiet") return made("tile-line", part.text);
  if (part.is !== "picture") return made(`tile-${part.is}`, part.text);
  const row = made("tile-picture");
  row.append(pictureOf(part.picture));
  if (part.picture.draw === "ring") row.append(made("unseen", `${part.beside ?? ""} ${part.picture.words} ${part.picture.under}`.trim()));
  if (part.beside !== undefined) {
    const beside = made("tile-line", part.beside);
    beside.setAttribute("aria-hidden", "true");
    row.append(beside);
  }
  return row;
}

/**
 * @returns {HTMLElement[]}
 */
function loadingBars() {
  const bars = made("loading-bars");
  bars.append(made("loading-bar"), made("loading-bar"));
  return [bars, made("tile-line", "Loading...")];
}

/**
 * @param {Tile} tile
 * @param {number} now
 * @returns {Part[] | null}
 */
export function faceOf(tile, now) {
  if (tile.cards.length === 0) return [{ is: "line", text: pages.find((page) => page.id === tile.page)?.about ?? "" }];
  const seen = tileSeen(tile.cards[0]);
  if (seen === undefined) return null;
  if (seen === null) return [{ is: "look", text: "Couldn't read the hub" }];
  const face = faces[tile.id](seen.read, now);
  return typeof seen.at === "string" ? [...face, { is: "line", text: keptLine(seen.at, now) }] : face;
}

/**
 * @param {Part[] | null} face
 * @returns {string | null}
 */
export function chipOf(face) {
  return face?.length === 1 && face[0].is === "quiet" ? face[0].chip : null;
}

/**
 * @param {HTMLElement} box
 * @param {(tile: Tile) => void} open
 * @param {{ chips: HTMLElement, today: () => { waiting: boolean, quiet: { chip: string } | null } | null }} quiet
 */
export function createHomeTiles(box, open, { chips, today }) {
  /** @type {Tile[]} */
  let given = [];
  /** @type {Tile[]} */
  let tiles = [];
  let calm = false;
  let chipped = "[]";
  let laid = "";
  /** @type {Map<string, string>} */
  const shown = new Map();

  /**
   * @param {Tile} tile
   * @param {string} words
   * @returns {HTMLElement}
   */
  const chip = (tile, words) => {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "home-chip";
    element.textContent = words;
    element.dataset.tile = tile.id;
    element.dataset.page = tile.page;
    element.addEventListener("click", () => open(tile));
    return element;
  };

  const lay = () => {
    const now = Date.now();
    const day = today();
    const faces = new Map(given.map((tile) => [tile.id, faceOf(tile, now)]));
    const waiting = day?.waiting === true || [...faces.values()].includes(null);
    /** @type {Map<string, string>} */
    const quiet = new Map();
    if (!waiting) for (const [id, face] of faces) {
      const words = chipOf(face);
      if (words !== null) quiet.set(id, words);
    }
    calm = !waiting && day !== null && day.quiet !== null;
    tiles = quiet.size === 0 ? given : laidOut(everyTile.filter((tile) => faces.has(tile.id) && !quiet.has(tile.id)));
    if (calm) quiet.set("calendar", day?.quiet?.chip ?? "");
    const key = JSON.stringify([...quiet]);
    if (key === chipped) return;
    chipped = key;
    chips.replaceChildren(...everyTile.flatMap((tile) => (quiet.has(tile.id) ? [chip(tile, quiet.get(tile.id) ?? "")] : [])));
    chips.hidden = quiet.size === 0;
  };

  const fill = () => {
    for (const element of /** @type {HTMLElement[]} */ ([...box.children])) {
      const tile = tiles.find((one) => one.id === element.dataset.tile);
      const body = /** @type {HTMLElement} */ (element.querySelector(".tile-body"));
      if (tile === undefined) continue;
      const face = faceOf(tile, Date.now());
      const key = JSON.stringify(face);
      if (shown.get(tile.id) === key) continue;
      const figures = () => /** @type {HTMLElement[]} */ ([...body.querySelectorAll(".tile-big, .pill")]);
      const before = figures().map((one) => one.textContent);
      shown.set(tile.id, key);
      body.replaceChildren(...(face === null ? loadingBars() : face.map(drawn)));
      if (before.length > 0) for (const one of figures()) if (!before.includes(one.textContent)) rollIn(one);
      element.classList.toggle("tile-failed", face !== null && face[0]?.is === "look");
    }
  };

  const draw = () => {
    lay();
    const key = JSON.stringify(tiles.map((tile) => [tile.id, tile.shape]));
    if (key !== laid) {
      laid = key;
      shown.clear();
      box.replaceChildren(...tiles.map((tile) => {
        const element = document.createElement("button");
        element.type = "button";
        element.className = `tile${tile.shape === "" ? "" : ` tile-${tile.shape}`}`;
        element.dataset.tile = tile.id;
        element.dataset.page = tile.page;
        const name = made(`tile-name name-${tile.tone}`, tile.name);
        const page = pages.find((one) => one.id === tile.page);
        if (tile.cards.length === 0 && page !== undefined) name.prepend(icon(page.icon, 16));
        element.append(name, made("tile-body"));
        element.addEventListener("click", () => open(tile));
        return element;
      }));
    }
    fill();
  };

  return {
    draw,
    calm: () => calm,
    /** @param {Tile[]} next */
    show(next) {
      given = next;
      draw();
    },
  };
}
