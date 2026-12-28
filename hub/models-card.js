// @ts-check
import { saveWaitMs } from "./half-typed.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";

export const modelQueryMost = 80;
export const modelSourceNames = /** @type {const} */ ({ printables: "Printables", thingiverse: "Thingiverse", makerworld: "MakerWorld" });
export const modelLinkStarts = /** @type {const} */ ({ printables: "https://www.printables.com/model/", thingiverse: "https://www.thingiverse.com/thing:", makerworld: "https://makerworld.com/" });
export const searchWaitMs = 60_000;
export const modelsEmptyWords = "Search to find something to print";
export const modelsNoneWords = "Nothing found for that. Try other words, or ask Claude to design it.";
export const makerWorldWords = "MakerWorld doesn't let the hub look, so this opens its own search in your browser. Jarvis can add links he finds when you ask him by voice.";

/**
 * @typedef {keyof typeof modelSourceNames} ModelSource
 * @typedef {{ ref: string, source: ModelSource, title: string, author: string | null, licence: string, likes: number | null, downloads: number | null, minutes: number | null, grams: number | null, picture: string | null, link: string }} ModelResult
 * @typedef {{ state: "ok", found: number } | { state: "failed", why: string, says: string } | { state: "off", says: string }} SourceState
 * @typedef {{ query: string, at: string, by: string, sources: { printables: SourceState, thingiverse: SourceState, makerworld: { search: string, links: number } }, results: ModelResult[], design: string }} ModelsFound
 * @typedef {{ guest: boolean, thingiverse: boolean, found: ModelsFound | null }} ModelsReply
 * @typedef {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }} Sheets
 */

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
 * @returns {value is string}
 */
function isWords(value, most) {
  return typeof value === "string" && value.trim() !== "" && [...value].length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is number | null}
 */
function isCount(value) {
  return value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

/**
 * @param {unknown} value
 * @returns {value is ModelResult}
 */
export function isModelResult(value) {
  if (!isObject(value) || typeof value.source !== "string" || !Object.hasOwn(modelSourceNames, value.source)) return false;
  const source = /** @type {ModelSource} */ (value.source);
  if (typeof value.ref !== "string" || !new RegExp(`^${source}-[1-9]\\d{0,11}$`).test(value.ref)) return false;
  if (!isWords(value.title, 80) || !(value.author === null || isWords(value.author, 40)) || !isWords(value.licence, 40)) return false;
  if (!isCount(value.likes) || !isCount(value.downloads) || !isCount(value.minutes) || !isCount(value.grams)) return false;
  if (!(value.picture === null || (typeof value.picture === "string" && /^[0-9a-f]{32}$/.test(value.picture)))) return false;
  return typeof value.link === "string" && value.link.length <= 400 && value.link.startsWith(modelLinkStarts[source]) && !/[\s<>"'\\]/.test(value.link);
}

/**
 * @param {unknown} value
 * @returns {value is SourceState}
 */
function isSourceState(value) {
  if (!isObject(value)) return false;
  if (value.state === "ok") return isCount(value.found) && value.found !== null;
  return (value.state === "failed" || value.state === "off") && isWords(value.says, 240);
}

/**
 * @param {unknown} value
 * @returns {value is ModelsFound}
 */
export function isModelsFound(value) {
  if (!isObject(value) || !isWords(value.query, modelQueryMost) || !isWords(value.design, 80) || !Array.isArray(value.results) || value.results.length > 40) return false;
  const sources = value.sources;
  if (!isObject(sources) || !isSourceState(sources.printables) || !isSourceState(sources.thingiverse) || !isObject(sources.makerworld)) return false;
  if (typeof sources.makerworld.search !== "string" || !sources.makerworld.search.startsWith("https://makerworld.com/") || /[\s<>"'\\]/.test(sources.makerworld.search)) return false;
  return value.results.every(isModelResult) && new Set(value.results.map((one) => one.ref)).size === value.results.length;
}

/**
 * @param {unknown} reply
 * @returns {reply is ModelsReply}
 */
export function isModelsReply(reply) {
  return isObject(reply) && typeof reply.guest === "boolean" && typeof reply.thingiverse === "boolean" && (reply.found === null || isModelsFound(reply.found)) && !(reply.guest && reply.found !== null);
}

/**
 * @param {string} typed
 * @returns {{ query: string } | string}
 */
export function modelAsk(typed) {
  const tidy = typed.replace(/\s+/g, " ").trim();
  if (tidy === "") return "Type what to look for.";
  if ([...tidy].length > modelQueryMost) return `Keep it to ${modelQueryMost} characters.`;
  return { query: tidy };
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function printTime(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/**
 * @param {number} count
 * @returns {string}
 */
export function shortCount(count) {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
  return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}m`;
}

/**
 * @param {ModelResult} model
 * @returns {string}
 */
export function modelFacts(model) {
  return [model.likes === null ? null : `${shortCount(model.likes)} likes`, model.downloads === null ? null : `${shortCount(model.downloads)} downloads`, model.minutes === null ? null : printTime(model.minutes), model.grams === null ? null : `${model.grams} g`].filter((one) => one !== null).join(" · ");
}

/**
 * @param {ModelsFound} found
 * @returns {ModelSource[]}
 */
export function sourcesIn(found) {
  return /** @type {ModelSource[]} */ (Object.keys(modelSourceNames)).filter((source) => found.results.some((one) => one.source === source));
}

/**
 * @param {ModelsFound} found
 * @returns {string[]}
 */
export function sourceNotes(found) {
  return [found.sources.printables, found.sources.thingiverse].flatMap((one) => (one.state === "failed" ? [`${one.says}.`] : []));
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
 * @param {string} name
 * @param {string} [words]
 * @returns {HTMLElement}
 */
function made(tag, name, words) {
  const one = document.createElement(tag);
  one.className = name;
  if (words !== undefined) one.textContent = words;
  return one;
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

/** @type {Sheets | null} */
let sheets = null;
/** @type {ModelsFound | null} */
let shown = null;
/** @type {ModelSource | null} */
let only = null;
/** @type {ModelResult | null} */
let opened = null;
/** @type {string | null} */
let lastOpened = null;

/**
 * @param {ModelResult} model
 * @returns {HTMLElement}
 */
function pictureOf(model) {
  if (model.picture === null) return made("span", "models-picture models-no-picture", modelSourceNames[model.source].slice(0, 1));
  const picture = /** @type {HTMLImageElement} */ (made("img", "models-picture"));
  picture.alt = "";
  picture.loading = "lazy";
  picture.decoding = "async";
  picture.width = 72;
  picture.height = 72;
  picture.src = `/api/models/pictures/${model.picture}`;
  return picture;
}

/**
 * @param {ModelResult} model
 * @param {HTMLElement} from
 */
function openModel(model, from) {
  opened = model;
  lastOpened = model.ref;
  part("model-sheet-title").textContent = model.title;
  part("model-sheet-by").textContent = model.author === null ? `On ${modelSourceNames[model.source]}` : `By ${model.author}, on ${modelSourceNames[model.source]}`;
  part("model-sheet-licence").textContent = model.licence;
  part("model-sheet-means").textContent = "";
  part("model-sheet-facts").textContent = modelFacts(model);
  part("model-sheet-about").textContent = "";
  part("model-sheet-status").textContent = "";
  const link = /** @type {HTMLAnchorElement} */ (part("model-sheet-open"));
  link.href = model.link;
  link.textContent = `Open on ${modelSourceNames[model.source]}`;
  part("model-sheet-how").textContent = model.source === "printables" ? "Download it there in your browser, signed in, then share the file to Home Hub." : model.source === "makerworld" ? "The hub never opens MakerWorld itself: this link came from a web search." : "Download it there in your browser, then share the file to Home Hub.";
  /** @type {HTMLButtonElement} */ (part("model-sheet-add")).disabled = false;
  sheets?.open(/** @type {HTMLDialogElement} */ (part("model-sheet")), from);
  if (model.source !== "makerworld") void loadDetails(model);
}

/**
 * @param {ModelResult} model
 */
async function loadDetails(model) {
  try {
    const response = await fetch(`/api/models/details/${model.ref}`);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (opened !== model) return;
    if (!response.ok || !isObject(reply) || !isObject(reply.model)) {
      part("model-sheet-about").textContent = `Couldn't read more about it: ${errorText(reply, response.status)}.`;
      return;
    }
    const more = reply.model;
    if (isWords(more.about, 400)) part("model-sheet-about").textContent = more.about;
    if (isWords(more.licenceMeans, 240)) part("model-sheet-means").textContent = more.licenceMeans;
    if (isWords(more.licence, 40)) part("model-sheet-licence").textContent = more.licence;
  } catch {
    if (opened === model) part("model-sheet-about").textContent = "Couldn't reach the API for more about it.";
  }
}

/**
 * @param {string} text
 * @param {ModelResult | null} model
 * @param {(words: string) => void} say
 * @returns {Promise<boolean>}
 */
async function toPrintList(text, model, say) {
  let there = false;
  try {
    const added = await fetch("/api/print-list", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: within(saveWaitMs) });
    /** @type {unknown} */
    const reply = await added.json().catch(() => null);
    if (!added.ok || !isObject(reply) || !isObject(reply.item) || typeof reply.item.id !== "string") {
      say(`Couldn't add it: ${errorText(reply, added.status)}.`);
      return false;
    }
    if (model === null) {
      say(added.status === 201 ? "On the print list, as a design to ask Claude for." : "That was already on the print list.");
      return true;
    }
    there = true;
    const linked = await fetch(`/api/print-list/${reply.item.id}/model`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: model.ref, title: model.title }), signal: within(saveWaitMs) });
    say(linked.ok ? "On the print list, linked to this model." : "On the print list, but the model couldn't be linked to it.");
    return true;
  } catch {
    say(there ? "On the print list, but the model couldn't be linked to it." : "Couldn't reach the API.");
    return there;
  }
}

function showFound() {
  const found = shown;
  const results = found === null ? [] : found.results.filter((one) => only === null || one.source === only);
  const sources = found === null ? [] : sourcesIn(found);
  const filters = part("models-filters");
  filters.hidden = sources.length < 2;
  filters.replaceChildren(
    .../** @type {(ModelSource | null)[]} */ ([null, ...sources]).map((source) => {
      const chip = /** @type {HTMLButtonElement} */ (made("button", "models-chip", source === null ? "All" : modelSourceNames[source]));
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(only === source));
      chip.addEventListener("click", () => {
        only = source;
        showFound();
      });
      return chip;
    }),
  );
  part("models-count").textContent = found === null ? "" : `${found.results.length} for “${found.query}”`;
  const notes = found === null ? [] : sourceNotes(found);
  part("models-notes").hidden = notes.length === 0;
  part("models-notes").textContent = notes.join(" ");
  part("models-empty").hidden = found !== null && found.results.length > 0;
  part("models-empty").textContent = found === null ? modelsEmptyWords : modelsNoneWords;
  part("models-results").replaceChildren(
    ...results.map((model) => {
      const row = made("li", "models-row");
      const open = /** @type {HTMLButtonElement} */ (made("button", "models-open"));
      open.type = "button";
      const words = made("span", "models-words");
      const line = made("span", "models-line");
      line.append(made("span", "models-licence", model.licence), made("span", `models-source models-source-${model.source}`, modelSourceNames[model.source]));
      words.append(made("span", "models-title", model.title), made("span", "models-by", model.author === null ? "Author not given" : `By ${model.author}`), line);
      const facts = modelFacts(model);
      if (facts !== "") words.append(made("span", "models-facts", facts));
      open.append(pictureOf(model), words);
      open.addEventListener("click", () => openModel(model, open));
      row.append(open);
      return row;
    }),
  );
  const extras = part("models-extras");
  extras.hidden = found === null;
  if (found === null) return;
  const maker = /** @type {HTMLAnchorElement} */ (part("models-makerworld"));
  maker.href = found.sources.makerworld.search;
  part("models-design").textContent = `Ask Claude to design “${found.query}”`;
  const designing = designer?.on() === true;
  part("models-design").hidden = !designing;
  part("models-design-about").hidden = !designing;
}

/**
 * @param {ModelsReply} reply
 */
function showModels(reply) {
  part("models-guest").hidden = !reply.guest;
  part("models-form").hidden = reply.guest;
  shown = reply.found;
  if (shown === null || (only !== null && !sourcesIn(shown).includes(only))) only = null;
  showFound();
  if (reply.guest) {
    part("models-empty").hidden = true;
    part("models-extras").hidden = true;
  }
}

export async function loadModels() {
  const status = part("models-status");
  try {
    const response = await fetch("/api/models");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 423) {
        showModels({ guest: true, thingiverse: false, found: null });
        /** @type {HTMLDialogElement} */ (part("model-sheet")).close();
      }
      sayLoad(status, `Couldn't load the models: ${errorText(reply, response.status)}.`);
      return false;
    }
    if (!isModelsReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showModels(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {SubmitEvent} event
 */
async function search(event) {
  event.preventDefault();
  const status = part("models-status");
  const box = /** @type {HTMLInputElement} */ (part("models-text"));
  const asked = modelAsk(box.value);
  if (typeof asked === "string") {
    status.textContent = asked;
    return;
  }
  const button = /** @type {HTMLButtonElement} */ (part("models-find"));
  button.disabled = true;
  status.textContent = "Looking…";
  try {
    const response = await fetch("/api/models/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(asked), signal: within(searchWaitMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `Couldn't search: ${errorText(reply, response.status)}.`;
      return;
    }
    if (!isObject(reply) || !isModelsFound(reply.found)) {
      status.textContent = "Couldn't read the API's reply.";
      return;
    }
    status.textContent = "";
    only = null;
    shown = reply.found;
    showFound();
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
  }
}

/**
 * @returns {string | null}
 */
export function lastModelRef() {
  return lastOpened;
}

/**
 * @returns {{ ref: string, title: string, source: string }[]}
 */
export function foundChoices() {
  return (shown?.results ?? []).map((one) => ({ ref: one.ref, title: one.title, source: modelSourceNames[one.source] }));
}

let wired = false;
/** @type {{ on(): boolean, open(request: string, button: HTMLElement): unknown } | null} */
let designer = null;

/**
 * @param {boolean} on
 * @param {Sheets} opener
 * @param {() => unknown} [listChanged]
 * @param {{ on(): boolean, open(request: string, button: HTMLElement): unknown } | null} [design]
 */
export function showModelsCard(on, opener, listChanged = () => {}, design = null) {
  part("models-card").hidden = !on;
  sheets = opener;
  designer = design;
  if (wired || !on) return;
  wired = true;
  part("models-form").addEventListener("submit", (event) => void search(/** @type {SubmitEvent} */ (event)));
  part("models-design").addEventListener("click", () => {
    if (shown !== null) void designer?.open(shown.query, part("models-design"));
  });
  part("models-design-list").addEventListener("click", async () => {
    if (shown === null) return;
    const button = /** @type {HTMLButtonElement} */ (part("models-design-list"));
    button.disabled = true;
    if (await toPrintList(shown.design, null, (words) => void (part("models-status").textContent = words))) await listChanged();
    button.disabled = false;
  });
  part("model-sheet-add").addEventListener("click", async () => {
    const model = opened;
    if (model === null) return;
    const button = /** @type {HTMLButtonElement} */ (part("model-sheet-add"));
    const here = () => opened === model && /** @type {HTMLDialogElement} */ (part("model-sheet")).open;
    button.disabled = true;
    if (await toPrintList(model.title, model, (words) => void (part(here() ? "model-sheet-status" : "models-status").textContent = here() ? words : `${model.title}: ${words}`))) await listChanged();
    else if (opened === model) button.disabled = false;
  });
}
