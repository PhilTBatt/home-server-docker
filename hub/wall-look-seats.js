// @ts-check
import { bodyWide, linesIn, lookScale, wordWide } from "./wall-look.js";
import { lookColours } from "./wall-look-pen.js";

/** @typedef {{ left: number, top: number, width: number, height: number }} Box */
/** @typedef {{ id: string, name: string, place: string, says: string[], bad: boolean }} PlaceTile */
/** @typedef {{ id: string, name: string, tone: string, bad: boolean, pages: { id: string, name: string }[], tiles: PlaceTile[], also: { id: string, name: string, on: string }[] }} PlaceNow */
/** @typedef {{ kind: "places", guest: boolean, places: PlaceNow[], mail: { count: number, bad: boolean, rows: { tone: string, name: string, line: string, open?: string, act?: string }[], more: number, says: { lights: string, music: string, timer: string } } }} PlacesNow */
/** @typedef {{ id: string, name: string, says: string, left: number, wide: number }} Seat */
/** @typedef {{ key: string, name: string, says: string, colour: string, out: boolean, here: boolean, bad: boolean }} TileSeat */
/**
 * @typedef {{
 *   at: string, colour: string, seats: (Seat & { colour: string, bad: boolean, cog: boolean, key: string })[], room: number, size: number,
 *   low: (Seat & { key: string, now: boolean, done: boolean })[], lowSize: number, steps: boolean,
 *   tiles: TileSeat[], mail: { count: number, bad: boolean, left: number, wide: number }, tint: string, home: boolean,
 * }} PlacesView
 */

export const edge = 48;
export const gap = 20;
export const row = { top: 46, high: 72, low: 962 };
export const room = { top: 138, end: 942 };
export const column = 560;
export const tile = { wide: 270, high: 196 };
export const wordsHigh = room.end - room.top - (tile.high + gap) * 2;
export const topLeft = 140;
export const topSize = 36;
const drawn = { left: 690, top: 175, right: 1830 };
export const grow = (1920 - edge - (edge + column + gap)) / (drawn.right - drawn.left);
export const lift = { x: edge + column + gap - drawn.left * grow, y: room.top - drawn.top * grow };
export const orbAt = /** @type {[number, number]} */ ([(86 - lift.x) / grow, (82 - lift.y) / grow]);
const clockWide = 146;
const wordGap = 0.26;
const smallest = 24;

/** @param {string} words @returns {number} */
export function lineWide(words) {
  const parts = words.split(/[ \u00a0]/);
  return parts.reduce((sum, word) => sum + wordWide(word), 0) + (parts.length - 1) * wordGap;
}

/** @param {Box} box @returns {Box} */
export function onWall({ left, top, width, height }) {
  return { left: lift.x * lookScale + left * grow, top: lift.y * lookScale + top * grow, width: width * grow, height: height * grow };
}

/** @param {string} words @param {number} wide @returns {string} */
function shortTo(words, wide) {
  if (lineWide(words) <= wide) return words;
  let letters = [...words.replace(/…$/, "")];
  while (letters.length > 1 && lineWide(`${letters.join("").trimEnd()}…`) > wide) letters = letters.slice(0, -1);
  return `${letters.join("").trimEnd()}…`;
}

/**
 * @param {{ id: string, name: string, chip?: string, wide?: number }[]} items
 * @param {number} now
 * @param {{ room: number, most: number, least: number, size: number, steps?: boolean }} on
 * @returns {{ seats: Seat[], size: number }}
 */
export function seated(items, now, { room, most, least, size, steps = false }) {
  if (items.length === 0) return { seats: [], size };
  /** @param {(item: { id: string, name: string, chip?: string, wide?: number }, i: number) => string} says @param {number} at */
  const spread = (says, at) => {
    const words = items.map(says);
    const wides = items.map((item, i) => (item.wide === undefined ? lineWide(words[i]) * at : item.wide));
    return { words, wides, pad: (room - wides.reduce((sum, one) => sum + one, 0)) / items.length / 2 };
  };
  let big = size;
  let got = spread((item) => item.name, big);
  if (steps && got.pad < least) got = spread((item, i) => (i === now ? `${item.chip ?? i + 1} ${item.name}` : (item.chip ?? String(i + 1))), big);
  let says = got.words;
  while (got.pad < Math.min(least, 7) && big > smallest) got = spread((_item, i) => says[i], --big);
  let longest = room;
  while (got.pad < 5 && longest > 60) {
    longest = Math.max(...got.wides) - 6;
    says = says.map((words) => shortTo(words, longest / big));
    got = spread((_item, i) => says[i], big);
  }
  const pad = Math.max(2, Math.min(most, got.pad));
  let left = 0;
  return {
    size: big,
    seats: items.map((item, i) => {
      const wide = Math.round((got.wides[i] + pad * 2) * 10) / 10;
      const seat = { id: item.id, name: item.name, says: says[i], left: Math.round(left * 10) / 10, wide };
      left += wide;
      return seat;
    }),
  };
}

const wordSizes = /** @type {const} */ ([[104, 36], [96, 35], [84, 34], [74, 34], [66, 33], [56, 33], [56, 31], [48, 31], [48, 29], [44, 28], [40, 26], [34, 24]]);
const wordsWide = column - 48;

/**
 * @param {import("./wall-look-pen.js").LookWords} words
 * @param {[string, string][] | null} rows
 * @returns {{ big: number, sub: number, tight: boolean }}
 */
export function boxSizes(words, rows) {
  const widest = Math.max(0, ...words.big.split(/[ \t\n]+/).map(lineWide));
  const most = Math.max(1, linesIn(words.big, 74, wordsWide));
  const kick = words.kick === "" ? 0 : linesIn(words.kick, 36, wordsWide - 66) * 41 + 8;
  const listed = rows === null ? 0 : rows.reduce((sum, [name, value]) => sum + 14 + 40 * Math.max(1, linesIn(value, 34, wordsWide - 18 - bodyWide(name) * 31)), 12);
  const high = (/** @type {number} */ big, /** @type {number} */ sub) => 20 + kick + linesIn(words.big, big, wordsWide) * big * 1.04 + (rows !== null || words.sub === "" ? 0 : 8 + linesIn(words.sub, sub * 1.04, wordsWide, bodyWide, 0.25) * sub * 1.27) + listed;
  const size = wordSizes.find(([big, sub]) => widest * big <= wordsWide && (big <= 74 || linesIn(words.big, big, wordsWide) <= most) && high(big, sub) <= wordsHigh - 18) ?? wordSizes[wordSizes.length - 1];
  return { big: size[0], sub: size[1], tight: false };
}

/** @param {readonly string[]} says @param {number} [size] @returns {string} */
export function sayThatFits(says, size = 31) {
  return says.find((words) => lineWide(words) * size <= tile.wide - 24) ?? says[0] ?? "";
}

/** @param {PlaceNow} place @returns {string} */
export function colourOf(place) {
  return place.id === "home" ? "#F6F4F0" : (lookColours[place.tone] ?? lookColours.soft);
}

/** @param {PlacesNow} places @param {string} id @returns {PlaceNow | null} */
export function placeOf(places, id) {
  return places.places.find((place) => place.pages.some((page) => page.id === id) || place.also.some((page) => page.id === id)) ?? null;
}

/** @param {PlacesNow} places @param {string} id @returns {string} */
export function hostOf(places, id) {
  return placeOf(places, id)?.also.find((page) => page.id === id)?.on ?? id;
}

/** @param {unknown} body @returns {body is PlacesNow} */
export function isPlaces(body) {
  const one = /** @type {Partial<PlacesNow> | null} */ (body);
  return typeof one === "object" && one !== null && one.kind === "places" && Array.isArray(one.places) && one.places.length > 0 && one.places.every((place) => typeof place?.id === "string" && typeof place.name === "string" && Array.isArray(place.pages) && place.pages.length > 0 && Array.isArray(place.tiles) && Array.isArray(place.also)) && typeof one.mail?.count === "number" && Array.isArray(one.mail.rows) && typeof one.mail.says?.lights === "string";
}

/**
 * @param {PlacesNow} places
 * @param {{ id: string, tabs: { id: string, name: string, chip?: string }[], tab: string, steps: boolean, tone: string }} up
 * @returns {PlacesView | null}
 */
export function placesView(places, up) {
  const place = placeOf(places, up.id);
  if (place === null) return null;
  const colour = colourOf(place);
  const host = hostOf(places, up.id);
  const count = String(places.mail.count);
  const wide = Math.round(96 + Math.max(24, lineWide(count) * 44));
  const left = 1920 - edge - clockWide - gap - wide;
  const space = left - gap - topLeft;
  const top = seated(places.places.map((one) => ({ id: one.id, name: one.name, ...(one.id === "settings" ? { wide: 38 } : {}) })), 0, { room: space - 14, most: 26, least: 9, size: topSize });
  const also = place.also.filter((one) => one.on === host);
  const items = [...up.tabs.map((one) => ({ ...one, key: `tab:${one.id}` })), ...also.map((one) => ({ id: one.id, name: one.name, key: `page:${one.id}` }))];
  const now = Math.max(0, items.findIndex((one) => one.id === (up.id === host ? up.tab : up.id)));
  const low = seated(items.length < 2 ? [] : items, now, { room: 1920 - edge * 2 - 14, most: 26, least: 9, size: topSize, steps: up.steps });
  return {
    at: place.id,
    colour,
    room: space,
    size: top.size,
    seats: top.seats.map((seat, i) => ({ ...seat, key: `place:${seat.id}`, colour: colourOf(places.places[i]), bad: places.places[i].bad, cog: seat.id === "settings" })),
    low: low.seats.map((seat, i) => ({ ...seat, key: items[i].key, now: i === now, done: up.steps && i <= now })),
    lowSize: low.size,
    steps: up.steps,
    tiles: place.tiles.map((one) => {
      const home = places.places.find((other) => other.id === one.place);
      return { key: one.id, name: one.name, says: sayThatFits(one.says.filter((words) => words !== one.name)), colour: home === undefined ? lookColours.soft : colourOf(home), out: one.place !== place.id || one.id === "drive", here: one.id === host, bad: one.bad };
    }),
    mail: { count: places.mail.count, bad: places.mail.bad, left, wide },
    tint: up.tone === "bad" ? lookColours.bad : colour,
    home: place.id === "home",
  };
}
