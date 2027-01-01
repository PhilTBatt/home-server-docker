// @ts-check
import { wirePad } from "./bench-pad.js";
import { saveWaitMs } from "./half-typed.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { addToProject } from "./making-card.js";
import { createSeeAll } from "./see-all.js";
import { printerWords } from "./share-file.js";

export const libraryEmptyWords = "No models yet. Add a 3MF or STL file here, or share one to Home Hub from another app.";
export const libraryFileMost = 100 * 1024 * 1024;
export const no3dWords = "This phone can't draw 3D, so here's the model's picture instead.";
export const no3dNoPictureWords = "This phone can't draw 3D, and this model has no picture yet.";
export const look3dWords = "Drag to turn it, pinch to zoom, double tap for the whole bed and back. Tap two points to measure between them. Each square is 1 cm.";
export const viewerHook = "hubModelViewer";
export const sheetSwapMs = 120;

/**
 * @returns {Promise<any>}
 */
export function loadViewer() {
  const given = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[viewerHook];
  return typeof given === "function" ? given() : import("./dist/model-viewer.js");
}

/**
 * @typedef {{ id: string, title: string, author: string | null, licence: string, source: string | null, ref: string | null, origin: string, added: string, remixOf?: string | null, type: "3mf" | "stl", sliced: boolean, plates: number[], bytes: number, picture: "plate" | "made" | null, colour?: string | null }} LibraryModel
 * @typedef {{ guest: boolean, models: LibraryModel[], room: { bytes: number, mostBytes: number, models: number, mostModels: number, full: boolean } | null }} LibraryReply
 * @typedef {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }} Sheets
 * @typedef {{ ref: string, title: string, source: string }} FoundChoice
 * @typedef {{ found?: () => FoundChoice[], cameFrom?: () => string | null, printListChanged?: () => unknown, modelsChanged?: () => unknown, pieces?: (model: LibraryModel) => unknown, renders?: (model: LibraryModel) => unknown, design?: { on(): boolean, look(shut: boolean): unknown, chips(licence: string): string[], open(how: { from?: LibraryModel, reopen?: LibraryModel, button: HTMLElement | null }): unknown } }} Links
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
 * @returns {value is LibraryModel}
 */
export function isLibraryModel(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id) || !isWords(value.title, 80) || !isWords(value.licence, 40)) return false;
  if (!(value.author === null || isWords(value.author, 40)) || !(value.ref === null || (typeof value.ref === "string" && /^[a-z0-9-]{1,40}$/.test(value.ref)))) return false;
  if (!(value.source === null || (typeof value.source === "string" && value.source.length <= 400 && value.source.startsWith("https://") && !/[\s<>"'\\]/.test(value.source)))) return false;
  if ((value.type !== "3mf" && value.type !== "stl") || typeof value.sliced !== "boolean" || typeof value.bytes !== "number" || !(value.bytes > 0)) return false;
  if (!Array.isArray(value.plates) || value.plates.length > 36 || !value.plates.every((one) => Number.isInteger(one) && one >= 1 && one <= 999)) return false;
  if (!(value.colour === undefined || value.colour === null || (typeof value.colour === "string" && /^#[0-9a-f]{6}$/.test(value.colour)))) return false;
  return value.picture === null || value.picture === "plate" || value.picture === "made";
}

/**
 * @param {unknown} reply
 * @returns {reply is LibraryReply}
 */
export function isLibraryReply(reply) {
  if (!isObject(reply) || typeof reply.guest !== "boolean" || !Array.isArray(reply.models) || reply.models.length > 500) return false;
  if (reply.guest) return reply.models.length === 0;
  return reply.models.every(isLibraryModel) && new Set(reply.models.map((one) => one.id)).size === reply.models.length;
}

/**
 * @param {number} bytes
 * @returns {string}
 */
export function sizeWords(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * @param {LibraryModel} model
 * @returns {string}
 */
export function creditWords(model) {
  return model.author === null ? (model.origin === "own" || model.origin === "designed" ? "Your own" : "Author not given") : `By ${model.author}`;
}

/**
 * @param {LibraryModel} model
 * @returns {string}
 */
export function licenceWords(model) {
  return model.licence === creditWords(model) ? "" : model.licence;
}

/**
 * @param {LibraryModel} model
 * @returns {string}
 */
export function fileWords(model) {
  return [model.type === "stl" ? "STL" : model.sliced ? "Sliced 3MF" : "3MF", sizeWords(model.bytes), model.plates.length > 1 ? `${model.plates.length} plates` : null].filter((one) => one !== null).join(" · ");
}

/**
 * @param {{ name: string, size: number }} file
 * @returns {string | null}
 */
export function fileProblem(file) {
  if (!/\.(3mf|stl)$/i.test(file.name)) return "Home Hub keeps 3MF and STL models, and that file is neither.";
  if (file.size > libraryFileMost) return "That file is over 100 MB, which is more than the hub takes for one model.";
  return file.size === 0 ? "That file is empty." : null;
}

/**
 * @param {LibraryModel[]} models
 * @param {string} link
 * @returns {LibraryModel | null}
 */
export function libraryMatch(models, link) {
  return models.find((one) => one.id === link) ?? models.find((one) => one.ref === link) ?? null;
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
  return (isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`).replace(/\.$/, "");
}

/** @type {Sheets | null} */
let sheets = null;
/** @type {Links} */
let links = {};
/** @type {LibraryModel[]} */
let held = [];
/** @type {LibraryModel | null} */
let opened = null;
/** @type {{ viewer: any, header: { plates: number[], plate: number } | null, about: () => { size: string, fit: string | null }, close: () => void } | null} */
let drawing = null;
let drawn = 0;
let plateNow = /** @type {number | null} */ (null);
let known = "";

/**
 * @param {string} link
 * @returns {LibraryModel | null}
 */
export function libraryModelFor(link) {
  return libraryMatch(held, link);
}

/**
 * @param {HTMLElement} line
 * @param {{ size: string, fit: string | null } | null} about
 */
export function sayFit(line, about) {
  line.hidden = about === null || about.size === "";
  line.classList.toggle("is-too-big", about !== null && about.fit !== null);
  line.textContent = about === null ? "" : about.fit === null ? about.size : `${about.size} ${about.fit}`;
}

function stopDrawing() {
  drawn += 1;
  drawing?.close();
  drawing = null;
  sayFit(part("modellib-sheet-size"), null);
  const canvas = /** @type {HTMLCanvasElement} */ (part("modellib-canvas"));
  canvas.hidden = true;
  part("modellib-plate").hidden = true;
}

/**
 * @param {LibraryModel} model
 */
function showCredit(model) {
  const licence = licenceWords(model);
  part("modellib-sheet-by").textContent = creditWords(model);
  part("modellib-sheet-licence").textContent = licence;
  part("modellib-sheet-licence").hidden = licence === "";
  part("modellib-sheet-terms").hidden = licence === "" && model.source === null;
}

/**
 * @param {LibraryModel} model
 */
function showPicture(model) {
  const picture = /** @type {HTMLImageElement} */ (part("modellib-sheet-picture"));
  picture.hidden = model.picture === null;
  if (model.picture !== null) picture.src = `/api/model-library/${model.id}/picture`;
  else picture.removeAttribute("src");
}

/**
 * @param {LibraryModel} model
 * @param {HTMLElement | null} from
 */
export function openLibraryModel(model, from) {
  stopDrawing();
  opened = model;
  plateNow = null;
  part("modellib-turn").hidden = true;
  part("modellib-sheet-title").textContent = model.title;
  showCredit(model);
  part("modellib-sheet-file").textContent = fileWords(model);
  part("modellib-sheet-note").textContent = "";
  part("modellib-sheet-status").textContent = "";
  const source = /** @type {HTMLAnchorElement} */ (part("modellib-sheet-source"));
  source.hidden = model.source === null;
  if (model.source !== null) source.href = model.source;
  else source.removeAttribute("href");
  showPicture(model);
  const designing = links.design?.on() === true;
  part("modellib-remix").hidden = !designing;
  part("modellib-reopen").hidden = links.design === undefined || model.origin !== "designed";
  const rules = part("modellib-sheet-rules");
  const chips = typeof model.remixOf === "string" ? (links.design?.chips(model.licence) ?? []) : [];
  rules.hidden = chips.length === 0;
  rules.replaceChildren(
    ...chips.map((words) => {
      const chip = document.createElement("li");
      chip.textContent = words;
      return chip;
    }),
  );
  /** @type {HTMLButtonElement} */ (part("modellib-3d")).disabled = false;
  const which = /** @type {HTMLSelectElement} */ (part("modellib-which"));
  const choices = links.found?.() ?? [];
  const came = links.cameFrom?.() ?? null;
  which.replaceChildren(
    .../** @type {[string, string][]} */ ([["", "My own"], ...(model.ref !== null && !choices.some((one) => one.ref === model.ref) ? [[model.ref, `${model.title} (as it is now)`]] : []), ...choices.map((one) => [one.ref, `${one.title} (${one.source})`])]).map(([value, words]) => {
      const option = /** @type {HTMLOptionElement} */ (document.createElement("option"));
      option.value = value;
      option.textContent = words;
      return option;
    }),
  );
  which.value = model.ref ?? (model.origin !== "found" && came !== null && choices.some((one) => one.ref === came) ? came : "");
  sheets?.open(/** @type {HTMLDialogElement} */ (part("modellib-sheet")), from);
  void links.pieces?.(model);
  void links.renders?.(model);
}

async function see3d() {
  const model = opened;
  if (model === null || drawing !== null) return;
  const button = /** @type {HTMLButtonElement} */ (part("modellib-3d"));
  const note = part("modellib-sheet-note");
  const turn = drawn;
  const canvas = /** @type {HTMLCanvasElement} */ (part("modellib-canvas"));
  button.disabled = true;
  note.textContent = "Getting it ready…";
  canvas.hidden = false;
  try {
    const lib = await loadViewer();
    const got = await lib.openModel(canvas, { id: model.id, type: model.type, plate: plateNow, colour: model.colour ?? null }, { said: (/** @type {string} */ words) => {
      if (drawing !== null && turn === drawn) note.textContent = words === "" ? look3dWords : words;
    } });
    if (turn !== drawn) {
      if (!("failed" in got)) got.close();
      return;
    }
    if ("failed" in got) {
      canvas.hidden = true;
      note.textContent = got.failed === "no 3d" ? (model.picture === null ? no3dNoPictureWords : no3dWords) : got.says;
      button.disabled = got.failed === "no 3d";
      return;
    }
    drawing = got;
    note.textContent = look3dWords;
    sayFit(part("modellib-sheet-size"), got.about());
    /** @type {HTMLImageElement} */ (part("modellib-sheet-picture")).hidden = true;
    part("modellib-plate").hidden = (got.header?.plates.length ?? 0) < 2;
    if (got.header !== null) plateNow = got.header.plate;
    if (model.picture === null && (await lib.sendThumb(got.viewer, model.id))) void loadModelLibrary();
  } catch {
    if (turn !== drawn) return;
    canvas.hidden = true;
    note.textContent = "The 3D view couldn't be loaded.";
    button.disabled = false;
  }
}

async function nextPlate() {
  const plates = drawing?.header?.plates ?? [];
  if (opened === null || plates.length < 2) return;
  plateNow = plates[(plates.indexOf(plateNow ?? plates[0]) + 1) % plates.length];
  stopDrawing();
  await see3d();
}

/**
 * @param {string} path
 * @param {RequestInit} ask
 * @returns {Promise<{ ok: boolean, reply: unknown, words: string }>}
 */
async function send(path, ask) {
  try {
    const response = await fetch(path, typeof ask.body === "string" || ask.method === "DELETE" ? { ...ask, signal: within(saveWaitMs) } : ask);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return { ok: response.ok, reply, words: response.ok ? "" : errorText(reply, response.status) };
  } catch {
    return { ok: false, reply: null, words: "the API couldn't be reached" };
  }
}

const json = { "Content-Type": "application/json" };

/**
 * @param {LibraryModel} model
 * @returns {boolean}
 */
function onShow(model) {
  return opened?.id === model.id;
}

/**
 * @param {LibraryModel} model
 * @param {string} words
 */
function tell(model, words) {
  if (onShow(model)) part("modellib-sheet-status").textContent = words;
  else part("modellib-status").textContent = `${model.title}: ${words}`;
}

async function saveWhich() {
  const was = opened;
  if (was === null) return;
  const ref = /** @type {HTMLSelectElement} */ (part("modellib-which")).value;
  const sent = await send(`/api/model-library/${was.id}/details`, { method: "PUT", headers: json, body: JSON.stringify({ ref: ref === "" ? null : ref }) });
  if (!sent.ok || !isObject(sent.reply) || !isLibraryModel(sent.reply.model)) {
    tell(was, `Couldn't save that: ${sent.ok ? "the reply couldn't be read" : sent.words}.`);
    return;
  }
  const model = sent.reply.model;
  if (onShow(was)) {
    opened = model;
    part("modellib-sheet-title").textContent = model.title;
    showCredit(model);
  }
  tell(model, ref === "" ? "Saved as your own." : "Saved, with its author and licence.");
  await loadModelLibrary();
}

async function toWall() {
  const model = opened;
  if (model === null) return;
  const shown = await send("/api/bench/show", { method: "POST", headers: json, body: JSON.stringify({ what: "model", id: model.id }) });
  if (!shown.ok) return tell(model, `Couldn't put it on the wall: ${shown.words}.`);
  const up = isObject(shown.reply) && shown.reply.wall === "opened";
  if (!onShow(model)) return tell(model, up ? "It's on the wall." : "The wall didn't open it.");
  part("modellib-turn").hidden = !up;
  part("modellib-sheet-status").textContent = up ? "On the wall. Drag in the box to turn it, or say turn it round, zoom in or next plate." : isObject(shown.reply) && typeof shown.reply.say === "string" ? shown.reply.say : "The wall didn't open it.";
}

async function toPrintList() {
  const model = opened;
  if (model === null) return;
  const added = await send("/api/print-list", { method: "POST", headers: json, body: JSON.stringify({ text: model.title }) });
  const item = isObject(added.reply) && isObject(added.reply.item) && typeof added.reply.item.id === "string" ? added.reply.item.id : null;
  if (!added.ok || item === null) {
    tell(model, `Couldn't add it: ${added.ok ? "the reply couldn't be read" : added.words}.`);
    return;
  }
  const linked = await send(`/api/print-list/${item}/model`, { method: "PUT", headers: json, body: JSON.stringify({ id: model.id, title: model.title }) });
  tell(model, linked.ok ? "On the print list, linked to this model." : "On the print list, but the model couldn't be linked to it.");
  await links.printListChanged?.();
}

let sure = false;

async function remove() {
  const model = opened;
  if (model === null) return;
  const button = part("modellib-delete");
  if (!sure) {
    sure = true;
    button.textContent = "Tap again to delete it for good";
    return;
  }
  sure = false;
  button.textContent = "Delete this model";
  const gone = await send(`/api/model-library/${model.id}`, { method: "DELETE" });
  if (!gone.ok) return tell(model, `Couldn't delete it: ${gone.words}.`);
  if (onShow(model)) /** @type {HTMLDialogElement} */ (part("modellib-sheet")).close();
  part("modellib-status").textContent = "Deleted.";
  await loadModelLibrary();
}

export const modelsFirst = 6;
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;
/** @type {LibraryReply | null} */
let lastLibrary = null;

/**
 * @param {LibraryReply} reply
 */
function showLibrary(reply) {
  held = reply.models;
  lastLibrary = reply;
  seeAll ??= createSeeAll(part("modellib-all"), { most: modelsFirst, all: (total) => `See all ${total}`, redraw: () => (lastLibrary === null ? undefined : showLibrary(lastLibrary)) });
  if (reply.guest) void links.design?.look(true);
  part("modellib-guest").hidden = !reply.guest;
  part("modellib-add").hidden = reply.guest;
  part("modellib-empty").hidden = reply.guest || reply.models.length > 0;
  part("modellib-count").textContent = reply.guest || reply.models.length === 0 ? "" : `${reply.models.length} ${reply.models.length === 1 ? "model" : "models"}${reply.room === null ? "" : `, ${sizeWords(reply.room.bytes)}`}`;
  part("modellib-full").hidden = reply.room?.full !== true;
  part("modellib-rows").replaceChildren(
    ...seeAll.shown(reply.models).map((model) => {
      const row = made("li", "models-row");
      const open = /** @type {HTMLButtonElement} */ (made("button", "models-open"));
      open.type = "button";
      if (model.picture === null) open.append(made("span", "models-picture models-no-picture", model.type === "stl" ? "STL" : "3MF"));
      else {
        const picture = /** @type {HTMLImageElement} */ (made("img", "models-picture"));
        picture.alt = "";
        picture.loading = "lazy";
        picture.width = 72;
        picture.height = 72;
        picture.src = `/api/model-library/${model.id}/picture`;
        open.append(picture);
      }
      const words = made("span", "models-words");
      const line = made("span", "models-line");
      const credit = made("span", "ws-credit");
      credit.append(made("span", "models-by", creditWords(model)));
      if (licenceWords(model) !== "") credit.append(made("span", "models-licence", licenceWords(model)));
      if (model.sliced) line.append(made("span", "models-source", "Sliced"));
      if (model.origin === "designed") line.append(made("span", "models-source", typeof model.remixOf === "string" ? "Remix" : "Designed"));
      words.append(made("span", "models-title", model.title), credit, ...(line.children.length === 0 ? [] : [line]), made("span", "models-facts", fileWords(model)));
      open.append(words);
      open.addEventListener("click", () => openLibraryModel(model, open));
      row.append(open);
      return row;
    }),
  );
  const now = reply.models.map((one) => `${one.id}:${one.ref ?? ""}:${one.picture ?? ""}`).join(",");
  if (now !== known) {
    known = now;
    links.modelsChanged?.();
  }
}

export async function loadModelLibrary() {
  const status = part("modellib-status");
  try {
    const response = await fetch("/api/model-library");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 423) {
        showLibrary({ guest: true, models: [], room: null });
        for (const id of ["modellib-sheet", "design-sheet", "pieces-sheet"]) /** @type {HTMLDialogElement} */ (part(id)).close();
      }
      sayLoad(status, `Couldn't load your models: ${errorText(reply, response.status)}.`);
      return false;
    }
    if (!isLibraryReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showLibrary(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

async function upload() {
  const input = /** @type {HTMLInputElement} */ (part("modellib-file"));
  const status = part("modellib-status");
  const file = input.files?.[0];
  if (file === undefined) return;
  const problem = fileProblem(file);
  if (problem !== null) {
    status.textContent = problem;
    input.value = "";
    return;
  }
  input.disabled = true;
  status.textContent = `Sending ${sizeWords(file.size)} to the hub…`;
  const sent = await send("/api/model-library/upload", { method: "POST", headers: { "Content-Type": "application/octet-stream", "File-Name": encodeURIComponent(file.name) }, body: file });
  input.disabled = false;
  input.value = "";
  if (!sent.ok || !isObject(sent.reply) || !isLibraryModel(sent.reply.model)) {
    status.textContent = `Couldn't keep it: ${sent.ok ? "the reply couldn't be read" : sent.words}.`;
    return;
  }
  status.textContent = sent.reply.model.sliced ? `Kept. ${printerWords(sent.reply)}` : "Kept. Say which model it is, so its author and licence stay with it.";
  await loadModelLibrary();
  if (part("modellib-card").closest("[hidden]") === null && document.querySelector("dialog[open]") === null) openLibraryModel(sent.reply.model, input);
}

let wired = false;

/**
 * @param {Sheets} opener
 * @param {Links} [more]
 */
export function showModelLibraryCard(opener, more = {}) {
  part("modellib-card").hidden = false;
  sheets = opener;
  links = more;
  if (wired) return;
  wired = true;
  part("modellib-file").addEventListener("change", () => void upload());
  part("modellib-3d").addEventListener("click", () => void see3d());
  part("modellib-plate").addEventListener("click", () => void nextPlate());
  part("modellib-save").addEventListener("click", () => void saveWhich());
  part("modellib-wall").addEventListener("click", () => void toWall());
  const pad = wirePad(part("modellib-pad"), (words) => {
    if (words !== "") part("modellib-sheet-status").textContent = words;
  });
  part("modellib-straighten").addEventListener("click", () => void pad.straighten());
  part("modellib-list").addEventListener("click", () => void toPrintList());
  part("modellib-project").addEventListener("click", () => {
    if (opened !== null) void addToProject({ kind: "model", id: opened.id, name: opened.title }, part("modellib-project"));
  });
  part("modellib-delete").addEventListener("click", () => void remove());
  for (const [id, how] of /** @type {const} */ ([["modellib-remix", "from"], ["modellib-reopen", "reopen"]])) {
    part(id).addEventListener("click", () => {
      const model = opened;
      if (model === null) return;
      /** @type {HTMLDialogElement} */ (part("modellib-sheet")).close();
      setTimeout(() => void links.design?.open({ [how]: model, button: null }), sheetSwapMs);
    });
  }
  part("modellib-sheet").addEventListener("close", () => {
    if (/** @type {HTMLDialogElement} */ (part("modellib-sheet")).open) return;
    stopDrawing();
    opened = null;
    sure = false;
    part("modellib-delete").textContent = "Delete this model";
  });
}
