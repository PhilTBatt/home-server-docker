// @ts-check
import { cardFor } from "./wall-cards.js";
import { isWallMorning } from "./wall-morning.js";
import { headlineOf, isWeatherPage, weatherView } from "./wall-weather.js";

/**
 * @typedef {"train" | "weather" | "reminder" | "morning" | "music" | "deals" | "server" | "backup" | "alerts" | "notes"} BuiltCard
 * @typedef {{ kind: "built", title: string | null, cards: BuiltCard[], kept: boolean, shelf: BuiltCard[], hidden: BuiltCard[], weather: import("./wall-weather.js").WeatherPage | null }} BuiltPage
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {{ id: BuiltCard, name: string, tone: string, picked: boolean, y: number, delay: number }} ShelfRow
 * @typedef {{ id: BuiltCard, kicker: string, main: string, sub: string, foot: string, tone: string, empty: boolean, size: "l" | "m" | "s", box: Box, fx: number, fy: number, delay: number }} CardView
 * @typedef {{ text: string, tone: "mint" | "plain" }} Hint
 * @typedef {{ kicker: string, title: string, label: string, empty: string, shelf: ShelfRow[], cards: CardView[], hints: Hint[] }} BuiltView
 */

/** @type {BuiltCard[]} */
export const builtCards = ["train", "weather", "reminder", "morning", "music", "deals", "server", "backup", "alerts", "notes"];
/** @type {Record<BuiltCard, string>} */
export const cardNames = { train: "Trains", weather: "Weather", reminder: "Reminders", morning: "Wake-up", music: "Music", deals: "Deals", server: "Server health", backup: "Backup", alerts: "Alerts", notes: "Notes" };
/** @type {Record<BuiltCard, string>} */
export const cardTones = { train: "yellow", weather: "blue", reminder: "purple", morning: "orange", music: "accent", deals: "mint", server: "mint", backup: "blue", alerts: "warm", notes: "purple" };
export const pageKeys = ["cards", "hidden", "kept", "kind", "shelf", "title", "weather"];
export const most = { title: 40, cards: 6, fewest: 2 };
export const frame = { left: 320, top: 88, width: 928, height: 496 };
export const shelfTop = 128;
export const shelfRow = 41;
export const shelfX = 152;
export const flyStep = 0.28;
export const flyFirst = 0.4;
const saidMost = 60 - "show me the  page".length;

/** @type {Record<number, [number, number, number, number][]>} */
export const layouts = {
  2: [
    [344, 112, 512, 448],
    [880, 112, 344, 448],
  ],
  3: [
    [344, 112, 512, 160],
    [880, 112, 344, 160],
    [344, 296, 880, 264],
  ],
  4: [
    [344, 112, 512, 160],
    [880, 112, 344, 160],
    [344, 296, 416, 264],
    [784, 296, 440, 264],
  ],
  5: [
    [344, 112, 512, 160],
    [880, 112, 344, 160],
    [344, 296, 280, 264],
    [648, 296, 280, 264],
    [952, 296, 272, 264],
  ],
  6: [
    [344, 112, 277, 212],
    [645, 112, 277, 212],
    [946, 112, 278, 212],
    [344, 348, 277, 212],
    [645, 348, 277, 212],
    [946, 348, 278, 212],
  ],
};

const titleShape = /^[A-Za-z0-9][A-Za-z0-9 ',.&!?-]*$/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is BuiltCard}
 */
export function isBuiltCard(value) {
  return typeof value === "string" && /** @type {string[]} */ (builtCards).includes(value);
}

/**
 * @param {unknown} value
 * @param {number} fewest
 * @param {number} mostOf
 * @returns {value is BuiltCard[]}
 */
function cardList(value, fewest, mostOf) {
  return Array.isArray(value) && value.length >= fewest && value.length <= mostOf && value.every(isBuiltCard) && new Set(value).size === value.length;
}

/**
 * @param {unknown} value
 * @returns {value is BuiltPage}
 */
export function isBuiltPage(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== pageKeys.join(",") || value.kind !== "built" || typeof value.kept !== "boolean") return false;
  if (!cardList(value.shelf, 0, builtCards.length) || !cardList(value.hidden, 0, most.cards)) return false;
  if (value.title === null) {
    if (!Array.isArray(value.cards) || value.cards.length !== 0 || value.kept || value.weather !== null || value.hidden.length !== 0) return false;
  } else {
    if (typeof value.title !== "string" || value.title.length === 0 || value.title.length > most.title || !titleShape.test(value.title)) return false;
    if (!cardList(value.cards, most.fewest, most.cards)) return false;
    const cards = value.cards;
    if (!value.hidden.every((card) => cards.includes(card))) return false;
  }
  return value.weather === null || isWeatherPage(value.weather);
}

/**
 * @param {string} title
 * @returns {string}
 */
export function titleWords(title) {
  return title
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z' ]+/g, " ")
    .replace(/'+(?= |$)|(?<=^| )'+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "")
    .replace(/(?:^| )page$/, "")
    .trim();
}

/**
 * @param {number} width
 * @returns {"l" | "m" | "s"}
 */
function sizeFor(width) {
  return width >= 500 ? "l" : width >= 340 ? "m" : "s";
}

/**
 * @param {BuiltCard} id
 * @param {BuiltPage} page
 * @param {import("./wall-logic.js").WallPicture | null} picture
 * @param {number} sinceMs
 * @returns {{ main: string, sub: string, foot: string, warm: boolean } | null}
 */
export function cardWords(id, page, picture, sinceMs) {
  if (id === "weather") {
    if (page.weather === null) return null;
    const view = weatherView(page.weather);
    if (view.mode === "empty") return { main: view.headline === "" ? "No forecast" : view.headline, sub: "", foot: page.weather.credit, warm: view.failed };
    const headline = headlineOf(page.weather);
    const main = [view.temp, headline === "" ? "" : headline.charAt(0).toLowerCase() + headline.slice(1)].filter((part) => part !== "").join(", ");
    return { main, sub: [view.now.coat ? "Take a coat" : "", view.now.title].filter((part) => part !== "").join(" \u00b7 "), foot: view.stale ? `${page.weather.credit} \u00b7 not up to date` : page.weather.credit, warm: view.stale };
  }
  if (picture === null) return null;
  if (id === "morning") {
    const morning = picture.morning;
    if (!isWallMorning(morning)) return null;
    const [hours, minutes] = morning.at.split(":").map(Number);
    const start = (hours * 60 + minutes - 15 + 1440) % 1440;
    const from = `${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`;
    /** @type {Record<string, string>} */
    const said = { none: "Not a wake-up day", skipped: "Skipped today", up: "Done for today", over: "Done for today" };
    return { main: morning.at, sub: said[morning.phase] ?? `The wall brightens from ${from}`, foot: "", warm: false };
  }
  if (id === "notes") {
    const notes = picture.notes;
    if (!isObject(notes) || typeof notes.count !== "number" || !Number.isInteger(notes.count) || notes.count < 0) return null;
    return { main: notes.count === 0 ? "No notes" : notes.count === 1 ? "1 note waiting" : `${notes.count} notes waiting`, sub: notes.count === 0 ? "The brain's inbox is empty" : "In the brain's inbox", foot: "", warm: false };
  }
  if (!picture.items.some((item) => item.key === id)) return null;
  const card = cardFor({ id, title: cardNames[id], by: "here", ageMs: 0 }, picture, sinceMs);
  if (card.empty) return null;
  if (card.title === "none") return { main: (card.facts[0] ?? "nothing right now").replace(/^./, (first) => first.toUpperCase()), sub: "", foot: "", warm: false };
  return { main: card.title, sub: card.facts.join(" \u00b7 "), foot: "", warm: card.colour === "warm" };
}

/**
 * @param {BuiltPage} page
 * @param {import("./wall-logic.js").WallPicture | null} picture
 * @param {string[]} privateNow
 * @param {number} sinceMs
 * @returns {BuiltView}
 */
export function builtView(page, picture, privateNow, sinceMs) {
  const shelfIds = page.shelf;
  const shelf = shelfIds.map((id, i) => ({ id, name: cardNames[id], tone: cardTones[id], picked: page.cards.includes(id), y: shelfTop + i * shelfRow, delay: 0 }));
  const slots = layouts[page.cards.length] ?? [];
  const cards = page.cards.map((id, i) => {
    const [left, top, width, height] = slots[i] ?? [frame.left, frame.top, 0, 0];
    const hidden = page.hidden.includes(id) || privateNow.includes(id);
    const words = hidden ? null : cardWords(id, page, picture, sinceMs);
    const row = shelfIds.indexOf(id);
    const fromY = row < 0 ? frame.top : shelfTop + row * shelfRow;
    const delay = Math.round((flyFirst + i * flyStep) * 100) / 100;
    const placed = shelf.find((one) => one.id === id);
    if (placed !== undefined) placed.delay = delay;
    return {
      id,
      kicker: cardNames[id],
      main: hidden ? "Hidden while guests are here" : (words?.main ?? "Nothing to show"),
      sub: hidden ? "" : (words?.sub ?? "It's switched off on the hub, or there's nothing right now."),
      foot: words?.foot ?? "",
      tone: words?.warm === true ? "warm" : cardTones[id],
      empty: words === null,
      size: sizeFor(width),
      box: { left, top, width, height },
      fx: shelfX - (left + width / 2),
      fy: fromY - (top + height / 2),
      delay,
    };
  });
  const title = page.title ?? "";
  const words = titleWords(title);
  const spare = shelfIds.find((id) => !page.cards.includes(id) && !privateNow.includes(id));
  /** @type {Hint[]} */
  const hints = [];
  const guest = picture?.mode === "guest";
  if (page.title !== null) {
    if (!guest && !page.kept) hints.push({ text: "\u201cKeep this page\u201d", tone: "mint" });
    if (!guest && page.kept && words.length >= 2 && words.length <= saidMost) hints.push({ text: `\u201cShow me the ${words} page\u201d`, tone: "mint" });
    if (spare !== undefined) hints.push({ text: `\u201cSwap the ${cardNames[page.cards[page.cards.length - 1]].toLowerCase()} for ${cardNames[spare].toLowerCase()}\u201d`, tone: "plain" });
    if (page.kept && !guest && words.length >= 2) hints.push({ text: `\u201cForget the ${words} page\u201d`, tone: "plain" });
  }
  return {
    kicker: page.title === null ? "Pages Jarvis makes" : page.kept ? "A page you kept" : "Jarvis made a page",
    title: page.title ?? "Nothing made yet",
    label: page.title === null ? "" : `${page.kept ? "Kept" : "Made by Jarvis"} \u00b7 ${page.title}`,
    empty: page.title === null ? "Ask Jarvis for something there's no page for, like get me ready for tomorrow, and he lays the cards that answer it out here." : "",
    shelf,
    cards,
    hints,
  };
}

export const builtNote = "A page Jarvis laid out from the wall's own cards. He picks the cards and the title; the hub fills them in from what it reads itself.";
