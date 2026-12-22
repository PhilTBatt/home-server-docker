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
 * @typedef {{ at: string, guest?: true, live: boolean, why: NotLive | null, trust: "none" | "new" | "kept" | "changed" | "unreadable", named: boolean | null, printer: Printer | null, can: Record<"watch" | "light" | "control" | "speed" | "start", Standing>, plate: string | null, camera: CardCamera | null }} PrinterReply
 * @typedef {{ state: "live" | "waiting" | "off" | "quiet" | "certificate", line: string | null, at: string | null, last: { id: string, at: string, clock: string } | null }} CardCamera
 * @typedef {{ shown: boolean, watch: boolean, words: string, last: string | null, lastWords: string }} CameraView
 * @typedef {{ label: string, colour: string | null, words: string, active: boolean }} FilamentRow
 * @typedef {{ text: string, code: string, link: string | null, bad: boolean }} FaultRow
 * @typedef {{ label: string, words: string, state: Standing["state"] }} CanRow
 * @typedef {{ plate: number, minutes: number | null, grams: number | null, filaments: { id: number, type: string | null, colour: string | null, grams: number | null }[], picture: boolean }} FilePlate
 * @typedef {{ id: string, title: string, at: string, bytes: number, plates: FilePlate[] }} PrintFile
 * @typedef {{ files: PrintFile[], guest?: true }} FilesReply
 * @typedef {{ shown: boolean, pause: { shown: boolean, off: boolean }, resume: { shown: boolean, off: boolean }, stop: { off: boolean }, light: { label: string, turnOn: boolean, off: boolean }, speed: { value: string, off: boolean }, why: string[] }} ControlsView
 * @typedef {{ challenge: string, question: string, file: string, plate: number, minutes: number | null, grams: number | null, filament: string, options: string }} StartAsk
 * @typedef {{ guest: boolean, live: string, not: string, trust: boolean, shown: boolean, tone: string, word: string, percent: string, stage: string, done: string, file: string, layers: string, bar: number | null, temps: string[], filament: FilamentRow[], errors: FaultRow[], can: CanRow[], firmware: string }} PrinterCardView
 */

export const printerEveryMs = 5_000;
export const faultsMost = 20;
export const wikiStart = "https://wiki.bambulab.com/";
export const canLabels = /** @type {const} */ ({ light: "The light", control: "Pause, resume and stop", speed: "Speed", start: "Starting a print" });
export const checkingWords = "checking…";
export const notTriedWords = "not tried yet";
export const filesMost = 20;
export const fileBytesMost = 200 * 1024 * 1024;
export const speeds = /** @type {const} */ (["silent", "standard", "sport", "ludicrous"]);
export const stopAsk = { title: "Stop the print?", words: "It can't be resumed.", button: "Stop the print" };
export const startButton = "Yes, it's clear: start printing";
export const notConnectedWhy = "Not connected to the printer";
export const busyWhy = "The printer's busy: a print can be started once it's idle";
export const trustAsk = { title: "Trust the printer again?", words: "Only do this if you've just reset or updated the printer yourself. The hub forgets the certificate it kept and trusts the one the printer shows next.", button: "Trust it again" };

export const cameraEveryMs = 1_000;
export const cameraGoneMs = 6_000;
const cameraStates = ["live", "waiting", "off", "quiet", "certificate"];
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
 * @param {unknown} value
 * @returns {boolean}
 */
function isCardCamera(value) {
  if (value === null) return true;
  if (!isObject(value) || typeof value.state !== "string" || !cameraStates.includes(value.state) || !wordsOrNone(value.line, 200)) return false;
  if (!(value.at === null || (typeof value.at === "string" && Number.isFinite(Date.parse(value.at))))) return false;
  const last = value.last;
  return last === null || (isObject(last) && typeof last.id === "string" && /^[0-9a-f]{12}$/.test(last.id) && typeof last.at === "string" && Number.isFinite(Date.parse(last.at)) && typeof last.clock === "string" && /^\d{2}:\d{2}$/.test(last.clock));
}

/**
 * @param {PrinterReply} reply
 * @returns {CameraView}
 */
export function cameraView(reply) {
  const camera = reply.camera;
  if (reply.guest === true || camera === null || reply.printer === null) return { shown: false, watch: false, words: "", last: null, lastWords: "" };
  const last = camera.last === null ? null : `/api/printer/camera/last?v=${camera.last.id}`;
  return { shown: true, watch: reply.live, words: camera.state === "live" ? "" : !reply.live ? "" : (camera.line ?? ""), last, lastWords: camera.last === null ? "" : `Last picture of the print, ${camera.last.clock}` };
}

/**
 * @param {number} now
 * @returns {string}
 */
export function cameraAddress(now) {
  return `/api/printer/camera?t=${Math.floor(now / cameraEveryMs)}`;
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
  if (!isCardCamera(reply.camera)) return false;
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
 * @param {PrinterReply} reply
 * @returns {ControlsView}
 */
export function controlsView(reply) {
  const printer = reply.printer;
  const off = { shown: false, pause: { shown: true, off: true }, resume: { shown: false, off: true }, stop: { off: true }, light: { label: "Light on", turnOn: true, off: true }, speed: { value: "standard", off: true }, why: [] };
  if (reply.guest === true || printer === null || !reply.live) return off;
  const busy = printer.state === "preparing" || printer.state === "printing";
  const paused = printer.state === "paused";
  const refused = (/** @type {"light" | "control" | "speed"} */ key) => reply.can[key].state === "refused";
  /** @type {string[]} */
  const why = [];
  for (const key of /** @type {const} */ (["control", "light", "speed"])) {
    const standing = reply.can[key];
    if (standing.state === "refused") why.push(`${canLabels[key]}: ${standing.why ?? "the printer refused it"}`);
  }
  if (reply.can.light.state === "unknown") why.push(`${canLabels.light}: ${checkingWords}`);
  const lit = printer.light === "on";
  return {
    shown: true,
    pause: { shown: !paused, off: !busy || refused("control") },
    resume: { shown: paused, off: !paused || refused("control") },
    stop: { off: !(busy || paused) || refused("control") },
    light: { label: lit ? "Light off" : "Light on", turnOn: !lit, off: printer.light === null || refused("light") },
    speed: { value: printer.speed ?? "standard", off: !(busy || paused) || printer.speed === null || refused("speed") },
    why: [...new Set(why)],
  };
}

/**
 * @param {PrinterReply} reply
 * @returns {string}
 */
export function startWhy(reply) {
  if (reply.guest === true) return "";
  if (!reply.live || reply.printer === null) return notConnectedWhy;
  if (reply.can.start.state === "refused") return reply.can.start.why ?? "The printer refused it";
  if (!["idle", "finished", "failed"].includes(reply.printer.state)) return busyWhy;
  return "";
}

/**
 * @param {unknown} value
 * @returns {value is FilePlate}
 */
function isFilePlate(value) {
  if (!isObject(value) || typeof value.plate !== "number" || !Number.isInteger(value.plate) || value.plate < 1 || value.plate > 36 || typeof value.picture !== "boolean") return false;
  if (!numberOrNone(value.minutes, 0, 100_000) || !numberOrNone(value.grams, 0, 100_000) || !Array.isArray(value.filaments) || value.filaments.length > 16) return false;
  return value.filaments.every((one) => isObject(one) && typeof one.id === "number" && wordsOrNone(one.type, 24) && (one.colour === null || (typeof one.colour === "string" && /^#[0-9A-F]{6}$/.test(one.colour))) && numberOrNone(one.grams, 0, 100_000));
}

/**
 * @param {unknown} reply
 * @returns {reply is FilesReply}
 */
export function isFilesReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.files) || reply.files.length > filesMost || (reply.guest !== undefined && reply.guest !== true)) return false;
  return reply.files.every((file) => isObject(file) && typeof file.id === "string" && /^[0-9a-f]{8}$/.test(file.id) && typeof file.title === "string" && file.title !== "" && [...file.title].length <= 80 && !hiddenCharacters.test(file.title) && typeof file.bytes === "number" && file.bytes >= 0 && typeof file.at === "string" && Array.isArray(file.plates) && file.plates.length >= 1 && file.plates.length <= 36 && file.plates.every(isFilePlate));
}

/**
 * @param {unknown} reply
 * @returns {reply is StartAsk}
 */
export function isStartAsk(reply) {
  if (!isObject(reply) || typeof reply.challenge !== "string" || !/^[0-9a-f]{32}$/.test(reply.challenge) || typeof reply.plate !== "number") return false;
  return [reply.question, reply.file, reply.filament, reply.options].every((words) => typeof words === "string" && words !== "" && words.length <= 240 && !hiddenCharacters.test(words)) && numberOrNone(reply.minutes, 0, 100_000) && numberOrNone(reply.grams, 0, 100_000);
}

/**
 * @param {number} bytes
 * @returns {string}
 */
export function sizeWords(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${Math.round(bytes / (1024 * 1024) * 10) / 10} MB`;
}

/**
 * @param {{ minutes: number | null, grams: number | null }} plate
 * @returns {string}
 */
export function plateWords(plate) {
  const time = plate.minutes === null ? null : plate.minutes < 60 ? `${plate.minutes} min` : plate.minutes % 60 === 0 ? `${plate.minutes / 60} h` : `${Math.floor(plate.minutes / 60)} h ${plate.minutes % 60} min`;
  return [time, plate.grams === null ? null : `${plate.grams} g`].filter((one) => one !== null).join(" · ");
}

/**
 * @param {StartAsk} ask
 * @returns {{ title: string, words: string, button: string }}
 */
export function startAskView(ask) {
  const about = plateWords(ask);
  return { title: ask.question, words: `${ask.file}, plate ${ask.plate}${about === "" ? "" : ` · ${about}`}. Filament: ${ask.filament}. ${ask.options}.`, button: startButton };
}

/**
 * @param {{ name: string, size: number }} file
 * @returns {string}
 */
export function uploadProblem(file) {
  if (!/\.3mf$/i.test(file.name)) return "Pick the sliced file Bambu Studio exported: its name ends .gcode.3mf.";
  if (file.size > fileBytesMost) return `That file is over ${fileBytesMost / (1024 * 1024)} MB, more than the hub keeps.`;
  if (file.size === 0) return "That file is empty.";
  return "";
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
  showControls(reply);
  shownReply = reply;
  showCamera();
  showFiles();
}

let cameraLiveAt = 0;
let cameraWaiting = false;
let cameraHolds = "";

function showCamera() {
  const view = shownReply === null ? null : cameraView(shownReply);
  const box = part("printer-camera");
  const holder = part("printer-camera-picture");
  if (view === null || !view.shown) {
    box.hidden = true;
    holder.replaceChildren();
    cameraHolds = "";
    return;
  }
  const live = cameraHolds === "live" && Date.now() - cameraLiveAt < cameraGoneMs && view.watch;
  if (!live && view.last !== null && cameraHolds !== view.last) {
    const picture = document.createElement("img");
    picture.className = "printer-camera-img";
    picture.alt = "The last picture the printer's camera took of the print";
    picture.src = view.last;
    holder.replaceChildren(picture);
    cameraHolds = view.last;
  }
  if (!live && view.last === null && cameraHolds !== "") {
    holder.replaceChildren();
    cameraHolds = "";
  }
  const words = live ? "Live" : [view.words, cameraHolds === "" ? "" : view.lastWords].filter((one) => one !== "").join(" · ");
  part("printer-camera-words").textContent = words;
  box.hidden = cameraHolds === "" && words === "";
}

function watchCamera() {
  const card = part("printer-card");
  if (document.hidden || card.hidden || card.offsetParent === null || shownReply === null || !cameraView(shownReply).watch) return;
  if (cameraHolds === "live" && Date.now() - cameraLiveAt >= cameraGoneMs) showCamera();
  if (cameraWaiting) return;
  cameraWaiting = true;
  const next = document.createElement("img");
  next.className = "printer-camera-img";
  next.alt = "The printer's camera, live";
  next.addEventListener("load", () => {
    cameraWaiting = false;
    if (shownReply === null || !cameraView(shownReply).watch) return;
    cameraLiveAt = Date.now();
    cameraHolds = "live";
    part("printer-camera-picture").replaceChildren(next);
    showCamera();
  });
  next.addEventListener("error", () => {
    cameraWaiting = false;
  });
  next.src = cameraAddress(Date.now());
}

/** @type {PrinterReply | null} */
let shownReply = null;
/** @type {PrintFile[] | null} */
let shownFiles = null;
/** @type {Sheets | null} */
let cardSheets = null;

/**
 * @param {PrinterReply} reply
 */
function showControls(reply) {
  const view = controlsView(reply);
  part("printer-controls").hidden = !view.shown;
  const button = (/** @type {string} */ id) => /** @type {HTMLButtonElement} */ (part(id));
  button("printer-pause").hidden = !view.pause.shown;
  button("printer-pause").disabled = view.pause.off;
  button("printer-resume").hidden = !view.resume.shown;
  button("printer-resume").disabled = view.resume.off;
  button("printer-stop").disabled = view.stop.off;
  button("printer-light").textContent = view.light.label;
  button("printer-light").dataset.on = view.light.turnOn ? "true" : "false";
  button("printer-light").disabled = view.light.off;
  const speed = /** @type {HTMLSelectElement} */ (part("printer-speed"));
  if (document.activeElement !== speed) speed.value = view.speed.value;
  speed.disabled = view.speed.off;
  part("printer-control-why").textContent = view.why.join(" · ");
  part("printer-control-why").hidden = view.why.length === 0;
}

function showFiles() {
  const reply = shownReply;
  const guest = reply === null || reply.guest === true;
  part("printer-start").hidden = guest;
  if (reply === null || guest) return;
  const why = startWhy(reply);
  part("printer-start-why").textContent = why;
  part("printer-start-why").hidden = why === "";
  const files = shownFiles ?? [];
  part("printer-files-none").hidden = shownFiles === null || files.length > 0;
  part("printer-files").replaceChildren(...files.map((file) => {
    const row = made("li", "printer-file", "");
    const head = made("div", "printer-file-head", "");
    const remove = /** @type {HTMLButtonElement} */ (made("button", "lists-tick printer-file-remove", "×"));
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${file.title}`);
    remove.addEventListener("click", () => void removeFile(remove, file));
    const words = made("span", "printer-file-words", "");
    words.append(made("span", "printer-file-title", file.title), made("span", "printer-file-more", `${file.plates.length === 1 ? "1 plate" : `${file.plates.length} plates`} · ${sizeWords(file.bytes)}`));
    head.append(words, remove);
    const plates = made("ul", "printer-plates", "");
    plates.append(...file.plates.map((plate) => {
      const item = made("li", "printer-plate", "");
      if (plate.picture) {
        const picture = document.createElement("img");
        picture.className = "printer-plate-picture";
        picture.alt = "";
        picture.loading = "lazy";
        picture.width = 72;
        picture.height = 72;
        picture.src = `/api/printer/files/${file.id}/plates/${plate.plate}`;
        item.append(picture);
      }
      const about = plateWords(plate);
      item.append(made("span", "printer-plate-words", about === "" ? `Plate ${plate.plate}` : `Plate ${plate.plate} · ${about}`));
      const print = /** @type {HTMLButtonElement} */ (made("button", "printer-plate-print", "Print"));
      print.type = "button";
      print.setAttribute("aria-label", `Print plate ${plate.plate} of ${file.title}`);
      print.setAttribute("aria-haspopup", "dialog");
      print.disabled = why !== "";
      print.addEventListener("click", () => void askToStart(print, file, plate.plate));
      item.append(print);
      return item;
    }));
    row.append(head, plates);
    return row;
  }));
}

export async function loadPrintFiles() {
  const status = part("printer-status");
  try {
    const response = await fetch("/api/printer/files");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok || !isFilesReply(reply)) {
      status.textContent = response.ok ? "Couldn't read the list of sliced files." : `Couldn't load the sliced files: ${errorText(reply, response.status)}.`;
      return false;
    }
    shownFiles = reply.files;
    showFiles();
    return true;
  } catch {
    status.textContent = "Couldn't reach the API.";
    return false;
  }
}

/**
 * @param {string} path
 * @param {unknown} body
 * @param {string} good
 * @param {string} bad
 * @param {HTMLButtonElement | HTMLSelectElement | null} control
 */
async function send(path, body, good, bad, control) {
  const status = part("printer-status");
  if (control !== null) control.disabled = true;
  try {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? good : `${bad}: ${errorText(reply, response.status)}.`;
    return response.ok;
  } catch {
    status.textContent = "Couldn't reach the API.";
    return false;
  } finally {
    await loadPrinter();
  }
}

/**
 * @param {HTMLButtonElement} button
 * @param {PrintFile} file
 */
async function removeFile(button, file) {
  const status = part("printer-status");
  button.disabled = true;
  try {
    const response = await fetch(`/api/printer/files/${file.id}`, { method: "DELETE" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? "Removed from the hub." : `Couldn't remove it: ${errorText(reply, response.status)}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  await loadPrintFiles();
}

/**
 * @param {HTMLInputElement} input
 */
async function uploadFile(input) {
  const status = part("printer-status");
  const file = input.files?.[0];
  if (file === undefined) return;
  const problem = uploadProblem(file);
  if (problem !== "") {
    status.textContent = problem;
    input.value = "";
    return;
  }
  input.disabled = true;
  status.textContent = `Sending ${file.name} to the hub…`;
  try {
    const response = await fetch("/api/printer/files", { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name).slice(0, 600) }, body: file });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? "On the hub. Pick a plate to print." : `Couldn't keep it: ${errorText(reply, response.status)}.`;
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    input.disabled = false;
    input.value = "";
  }
  await loadPrintFiles();
}

/**
 * @param {HTMLButtonElement} button
 * @param {PrintFile} file
 * @param {number} plate
 */
async function askToStart(button, file, plate) {
  const status = part("printer-status");
  if (cardSheets === null) return;
  button.disabled = true;
  try {
    const response = await fetch("/api/printer/start/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file: file.id, plate }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok || !isStartAsk(reply)) {
      status.textContent = response.ok ? "Couldn't read the API's reply." : `Can't start it: ${errorText(reply, response.status)}.`;
      return;
    }
    status.textContent = "";
    askFirst(cardSheets, button, startAskView(reply), async () => {
      const yes = /** @type {HTMLButtonElement} */ (part("printer-sheet-yes"));
      yes.disabled = true;
      status.textContent = "Sending the file to the printer…";
      const started = await send("/api/printer/start", { challenge: reply.challenge }, "Started. Watch the first layer go down.", "It didn't start", null);
      yes.disabled = false;
      /** @type {HTMLDialogElement} */ (part("printer-sheet")).close();
      if (started) await loadPrintFiles();
    });
  } catch {
    status.textContent = "Couldn't reach the API.";
  } finally {
    button.disabled = false;
    showFiles();
  }
}

export async function loadPrinter() {
  const status = part("printer-status");
  try {
    const [response, filesResponse] = await Promise.all([fetch("/api/printer"), fetch("/api/printer/files")]);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    /** @type {unknown} */
    const files = await filesResponse.json().catch(() => null);
    if (!response.ok || !filesResponse.ok) {
      sayLoad(status, response.ok ? `Couldn't load the sliced files: ${errorText(files, filesResponse.status)}.` : `Couldn't load the printer: ${errorText(reply, response.status)}.`);
      return false;
    }
    if (!isPrinterReply(reply) || !isFilesReply(files)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    shownFiles = files.files;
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
  cardSheets = sheets;
  setInterval(watchCamera, cameraEveryMs);
  part("printer-trust").addEventListener("click", () => askFirst(sheets, part("printer-trust"), trustAsk, trustAgain));
  const button = (/** @type {string} */ id) => /** @type {HTMLButtonElement} */ (part(id));
  button("printer-pause").addEventListener("click", () => void send("/api/printer/pause", {}, "Paused.", "Couldn't pause it", button("printer-pause")));
  button("printer-resume").addEventListener("click", () => void send("/api/printer/resume", {}, "Carrying on.", "Couldn't resume it", button("printer-resume")));
  button("printer-light").addEventListener("click", () => void send("/api/printer/light", { on: button("printer-light").dataset.on === "true" }, "Done.", "Couldn't switch the light", button("printer-light")));
  button("printer-stop").addEventListener("click", () => askFirst(sheets, button("printer-stop"), stopAsk, async () => {
    await send("/api/printer/stop", {}, "Stopped.", "Couldn't stop it", null);
    /** @type {HTMLDialogElement} */ (part("printer-sheet")).close();
  }));
  const speed = /** @type {HTMLSelectElement} */ (part("printer-speed"));
  speed.addEventListener("change", () => {
    const value = speed.value;
    speed.blur();
    void send("/api/printer/speed", { speed: value }, `Speed set to ${value}.`, "Couldn't change the speed", speed);
  });
  const input = /** @type {HTMLInputElement} */ (part("printer-file"));
  input.addEventListener("change", () => void uploadFile(input));
  part("printer-sheet-yes").addEventListener("click", () => {
    const run = onYes;
    onYes = null;
    if (run !== null) void run();
  });
  part("printer-sheet").addEventListener("close", () => {
    onYes = null;
  });
}
