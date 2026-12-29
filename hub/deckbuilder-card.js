// @ts-check
import { createHalfTyped, halfTypedWords, openAgainWords, saveWaitMs } from "./half-typed.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { createSeeAll } from "./see-all.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 */

/**
 * @typedef {object} Rate
 * @property {number} runs
 * @property {number} won
 * @property {number | null} rate
 * @property {boolean} few
 */

/**
 * @typedef {Rate & { element: string, cards: number }} ElementRate
 */

/**
 * @typedef {Rate & { id: string, name: string | null, element: string, type: string | null, cost: number | null, numbers: Record<string, number> | null, copies: number, changedAt: string | null, sinceChange: Rate | null }} CardRate
 */

/**
 * @typedef {object} RecentRun
 * @property {string} id
 * @property {string} seed
 * @property {string} version
 * @property {string} startedAt
 * @property {string} endedAt
 * @property {number} floor
 * @property {number | null} act
 * @property {boolean} won
 * @property {string} endedBy
 * @property {number} cards
 * @property {Record<string, number>} elements
 */

/**
 * @typedef {object} DeckbuilderView
 * @property {Rate} runs
 * @property {string | null} element
 * @property {ElementRate[]} elements
 * @property {CardRate[]} cards
 * @property {number} unknownMore
 * @property {RecentRun[]} recent
 * @property {string[]} versions
 * @property {{ state: "ok" | "none" | "bad", why: string | null, cards: number }} table
 * @property {number} skipped
 * @property {true} [unread]
 */

/**
 * @typedef {{ by: "phone", name?: string, cost?: number, numbers?: Record<string, number> }} Tweak
 */

export const mostCost = 10;
export const mostNumber = 999;
export const mostName = 40;
const plain = /^[A-Za-z0-9](?:[A-Za-z0-9 '.,-]*[A-Za-z0-9.])?$/;
const word = /^[A-Za-z]+(?: [A-Za-z]+)*$/;
const time = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is number}
 */
function isCount(value, most) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isText(value, most) {
  return typeof value === "string" && value.length >= 1 && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is Rate}
 */
function isRate(value) {
  return isObject(value) && isCount(value.runs, 1e6) && isCount(value.won, 1e6) && value.won <= value.runs && (value.rate === null || (typeof value.rate === "number" && value.rate >= 0 && value.rate <= 1)) && typeof value.few === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, number>}
 */
function isNumbers(value) {
  return isObject(value) && Object.keys(value).length <= 8 && Object.entries(value).every(([name, number]) => /^[a-z][A-Za-z0-9]{0,19}$/.test(name) && isCount(number, mostNumber));
}

/**
 * @param {unknown} value
 * @returns {value is CardRate}
 */
function isCardRate(value) {
  if (!isRate(value)) return false;
  const card = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (value));
  return (
    isText(card.id, 40) &&
    (card.name === null || isText(card.name, mostName)) &&
    isText(card.element, 20) &&
    (card.type === null || isText(card.type, 20)) &&
    (card.cost === null || isCount(card.cost, mostCost)) &&
    (card.numbers === null || isNumbers(card.numbers)) &&
    isCount(card.copies, 1e7) &&
    (card.changedAt === null || (typeof card.changedAt === "string" && time.test(card.changedAt))) &&
    (card.sinceChange === null || isRate(card.sinceChange))
  );
}

/**
 * @param {unknown} value
 * @returns {value is RecentRun}
 */
function isRecentRun(value) {
  return (
    isObject(value) &&
    isText(value.id, 64) &&
    isText(value.seed, 64) &&
    isText(value.version, 32) &&
    typeof value.startedAt === "string" &&
    time.test(value.startedAt) &&
    typeof value.endedAt === "string" &&
    time.test(value.endedAt) &&
    isCount(value.floor, 999) &&
    (value.act === null || isCount(value.act, 99)) &&
    typeof value.won === "boolean" &&
    isText(value.endedBy, 60) &&
    isCount(value.cards, 200) &&
    isObject(value.elements) &&
    Object.entries(value.elements).every(([name, count]) => name.length <= 20 && isCount(count, 200))
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is DeckbuilderView}
 */
export function isDeckbuilderView(reply) {
  if (!isObject(reply) || !isRate(reply.runs) || !(reply.element === null || isText(reply.element, 20))) return false;
  if (!Array.isArray(reply.elements) || !reply.elements.every((one) => isObject(one) && isText(one.element, 20) && isCount(one.cards, 500) && isRate(one))) return false;
  if (!Array.isArray(reply.cards) || reply.cards.length > 2000 || !reply.cards.every(isCardRate) || !isCount(reply.unknownMore, 1e6)) return false;
  if (!Array.isArray(reply.recent) || reply.recent.length > 10 || !reply.recent.every(isRecentRun)) return false;
  if (!Array.isArray(reply.versions) || !reply.versions.every((one) => isText(one, 32))) return false;
  const table = reply.table;
  return isObject(table) && (table.state === "ok" || table.state === "none" || table.state === "bad") && (table.why === null || isText(table.why, 200)) && isCount(table.cards, 500) && isCount(reply.skipped, 1e6) && (reply.unread === undefined || reply.unread === true);
}

/**
 * @param {number | null} rate
 * @returns {string}
 */
export function percent(rate) {
  return rate === null ? "no runs" : `${Math.round(rate * 100)}%`;
}

/**
 * @param {Rate} rate
 * @returns {string}
 */
export function rateText(rate) {
  if (rate.runs === 0) return "not picked yet";
  return `won ${rate.won} of ${rate.runs} run${rate.runs === 1 ? "" : "s"} (${percent(rate.rate)})${rate.few ? ", too few to say" : ""}`;
}

/**
 * @param {DeckbuilderView} view
 * @returns {string}
 */
export function headline(view) {
  if (view.unread === true) return "The saved runs can't be read, so none are shown and new ones are refused until their file on the server is put right.";
  if (view.runs.runs === 0) return "No runs yet: the game sends one at the end of each run.";
  const all = `${view.runs.runs} run${view.runs.runs === 1 ? "" : "s"}, ${view.runs.won} won (${percent(view.runs.rate)})`;
  if (view.element === null) return all;
  const line = view.elements[0];
  return line === undefined ? `${all}. No ${view.element} cards yet.` : `${view.element} cards: in ${line.runs} of those, ${line.won} won (${percent(line.rate)})${line.few ? ", too few to say" : ""}. All runs: ${percent(view.runs.rate)}.`;
}

/**
 * @param {DeckbuilderView} view
 * @returns {string | null}
 */
export function tableNote(view) {
  if (view.table.state === "none") return "No card table yet: add api/data/deckbuilder/cards.json on the server to name the cards.";
  if (view.table.state === "bad") return `The card table can't be read: ${view.table.why ?? "its file is bad"}.`;
  return null;
}

/**
 * @param {DeckbuilderView} view
 * @returns {string | null}
 */
export function skippedNote(view) {
  return view.skipped === 0 ? null : view.skipped === 1 ? "1 line of the saved runs isn't counted: it isn't a run the hub can read, or it's one it already has." : `${view.skipped} lines of the saved runs aren't counted: they aren't runs the hub can read, or they're ones it already has.`;
}

/**
 * @param {DeckbuilderView} view
 * @returns {string | null}
 */
export function unknownNote(view) {
  return view.unknownMore === 0 ? null : `And ${view.unknownMore} more card${view.unknownMore === 1 ? "" : "s"} the card table doesn't have.`;
}

/**
 * @param {CardRate} card
 * @returns {{ title: string, kind: string, rate: string, numbers: string, since: string | null }}
 */
export function cardLine(card) {
  const kind = [card.element, card.type ?? "", card.cost === null ? "" : `cost ${card.cost}`].filter((part) => part !== "").join(" · ");
  const numbers = card.numbers === null ? "" : Object.entries(card.numbers).map(([name, number]) => `${name} ${number}`).join(", ");
  const since = card.sinceChange === null ? null : `Since its last change: ${rateText(card.sinceChange)}`;
  return { title: card.name ?? card.id, kind, rate: rateText(card), numbers, since };
}

/**
 * @param {Date} at
 * @returns {{ day: string, time: string, weekday: string }}
 */
function london(at) {
  /** @type {Record<string, string>} */
  const parts = {};
  for (const part of new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at)) parts[part.type] = part.value;
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, weekday: parts.weekday };
}

/**
 * @param {RecentRun} run
 * @param {Date} now
 * @returns {{ what: string, when: string }}
 */
export function runLine(run, now) {
  const at = london(new Date(run.endedAt));
  const today = london(now).day;
  const when = at.day === today ? at.time : at.day === new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10) ? `yesterday ${at.time}` : `${at.weekday} ${at.day.slice(8)}/${at.day.slice(5, 7)}`;
  const reached = run.act === null ? `floor ${run.floor}` : `act ${run.act}, floor ${run.floor}`;
  const end = run.won ? "" : `, ended by ${run.endedBy}`;
  return { what: `${run.won ? "Won" : "Lost"}: ${reached}${end}, ${run.cards} card${run.cards === 1 ? "" : "s"}`, when };
}

/**
 * @param {CardRate} card
 * @param {{ name: string, cost: string, numbers: Record<string, string> }} given
 * @returns {Tweak | { refused: string } | null}
 */
export function tweakFrom(card, given) {
  /** @type {Tweak} */
  const tweak = { by: "phone" };
  const name = given.name.trim();
  if (name !== (card.name ?? "")) {
    if (name.length > mostName || !plain.test(name) || / {2}/.test(name)) return { refused: `A name is 1 to ${mostName} letters, digits, spaces and ' . , -` };
    tweak.name = name;
  }
  if (given.cost.trim() !== String(card.cost ?? "")) {
    const cost = Number(given.cost);
    if (given.cost.trim() === "" || !isCount(cost, mostCost)) return { refused: `Cost is a whole number from 0 to ${mostCost}` };
    tweak.cost = cost;
  }
  /** @type {Record<string, number>} */
  const numbers = {};
  for (const [label, old] of Object.entries(card.numbers ?? {})) {
    const text = (given.numbers[label] ?? "").trim();
    if (text === String(old)) continue;
    const number = Number(text);
    if (text === "" || !isCount(number, mostNumber)) return { refused: `${label} is a whole number from 0 to ${mostNumber}` };
    numbers[label] = number;
  }
  if (Object.keys(numbers).length > 0) tweak.numbers = numbers;
  if (tweak.name === undefined && tweak.cost === undefined && tweak.numbers === undefined) return null;
  return tweak;
}

/**
 * @param {CardRate} card
 * @param {Tweak} tweak
 * @returns {string}
 */
export function changeQuestion(card, tweak) {
  const parts = [];
  if (tweak.name !== undefined) parts.push(`name to ${tweak.name}`);
  if (tweak.cost !== undefined) parts.push(`cost ${card.cost ?? "none"} to ${tweak.cost}`);
  for (const [label, number] of Object.entries(tweak.numbers ?? {})) parts.push(`${label} ${card.numbers?.[label] ?? "none"} to ${number}`);
  return `Change ${card.name ?? card.id}: ${parts.join(", ")}? The game uses the new numbers the next time it reads the card table.`;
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

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className !== "") element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

export const cardsFirst = 5;

const typed = createHalfTyped(() => /** @type {HTMLInputElement[]} */ ([...part("deckbuilder-edit-fields").querySelectorAll("input")]));

/** @type {{ element: string | null, wanted: string | null, turn: number, allElements: ElementRate[], editing: CardRate | null, busy: boolean, confirm: (text: string) => boolean, view: DeckbuilderView | null, sheets: Sheets | null, seeAll: ReturnType<typeof createSeeAll> | null }} */
const deck = { element: null, wanted: null, turn: 0, allElements: [], editing: null, busy: false, confirm: (text) => window.confirm(text), view: null, sheets: null, seeAll: null };

/**
 * @param {DeckbuilderView} view
 */
function showView(view) {
  deck.view = view;
  if (view.element === null || deck.allElements.length === 0) deck.allElements = view.elements;
  part("deckbuilder-summary").textContent = headline(view);
  const notes = [skippedNote(view), tableNote(view)].filter((one) => one !== null);
  const noteLine = part("deckbuilder-table");
  noteLine.hidden = notes.length === 0;
  noteLine.textContent = notes.join(" ");
  part("deckbuilder-element").textContent = deck.element === null ? "All elements" : `Element: ${deck.element}`;
  const list = part("deckbuilder-cards");
  list.replaceChildren(
    ...(deck.seeAll?.shown(view.cards) ?? []).map((card) => {
      const line = cardLine(card);
      const item = make("li", "deckbuilder-card");
      const top = make("div", "deckbuilder-card-top");
      top.append(make("strong", "deckbuilder-card-name", line.title), make("span", "deckbuilder-card-kind", line.kind));
      item.append(top, make("span", "deckbuilder-card-rate", line.rate));
      if (line.numbers !== "") item.append(make("span", "deckbuilder-card-numbers", line.numbers));
      if (line.since !== null) item.append(make("span", "deckbuilder-card-since", line.since));
      if (card.name !== null && view.table.state === "ok") {
        const edit = /** @type {HTMLButtonElement} */ (make("button", "plain deckbuilder-edit-button", "Change"));
        edit.type = "button";
        edit.setAttribute("aria-label", `Change ${line.title}`);
        edit.addEventListener("click", () => openEdit(card));
        item.append(edit);
      }
      return item;
    }),
  );
  if (view.cards.length === 0) list.replaceChildren(make("li", "small", "No cards to show."));
  const more = unknownNote(view);
  if (more !== null) list.append(make("li", "small", more));
  const runs = part("deckbuilder-runs");
  const now = new Date();
  runs.replaceChildren(
    ...view.recent.slice(0, 5).map((run) => {
      const line = runLine(run, now);
      const item = make("li", "");
      item.append(make("span", "", line.what), make("span", "when", line.when));
      return item;
    }),
  );
  part("deckbuilder-runs-heading").hidden = view.recent.length === 0;
}

/**
 * @param {string} label
 * @param {string} id
 * @param {string} value
 * @param {{ number?: number }} [bounds]
 * @returns {HTMLElement}
 */
function field(label, id, value, bounds = {}) {
  const wrap = make("div", "deckbuilder-field");
  const caption = /** @type {HTMLLabelElement} */ (make("label", "", label));
  caption.htmlFor = id;
  const input = /** @type {HTMLInputElement} */ (document.createElement("input"));
  input.id = id;
  input.value = value;
  input.autocomplete = "off";
  if (bounds.number === undefined) {
    input.maxLength = mostName;
  } else {
    input.type = "number";
    input.inputMode = "numeric";
    input.min = "0";
    input.max = String(bounds.number);
    input.step = "1";
  }
  wrap.append(caption, input);
  return wrap;
}

/**
 * @param {CardRate} card
 */
function openEdit(card) {
  deck.editing = card;
  const sheet = /** @type {HTMLDialogElement} */ (part("deckbuilder-edit"));
  part("deckbuilder-edit-title").textContent = `Change ${card.name ?? card.id}`;
  const fields = part("deckbuilder-edit-fields");
  fields.replaceChildren(
    field("Name", "deckbuilder-edit-name", card.name ?? ""),
    field("Cost", "deckbuilder-edit-cost", String(card.cost ?? ""), { number: mostCost }),
    ...Object.entries(card.numbers ?? {}).map(([label, number], index) => {
      const one = field(label, `deckbuilder-edit-number-${index}`, String(number), { number: mostNumber });
      one.dataset.number = label;
      return one;
    }),
  );
  part("deckbuilder-edit-status").textContent = typed.opened(card.id) ? halfTypedWords : "";
  deck.sheets?.open(sheet);
  /** @type {HTMLInputElement} */ (part("deckbuilder-edit-name")).focus();
}

function closeEdit() {
  deck.editing = null;
  /** @type {HTMLDialogElement} */ (part("deckbuilder-edit")).close();
}

async function saveEdit() {
  const card = deck.editing;
  if (card === null || deck.busy) return;
  const status = part("deckbuilder-edit-status");
  /** @type {Record<string, string>} */
  const numbers = {};
  for (const one of part("deckbuilder-edit-fields").querySelectorAll("[data-number]")) {
    const input = one.querySelector("input");
    const label = one instanceof HTMLElement ? one.dataset.number : undefined;
    if (input !== null && label !== undefined) numbers[label] = input.value;
  }
  const tweak = tweakFrom(card, { name: /** @type {HTMLInputElement} */ (part("deckbuilder-edit-name")).value, cost: /** @type {HTMLInputElement} */ (part("deckbuilder-edit-cost")).value, numbers });
  if (tweak === null) {
    status.textContent = "Nothing changed.";
    return;
  }
  if ("refused" in tweak) {
    status.textContent = `${tweak.refused}.`;
    return;
  }
  if (!deck.confirm(changeQuestion(card, tweak))) {
    status.textContent = "Not changed.";
    return;
  }
  const sent = typed.sending();
  const notSaved = (/** @type {string} */ words) => {
    if (typed.still(sent)) status.textContent = words;
    else part("deckbuilder-status").textContent = `${words} ${openAgainWords}`;
  };
  deck.busy = true;
  const save = /** @type {HTMLButtonElement} */ (part("deckbuilder-edit-save"));
  save.disabled = true;
  try {
    const response = await fetch(`/api/deckbuilder/cards/${encodeURIComponent(card.id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(tweak), signal: within(saveWaitMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) return notSaved(`Couldn't change it: ${errorText(reply, response.status)}.`);
    const here = typed.still(sent);
    typed.saved(sent);
    if (here) closeEdit();
    part("deckbuilder-status").textContent = `Changed ${card.name ?? card.id}.`;
    await loadDeckbuilder();
  } catch {
    notSaved("Couldn't reach the API.");
  } finally {
    deck.busy = false;
    save.disabled = false;
  }
}

/**
 * @param {string | null} [element]
 */
export async function loadDeckbuilder(element = deck.wanted) {
  if (deck.editing !== null && element === deck.element) return true;
  deck.wanted = element;
  const mine = (deck.turn += 1);
  const status = part("deckbuilder-status");
  const notRead = (/** @type {string} */ words) => {
    deck.wanted = deck.element;
    if (deck.view === null) part("deckbuilder-summary").textContent = "Not read yet.";
    sayLoad(status, words);
    return false;
  };
  try {
    const response = await fetch(element === null ? "/api/deckbuilder" : `/api/deckbuilder?element=${encodeURIComponent(element)}`);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (mine !== deck.turn) return true;
    if (!response.ok) return notRead(`Couldn't load the deckbuilder: ${errorText(reply, response.status)}.`);
    if (!isDeckbuilderView(reply)) return notRead("Couldn't read the API's reply.");
    if (element !== deck.element) {
      closeEdit();
      deck.seeAll?.fewer();
    }
    deck.element = element;
    clearLoad(status);
    showView(reply);
    return true;
  } catch {
    if (mine !== deck.turn) return true;
    return notRead("Couldn't reach the API.");
  }
}

/**
 * @param {boolean} on
 * @param {Sheets} sheets
 */
export function showDeckbuilder(on, sheets) {
  part("deckbuilder-card").hidden = !on;
  if (!on || deck.sheets !== null) return;
  deck.sheets = sheets;
  deck.seeAll = createSeeAll(part("deckbuilder-all"), {
    most: cardsFirst,
    all: (total) => `See all ${total} cards`,
    redraw: () => {
      if (deck.view !== null) showView(deck.view);
    },
  });
  part("deckbuilder-element").addEventListener("click", () => sheets.pick(part("deckbuilder-element"), {
    title: "Which element",
    options: [{ id: "", name: "All elements" }, ...deck.allElements.map((one) => ({ id: one.element, name: one.element, note: percent(one.rate) }))],
    chosen: deck.allElements.find((one) => one.element.toLowerCase() === deck.element?.toLowerCase())?.element ?? "",
    picked: (id) => void loadDeckbuilder(id === "" ? null : id),
  }));
  part("deckbuilder-edit").addEventListener("close", () => {
    if (/** @type {HTMLDialogElement} */ (part("deckbuilder-edit")).open) return;
    typed.shut();
    deck.editing = null;
  });
  part("deckbuilder-edit-save").addEventListener("click", () => void saveEdit());
}
