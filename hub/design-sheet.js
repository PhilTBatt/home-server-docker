// @ts-check
import { createHalfTyped, halfTypedWords } from "./half-typed.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { loadViewer, look3dWords, sayFit } from "./modellib-card.js";

export const designPollMs = 2000;
export const designAgainMs = 5000;
export const closeWords = "Close this design";
export const sureCloseWords = "Tap again to close it. It isn't saved.";
export const saveFirstWords = "This design isn't saved yet. Save it or close it, then ask for the other one again.";
export const notOpenedWords = "Nothing's been opened: close this and tap it again.";
export const slideWaitMs = 400;
export const casesFolder = "/circuits/boards/cases";
export const notRunningWords = "The designer isn't running, so no model can be made until it's started on the server.";
export const noJarvisWords = "Jarvis isn't running, so nobody can ask Claude yet. Start him and this carries on; it gives up after a minute and a half.";
export const waitingWords = "Waiting for Jarvis to pick it up…";
export const writingWords = "Claude is writing it…";
export const makingWords = "The hub is making the model…";
export const no3dDesignWords = "This phone can't draw 3D. The file is still made: save it or download it.";
export const remixHonestWords = "Claude can't see or change that model's file. Say what you need and the sizes that matter, and it designs a new part to go with it or replace it.";
export const ndWords = "No-derivatives licence: for your own use only, don't share it";

/**
 * @typedef {{ name: string, label: string, value: number, min: number, max: number, step: number, unit: string }} DesignParam
 * @typedef {{ id: string, title: string, author: string | null, licence: string, source: string | null }} DesignRemix
 * @typedef {{ title: string, request: string, params: DesignParam[], rev: number, ready: boolean, rendering: boolean, error: string | null, saved: string | null, unsaved?: boolean, triangles: number, bytes: number, file: string, remix: DesignRemix | null, chips: string[], share: boolean, shareWhy: string | null }} Design
 * @typedef {{ guest: boolean, running: boolean | null, jarvis: boolean, today: number, most: number, work: { id: string, kind: "new" | "change", state: "waiting" | "working", request: string } | null, failed: { why: string, says: string } | null, design: Design | null }} DesignState
 * @typedef {{ open(sheet: HTMLDialogElement, from?: HTMLElement | null): void }} Sheets
 * @typedef {{ id: string, title: string, author: string | null, licence: string, origin?: string, remixOf?: string | null }} FromModel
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
 */
function isWords(value, most) {
  return typeof value === "string" && value.trim() !== "" && [...value].length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is DesignParam}
 */
export function isDesignParam(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "label,max,min,name,step,unit,value") return false;
  if (typeof value.name !== "string" || !/^[a-z][a-z0-9_]{0,31}$/.test(value.name) || !isWords(value.label, 40) || !["mm", "deg", ""].includes(/** @type {string} */ (value.unit))) return false;
  const numbers = [value.value, value.min, value.max, value.step];
  if (!numbers.every((one) => typeof one === "number" && Number.isFinite(one))) return false;
  const [now, min, max, step] = /** @type {number[]} */ (numbers);
  return min < max && now >= min && now <= max && step > 0;
}

/**
 * @param {unknown} value
 * @returns {value is Design}
 */
export function isDesign(value) {
  if (!isObject(value) || !isWords(value.title, 60) || !isWords(value.request, 400) || !Array.isArray(value.params) || value.params.length > 12 || !value.params.every(isDesignParam)) return false;
  if (value.unsaved !== undefined && typeof value.unsaved !== "boolean") return false;
  if (typeof value.rev !== "number" || typeof value.ready !== "boolean" || typeof value.rendering !== "boolean" || typeof value.share !== "boolean" || typeof value.triangles !== "number" || typeof value.bytes !== "number") return false;
  if (!(value.error === null || (typeof value.error === "string" && value.error.length <= 2400)) || !(value.saved === null || (typeof value.saved === "string" && /^[0-9a-f]{8}$/.test(value.saved)))) return false;
  if (typeof value.file !== "string" || !/^[a-z0-9-]{1,40}\.stl$/.test(value.file) || !(value.shareWhy === null || isWords(value.shareWhy, 240))) return false;
  if (!Array.isArray(value.chips) || value.chips.length > 6 || !value.chips.every((one) => isWords(one, 120))) return false;
  const remix = value.remix;
  if (remix === null) return true;
  if (!isObject(remix) || typeof remix.id !== "string" || !/^[0-9a-f]{8}$/.test(remix.id) || !isWords(remix.title, 80) || !isWords(remix.licence, 40) || !(remix.author === null || isWords(remix.author, 40))) return false;
  return remix.source === null || (typeof remix.source === "string" && remix.source.length <= 400 && remix.source.startsWith("https://") && !/[\s<>"'\\]/.test(remix.source));
}

/**
 * @param {unknown} value
 * @returns {value is DesignState}
 */
export function isDesignState(value) {
  if (!isObject(value) || typeof value.guest !== "boolean" || typeof value.jarvis !== "boolean" || typeof value.today !== "number" || typeof value.most !== "number") return false;
  if (!(value.running === null || typeof value.running === "boolean")) return false;
  if (value.guest) return value.design === null && value.work === null;
  const work = value.work;
  if (!(work === null || (isObject(work) && typeof work.id === "string" && (work.kind === "new" || work.kind === "change") && (work.state === "waiting" || work.state === "working") && isWords(work.request, 400)))) return false;
  const failed = value.failed;
  if (!(failed === null || (isObject(failed) && typeof failed.why === "string" && isWords(failed.says, 400)))) return false;
  return value.design === null || isDesign(value.design);
}

/**
 * @param {DesignState} state
 * @returns {string}
 */
export function progressWords(state) {
  if (state.guest) return "";
  if (state.work !== null) return state.work.state === "working" ? writingWords : state.jarvis ? waitingWords : noJarvisWords;
  if (state.design?.rendering === true) return makingWords;
  if (state.failed !== null) return `${state.failed.says.replace(/\.$/, "")}.`;
  if (state.running === false) return notRunningWords;
  return "";
}

/**
 * @param {DesignParam} param
 * @param {number} [value]
 * @returns {string}
 */
export function sizeLine(param, value = param.value) {
  const shown = String(Math.round(value * 1000) / 1000);
  return `${param.label}: ${shown}${param.unit === "mm" ? " mm" : param.unit === "deg" ? "°" : ""}`;
}

/**
 * @param {string} licence
 * @returns {string[]}
 */
export function remixChips(licence) {
  if (licence === "Your own" || licence === "CC0") return [];
  if (licence === "SDFL" || licence === "All rights reserved") return ["Its licence allows no remixes: for your own use only, don't share it"];
  if (["GPL", "LGPL", "BSD", "MIT"].includes(licence)) return ["Open-source licence: keep its notice with this and anything made from it"];
  if (!licence.startsWith("CC BY")) return ["Licence not stated: keep it to yourself until you've checked its page"];
  const parts = licence.slice(3).split("-");
  return [...(parts.includes("ND") ? [ndWords] : []), ...(parts.includes("SA") ? ["Share-alike: this remix carries the same licence"] : []), ...(parts.includes("NC") ? ["Non-commercial: personal printing only, nothing sold"] : []), ...(parts.includes("ND") ? [] : ["Credit the original's author, title, link and licence wherever this goes"])];
}

/**
 * @param {DesignRemix | FromModel} remix
 * @returns {string}
 */
export function creditLine(remix) {
  return `A remix of ${remix.title}${remix.author === null ? "" : ` by ${remix.author}`} (${remix.licence}).`;
}

/**
 * @param {unknown} value
 * @returns {{ file: string, title: string }[]}
 */
export function readCases(value) {
  if (!Array.isArray(value) || value.length > 20) return [];
  /** @type {{ file: string, title: string }[]} */
  const cases = [];
  for (const one of value) {
    if (!isObject(one) || typeof one.file !== "string" || !/^[a-z0-9-]{1,40}\.scad$/.test(one.file) || !isWords(one.title, 60) || cases.some((other) => other.file === one.file)) return [];
    cases.push({ file: one.file, title: /** @type {string} */ (one.title) });
  }
  return cases;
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
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return (isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`).replace(/\.$/, "");
}

/** @type {Sheets | null} */
let sheets = null;
/** @type {{ saved?: () => unknown, printListChanged?: () => unknown }} */
let links = {};
/** @type {DesignState | null} */
let held = null;
/** @type {FromModel | null} */
let from = null;
/** @type {{ viewer: { setStl(bytes: ArrayBuffer): boolean }, about(): { size: string, fit: string | null }, close(): void } | null} */
let drawing = null;
let drawn = -1;
let no3d = false;
let sureClose = -1;
const typed = createHalfTyped(() => [/** @type {HTMLTextAreaElement} */ (part("design-text"))]);
/** @type {ReturnType<typeof setTimeout> | null} */
let polling = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let sliding = null;
/** @type {Record<string, number>} */
let slid = {};
let casesAsked = false;
let on = false;

const json = { "Content-Type": "application/json" };

/**
 * @param {string} path
 * @param {RequestInit} [ask]
 * @returns {Promise<{ ok: boolean, status: number, reply: unknown, words: string }>}
 */
async function send(path, ask) {
  try {
    const response = await fetch(path, ask);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, reply, words: response.ok ? "" : errorText(reply, response.status) };
  } catch {
    return { ok: false, status: 0, reply: null, words: "the API couldn't be reached" };
  }
}

function stopDrawing() {
  drawing?.close();
  drawing = null;
  sayFit(part("design-size"), null);
  drawn = -1;
  /** @type {HTMLCanvasElement} */ (part("design-canvas")).hidden = true;
}

/**
 * @param {Design} design
 */
async function draw(design) {
  const canvas = /** @type {HTMLCanvasElement} */ (part("design-canvas"));
  const note = part("design-note");
  if (!design.ready) {
    stopDrawing();
    note.textContent = "";
    return;
  }
  if (no3d) {
    note.textContent = no3dDesignWords;
    return;
  }
  if (drawn === design.rev) return;
  const rev = design.rev;
  drawn = rev;
  const get = () => fetch(`/api/design/stl?rev=${rev}`);
  try {
    if (drawing !== null) {
      const response = await get();
      if (held?.design?.rev !== rev) return;
      if (!response.ok || !drawing.viewer.setStl(await response.arrayBuffer())) note.textContent = "The new model couldn't be drawn.";
      else sayFit(part("design-size"), drawing.about());
      return;
    }
    canvas.hidden = false;
    note.textContent = "Getting it ready…";
    const lib = await loadViewer();
    const got = await lib.openModel(canvas, { id: "00000000", type: "stl", plate: null }, { said: (/** @type {string} */ words) => {
      if (drawing !== null) note.textContent = words === "" ? look3dWords : words;
    } }, get);
    if (held?.design?.rev !== rev || !(/** @type {HTMLDialogElement} */ (part("design-sheet")).open)) {
      if (!("failed" in got)) got.close();
      if (held?.design?.rev !== rev) drawn = -1;
      return;
    }
    if ("failed" in got) {
      canvas.hidden = true;
      no3d = got.failed === "no 3d";
      note.textContent = no3d ? no3dDesignWords : got.says;
      return;
    }
    drawing = got;
    note.textContent = look3dWords;
    sayFit(part("design-size"), got.about());
  } catch {
    if (held?.design?.rev !== rev) return;
    stopDrawing();
    note.textContent = "The 3D view couldn't be loaded.";
  }
}

/**
 * @param {DesignParam} param
 * @returns {HTMLElement}
 */
function slider(param) {
  const row = document.createElement("label");
  row.className = "design-size";
  const words = document.createElement("span");
  words.textContent = sizeLine(param);
  const input = /** @type {HTMLInputElement} */ (document.createElement("input"));
  input.type = "range";
  input.min = String(param.min);
  input.max = String(param.max);
  input.step = String(param.step);
  input.value = String(param.value);
  input.dataset.size = param.name;
  input.addEventListener("input", () => {
    words.textContent = sizeLine(param, Number(input.value));
  });
  input.addEventListener("change", () => {
    slid[param.name] = Number(input.value);
    if (sliding !== null) clearTimeout(sliding);
    sliding = setTimeout(() => void sendSizes(), slideWaitMs);
  });
  row.append(words, input);
  return row;
}

async function sendSizes() {
  sliding = null;
  const values = slid;
  slid = {};
  if (Object.keys(values).length === 0) return;
  const status = part("design-status");
  part("design-progress").textContent = makingWords;
  const sent = await send("/api/design/params", { method: "POST", headers: json, body: JSON.stringify({ values }) });
  if (!sent.ok || !isObject(sent.reply) || !isDesign(sent.reply.design)) {
    status.textContent = `Couldn't change that size: ${sent.ok ? "the reply couldn't be read" : sent.words}.`;
    sizesFor = "";
    if (!(await refreshDesign()) && held !== null) show(held);
    return;
  }
  status.textContent = "";
  if (held !== null) show({ ...held, design: sent.reply.design });
}

let sizesFor = "";

/**
 * @param {DesignState} state
 */
function show(state) {
  held = state;
  const design = state.design;
  part("design-guest").hidden = !state.guest;
  part("design-form").hidden = state.guest;
  part("design-progress").textContent = progressWords(state);
  const busy = state.work !== null;
  /** @type {HTMLButtonElement} */ (part("design-ask")).disabled = busy;
  part("design-label").textContent = design === null ? (from === null ? "What should Claude design?" : "What do you need, and which sizes matter?") : "What should change?";
  part("design-ask").textContent = design === null ? "Ask Claude" : "Ask Claude to change it";
  const fromLine = part("design-from");
  fromLine.hidden = from === null || design !== null;
  fromLine.textContent = from === null ? "" : `To go with ${from.title}${from.author === null ? "" : ` by ${from.author}`}. ${remixHonestWords}`;
  part("design-starters").hidden = state.guest || design !== null || /** @type {HTMLSelectElement} */ (part("design-starter")).options.length === 0;
  part("design-made").hidden = design === null;
  if (design === null) {
    stopDrawing();
    sizesFor = "";
    return;
  }
  part("design-name").textContent = design.title;
  const chips = part("design-chips");
  chips.hidden = design.chips.length === 0;
  chips.replaceChildren(
    ...design.chips.map((words) => {
      const chip = document.createElement("li");
      chip.textContent = words;
      return chip;
    }),
  );
  const credit = part("design-credit");
  credit.hidden = design.remix === null;
  credit.textContent = design.remix === null ? "" : `${creditLine(design.remix)}${design.shareWhy === null ? "" : ` The hub won't share it: ${design.shareWhy}.`}`;
  const error = part("design-error");
  error.hidden = design.error === null;
  error.textContent = design.error ?? "";
  const key = `${design.title}|${design.params.map((one) => `${one.name}:${one.min}:${one.max}:${one.step}:${one.value}`).join(",")}`;
  if (key !== sizesFor && sliding === null) {
    sizesFor = key;
    part("design-sizes").replaceChildren(...design.params.map(slider));
  }
  part("design-close").textContent = sureClose === design.rev ? sureCloseWords : closeWords;
  /** @type {HTMLButtonElement} */ (part("design-save")).disabled = !design.ready || design.rendering || busy;
  part("design-save").textContent = design.saved === null ? "Save to my models" : "Save the change to my models";
  const download = /** @type {HTMLAnchorElement} */ (part("design-download"));
  download.hidden = !design.ready;
  if (design.ready) {
    download.setAttribute("href", "/api/design/stl");
    download.setAttribute("download", design.file);
  } else download.removeAttribute("href");
  part("design-facts").textContent = [design.ready ? `${design.triangles} triangles, ${design.bytes >= 1024 * 1024 ? `${(design.bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(design.bytes / 1024))} KB`}` : null, design.saved === null ? null : "In your models", `${state.today} of ${state.most} designs asked of Claude today`].filter((one) => one !== null).join(" · ");
  void draw(design);
}

function pollOn() {
  if (polling !== null) clearTimeout(polling);
  polling = null;
  if (held === null || !(/** @type {HTMLDialogElement} */ (part("design-sheet")).open)) return;
  if (held.work === null && held.design?.rendering !== true) return;
  polling = setTimeout(() => void refreshDesign(), designPollMs);
}

function lookAgain() {
  if (polling !== null) clearTimeout(polling);
  polling = /** @type {HTMLDialogElement} */ (part("design-sheet")).open ? setTimeout(() => void refreshDesign(), designAgainMs) : null;
}

/**
 * @returns {Promise<boolean>}
 */
export async function refreshDesign() {
  const status = part("design-status");
  const sent = await send("/api/design");
  if (!sent.ok || !isDesignState(sent.reply)) {
    sayLoad(status, `Couldn't read the designer: ${sent.ok ? "the reply couldn't be read" : sent.words}.`);
    if (held === null) lookAgain();
    else pollOn();
    return false;
  }
  clearLoad(status);
  const before = held;
  show(sent.reply);
  if (before?.work != null && sent.reply.work === null && sent.reply.design?.saved != null && sent.reply.design.saved !== before.design?.saved) void links.saved?.();
  pollOn();
  return true;
}

async function loadCases() {
  if (casesAsked) return;
  casesAsked = true;
  try {
    const response = await fetch(`${casesFolder}/index.json`);
    if (!response.ok) return;
    const cases = readCases(await response.json().catch(() => null));
    const pick = /** @type {HTMLSelectElement} */ (part("design-starter"));
    pick.replaceChildren(
      ...cases.map((one) => {
        const option = /** @type {HTMLOptionElement} */ (document.createElement("option"));
        option.value = one.file;
        option.textContent = one.title;
        return option;
      }),
    );
    if (held !== null) show(held);
  } catch {
    casesAsked = false;
  }
}

async function startFromCase() {
  const pick = /** @type {HTMLSelectElement} */ (part("design-starter"));
  const status = part("design-status");
  const file = pick.value;
  const title = [...pick.options].find((one) => one.value === file)?.textContent ?? "";
  if (!/^[a-z0-9-]{1,40}\.scad$/.test(file) || title === "") return;
  status.textContent = "Getting that case…";
  try {
    const response = await fetch(`${casesFolder}/${file}`);
    const scad = response.ok ? await response.text() : "";
    if (scad === "" || scad.length > 32 * 1024) {
      status.textContent = "That starting design couldn't be read.";
      return;
    }
    const sent = await send("/api/design/starter", { method: "POST", headers: json, body: JSON.stringify({ title, scad }) });
    status.textContent = sent.ok ? "" : `Couldn't start from it: ${sent.words}.`;
    await refreshDesign();
  } catch {
    status.textContent = "That starting design couldn't be read.";
  }
}

/**
 * @param {SubmitEvent} event
 */
async function ask(event) {
  event.preventDefault();
  if (held === null) return void refreshDesign();
  const status = part("design-status");
  const box = /** @type {HTMLTextAreaElement} */ (part("design-text"));
  const words = box.value.replace(/\s+/g, " ").trim();
  if ([...words].length < 3) {
    status.textContent = held.design === null ? "Say what to design, in a few words." : "Say what to change, in a few words.";
    return;
  }
  const changing = held.design !== null;
  /** @type {HTMLButtonElement} */ (part("design-ask")).disabled = true;
  const sending = typed.sending();
  const sent = await send(changing ? "/api/design/change" : "/api/design/ask", { method: "POST", headers: json, body: JSON.stringify(changing || from === null ? { request: words } : { request: words, from: from.id }) });
  if (!sent.ok) {
    status.textContent = `Couldn't ask: ${sent.words}.`;
    /** @type {HTMLButtonElement} */ (part("design-ask")).disabled = false;
    return;
  }
  status.textContent = "";
  typed.saved(sending);
  if (typed.still(sending) && !typed.changed()) {
    box.value = "";
    typed.saved(typed.sending());
  }
  await refreshDesign();
}

async function save() {
  const status = part("design-status");
  /** @type {HTMLButtonElement} */ (part("design-save")).disabled = true;
  const sent = await send("/api/design/save", { method: "POST", headers: json, body: "{}" });
  status.textContent = sent.ok ? "Saved to your models, with its design so you can open and change it later." : `Couldn't save it: ${sent.words}.`;
  await refreshDesign();
  if (sent.ok) await links.saved?.();
}

/**
 * @param {Design | null | undefined} design
 * @returns {design is Design}
 */
function notSaved(design) {
  return design != null && (design.unsaved ?? design.saved === null);
}

async function closeDesign() {
  const design = held?.design;
  if (notSaved(design) && sureClose !== design.rev) {
    sureClose = design.rev;
    part("design-close").textContent = sureCloseWords;
    return;
  }
  sureClose = -1;
  const sent = await send("/api/design", { method: "DELETE" });
  part("design-status").textContent = sent.ok ? "" : `Couldn't close it: ${sent.words}.`;
  from = null;
  await refreshDesign();
}

/**
 * @param {{ request?: string, from?: FromModel | null, reopen?: FromModel | null, button?: HTMLElement | null }} [how]
 */
export async function openDesign(how = {}) {
  if (!on) return;
  const status = part("design-status");
  from = how.from ?? null;
  sureClose = -1;
  /** @type {HTMLTextAreaElement} */ (part("design-text")).value = how.request ?? "";
  status.textContent = typed.opened(how.from?.id ?? how.reopen?.id ?? how.request ?? "") ? halfTypedWords : "";
  sheets?.open(/** @type {HTMLDialogElement} */ (part("design-sheet")), how.button ?? null);
  if (how.reopen != null || from !== null) {
    const read = await refreshDesign();
    if (!read || notSaved(held?.design)) {
      from = null;
      status.textContent = read ? saveFirstWords : `${status.textContent} ${notOpenedWords}`;
      void loadCases();
      return;
    }
  }
  if (how.reopen != null) {
    const sent = await send("/api/design/open", { method: "POST", headers: json, body: JSON.stringify({ model: how.reopen.id }) });
    if (!sent.ok) status.textContent = `Couldn't open its design: ${sent.words}.`;
  } else if (from !== null && held?.design != null) {
    const closed = await send("/api/design", { method: "DELETE" });
    if (!closed.ok) {
      from = null;
      status.textContent = `Couldn't close the design that's open: ${closed.words}. ${notOpenedWords}`;
      void loadCases();
      return;
    }
  }
  await refreshDesign();
  void loadCases();
}

/**
 * @returns {boolean}
 */
export function designOn() {
  return on;
}

let wired = false;

/**
 * @param {boolean} shown
 * @param {Sheets} opener
 * @param {{ saved?: () => unknown, printListChanged?: () => unknown }} [more]
 */
export function showDesignSheet(shown, opener, more = {}) {
  on = shown;
  sheets = opener;
  links = more;
  part("modellib-design").hidden = !shown;
  if (wired || !shown) return;
  wired = true;
  part("modellib-design").addEventListener("click", () => void openDesign({ button: part("modellib-design") }));
  part("design-form").addEventListener("submit", (event) => void ask(/** @type {SubmitEvent} */ (event)));
  part("design-save").addEventListener("click", () => void save());
  part("design-close").addEventListener("click", () => void closeDesign());
  part("design-start").addEventListener("click", () => void startFromCase());
  part("design-sheet").addEventListener("close", () => {
    if (/** @type {HTMLDialogElement} */ (part("design-sheet")).open) return;
    typed.shut();
    if (polling !== null) clearTimeout(polling);
    polling = null;
    stopDrawing();
  });
}
