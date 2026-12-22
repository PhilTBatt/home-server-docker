// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 * @typedef {{ now: number | null, target: number | null }} Heat
 * @typedef {{ type: string | null, colour: string | null, bambu: boolean, remain: number | "unknown" }} Spool
 * @typedef {Spool & { slot: number, empty: boolean, active: boolean }} Tray
 * @typedef {{ kind: "hms" | "print", code: string, text: string, known: boolean, level: string, link: string | null }} Fault
 * @typedef {{ state: "works" | "refused" | "unknown", why: string | null }} Standing
 * @typedef {{ kind: string, line: string, settings: string[] }} NotLive
 * @typedef {{ state: string, word: string, tone: "ok" | "quiet" | "amber" | "red", stage: string | null, percent: number | null, layer: number | null, layers: number | null, minutesLeft: number | null, doneAt: string | null, doneClock: string | null, nozzle: Heat, bed: Heat, heating: boolean, name: string | null, file: string | null, external: (Spool & { active: boolean }) | null, ams: { id: number, trays: Tray[] }[], light: "on" | "off" | null, speed: string | null, firmware: string | null, errors: Fault[], lastReportAt: string | null }} Printer
 * @typedef {{ at: string, guest?: true, live: boolean, why: NotLive | null, trust: "none" | "new" | "kept" | "changed" | "unreadable", named: boolean | null, printer: Printer | null, can: Record<"watch" | "light" | "control" | "speed" | "start", Standing>, plate: string | null }} PrinterReply
 * @typedef {{ label: string, colour: string | null, words: string, active: boolean }} FilamentRow
 * @typedef {{ text: string, code: string, link: string | null, bad: boolean }} FaultRow
 * @typedef {{ label: string, words: string, state: Standing["state"] }} CanRow
 * @typedef {{ guest: boolean, live: string, not: string, trust: boolean, shown: boolean, tone: string, word: string, percent: string, stage: string, done: string, file: string, layers: string, bar: number | null, temps: string[], filament: FilamentRow[], errors: FaultRow[], can: CanRow[], firmware: string }} PrinterCardView
 */

export const printerEveryMs = 5_000;
export const faultsMost = 20;
export const wikiStart = "https://wiki.bambulab.com/";
export const canLabels = /** @type {const} */ ({ light: "The light", control: "Pause, resume and stop", speed: "Speed", start: "Starting a print" });
export const checkingWords = "checking…";
export const notTriedWords = "not tried yet";
export const trustAsk = { title: "Trust the printer again?", words: "Only do this if you've just reset or updated the printer yourself. The hub forgets the certificate it kept and trusts the one the printer shows next.", button: "Trust it again" };

const states = ["idle", "preparing", "printing", "paused", "finished", "failed", "unknown"];
const tones = ["ok", "quiet", "amber", "red"];
const hiddenCharacters = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;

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
 * @returns {boolean}
 */
function wordsOrNone(value, most) {
  return value === null || (typeof value === "string" && value.length <= most && !hiddenCharacters.test(value));
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function numberOrNone(value, least, most) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= least && value <= most);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isHeat(value) {
  return isObject(value) && numberOrNone(value.now, 0, 600) && numberOrNone(value.target, 0, 600);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSpool(value) {
  if (!isObject(value) || !wordsOrNone(value.type, 24) || typeof value.bambu !== "boolean") return false;
  if (!(value.colour === null || (typeof value.colour === "string" && /^#[0-9A-F]{6}$/.test(value.colour)))) return false;
  return value.remain === "unknown" || (typeof value.remain === "number" && Number.isInteger(value.remain) && value.remain >= 0 && value.remain <= 100);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFault(value) {
  if (!isObject(value) || (value.kind !== "hms" && value.kind !== "print") || typeof value.known !== "boolean" || typeof value.level !== "string") return false;
  if (typeof value.code !== "string" || !/^[0-9A-F]{4}(-[0-9A-F]{4}){1,3}$/.test(value.code)) return false;
  if (typeof value.text !== "string" || value.text === "" || value.text.length > 200 || hiddenCharacters.test(value.text)) return false;
  return value.link === null || (typeof value.link === "string" && value.link.startsWith(wikiStart) && /^[\w:/.-]+$/.test(value.link) && value.link.length <= 200);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isStanding(value) {
  return isObject(value) && (value.state === "works" || value.state === "refused" || value.state === "unknown") && wordsOrNone(value.why, 200);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPrinter(value) {
  if (!isObject(value) || typeof value.state !== "string" || !states.includes(value.state) || typeof value.tone !== "string" || !tones.includes(value.tone)) return false;
  if (typeof value.word !== "string" || value.word === "" || value.word.length > 20 || !wordsOrNone(value.stage, 60) || !wordsOrNone(value.name, 80) || !wordsOrNone(value.file, 80) || !wordsOrNone(value.firmware, 11)) return false;
  if (!numberOrNone(value.percent, 0, 100) || !numberOrNone(value.layer, 0, 100_000) || !numberOrNone(value.layers, 0, 100_000) || !numberOrNone(value.minutesLeft, 0, 100_000)) return false;
  if (!(value.doneClock === null || (typeof value.doneClock === "string" && /^\d{2}:\d{2}$/.test(value.doneClock)))) return false;
  if (!(value.doneAt === null || (typeof value.doneAt === "string" && Number.isFinite(Date.parse(value.doneAt))))) return false;
  if (!isHeat(value.nozzle) || !isHeat(value.bed) || typeof value.heating !== "boolean") return false;
  if (!(value.external === null || (isSpool(value.external) && typeof (/** @type {Record<string, unknown>} */ (value.external)).active === "boolean"))) return false;
  if (!Array.isArray(value.ams) || value.ams.length > 4) return false;
  for (const unit of value.ams) {
    if (!isObject(unit) || typeof unit.id !== "number" || !Array.isArray(unit.trays) || unit.trays.length > 4) return false;
    if (!unit.trays.every((tray) => isSpool(tray) && typeof tray.slot === "number" && Number.isInteger(tray.slot) && tray.slot >= 0 && tray.slot <= 3 && typeof tray.empty === "boolean" && typeof tray.active === "boolean")) return false;
  }
  if (!(value.light === null || value.light === "on" || value.light === "off") || !(value.speed === null || ["silent", "standard", "sport", "ludicrous"].includes(/** @type {string} */ (value.speed)))) return false;
  return Array.isArray(value.errors) && value.errors.length <= faultsMost && value.errors.every(isFault);
}

/**
 * @param {unknown} reply
 * @returns {reply is PrinterReply}
 */
export function isPrinterReply(reply) {
  if (!isObject(reply) || typeof reply.live !== "boolean" || (reply.guest !== undefined && reply.guest !== true)) return false;
  if (typeof reply.trust !== "string" || !["none", "new", "kept", "changed", "unreadable"].includes(reply.trust)) return false;
  const why = reply.why;
  if (!(why === null || (isObject(why) && typeof why.kind === "string" && typeof why.line === "string" && why.line !== "" && why.line.length <= 240 && !hiddenCharacters.test(why.line) && Array.isArray(why.settings) && why.settings.every((name) => typeof name === "string" && /^PRINTER_[A-Z_]{1,20}$/.test(name))))) return false;
  if (!isObject(reply.can) || !["watch", "light", "control", "speed", "start"].every((key) => isStanding(/** @type {Record<string, unknown>} */ (reply.can)[key]))) return false;
  if (!(reply.plate === null || (typeof reply.plate === "string" && /^[0-9a-f]{8,64}$/.test(reply.plate)))) return false;
  return reply.printer === null || isPrinter(reply.printer);
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function leftWords(minutes) {
  if (minutes < 1) return "under a minute left";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min left` : rest === 0 ? `${hours} h left` : `${hours} h ${rest} min left`;
}

/**
 * @param {Spool} spool
 * @returns {string}
 */
function spoolWords(spool) {
  return [spool.type ?? "Unknown filament", spool.remain === "unknown" ? null : `${spool.remain}% left`].filter((one) => one !== null).join(" · ");
}

/**
 * @param {Printer} printer
 * @returns {FilamentRow[]}
 */
export function filamentRows(printer) {
  /** @type {FilamentRow[]} */
  const rows = [];
  if (printer.external !== null) rows.push({ label: "External spool", colour: printer.external.colour, words: spoolWords(printer.external), active: printer.external.active });
  for (const unit of printer.ams) {
    for (const tray of unit.trays) rows.push({ label: `AMS lite slot ${unit.id * 4 + tray.slot + 1}`, colour: tray.empty ? null : tray.colour, words: tray.empty ? "Empty" : spoolWords(tray), active: tray.active });
  }
  return rows;
}

/**
 * @param {Heat} heat
 * @param {string} what
 * @returns {string | null}
 */
function heatWords(heat, what) {
  if (heat.now === null) return null;
  return heat.target !== null && heat.target > 0 ? `${what} ${Math.round(heat.now)}° of ${Math.round(heat.target)}°` : `${what} ${Math.round(heat.now)}°`;
}

/**
 * @param {PrinterReply} reply
 * @returns {CanRow[]}
 */
export function canRows(reply) {
  if (!reply.live) return [];
  return /** @type {const} */ (["light", "control", "speed", "start"]).map((key) => {
    const standing = reply.can[key];
    const words = standing.state === "works" ? "works" : standing.state === "refused" ? (standing.why ?? "The printer refused it") : key === "light" ? checkingWords : notTriedWords;
    return { label: canLabels[key], words, state: standing.state };
  });
}

/**
 * @param {PrinterReply} reply
 * @returns {PrinterCardView}
 */
export function printerCardView(reply) {
  /** @type {PrinterCardView} */
  const blank = { guest: reply.guest === true, live: "", not: "", trust: false, shown: false, tone: "quiet", word: "", percent: "", stage: "", done: "", file: "", layers: "", bar: null, temps: [], filament: [], errors: [], can: [], firmware: "" };
  if (reply.guest === true) return blank;
  const not = reply.why === null ? "" : reply.why.line;
  const trust = reply.trust === "changed" || reply.trust === "unreadable";
  const printer = reply.printer;
  const live = reply.live ? "Connected" : "Not connected";
  if (printer === null) return { ...blank, live, not: not === "" && !reply.live ? "Not connected" : not, trust };
  const busy = printer.state === "preparing" || printer.state === "printing" || printer.state === "paused";
  const layers = printer.layer !== null && printer.layers !== null && printer.layers > 0 && (busy || printer.state === "finished" || printer.state === "failed") ? `Layer ${Math.min(printer.layer, printer.layers)} of ${printer.layers}` : "";
  return {
    guest: false,
    live: reply.live ? live : "Not connected · last known",
    not,
    trust,
    shown: true,
    tone: printer.tone,
    word: printer.word,
    percent: printer.percent !== null && (busy || printer.state === "failed") ? `${printer.percent}%` : "",
    stage: busy && printer.stage !== null ? printer.stage.charAt(0).toUpperCase() + printer.stage.slice(1) : "",
    done: busy && printer.doneClock !== null && printer.minutesLeft !== null ? `Done at ${printer.doneClock} · ${leftWords(printer.minutesLeft)}` : "",
    file: printer.name ?? printer.file ?? "",
    layers,
    bar: layers === "" || printer.layer === null || printer.layers === null ? null : Math.min(1, Math.max(0, printer.layer / printer.layers)),
    temps: /** @type {string[]} */ ([heatWords(printer.nozzle, "Nozzle"), heatWords(printer.bed, "Bed")].filter((one) => one !== null)),
    filament: filamentRows(printer),
    errors: printer.errors.map((fault) => ({ text: fault.known ? fault.text : `${fault.text}.`, code: fault.code, link: fault.link, bad: fault.level !== "info" })),
    can: canRows(reply),
    firmware: printer.firmware === null ? "" : `Firmware ${printer.firmware}`,
  };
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
 * @param {string} text
 * @returns {HTMLElement}
 */
function made(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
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

/**
 * @param {FilamentRow} row
 * @returns {HTMLElement}
 */
function filamentRow(row) {
  const item = made("li", row.active ? "printer-spool printer-spool-active" : "printer-spool", "");
  const swatch = made("span", "printer-swatch", "");
  if (row.colour !== null) swatch.style.background = row.colour;
  else swatch.classList.add("printer-swatch-none");
  swatch.setAttribute("aria-hidden", "true");
  item.append(swatch, made("span", "printer-spool-label", row.label), made("span", "printer-spool-words", row.active ? `${row.words} · in use` : row.words));
  return item;
}

/**
 * @param {FaultRow} row
 * @returns {HTMLElement}
 */
function faultRow(row) {
  const item = made("li", row.bad ? "printer-fault" : "printer-fault printer-fault-info", "");
  item.append(made("span", "printer-fault-text", row.text));
  const small = made("span", "printer-fault-code", row.code);
  item.append(small);
  if (row.link !== null) {
    const link = /** @type {HTMLAnchorElement} */ (made("a", "printer-fault-link", "Bambu's page for this code"));
    link.href = row.link;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    item.append(link);
  }
  return item;
}

/**
 * @param {PrinterReply} reply
 */
export function showPrinter(reply) {
  const view = printerCardView(reply);
  const card = part("printer-card");
  for (const tone of tones) card.classList.toggle(`printer-${tone}`, view.shown && view.tone === tone);
  part("printer-guest").hidden = !view.guest;
  part("printer-live").textContent = view.guest ? "" : view.live;
  part("printer-not").hidden = view.guest || view.not === "";
  part("printer-not-line").textContent = view.not;
  part("printer-trust").hidden = !view.trust;
  part("printer-now").hidden = !view.shown;
  part("printer-word").textContent = view.word;
  part("printer-percent").textContent = view.percent;
  for (const [id, text] of /** @type {const} */ ([["printer-stage", view.stage], ["printer-done", view.done], ["printer-file", view.file], ["printer-layers", view.layers], ["printer-firmware", view.firmware]])) {
    part(id).textContent = text;
    part(id).hidden = text === "";
  }
  part("printer-bar").hidden = view.bar === null;
  part("printer-bar-fill").style.transform = `scaleX(${view.bar ?? 0})`;
  part("printer-temps").textContent = view.temps.join(" · ");
  part("printer-temps").hidden = view.temps.length === 0;
  part("printer-errors").replaceChildren(...view.errors.map(faultRow));
  part("printer-errors").hidden = view.errors.length === 0;
  part("printer-filament").replaceChildren(...view.filament.map(filamentRow));
  part("printer-filament-none").hidden = !view.shown || view.filament.length > 0;
  part("printer-can").replaceChildren(...view.can.map((row) => {
    const item = made("li", `printer-can-row printer-can-${row.state}`, "");
    item.append(made("span", "printer-can-label", row.label), made("span", "printer-can-words", row.words));
    return item;
  }));
  part("printer-can").hidden = view.can.length === 0;
}

export async function loadPrinter() {
  const status = part("printer-status");
  try {
    const response = await fetch("/api/printer");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the printer: ${errorText(reply, response.status)}.`);
      return false;
    }
    if (!isPrinterReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showPrinter(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

async function trustAgain() {
  const status = part("printer-status");
  const button = /** @type {HTMLButtonElement} */ (part("printer-sheet-yes"));
  button.disabled = true;
  try {
    const response = await fetch("/api/printer/trust", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? "Trusted. Connecting to the printer again." : `Couldn't trust it again: ${errorText(reply, response.status)}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
  }
  /** @type {HTMLDialogElement} */ (part("printer-sheet")).close();
  await loadPrinter();
}

/** @type {(() => Promise<void>) | null} */
let onYes = null;

/**
 * @param {Sheets} sheets
 * @param {HTMLElement} from
 * @param {{ title: string, words: string, button: string }} ask
 * @param {() => Promise<void>} yes
 */
export function askFirst(sheets, from, ask, yes) {
  part("printer-sheet-title").textContent = ask.title;
  part("printer-sheet-words").textContent = ask.words;
  part("printer-sheet-yes").textContent = ask.button;
  onYes = yes;
  sheets.open(/** @type {HTMLDialogElement} */ (part("printer-sheet")), from);
}

let wired = false;

/**
 * @param {boolean} on
 * @param {Sheets} sheets
 */
export function showPrinterCard(on, sheets) {
  part("printer-card").hidden = !on;
  if (wired || !on) return;
  wired = true;
  part("printer-trust").addEventListener("click", () => askFirst(sheets, part("printer-trust"), trustAsk, trustAgain));
  part("printer-sheet-yes").addEventListener("click", () => {
    const run = onYes;
    onYes = null;
    if (run !== null) void run();
  });
  part("printer-sheet").addEventListener("close", () => {
    onYes = null;
  });
}
