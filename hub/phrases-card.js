// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";
import { createSeeAll } from "./see-all.js";
import { tileRead } from "./tile-reads.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 */

/**
 * @typedef {object} PhraseView
 * @property {string} id
 * @property {string} does
 * @property {string[]} says
 * @property {string | null} parts
 * @property {boolean} room
 * @property {"asks first" | "says why" | "as a question" | "to Claude" | null} phone
 * @property {"his code" | "to Claude"} typed
 * @property {string | null} when
 * @property {string[]} [switches]
 */

/**
 * @typedef {object} PhrasesView
 * @property {PhraseView[]} phrases
 * @property {string | null} toldAt
 * @property {boolean} stale
 */

const phoneWays = ["asks first", "says why", "as a question", "to Claude"];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is string | null}
 */
function isTextOrNull(value) {
  return value === null || typeof value === "string";
}

/**
 * @param {unknown} value
 * @returns {value is PhraseView}
 */
function isPhrase(value) {
  return (
    isObject(value) &&
    typeof value.id === "string" &&
    typeof value.does === "string" &&
    Array.isArray(value.says) &&
    value.says.length > 0 &&
    value.says.every((said) => typeof said === "string") &&
    isTextOrNull(value.parts) &&
    typeof value.room === "boolean" &&
    (value.phone === null || phoneWays.includes(/** @type {string} */ (value.phone))) &&
    (value.typed === "his code" || value.typed === "to Claude") &&
    isTextOrNull(value.when) &&
    (value.switches === undefined || (Array.isArray(value.switches) && value.switches.every((one) => typeof one === "string")))
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is PhrasesView}
 */
export function isPhrasesView(reply) {
  return isObject(reply) && Array.isArray(reply.phrases) && reply.phrases.every(isPhrase) && isTextOrNull(reply.toldAt) && typeof reply.stale === "boolean";
}

export const works = [
  { id: "anywhere", name: "Anywhere" },
  { id: "room", name: "In the room" },
  { id: "phone", name: "From the phone" },
  { id: "typed", name: "Typed" },
];

/**
 * @param {PhraseView} phrase
 * @param {string} where
 * @returns {boolean}
 */
function worksAt(phrase, where) {
  if (where === "room") return phrase.room;
  if (where === "phone") return phrase.phone === "asks first" || phrase.phone === "as a question";
  return where !== "typed" || phrase.typed === "his code";
}

/**
 * @template {PhraseView} T
 * @param {T[]} phrases
 * @param {string} find
 * @param {string} where
 * @returns {T[]}
 */
export function phrasesFound(phrases, find, where) {
  const wanted = find.trim().toLowerCase();
  return phrases.filter((phrase) => worksAt(phrase, where) && [...phrase.says, phrase.does].some((words) => words.toLowerCase().includes(wanted)));
}

/** @type {Readonly<Record<string, string>>} */
export const switchNames = { JARVIS_CONVERSATION: "chatting without the wake word", JARVIS_EARS: "how Jarvis listens", JARVIS_EXPLAIN: "what is wrong with the server", JARVIS_HUB_ACTIONS: "doing things on the hub", JARVIS_INTERRUPT: "cutting him off by voice", JARVIS_PAGE_MODE: "page-making mode", JARVIS_PROJECTOR: "the projector by voice", JARVIS_RESEARCH: "research in the background", JARVIS_TEACH: "teach me the last patch", JARVIS_TVS: "the TVs by voice", JARVIS_VOICE: "his voice", JARVIS_VOICES: "knows whose voice it is", JARVIS_WEB: "looking things up" };

/**
 * @param {string[]} switches
 * @returns {string}
 */
function needsWords(switches) {
  if (switches.length === 0) return "";
  const names = switches.map((key) => switchNames[key] ?? key.replace(/^JARVIS_/, "").toLowerCase().replace(/_/g, " "));
  return `It works while ${names.length === 1 ? "this switch of his is" : "these switches of his are"} on: ${names.join(", ")}.`;
}

/**
 * @param {PhraseView} phrase
 * @returns {{ title: string, does: string, also: string, ways: { text: string, tone: string }[], needs: string }}
 */
export function phraseSheet(phrase) {
  const phone = { "asks first": { text: "Phone: asks you first", tone: "ask" }, "as a question": { text: "Phone: works", tone: "" }, "says why": { text: "Phone: says to use the room or the app", tone: "quiet" }, "to Claude": { text: "Phone: goes to Claude", tone: "quiet" } };
  const also = [phrase.parts === null ? "" : `Any: ${phrase.parts}`, phrase.says.slice(1).map((said) => `"${said}"`).join(", ")].filter((part) => part !== "").join(". ");
  return {
    title: `"${phrase.says[0]}"`,
    does: `${phrase.does.slice(0, 1).toUpperCase()}${phrase.does.slice(1)}.`,
    also,
    ways: [
      phrase.room ? { text: "In the room", tone: "" } : { text: "Not in the room", tone: "quiet" },
      ...(phrase.phone === null ? [] : [phone[phrase.phone]]),
      phrase.typed === "his code" ? { text: "Typed: works", tone: "" } : { text: "Typed: goes to Claude", tone: "quiet" },
      ...(phrase.when === null ? [] : [{ text: phrase.when, tone: "quiet" }]),
    ],
    needs: needsWords(phrase.switches ?? []),
  };
}

/**
 * @param {PhrasesView} view
 * @returns {string}
 */
export function phrasesNote(view) {
  if (view.toldAt === null) return "Jarvis hasn't told the hub his list yet. He does when he starts, as long as he has his login for the hub (JARVIS_API_TOKEN).";
  return `${view.phrases.length === 1 ? "1 thing" : `${view.phrases.length} things`} he does himself${view.stale ? ", as he last told the hub over 15 minutes ago" : ""}.`;
}

export const mainPhrases = ["hows-my-day", "what-did-i-miss", "trains", "page", "time", "list-add", "note", "lights-power", "room-scene", "music-pause", "projector-on", "printer-status", "find-phone", "bedtime"];

/**
 * @template {PhraseView} T
 * @param {T[]} phrases
 * @returns {{ main: T[], rest: T[] }}
 */
export function phrasesSplit(phrases) {
  return {
    main: mainPhrases.flatMap((id) => phrases.filter((phrase) => phrase.id === id)),
    rest: phrases.filter((phrase) => !mainPhrases.includes(phrase.id)),
  };
}

const wordsOnOneLine = 18;

/**
 * @param {PhrasesView} view
 * @param {number} now
 * @returns {import("./home-tiles.js").Part[]}
 */
export function sayTile(view, now) {
  const aloud = view.phrases.filter((phrase) => phrase.room);
  if (view.toldAt === null || aloud.length === 0) return [{ is: "line", text: "Jarvis hasn't told the hub his list yet." }];
  const words = aloud[Math.floor(now / 86_400_000) % aloud.length].says[0];
  if (words.length > wordsOnOneLine) return [{ is: "title", text: `"${words}"` }];
  return [
    { is: "title", text: `"${words}"` },
    { is: "line", text: view.phrases.length === 1 ? "The one thing he does himself" : `One of ${view.phrases.length} he knows` },
  ];
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

export const phrasesFirst = 10;
/** @type {PhrasesView | null} */
let latest = null;
let drawn = "";
let where = "anywhere";
/** @type {Sheets | null} */
let sheets = null;
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} text
 * @returns {HTMLElement}
 */
function made(tag, name, text) {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  return element;
}

/**
 * @param {HTMLElement} button
 * @param {PhraseView} phrase
 */
function openPhrase(button, phrase) {
  const view = phraseSheet(phrase);
  part("phrase-title").textContent = view.title;
  part("phrase-does").textContent = view.does;
  part("phrase-more").textContent = view.also;
  part("phrase-also").hidden = view.also === "";
  part("phrase-ways").replaceChildren(...view.ways.map((way) => made("span", way.tone === "" ? "pill" : `pill ${way.tone}-pill`, way.text)));
  part("phrase-needs").textContent = view.needs;
  sheets?.open(/** @type {HTMLDialogElement} */ (part("phrase-sheet")), button);
}

/**
 * @param {PhraseView} phrase
 * @returns {HTMLLIElement}
 */
function phraseRow(phrase) {
  const item = document.createElement("li");
  const button = /** @type {HTMLButtonElement} */ (made("button", "row door", ""));
  button.type = "button";
  const words = made("span", "row-words", "");
  words.append(made("span", "door-name", `"${phrase.says[0]}"`), made("span", "row-sub two-lines", phrase.does));
  button.append(words);
  button.addEventListener("click", () => openPhrase(button, phrase));
  item.append(button);
  return item;
}

const folds = ["phrases-main", "phrases-rest"];

/**
 * @param {string} id
 * @param {PhraseView[]} phrases
 * @param {boolean} searching
 */
function drawFold(id, phrases, searching) {
  const fold = part(id);
  fold.hidden = searching || phrases.length === 0;
  const count = /** @type {HTMLElement} */ (fold.querySelector(".fold-sub"));
  count.textContent = `${phrases.length} ${phrases.length === 1 ? "phrase" : "phrases"}`;
  /** @type {HTMLElement} */ (fold.querySelector("ul")).replaceChildren(...phrases.map(phraseRow));
}

function draw() {
  if (latest === null || seeAll === null) return;
  const find = /** @type {HTMLInputElement} */ (part("phrases-find")).value;
  const found = phrasesFound(latest.phrases, find, where);
  const searching = find.trim() !== "";
  const shown = seeAll.shown(searching ? found : []);
  part("phrases-works").textContent = `Works: ${(works.find((one) => one.id === where)?.name ?? "").toLowerCase()}`;
  part("phrases-status").textContent = found.length === 0 && latest.phrases.length > 0 ? "None of his phrases match that. He'd pass it to Claude." : phrasesNote(latest);
  const key = JSON.stringify([searching, searching ? shown : found]);
  if (key === drawn) return;
  drawn = key;
  part("phrases-found").hidden = shown.length === 0;
  part("phrases-list").replaceChildren(...shown.map(phraseRow));
  const { main, rest } = phrasesSplit(searching ? [] : found);
  drawFold("phrases-main", main, searching);
  drawFold("phrases-rest", rest, searching);
}

/**
 * @param {string} id
 */
function onlyOne(id) {
  const fold = /** @type {HTMLDetailsElement} */ (part(id));
  if (!fold.open) return;
  for (const other of folds) if (other !== id) /** @type {HTMLDetailsElement} */ (part(other)).open = false;
  if (fold.getBoundingClientRect().top < 0) fold.scrollIntoView({ block: "start" });
}

/**
 * @returns {Promise<boolean>}
 */
export async function loadPhrases() {
  const status = part("phrases-status");
  try {
    const response = await fetch("/api/phrases");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the list: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
      return false;
    }
    if (!isPhrasesView(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    latest = reply;
    draw();
    tileRead("phrases-card", reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {boolean} on
 * @param {Sheets} sheetsOnPage
 */
export function showPhrases(on, sheetsOnPage) {
  part("phrases-card").hidden = !on;
  if (!on || sheets !== null) return;
  sheets = sheetsOnPage;
  seeAll = createSeeAll(part("phrases-all"), { most: phrasesFirst, all: (total) => `See all ${total}`, redraw: draw });
  part("phrases-find").addEventListener("input", draw);
  for (const id of folds) part(id).addEventListener("toggle", () => onlyOne(id));
  part("phrases-works").addEventListener("click", () => sheetsOnPage.pick(part("phrases-works"), {
    title: "Where it works",
    options: works,
    chosen: where,
    picked: (id) => {
      where = id;
      draw();
    },
  }));
}
