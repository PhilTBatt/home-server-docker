// @ts-check
import { createHalfTyped, halfTypedWords } from "./half-typed.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { loadViewer, look3dWords, sayFit } from "./modellib-card.js";

export const sayWaitMs = 100_000;
export const quickTapMs = 500;
export const newPlaceholder = "A spacer 12 mm tall for an M3 screw";
export const changePlaceholder = "Make it 20 mm tall";
export const guessWords = "just guess";
export const guessRestWords = "guess the rest";
export const screwNames = ["M2", "M2.5", "M3", "M4", "M5"];
export const askGoneWords = "That question had run out. Say what you need again.";
export const unknownWords = "The hub doesn't know that one by heart. Claude can design it, which uses some of your Claude usage.";
export const unknownChangeWords = "The hub can't make that change by itself. Claude can, which uses some of your Claude usage.";
export const unknownOffWords = "That isn't a part the hub knows, and Claude designing new ones is switched off. These are the ones it knows.";
export const unknownChangeOffWords = "The hub can't make that change by itself, and asking Claude is switched off. Try the sliders, or say a size.";
export const askFirstWords = "That question comes first. Answer it, or say never mind, then ask for the change again.";
export const groupNames = { gadget: "Gadgets", room: "Room", robot: "Robots" };
export const designPollMs = 2000;
export const designAgainMs = 5000;
export const closeWords = "Close this design";
export const sureCloseWords = "Tap again to close it. It isn't saved.";
export const saveFirstWords = "This design isn't saved yet. Save it or close it, then ask for the other one again.";
export const notOpenedWords = "Nothing's been opened: close this and tap it again.";
export const slideWaitMs = 400;
export const mostFits = 12;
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
 * @typedef {{ title: string, request: string, params: DesignParam[], rev: number, ready: boolean, rendering: boolean, error: string | null, saved: string | null, unsaved?: boolean, triangles: number, bytes: number, file: string, remix: DesignRemix | null, chips: string[], share: boolean, shareWhy: string | null, part?: string | null, check?: string[], print?: string | null }} Design
 * @typedef {{ title: string, says: string, label: string, unit: string, min: number, max: number, screw?: boolean }} DesignAsks
 * @typedef {{ id: string, title: string, names?: string[], group: "gadget" | "room" | "robot", about: string, print: string }} ReadyPart
 * @typedef {{ did: "made" | "changed" | "asks" | "dropped" | "failed", says: string } | { did: "unknown", claude: boolean, open: boolean }} Said
 * @typedef {{ guest: boolean, running: boolean | null, jarvis: boolean, today: number, most: number, work: { id: string, kind: "new" | "change", state: "waiting" | "working", request: string } | null, failed: { why: string, says: string } | null, design: Design | null, claude?: boolean, asks?: DesignAsks | null, fits?: unknown }} DesignState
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
 * @returns {value is string}
 */
function isPartId(value) {
  return typeof value === "string" && /^[a-z][a-z0-9_-]{0,39}$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is DesignAsks}
 */
export function isDesignAsks(value) {
  if (!isObject(value) || !isWords(value.title, 60) || !isWords(value.says, 400) || !isWords(value.label, 40) || !["mm", "deg", ""].includes(/** @type {string} */ (value.unit)) || !(value.screw === undefined || typeof value.screw === "boolean")) return false;
  return typeof value.min === "number" && typeof value.max === "number" && Number.isFinite(value.min) && Number.isFinite(value.max) && value.min < value.max;
}

/**
 * @param {unknown} value
 * @returns {ReadyPart[] | null}
 */
export function readReady(value) {
  if (!isObject(value) || !Array.isArray(value.parts) || value.parts.length > 100) return null;
  /** @type {ReadyPart[]} */
  const parts = [];
  for (const one of value.parts) {
    if (!isObject(one) || !isPartId(one.id) || !isWords(one.title, 60) || typeof one.group !== "string" || !Object.hasOwn(groupNames, one.group) || !isWords(one.about, 240) || !isWords(one.print, 240) || !(one.names === undefined || (Array.isArray(one.names) && one.names.length <= 20 && one.names.every((name) => isWords(name, 60)))) || parts.some((other) => other.id === one.id)) return null;
    parts.push(/** @type {ReadyPart} */ (/** @type {unknown} */ (one)));
  }
  return parts;
}

/**
 * @param {unknown} value
 * @returns {value is Said}
 */
export function isSaid(value) {
  if (!isObject(value)) return false;
  if (value.did === "unknown") return typeof value.claude === "boolean";
  return ["made", "changed", "asks", "dropped", "failed"].includes(/** @type {string} */ (value.did)) && isWords(value.says, 1200);
}

/**
 * @param {string} words
 * @param {ReadyPart[]} parts
 * @param {string | null} open
 * @param {boolean} [claude]
 * @returns {boolean}
 */
export function startsNew(words, parts, open, claude = false) {
  const text = words.toLowerCase().replace(/[\s\p{Pd}]+/gu, " ").trim();
  if (/^(?:please )?(?:(?:can|could) you )?(?:(?:make|build|design|print|give|get|do)(?: me| us)? |i(?: need| want|'d like| would like) )?(?:a|an|another|some|new)\b(?! (?:bit|little|touch|lot|few|couple|tad)\b)/.test(text)) return true;
  return parts.some((one) => [one.title, ...(one.names ?? [])].some((name) => {
    const found = new RegExp(` ${name.toLowerCase().replace(/\p{Pd}/gu, " ").replace(/[^a-z0-9 ]/g, ".").replaceAll(" ", " ?")}(?:s|es)?(?![a-z0-9])`).exec(` ${text}`);
    if (found === null) return false;
    if ((open !== null && one.id !== open) || !/ (?:the|this|that|my|its?)$/.test(` ${text}`.slice(0, found.index))) return true;
    const rest = ` ${text}`.slice(found.index + found[0].length).replace(/^[\s.,!?]*(?:please|now|instead|again)?[\s.,!?]*$/, "");
    return !claude && (open === null ? !/ (?:bigger|smaller|larger|taller|shorter|wider|narrower|thicker|thinner|longer|deeper|shallower|higher|lower)\b/.test(rest) : rest === "");
  }));
}

/**
 * @param {DesignAsks} asks
 * @returns {string}
 */
export function rangeLine(asks) {
  return `Between ${asks.min} and ${asks.max}${unitWords(asks.unit)}`;
}

/**
 * @param {DesignAsks} asks
 * @returns {string}
 */
export function hintLine(asks) {
  return asks.screw === true ? `Or type the hole's size in millimetres, between ${asks.min} and ${asks.max}. A 3 here is a 3 mm hole, not an M3 screw.` : rangeLine(asks);
}

/**
 * @param {string} unit
 * @returns {string}
 */
function unitWords(unit) {
  return unit === "mm" ? " mm" : unit === "deg" ? " degrees" : "";
}

/**
 * @param {string} title
 * @returns {string}
 */
export function replaceWords(title) {
  return `${title} isn't saved. Tap again and it's replaced.`;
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
  if (!(value.part === undefined || value.part === null || isPartId(value.part)) || !(value.print === undefined || value.print === null || isWords(value.print, 240))) return false;
  if (value.check !== undefined && (!Array.isArray(value.check) || value.check.length > 4 || !value.check.every((one) => isWords(one, 240)))) return false;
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
  if (value.claude !== undefined && typeof value.claude !== "boolean") return false;
  if (value.guest) return value.design === null && value.work === null && (value.asks === undefined || value.asks === null);
  if (!(value.asks === undefined || value.asks === null || isDesignAsks(value.asks))) return false;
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
 * @param {readonly DesignParam[]} params
 * @returns {{ id: string, name: string, values: Record<string, number> }[]}
 */
export function readFits(value, params) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, mostFits).flatMap((one) => {
    if (!isObject(one) || typeof one.id !== "string" || !isWords(one.name, 40) || !isObject(one.values)) return [];
    const values = Object.entries(one.values);
    const fits = values.length > 0 && values.every(([name, mm]) => params.some((param) => param.name === name && typeof mm === "number" && mm >= param.min && mm <= param.max));
    return fits ? [{ id: one.id, name: /** @type {string} */ (one.name), values: /** @type {Record<string, number>} */ (one.values) }] : [];
  });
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
/** @type {ReadyPart[] | null} */
let ready = null;
let readyAsked = false;
let saying = false;
/** @type {{ claude: boolean, anew: boolean } | null} */
let unknown = null;
let asIs = -1;
let agreed = -1;
let armed = "";
let armedAt = 0;
let asked = "";
let looks = 0;
let reads = 0;
let newest = 0;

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
 * @param {string[]} check
 * @returns {boolean}
 */
export function saysSize(check) {
  return check.some((line) => /^\d+(?:\.\d+)?(?: by \d+(?:\.\d+)?){2} mm\b/.test(line));
}

function saySize() {
  sayFit(part("design-size"), drawing === null || saysSize(held?.design?.check ?? []) ? null : drawing.about());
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
      else saySize();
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
    saySize();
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
    asIs = -1;
    agreed = -1;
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
  if (Object.keys(values).length === 0) return false;
  const status = part("design-status");
  part("design-progress").textContent = makingWords;
  part("design-says").textContent = "";
  const sent = await send("/api/design/params", { method: "POST", headers: json, body: JSON.stringify({ values }) });
  if (!sent.ok || !isObject(sent.reply) || !isDesign(sent.reply.design)) {
    status.textContent = `Couldn't change that size: ${sent.ok ? "the reply couldn't be read" : sent.words}.`;
    sizesFor = "";
    if (!(await refreshDesign()) && held !== null) show(held);
    return false;
  }
  status.textContent = "";
  newest = ++reads;
  if (held !== null) show({ ...held, design: sent.reply.design });
  return true;
}

/**
 * @param {{ name: string, values: Record<string, number> }} one
 */
async function useSize(one) {
  if (saying || sizing || (held !== null && held.work !== null)) return;
  sizing = true;
  if (sliding !== null) clearTimeout(sliding);
  slid = { ...slid, ...one.values };
  asIs = -1;
  agreed = -1;
  const sized = await sendSizes();
  sizing = false;
  if (sized) part("design-says").textContent = `Sized for your ${one.name}.`;
}

/**
 * @param {DesignState} state
 */
function showFits(state) {
  const fits = state.design === null ? [] : readFits(state.fits, state.design.params);
  part("design-fits").hidden = fits.length === 0;
  const key = JSON.stringify(fits);
  if (key === fitsFor) return;
  fitsFor = key;
  part("design-fits-list").replaceChildren(
    ...fits.map((one) => {
      const button = /** @type {HTMLButtonElement} */ (document.createElement("button"));
      button.type = "button";
      button.textContent = one.name;
      button.addEventListener("click", () => void useSize(one));
      return button;
    }),
  );
}

let sizesFor = "";
let fitsFor = "";
let sizing = false;

/**
 * @param {DesignState} state
 * @returns {boolean}
 */
function claudeOn(state) {
  return state.claude ?? on;
}

/**
 * @param {boolean} busy
 */
function showBusy(busy) {
  for (const id of ["design-ask", "design-answer", "design-guess", "design-guess-rest", "design-claude", "design-start"]) /** @type {HTMLButtonElement} */ (part(id)).disabled = busy;
  for (const id of ["design-parts", "design-screws", "design-fits-list"]) for (const button of part(id).querySelectorAll("button")) button.disabled = busy;
  for (const input of part("design-sizes").querySelectorAll("input")) input.disabled = saying;
}

/**
 * @param {Design | null} design
 */
function showNow(design) {
  part("modellib-now").hidden = design === null;
  part("modellib-now").textContent = design === null ? "" : `Open now: ${design.title}`;
}

/**
 * @param {DesignAsks | null} asks
 */
function showAsks(asks) {
  part("design-asks").hidden = asks === null;
  const key = asks === null ? "" : JSON.stringify([asks.title, asks.says, asks.label, asks.unit, asks.min, asks.max, asks.screw === true]);
  if (key === asked) return;
  asked = key;
  const number = /** @type {HTMLInputElement} */ (part("design-number"));
  number.value = "";
  part("design-asks-title").textContent = asks?.title ?? "";
  part("design-asks-says").textContent = asks?.says ?? "";
  part("design-range").textContent = asks === null ? "" : hintLine(asks);
  part("design-screws").hidden = asks?.screw !== true;
  if (asks === null) return;
  number.min = String(asks.min);
  number.max = String(asks.max);
  number.step = asks.unit === "" ? "1" : "any";
  number.placeholder = unitWords(asks.unit).trim();
}

function focusAsks() {
  part(held?.asks?.screw === true ? "design-screws" : "design-number").focus();
}

/**
 * @param {DesignState} state
 */
function showUnknown(state) {
  part("design-unknown").hidden = unknown === null || state.guest || state.work !== null;
  part("design-claude").hidden = unknown?.claude !== true;
  part("design-unknown-says").textContent = unknown === null ? "" : state.design === null || unknown.anew ? (unknown.claude ? unknownWords : unknownOffWords) : unknown.claude ? unknownChangeWords : unknownChangeOffWords;
}

/**
 * @param {string} key
 * @returns {boolean}
 */
function mayReplace(key) {
  const design = held?.design;
  if (!notSaved(design) || design.rev === asIs || design.rev === agreed) return true;
  const now = `${design.rev} ${key}`;
  if (armed === now && Date.now() - armedAt >= quickTapMs) {
    armed = "";
    agreed = design.rev;
    return true;
  }
  if (armed !== now) armedAt = Date.now();
  armed = now;
  part("design-says").textContent = replaceWords(design.title);
  return false;
}

/**
 * @param {string} path
 * @param {Record<string, unknown>} body
 */
async function make(path, body) {
  saying = true;
  unknown = null;
  part("design-says").textContent = "";
  part("design-status").textContent = "";
  if (held !== null) show(held);
  if (sliding !== null) {
    clearTimeout(sliding);
    await sendSizes();
  }
  const sent = await send(path, { method: "POST", headers: json, body: JSON.stringify(body), signal: within(sayWaitMs) });
  saying = false;
  return sent;
}

/**
 * @param {string} words
 * @param {"asked" | "answered"} how
 * @returns {Promise<boolean>}
 */
async function say(words, how) {
  const before = held?.design ?? null;
  const anew = before === null || startsNew(words, ready ?? [], before.part ?? null, true);
  const sent = await make("/api/design/say", { request: words });
  const said = sent.ok && isSaid(sent.reply) ? sent.reply : null;
  if (said?.did === "unknown" && how === "asked") unknown = { claude: said.claude, anew };
  part("design-says").textContent = said === null ? `Couldn't make it: ${sent.ok ? "the reply couldn't be read" : sent.words}.` : said.did === "unknown" ? (how === "answered" ? askGoneWords : "") : said.did === "asks" ? "" : said.says;
  await refreshDesign();
  if (unknown !== null && !anew && held?.asks != null) {
    unknown = null;
    show(held);
    part("design-says").textContent = askFirstWords;
  }
  if (said !== null && said.did !== "unknown" && held?.asks == null) agreed = -1;
  if (said?.did === "asks" && said.says !== held?.asks?.says) part("design-says").textContent = said.says;
  if (said?.did === "made" && held?.design != null && held.design.rev !== before?.rev) part("design-ready").removeAttribute("open");
  if (said?.did === "unknown" && how === "asked" && !said.claude && anew) part("design-ready").setAttribute("open", "");
  if (held?.asks != null && (said?.did === "asks" || how === "answered")) focusAsks();
  else if (how === "answered") part("design-says").focus();
  return said !== null && (said.did === "made" || said.did === "changed" || said.did === "asks" || said.did === "dropped");
}

/**
 * @param {ReadyPart} one
 */
async function openReady(one) {
  if (saying || held === null || held.work !== null || !mayReplace(`ready ${one.id}`)) return;
  const sent = await make("/api/design/ready", { id: one.id });
  const made = sent.ok && isObject(sent.reply) && isDesign(sent.reply.design) ? sent.reply.design : null;
  agreed = -1;
  from = null;
  part("design-says").textContent = made !== null ? "" : `Couldn't open ${one.title}: ${sent.ok ? "the reply couldn't be read" : sent.words}.`;
  if (made !== null) {
    asIs = made.rev;
    part("design-ready").removeAttribute("open");
  }
  await refreshDesign();
}

/**
 * @param {SubmitEvent} event
 */
async function answerNumber(event) {
  event.preventDefault();
  const asks = held?.asks;
  if (saying || asks == null) return;
  const value = /** @type {HTMLInputElement} */ (part("design-number")).value.trim();
  const number = Number(value);
  if (value === "" || !Number.isFinite(number) || number < asks.min || number > asks.max) {
    part("design-says").textContent = `${rangeLine(asks)}, please.`;
    part("design-number").focus();
    return;
  }
  await answer(`${number}${unitWords(asks.unit)}`);
}

/**
 * @param {string} words
 */
async function answer(words) {
  if (saying || held?.asks == null) return;
  if (!mayReplace(`answer ${words}`)) return;
  const question = asked;
  saying = true;
  showBusy(true);
  await refreshDesign();
  saying = false;
  if (asked === question) return void (await say(words, "answered"));
  if (held !== null) show(held);
  if (held?.guest !== true) part("design-says").textContent = askGoneWords;
}

async function loadReady() {
  if (ready !== null || readyAsked) return;
  readyAsked = true;
  const sent = await send("/api/design/ready");
  readyAsked = false;
  const parts = sent.ok ? readReady(sent.reply) : null;
  if (parts === null) return;
  ready = parts;
  part("design-parts").replaceChildren(
    .../** @type {ReadyPart["group"][]} */ (Object.keys(groupNames)).flatMap((group) => {
      const mine = parts.filter((one) => one.group === group);
      if (mine.length === 0) return [];
      const name = document.createElement("h3");
      name.textContent = groupNames[group];
      const row = document.createElement("div");
      row.append(
        ...mine.map((one) => {
          const button = /** @type {HTMLButtonElement} */ (document.createElement("button"));
          button.type = "button";
          button.textContent = one.title;
          button.addEventListener("click", () => void openReady(one));
          return button;
        }),
      );
      return [name, row];
    }),
  );
  if (held === null) return;
  if (held.design === null) part("design-ready").setAttribute("open", "");
  show(held);
}

/**
 * @param {boolean} shut
 */
export async function lookDesign(shut) {
  looks += 1;
  const mine = looks;
  if (shut) return showNow(null);
  if (/** @type {HTMLDialogElement} */ (part("design-sheet")).open) return;
  const sent = await send("/api/design");
  if (mine !== looks || /** @type {HTMLDialogElement} */ (part("design-sheet")).open) return;
  if (sent.ok && isDesignState(sent.reply)) showNow(sent.reply.design);
  else if (sent.status !== 0) showNow(null);
}

/**
 * @param {DesignState} state
 */
function show(state) {
  held = state;
  looks += 1;
  const design = state.design;
  part("design-guest").hidden = !state.guest;
  part("design-form").hidden = state.guest;
  part("design-about").hidden = state.guest;
  part("design-progress").textContent = saying ? makingWords : progressWords(state);
  const busy = state.work !== null || saying;
  showBusy(busy);
  showNow(design);
  if (state.guest) part("design-says").textContent = "";
  part("design-label").textContent = design === null ? (from === null ? "What do you need?" : "What do you need, and which sizes matter?") : "What should change?";
  /** @type {HTMLTextAreaElement} */ (part("design-text")).placeholder = design === null ? newPlaceholder : changePlaceholder;
  part("design-ask").textContent = design !== null ? "Change it" : from === null ? "Make it" : "Ask Claude";
  showAsks(state.guest ? null : (state.asks ?? null));
  showUnknown(state);
  part("design-ready").hidden = state.guest || ready === null || ready.length === 0;
  const fromLine = part("design-from");
  fromLine.hidden = from === null || design !== null;
  fromLine.textContent = from === null ? "" : `To go with ${from.title}${from.author === null ? "" : ` by ${from.author}`}. ${remixHonestWords}`;
  part("design-starters").hidden = state.guest || design !== null || /** @type {HTMLSelectElement} */ (part("design-starter")).options.length === 0;
  part("design-made").hidden = design === null;
  showFits(state);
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
  const check = part("design-check");
  check.hidden = (design.check ?? []).length === 0;
  check.replaceChildren(
    ...(design.check ?? []).map((words) => {
      const line = document.createElement("li");
      line.textContent = words;
      return line;
    }),
  );
  part("design-print").hidden = (design.print ?? null) === null;
  part("design-print").textContent = design.print ?? "";
  const key = `${design.title}|${design.params.map((one) => `${one.name}:${one.min}:${one.max}:${one.step}:${one.value}`).join(",")}`;
  if (key !== sizesFor && sliding === null) {
    sizesFor = key;
    part("design-sizes").replaceChildren(...design.params.map(slider));
  }
  part("design-close").textContent = sureClose === design.rev ? sureCloseWords : closeWords;
  /** @type {HTMLButtonElement} */ (part("design-save")).disabled = !design.ready || design.rendering || busy || design.unsaved === false;
  part("design-save").textContent = design.saved === null ? "Save to my models" : "Save the change to my models";
  const download = /** @type {HTMLAnchorElement} */ (part("design-download"));
  download.hidden = !design.ready;
  if (design.ready) {
    download.setAttribute("href", "/api/design/stl");
    download.setAttribute("download", design.file);
  } else download.removeAttribute("href");
  part("design-facts").textContent = [design.ready ? `${design.triangles} triangles, ${design.bytes >= 1024 * 1024 ? `${(design.bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(design.bytes / 1024))} KB`}` : null, design.saved === null ? null : "In your models", claudeOn(state) ? `${state.today} of ${state.most} designs asked of Claude today` : null].filter((one) => one !== null).join(" · ");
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
  const mine = ++reads;
  const sent = await send("/api/design");
  if (mine < newest) return true;
  if (!sent.ok || !isDesignState(sent.reply)) {
    sayLoad(status, `Couldn't read the designer: ${sent.ok ? "the reply couldn't be read" : sent.words}.`);
    if (held === null) lookAgain();
    else {
      show(held);
      pollOn();
    }
    return false;
  }
  newest = mine;
  clearLoad(status);
  const before = held;
  show(sent.reply);
  if (!sent.reply.guest) void loadReady();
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
    status.textContent = held.design === null ? "Say what you need, in a few words." : "Say what to change, in a few words.";
    return;
  }
  if (saying || held.work !== null) return;
  if (from !== null && held.design === null) return void askClaude();
  if ((held.asks != null || startsNew(words, ready ?? [], held.design?.part ?? null)) && !mayReplace(`say ${words}`)) return;
  const sending = typed.sending();
  if (await say(words, "asked")) sentOff(sending);
}

/**
 * @param {ReturnType<typeof typed.sending>} sending
 */
function sentOff(sending) {
  typed.saved(sending);
  if (!typed.still(sending) || typed.changed()) return;
  /** @type {HTMLTextAreaElement} */ (part("design-text")).value = "";
  typed.saved(typed.sending());
}

async function askClaude() {
  const status = part("design-status");
  const words = /** @type {HTMLTextAreaElement} */ (part("design-text")).value.replace(/\s+/g, " ").trim();
  if (saying || held === null || held.work !== null) return;
  if ([...words].length < 3) {
    part("design-says").textContent = "Say what you need, in a few words.";
    return;
  }
  const anew = held.design === null || startsNew(words, ready ?? [], held.design.part ?? null, true);
  if (anew && !mayReplace(`say ${words}`)) return;
  saying = true;
  showBusy(true);
  const sending = typed.sending();
  const sent = await send(anew ? "/api/design/ask" : "/api/design/change", { method: "POST", headers: json, body: JSON.stringify(held.design !== null || from === null ? { request: words } : { request: words, from: from.id }) });
  saying = false;
  if (!sent.ok) {
    status.textContent = `Couldn't ask: ${sent.words}.`;
    showBusy(false);
    return;
  }
  agreed = -1;
  unknown = null;
  status.textContent = "";
  part("design-says").textContent = "";
  sentOff(sending);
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
  unknown = null;
  armed = "";
  part("design-says").textContent = "";
  await refreshDesign();
  part("design-ready").toggleAttribute("open", held?.design == null);
}

/**
 * @param {{ request?: string, from?: FromModel | null, reopen?: FromModel | null, button?: HTMLElement | null }} [how]
 */
export async function openDesign(how = {}) {
  if (sheets === null || (how.from != null && !on)) return;
  const status = part("design-status");
  from = how.from ?? null;
  sureClose = -1;
  agreed = -1;
  armed = "";
  unknown = null;
  part("design-says").textContent = "";
  const first = held === null;
  part("design-ready").toggleAttribute("open", held?.design == null);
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
  if (first && held?.design != null) part("design-ready").removeAttribute("open");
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
 * @param {boolean} claude
 * @param {Sheets} opener
 * @param {{ saved?: () => unknown, printListChanged?: () => unknown }} [more]
 */
export function showDesignSheet(claude, opener, more = {}) {
  on = claude;
  sheets = opener;
  links = more;
  if (wired) return;
  wired = true;
  part("modellib-design").addEventListener("click", () => void openDesign({ button: part("modellib-design") }));
  part("modellib-now").addEventListener("click", () => void openDesign({ button: part("modellib-now") }));
  part("design-asks").addEventListener("submit", (event) => void answerNumber(/** @type {SubmitEvent} */ (event)));
  part("design-guess").addEventListener("click", () => void answer(guessWords));
  part("design-guess-rest").addEventListener("click", () => void answer(guessRestWords));
  part("design-screws").replaceChildren(
    ...screwNames.map((name) => {
      const button = /** @type {HTMLButtonElement} */ (document.createElement("button"));
      button.type = "button";
      button.textContent = name;
      button.addEventListener("click", () => void answer(name));
      return button;
    }),
  );
  part("design-claude").addEventListener("click", () => void askClaude());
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
