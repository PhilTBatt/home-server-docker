// @ts-check
import { afterPress, countLine, deckAskMs, deckFirstLook, deckButtonsFor, deckLayout, deckRequest, doneLine, isDeckView, isPressed, mostLines, sizeLine } from "./deck.js";

/**
 * @typedef {import("./deck.js").DeckView} DeckView
 * @typedef {import("./deck.js").DeckButton} DeckButton
 * @typedef {import("./deck.js").DeckSwitches} DeckSwitches
 */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function element(id) {
  const found = document.getElementById(id);
  if (!found) throw new Error(`No element with id "${id}"`);
  return found;
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function errorOf(response) {
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the hub replied ${response.status}`;
}

const tabButton = element("tab-button-deck");
const deckOff = element("deck-off");
const deckOn = element("deck-on");
const deckModel = element("deck-model");
const deckGrid = element("deck-grid");
const deckAsk = element("deck-ask");
const deckQuestion = element("deck-question");
const deckYes = /** @type {HTMLButtonElement} */ (element("deck-yes"));
const deckNo = /** @type {HTMLButtonElement} */ (element("deck-no"));
const deckStatus = element("deck-status");
const deckCount = element("deck-count");
const deckMost = element("deck-most");
const deckSize = element("deck-size");

/** @type {{ shown: boolean, switches: DeckSwitches, view: DeckView | null, wallPages: string[] | null, sheet: number, asking: DeckButton | null, askTimer: number | undefined, busy: boolean }} */
const deck = { shown: false, switches: {}, view: null, wallPages: null, sheet: 0, asking: null, askTimer: undefined, busy: false };

/**
 * @param {DeckSwitches} switches
 * @param {boolean} on
 */
export async function showDeckSwitches(switches, on) {
  deck.switches = switches;
  const look = await deckFirstLook(on, (input, init) => fetch(input, init));
  tabButton.hidden = !look.shown;
  if (look.view !== null) deck.view = look.view;
  if (deck.shown) drawDeck();
}

/**
 * @param {boolean} shown
 */
export function deckTab(shown) {
  deck.shown = shown;
  if (!shown) {
    endAsk();
    return;
  }
  loadDeck();
}

async function loadDeck() {
  /** @type {Response} */
  let response;
  try {
    response = await fetch("/api/deck", { cache: "no-store" });
  } catch {
    deckStatus.textContent = "Couldn't reach the hub.";
    return;
  }
  if (!deck.shown) return;
  if (response.status === 404) {
    deck.view = null;
    deckOff.hidden = false;
    deckOn.hidden = true;
    deckModel.textContent = "Deck \u00b7 switched off";
    return;
  }
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  if (!response.ok || !isDeckView(reply)) {
    deckStatus.textContent = response.ok ? "Couldn't read the hub's reply." : `Couldn't load the deck: ${await errorOf(response)}.`;
    return;
  }
  deck.view = reply;
  deck.wallPages = deck.switches.wall === true ? await loadWallPages() : null;
  if (deck.shown) drawDeck();
}

/**
 * @returns {Promise<string[] | null>}
 */
async function loadWallPages() {
  try {
    const response = await fetch("/api/wall/pages", { cache: "no-store" });
    if (!response.ok) return null;
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!isObject(reply) || !Array.isArray(reply.pages)) return null;
    return reply.pages.flatMap((page) => (isObject(page) && typeof page.id === "string" ? [page.id] : []));
  } catch {
    return null;
  }
}

function drawDeck() {
  const view = deck.view;
  if (view === null) return;
  deckOff.hidden = true;
  deckOn.hidden = false;
  deckModel.textContent = `Stream Deck ${view.model} \u00b7 ${view.keys} keys, in software`;
  const buttons = deckButtonsFor(view, deck.switches, deck.wallPages);
  const laid = deckLayout(buttons, view.keys, deck.sheet);
  deck.sheet = laid.sheet;
  deckGrid.className = `deck-grid deck-cols-${view.columns}`;
  deckGrid.setAttribute("aria-label", laid.sheets > 1 ? `The deck's keys, page ${laid.sheet + 1} of ${laid.sheets}` : "The deck's keys");
  deckGrid.replaceChildren(
    ...laid.keys.map((key) => {
      if (key.kind === "empty") {
        const blank = document.createElement("span");
        blank.className = "deck-key deck-blank";
        blank.setAttribute("aria-hidden", "true");
        return blank;
      }
      const button = document.createElement("button");
      button.type = "button";
      if (key.kind === "more") {
        button.className = "deck-key deck-more";
        button.textContent = `More ${key.sheet + 1}/${key.sheets}`;
        button.setAttribute("aria-label", `Next page of keys, now ${key.sheet + 1} of ${key.sheets}`);
        button.addEventListener("click", () => {
          deck.sheet = key.sheet + 1;
          endAsk();
          drawDeck();
        });
        return button;
      }
      const one = key.button;
      button.className = one.ask === null ? "deck-key" : "deck-key deck-asks";
      button.textContent = one.label;
      if (one.ask !== null) button.setAttribute("aria-label", `${one.label}, asks first`);
      button.disabled = deck.busy;
      button.addEventListener("click", () => pressKey(one));
      return button;
    }),
  );
  if (buttons.length === 0) deckStatus.textContent = "No key has its switch on yet: the deck's keys need WALL, FIND_PHONE, PROJECTOR, SPOTIFY, REMINDERS or MODES.";
  drawCounts(view);
}

/**
 * @param {DeckView} view
 */
function drawCounts(view) {
  deckCount.textContent = countLine(view, (at) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" }));
  deckMost.replaceChildren(
    ...mostLines(view).map((line) => {
      const item = document.createElement("li");
      item.textContent = line;
      return item;
    }),
  );
  deckMost.hidden = view.most.length === 0;
  const size = sizeLine(view);
  deckSize.textContent = size ?? "";
  deckSize.hidden = size === null;
}

/**
 * @param {DeckButton} button
 */
function pressKey(button) {
  if (deck.busy) return;
  if (button.ask === null) {
    carryOut(button);
    return;
  }
  endAsk();
  deck.asking = button;
  deckQuestion.textContent = button.ask;
  deckAsk.hidden = false;
  deckYes.focus();
  deck.askTimer = setTimeout(() => {
    endAsk();
    deckStatus.textContent = "Nothing done: no answer is a no.";
  }, deckAskMs);
}

function endAsk() {
  clearTimeout(deck.askTimer);
  deck.askTimer = undefined;
  deck.asking = null;
  deckAsk.hidden = true;
}

/**
 * @returns {Promise<boolean | null>}
 */
async function isPlaying() {
  try {
    const response = await fetch("/api/spotify/playing", { cache: "no-store" });
    if (!response.ok) return null;
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return isObject(reply) && typeof reply.playing === "boolean" ? reply.playing : null;
  } catch {
    return null;
  }
}

/**
 * @param {DeckButton} button
 */
async function carryOut(button) {
  deck.busy = true;
  drawDeck();
  deckStatus.textContent = `${button.label}...`;
  const playing = button.id === "music-play-pause" ? await isPlaying() : null;
  const asked = deckRequest(button, new Date(), playing);
  try {
    const response = await fetch(asked.path, { method: asked.method, headers: { "Content-Type": "application/json" }, body: asked.body });
    deckStatus.textContent = response.ok ? doneLine(button, playing) : `Couldn't do ${button.label}: ${await errorOf(response)}.`;
  } catch {
    deckStatus.textContent = "Couldn't reach the hub.";
  }
  await countPress(button);
  deck.busy = false;
  drawDeck();
}

/**
 * @param {DeckButton} button
 */
async function countPress(button) {
  try {
    const response = await fetch("/api/deck/press", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ button: button.id }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok || !isPressed(reply) || deck.view === null) return;
    deck.view = afterPress(deck.view, reply, new Date());
  } catch {
    return;
  }
}

deckYes.addEventListener("click", () => {
  const button = deck.asking;
  endAsk();
  if (button !== null) carryOut(button);
});
deckNo.addEventListener("click", () => {
  endAsk();
  deckStatus.textContent = "Nothing done.";
});
