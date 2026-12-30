// @ts-check
import { createHalfTyped, halfTypedWords, openAgainWords, saveWaitMs } from "./half-typed.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { addToProject } from "./making-card.js";
import { entryFrom, mostNotes as mostHandNotes, photoLongSide } from "./notebook.js";
import { drawnOn, jpegOf, wiped } from "./photo-in.js";
import { keyUntilSaved, photoSave, saveAnswered, saveKeyHeader } from "./save-key.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 * @typedef {"yes" | "partly" | "no"} Worked
 * @typedef {{ layerHeight: number | null, nozzleTemp: number | null, bedTemp: number | null, bedType: string | null, infill: number | null, walls: number | null, supports: boolean | null, profile: string | null, filamentProfile: string | null, speed: string | null }} Settings
 * @typedef {{ id: string, name: string | null, plate: number | null, result: "finished" | "failed" | "stopped" | "unknown", minutes: number | null, grams: number | null, filament: { type: string | null, colour: string | null, hex: string | null, brand: string | null, spool: string | null }, settings: Settings | null }} LogPrint
 * @typedef {{ kind: "library" | "list", id: string, title: string, by: "name" | "hand" }} LogModel
 * @typedef {{ electricityPence: number | null, filamentPence: number | null, totalPence: number | null }} Cost
 * @typedef {{ id: string, kind: "print" | "build", at: string, title: string, own: boolean, print: LogPrint | null, guide: string | null, model: LogModel | null, tag: string | null, notes: string, worked: Worked | null, wrong: string[], photos: string[], suggest: string | null, settingsLine: string | null, cost: Cost | null, frame: boolean, inPast: boolean }} Entry
 * @typedef {{ what: string, judged: number, worked: number, enough: boolean, line: string, entries: string[] }} BestRow
 * @typedef {{ fewest: number, filaments: BestRow[], kinds: BestRow[], builds: BestRow | null, picks: { type: string, line: string, brand: string | null, entries: string[] }[], unmarked: number }} Best
 * @typedef {"boards" | "prints" | "simulations" | "experiments"} Show
 * @typedef {{ at: string, show: Show, worked: Worked | null, sentAt: string | null } & ({ book: "log", entry: Entry } | { book: "notebook", entry: import("./notebook.js").NotebookEntry })} Row
 * @typedef {{ guest?: true, damaged: { log: boolean, notebook: boolean, marks?: boolean }, count: number, counts: Record<Show, number>, rows: Row[], more: number, best: Best, wrong: string[], brain: boolean, show: Show | null, asked: string | null }} LogReply
 * @typedef {"all" | "worked" | "not" | "unmarked"} Filter
 * @typedef {{ key: string, title: string, meta: string, chip: string, tone: "ok" | "warn" | "bad" | "quiet", picture: string | null, pictures: number }} LogRow
 * @typedef {{ line: string, counted: string[] }} BestLine
 * @typedef {{ kind: "library" | "list", id: string, title: string }} ModelLink
 * @typedef {{ value: string, label: string, link: ModelLink | null }} ModelChoice
 */

export const worklogEveryMs = 60_000;
export const worklogShownFirst = 6;
export const entryPattern = /^[0-9a-f]{12}$/;
export const photoPattern = /^[0-9a-f]{12}-[0-9a-f]{8}$/;
export const emptyWords = "Nothing logged yet. Each print gets an entry when it ends, and so does each board you build with a walk-through. Add a note for anything else.";
export const damagedWords = "The hub couldn't read the prints and builds it logged itself, so those aren't here and can't be changed. Forget Your workshop log under What the hub knows about me to start them again.";
export const marksDamagedWords = "The hub couldn't read which of the ones you logged by hand worked, so they show as not marked and can't be marked until its file is fixed.";
export const handDamagedWords = "The hub couldn't read what you logged by hand, so none of that is here and nothing new is saved until its file is fixed.";
export const showWords = /** @type {const} */ ({ boards: "Boards", prints: "Prints", simulations: "Simulations", experiments: "Experiments" });
export const mostLogNotes = 600;
export const workedWords = /** @type {const} */ ({ yes: "Worked", partly: "Partly", no: "Didn't work" });
export const resultWords = /** @type {const} */ ({ finished: "Finished", failed: "Failed", stopped: "Stopped", unknown: "Ended, the hub didn't see how" });
const hiddenCharacters = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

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
 * @param {boolean} [empty]
 * @returns {value is string}
 */
function words(value, most, empty = false) {
  return typeof value === "string" && (empty || value !== "") && value.length <= most && !hiddenCharacters.test(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function wordsOrNone(value, most) {
  return value === null || words(value, most);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function numberOrNone(value, most) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isPrint(value) {
  if (!isObject(value) || typeof value.id !== "string" || !entryPattern.test(value.id) || !wordsOrNone(value.name, 100) || !numberOrNone(value.plate, 36) || typeof value.result !== "string" || !Object.hasOwn(resultWords, value.result)) return false;
  const filament = value.filament;
  if (!numberOrNone(value.minutes, 100_000) || !numberOrNone(value.grams, 100_000) || !isObject(filament) || !wordsOrNone(filament.type, 24) || !wordsOrNone(filament.colour, 40) || !wordsOrNone(filament.brand, 40) || !(filament.hex === null || (typeof filament.hex === "string" && /^#[0-9A-F]{6}$/.test(filament.hex)))) return false;
  return value.settings === null || isObject(value.settings);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCost(value) {
  return value === null || (isObject(value) && numberOrNone(value.electricityPence, 1_000_000) && numberOrNone(value.filamentPence, 1_000_000) && numberOrNone(value.totalPence, 2_000_000));
}

/**
 * @param {unknown} value
 * @returns {value is Entry}
 */
function isEntry(value) {
  if (!isObject(value) || typeof value.id !== "string" || !entryPattern.test(value.id) || (value.kind !== "print" && value.kind !== "build") || typeof value.at !== "string" || !Number.isFinite(Date.parse(value.at)) || !words(value.title, 80) || typeof value.own !== "boolean") return false;
  if ((value.kind === "print") !== (value.print !== null) || (value.print !== null && !isPrint(value.print)) || !(value.guide === null || (typeof value.guide === "string" && /^[a-z0-9-]{1,40}$/.test(value.guide)))) return false;
  const model = value.model;
  if (!(model === null || (isObject(model) && (model.kind === "library" || model.kind === "list") && typeof model.id === "string" && /^[0-9a-f]{8}$/.test(model.id) && words(model.title, 80) && (model.by === "name" || model.by === "hand")))) return false;
  if (!(value.tag === null || (typeof value.tag === "string" && /^[a-z0-9][a-z0-9 -]{0,29}$/.test(value.tag))) || !words(value.notes, 600, true) || !(value.worked === null || (typeof value.worked === "string" && Object.hasOwn(workedWords, value.worked)))) return false;
  if (!Array.isArray(value.wrong) || value.wrong.length > 20 || !value.wrong.every((one) => words(one, 30)) || !Array.isArray(value.photos) || value.photos.length > 6 || !value.photos.every((one) => typeof one === "string" && photoPattern.test(one))) return false;
  return (value.suggest === null || (typeof value.suggest === "string" && /^[a-z0-9][a-z0-9 -]{0,29}$/.test(value.suggest))) && wordsOrNone(value.settingsLine, 400) && isCost(value.cost) && typeof value.frame === "boolean" && typeof value.inPast === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isRow(value) {
  return isObject(value) && words(value.line, 400) && (value.judged === undefined || numberOrNone(value.judged, 100_000)) && Array.isArray(value.entries) && value.entries.length <= 1000 && value.entries.every((one) => typeof one === "string" && entryPattern.test(one));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function timeOrNone(value) {
  return value === null || (typeof value === "string" && Number.isFinite(Date.parse(value)));
}

/**
 * @param {unknown} value
 * @returns {value is Row}
 */
export function isRowReply(value) {
  if (!isObject(value) || typeof value.show !== "string" || !Object.hasOwn(showWords, value.show) || value.at === null || !timeOrNone(value.at) || !timeOrNone(value.sentAt)) return false;
  if (!(value.worked === null || (typeof value.worked === "string" && Object.hasOwn(workedWords, value.worked)))) return false;
  return value.book === "log" ? isEntry(value.entry) : value.book === "notebook" && entryFrom(value.entry) !== null;
}

/**
 * @param {unknown} reply
 * @returns {reply is LogReply}
 */
export function isLogReply(reply) {
  if (!isObject(reply) || (reply.guest !== undefined && reply.guest !== true) || !isObject(reply.damaged) || typeof reply.damaged.log !== "boolean" || typeof reply.damaged.notebook !== "boolean" || (reply.damaged.marks !== undefined && typeof reply.damaged.marks !== "boolean") || typeof reply.brain !== "boolean" || !numberOrNone(reply.count, 2000) || reply.count === null || !numberOrNone(reply.more, 2000) || reply.more === null) return false;
  const counts = reply.counts;
  if (!isObject(counts) || !Object.keys(showWords).every((show) => counts[show] !== null && numberOrNone(counts[show], 2000))) return false;
  const best = reply.best;
  if (!isObject(best) || !Array.isArray(best.filaments) || !Array.isArray(best.kinds) || !Array.isArray(best.picks) || [best.filaments, best.kinds, best.picks].some((rows) => rows.length > 100 || !rows.every(isRow)) || !(best.builds === null || isRow(best.builds))) return false;
  return Array.isArray(reply.rows) && reply.rows.length <= 2000 && reply.rows.every(isRowReply) && Array.isArray(reply.wrong) && reply.wrong.length <= 20 && reply.wrong.every((one) => words(one, 30));
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function tookWords(minutes) {
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? `${minutes} min` : `${hours} h ${minutes % 60} min`;
}

/**
 * @param {number} pence
 * @returns {string}
 */
export function moneyWords(pence) {
  return pence < 100 ? `${Math.round(pence)}p` : `£${(pence / 100).toFixed(2)}`;
}

/**
 * @param {LogPrint["filament"]} filament
 * @returns {string}
 */
export function filamentWords(filament) {
  if (filament.type === null) return "filament not known";
  if (filament.spool === null) return `filament not known (type ${filament.type})`;
  return `${filament.colour === null ? "" : `${filament.colour} `}${filament.type}${filament.brand === null ? "" : `, ${filament.brand}`}`;
}

/**
 * @param {Row} row
 * @returns {string[]}
 */
export function picturesOf(row) {
  return row.entry.photos.map((photo) => (row.book === "log" ? `/api/workshop-log/photos/${photo}` : `/api/notebook/photos/${photo}`));
}

/**
 * @param {Row} row
 * @returns {string}
 */
export function kindOf(row) {
  if (row.book === "log") return row.entry.print === null ? "A board you built" : "A print";
  return { board: "A board you built", print: "A print you logged", simulation: "A simulation", experiment: "An experiment" }[row.entry.kind];
}

/**
 * @param {Row} row
 * @returns {LogRow}
 */
export function logRow(row) {
  const when = day.format(new Date(row.at));
  const print = row.book === "log" ? row.entry.print : null;
  const about = print === null ? kindOf(row) : `${resultWords[print.result]}${print.minutes === null ? "" : ` in ${tookWords(print.minutes)}`} · ${filamentWords(print.filament)}`;
  const asks = row.show === "boards" || row.show === "prints";
  const pictures = picturesOf(row);
  return { key: `${row.book}:${row.entry.id}`, title: row.entry.title, meta: `${about} · ${when}${row.sentAt === null ? "" : " · in the brain's inbox"}`, chip: row.worked === null ? (asks ? "Did it work?" : "") : workedWords[row.worked], tone: row.worked === null ? "quiet" : row.worked === "yes" ? "ok" : row.worked === "partly" ? "warn" : "bad", picture: pictures[0] ?? null, pictures: pictures.length };
}

/**
 * @param {Row} row
 * @param {Filter} filter
 * @returns {boolean}
 */
export function passes(row, filter) {
  return filter === "all" || (filter === "worked" && row.worked === "yes") || (filter === "not" && (row.worked === "no" || row.worked === "partly")) || (filter === "unmarked" && row.worked === null && (row.show === "boards" || row.show === "prints"));
}

/**
 * @param {Row} row
 * @returns {string[]}
 */
export function entryFacts(row) {
  const print = row.book === "log" ? row.entry.print : null;
  /** @type {string[]} */
  const facts = [`${print === null ? "Logged" : "Ended"} on ${day.format(new Date(row.at))} at ${clock.format(new Date(row.at))}`];
  if (row.book === "log" && print !== null) {
    const { entry } = row;
    facts.push(`${resultWords[print.result]}${print.minutes === null ? "" : ` in ${tookWords(print.minutes)}`}${print.plate === null ? "" : `, plate ${print.plate}`}`);
    const filament = filamentWords(print.filament);
    facts.push(`${filament.startsWith("filament not known") ? `F${filament.slice(1)}` : `Filament: ${filament}`}${print.grams === null ? ", grams not known" : `, ${Math.round(print.grams * 10) / 10} g`}`);
    const settings = entry.settingsLine ?? "settings not known";
    facts.push(settings === "settings not known" ? "Settings not known" : `Settings: ${settings}`);
    const cost = entry.cost;
    if (cost !== null && (cost.electricityPence !== null || cost.filamentPence !== null)) facts.push(`Cost: ${cost.totalPence !== null ? `${moneyWords(cost.totalPence)} (electricity ${moneyWords(/** @type {number} */ (cost.electricityPence))}, filament ${moneyWords(/** @type {number} */ (cost.filamentPence))})` : cost.filamentPence !== null ? `filament ${moneyWords(cost.filamentPence)}, electricity not known` : `electricity ${moneyWords(/** @type {number} */ (cost.electricityPence))}, filament not known`}`);
    else facts.push("Cost: not known");
    if (print.name !== null && print.name !== entry.title) facts.push(`File: ${print.name}`);
  }
  if (row.book === "log" && row.entry.guide !== null) facts.push("Built with the hub's walk-through");
  if (row.book === "log" && row.entry.model !== null) facts.push(`${row.entry.model.kind === "library" ? "Model" : "On the print list"}: ${row.entry.model.title}${row.entry.model.by === "name" ? " (matched by its name)" : ""}`);
  if (row.sentAt !== null) facts.push(`In the brain's inbox since ${day.format(new Date(row.sentAt))}`);
  return facts;
}

/**
 * @param {Best} best
 * @param {Row[]} rows
 * @returns {BestLine[]}
 */
export function bestLines(best, rows) {
  /** @type {Map<string, string>} */
  const titles = new Map(rows.map((row) => [row.entry.id, `${row.entry.title}: ${row.worked === null ? "not marked" : workedWords[row.worked].toLowerCase()}`]));
  const counted = (/** @type {string[]} */ ids) => {
    const known = ids.filter((id) => titles.has(id)).map((id) => /** @type {string} */ (titles.get(id)));
    return ids.length > known.length ? [...known, `and ${ids.length - known.length} older ${ids.length - known.length === 1 ? "entry" : "entries"}`] : known;
  };
  return [...best.picks, ...best.filaments, ...best.kinds, ...(best.builds === null ? [] : [best.builds])].map((row) => ({ line: row.line, counted: counted(row.entries) }));
}

/**
 * @param {unknown} library
 * @param {unknown} list
 * @returns {ModelLink[]}
 */
export function linksFrom(library, list) {
  /**
   * @param {unknown} rows
   * @param {"library" | "list"} kind
   * @param {string} key
   * @returns {ModelLink[]}
   */
  const read = (rows, kind, key) => (Array.isArray(rows) ? rows.slice(0, 500) : []).flatMap((row) => (isObject(row) && typeof row.id === "string" && /^[0-9a-f]{8}$/.test(row.id) && words(row[key], 80) ? [{ kind, id: row.id, title: row[key] }] : []));
  return [...read(isObject(library) ? library.models : null, "library", "title"), ...read(isObject(list) ? list.items : null, "list", "text")];
}

/**
 * @param {LogModel | null} model
 * @param {ModelLink[]} links
 * @returns {ModelChoice[]}
 */
export function modelChoices(model, links) {
  const label = (/** @type {ModelLink} */ link) => `${link.title} (${link.kind === "library" ? "your models" : "print list"})`;
  const own = model === null ? [] : [{ value: `${model.kind}:${model.id}`, label: label(model), link: null }];
  return [{ value: "", label: "Not linked to a model", link: null }, ...own, ...links.filter((link) => model === null || link.kind !== model.kind || link.id !== model.id).map((link) => ({ value: `${link.kind}:${link.id}`, label: label(link), link }))];
}

/**
 * @param {string} value
 * @param {LogModel | null} model
 * @param {ModelChoice[]} choices
 * @returns {{ model?: ModelLink | null }}
 */
export function modelEdit(value, model, choices) {
  if (value === (model === null ? "" : `${model.kind}:${model.id}`)) return {};
  if (value === "") return { model: null };
  const link = choices.find((choice) => choice.value === value)?.link ?? null;
  return link === null ? {} : { model: link };
}

/**
 * @param {LogReply} reply
 * @param {Filter} filter
 * @returns {{ guest: boolean, count: string, empty: string, damaged: string, rows: LogRow[], none: string, best: BestLine[], unmarked: string }}
 */
export function logView(reply, filter) {
  if (reply.guest === true) return { guest: true, count: "", empty: "", damaged: "", rows: [], none: "", best: [], unmarked: "" };
  const rows = reply.rows.filter((row) => passes(row, filter)).map(logRow);
  const unmarked = reply.best.unmarked;
  const damaged = [...(reply.damaged.log ? [damagedWords] : []), ...(reply.damaged.notebook ? [handDamagedWords] : []), ...(reply.damaged.marks === true && !reply.damaged.notebook ? [marksDamagedWords] : [])].join(" ");
  return { guest: false, count: reply.count === 0 ? "" : `${reply.count} ${reply.count === 1 ? "entry" : "entries"}`, empty: reply.count === 0 && !reply.damaged.log && !reply.damaged.notebook ? emptyWords : "", damaged, rows, none: reply.count > 0 && rows.length === 0 ? "Nothing in the log fits that." : "", best: bestLines(reply.best, reply.rows), unmarked: unmarked === 0 || reply.damaged.marks === true ? "" : `${unmarked} ${unmarked === 1 ? "entry isn't" : "entries aren't"} marked yet, so ${unmarked === 1 ? "it isn't" : "they aren't"} counted. Under ${reply.best.fewest} marked is too few to say.` };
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

export function canSendToBrain() {
  return shown?.brain === true;
}

/** @type {Sheets | null} */
let cardSheets = null;
/** @type {LogReply | null} */
let shown = null;
/** @type {Filter} */
let filter = "all";
/** @type {{ show: Show | null, words: string, run: number }} */
const asked = { show: null, words: "", run: 0 };
let showAll = false;
/** @type {Row | null} */
let opened = null;
/** @type {{ row: Row, body: Record<string, unknown> } | null} */
let asOpened = null;
let removeAsked = false;
const half = createHalfTyped(() => /** @type {import("./half-typed.js").Field[]} */ ([...["worklog-title", "worklog-worked", "worklog-tag", "worklog-model", "worklog-notes"].map(part), ...part("worklog-wrong").querySelectorAll("input")]));
/** @type {ModelChoice[]} */
let choices = [];
/** @type {(id: string, from: HTMLElement) => Promise<"open" | "gone" | "unread">} */
let playPast = async () => "gone";
const lapseWords = {
  gone: "That print isn't in Past prints on the Printer card any more, so its timelapse has gone.",
  unread: "Couldn't read the past prints just now, so the timelapse didn't open. Try again in a moment.",
};
const photoWaitMs = 60_000;
const handPhotoPattern = /^[0-9a-f]{16}$/;

/**
 * @param {string} url
 * @param {"POST" | "PUT" | "DELETE"} method
 * @param {unknown} [body]
 * @param {Blob} [photo]
 * @param {string} [key]
 * @returns {Promise<{ ok: true, reply: unknown } | { ok: false, says: string }>}
 */
async function send(url, method, body, photo, key) {
  try {
    const response = await fetch(url, { method, signal: within(photo === undefined ? saveWaitMs : photoWaitMs), ...(photo !== undefined ? { headers: { "Content-Type": "image/jpeg", ...(key === undefined ? {} : { [saveKeyHeader]: key }) }, body: photo } : body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return response.ok ? { ok: true, reply } : { ok: false, says: `Couldn't keep that: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.` };
  } catch {
    return { ok: false, says: "Couldn't reach the API." };
  }
}

/**
 * @param {Row} row
 * @returns {string | null}
 */
function bookOf(row) {
  if (!entryPattern.test(row.entry.id)) return null;
  return row.book === "log" ? `/api/workshop-log/${row.entry.id}` : `/api/notebook/${row.entry.id}`;
}

/**
 * @param {Row} row
 * @returns {string | null}
 */
function changeOf(row) {
  if (bookOf(row) === null) return null;
  return row.book === "log" ? bookOf(row) : `/api/workshop-log/notebook/${row.entry.id}`;
}

/**
 * @param {Row} row
 */
function drawPhotos(row) {
  part("worklog-photos").replaceChildren(...picturesOf(row).map((src, index) => {
    const item = made("li", "worklog-photo", "");
    const picture = document.createElement("img");
    picture.alt = `Photo ${index + 1} of ${row.entry.title}`;
    picture.loading = "lazy";
    picture.src = src;
    const remove = /** @type {HTMLButtonElement} */ (made("button", "lists-tick", "×"));
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove photo ${index + 1}`);
    remove.addEventListener("click", () => void removePhoto(row, row.entry.photos[index]));
    item.append(picture, remove);
    return item;
  }));
  part("worklog-photo-add").hidden = row.entry.photos.length >= 6;
}

/**
 * @param {Entry} entry
 * @param {ModelLink[]} links
 */
function drawChoices(entry, links) {
  const pick = /** @type {HTMLSelectElement} */ (part("worklog-model"));
  const picked = choices.length === 0 ? null : pick.value;
  choices = modelChoices(entry.model, links);
  pick.replaceChildren(...choices.map((choice) => {
    const option = document.createElement("option");
    option.value = choice.value;
    option.textContent = choice.label;
    return option;
  }));
  pick.value = picked !== null && choices.some((choice) => choice.value === picked) ? picked : entry.model === null ? "" : `${entry.model.kind}:${entry.model.id}`;
}

/**
 * @param {string} url
 * @returns {Promise<unknown>}
 */
async function readJson(url) {
  try {
    const response = await fetch(url);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/**
 * @param {Entry} entry
 */
async function loadChoices(entry) {
  const [library, list] = await Promise.all([readJson("/api/model-library"), readJson("/api/print-list")]);
  if (opened?.entry.id !== entry.id) return;
  drawChoices(entry, linksFrom(library, list));
  half.put("worklog-model");
  if (library === null && list === null) part("worklog-sheet-status").textContent = "Couldn't read your models and print list, so there's nothing new to link it to just now.";
}

/**
 * @param {Row} row
 */
function drawSent(row) {
  part("worklog-facts").replaceChildren(...entryFacts(row).map((fact) => made("li", "small", fact)));
  part("worklog-brain").hidden = row.sentAt !== null || shown?.brain !== true;
}

/**
 * @param {HTMLElement | null} from
 * @param {Row} row
 */
function openRow(from, row) {
  opened = row;
  removeAsked = false;
  const log = row.book === "log" ? row.entry : null;
  /** @type {HTMLInputElement} */ (part("worklog-title")).value = row.entry.title;
  part("worklog-sheet-title").textContent = kindOf(row);
  drawSent(row);
  const holder = part("worklog-picture");
  holder.replaceChildren();
  if (log !== null && log.print !== null && log.frame) {
    const picture = document.createElement("img");
    picture.className = "printer-camera-img";
    picture.alt = "The last picture the printer's camera took of this print";
    picture.src = `/api/printer/prints/${log.print.id}/frame`;
    holder.append(picture);
  }
  part("worklog-lapse").hidden = log === null || log.print === null || !log.inPast;
  /** @type {HTMLSelectElement} */ (part("worklog-worked")).value = row.worked ?? "";
  const wrong = part("worklog-wrong");
  wrong.replaceChildren(...(log === null ? [] : (shown?.wrong ?? [])).map((choice) => {
    const label = made("label", "worklog-choice", "");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = choice;
    box.checked = log?.wrong.includes(choice) === true;
    label.append(box, made("span", "", choice));
    return label;
  }));
  part("worklog-tag-row").hidden = log === null;
  /** @type {HTMLInputElement} */ (part("worklog-tag")).value = log?.tag ?? "";
  const suggest = part("worklog-suggest");
  suggest.hidden = log === null || log.suggest === null;
  suggest.textContent = log === null || log.suggest === null ? "" : `Use “${log.suggest}”`;
  suggest.dataset.tag = log?.suggest ?? "";
  const notes = /** @type {HTMLTextAreaElement} */ (part("worklog-notes"));
  notes.maxLength = log === null ? mostHandNotes : mostLogNotes;
  notes.value = row.entry.notes;
  drawPhotos(row);
  part("worklog-model-row").hidden = log === null || log.print === null;
  choices = [];
  if (log !== null) drawChoices(log, []);
  asOpened = { row, body: typed(row).body };
  part("worklog-remove").textContent = "Delete this entry";
  part("worklog-sheet-status").textContent = half.opened(`${row.book}:${row.entry.id}`) ? halfTypedWords : "";
  showWrong();
  if (log !== null && log.print !== null) void loadChoices(log);
  cardSheets?.open(/** @type {HTMLDialogElement} */ (part("worklog-sheet")), from);
}

function showWrong() {
  const worked = /** @type {HTMLSelectElement} */ (part("worklog-worked")).value;
  part("worklog-wrong").hidden = opened?.book !== "log" || (worked !== "no" && worked !== "partly");
}

/**
 * @param {Row} row
 * @returns {boolean}
 */
function onShow(row) {
  return /** @type {HTMLDialogElement} */ (part("worklog-sheet")).open && opened?.book === row.book && opened.entry.id === row.entry.id;
}

/**
 * @param {Row} row
 * @param {string} words
 */
function tell(row, words) {
  if (onShow(row)) part("worklog-sheet-status").textContent = words;
  else part("worklog-status").textContent = `${row.entry.title}: ${words}`;
}

/** @typedef {"open" | "gone" | "unread"} Opened */

/**
 * @param {string} print
 * @returns {Promise<Opened>}
 */
export async function openLoggedPrint(print) {
  return openFound((row) => row.book === "log" && row.entry.print?.id === print);
}

/**
 * @param {(row: Row) => boolean} wanted
 * @returns {Promise<Opened>}
 */
async function openFound(wanted) {
  const find = () => shown?.rows.find(wanted);
  let read = find() !== undefined || (await loadWorklog()) !== false;
  if (find() === undefined && (asked.words !== "" || asked.show !== null || (shown?.more ?? 0) > 0)) {
    asked.words = "";
    asked.show = null;
    showAll = true;
    /** @type {HTMLInputElement} */ (part("worklog-query")).value = "";
    read = (await loadWorklog()) !== false;
  }
  const row = find();
  if (row === undefined) return read ? "gone" : "unread";
  openRow(null, row);
  return "open";
}

/**
 * @param {string} id
 * @returns {Promise<Opened>}
 */
export async function openLoggedEntry(id) {
  const [book, entry] = id.split("/");
  return openFound((row) => row.book === book && row.entry.id === entry);
}

/**
 * @param {Row} row
 * @returns {import("./making.js").Piece}
 */
export function pieceOf(row) {
  return row.book === "log" && row.entry.print !== null ? { kind: "print", id: row.entry.print.id, name: row.entry.title } : { kind: "log", id: `${row.book}/${row.entry.id}`, name: row.entry.title };
}

/**
 * @param {LogRow} row
 * @returns {HTMLElement}
 */
function rowPicture(row) {
  const box = made("span", "worklog-thumb", "");
  const picture = document.createElement("img");
  picture.alt = "";
  picture.loading = "lazy";
  picture.src = /** @type {string} */ (row.picture);
  box.append(picture);
  if (row.pictures > 1) box.append(made("span", "worklog-thumbs", `+${row.pictures - 1}`));
  return box;
}

/**
 * @param {LogReply} reply
 */
export function showWorklog(reply) {
  shown = reply;
  if (reply.guest === true) shutSheet();
  const view = logView(reply, filter);
  part("worklog-guest").hidden = !view.guest;
  part("worklog-count").textContent = view.count;
  for (const id of ["notebook-new", "worklog-find", "worklog-tools"]) part(id).hidden = view.guest;
  for (const chip of /** @type {HTMLElement[]} */ ([...part("worklog-kinds").children])) {
    chip.setAttribute("aria-pressed", String((chip.dataset.show ?? "") === (asked.show ?? "")));
    const show = /** @type {Show | undefined} */ (chip.dataset.show);
    chip.textContent = show === undefined ? "All" : `${showWords[show]}${reply.guest === true ? "" : ` ${reply.counts[show]}`}`;
  }
  for (const [id, text] of /** @type {const} */ ([["worklog-empty", view.empty], ["worklog-damaged", view.damaged], ["worklog-none", view.none], ["worklog-unmarked", view.unmarked]])) {
    part(id).textContent = text;
    part(id).hidden = text === "";
  }
  const more = part("worklog-more");
  const all = view.rows.length + (filter === "all" ? reply.more : 0);
  more.hidden = all <= worklogShownFirst && reply.more === 0;
  more.textContent = showAll && reply.more === 0 ? "Show fewer" : filter === "all" ? `Show all ${all}` : reply.more === 0 ? `Show all ${all}` : "Look through all of them";
  const rows = reply.rows.filter((row) => passes(row, filter));
  part("worklog-rows").replaceChildren(...view.rows.slice(0, showAll ? view.rows.length : worklogShownFirst).map((row, index) => {
    const item = made("li", "", "");
    const button = /** @type {HTMLButtonElement} */ (made("button", "upkeep-row", ""));
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    const text = made("span", "upkeep-words", "");
    text.append(made("span", "printer-file-title", row.title), made("span", "printer-past-more", row.meta));
    if (row.picture !== null) button.append(rowPicture(row));
    button.append(text);
    if (row.chip !== "") button.append(made("span", `upkeep-chip upkeep-${row.tone}`, row.chip));
    button.addEventListener("click", () => openRow(button, rows[index]));
    item.append(button);
    return item;
  }));
  part("worklog-best-head").hidden = view.best.length === 0 && view.unmarked === "";
  const unfolded = new Set([...part("worklog-best").querySelectorAll("details")].filter((one) => one.open).map((one) => one.querySelector("summary")?.textContent));
  part("worklog-best").replaceChildren(...view.best.map((row) => {
    const item = made("li", "", "");
    const details = document.createElement("details");
    details.open = unfolded.has(row.line);
    details.append(made("summary", "worklog-best-line", row.line));
    const list = made("ul", "worklog-counted small", "");
    list.append(...(row.counted.length === 0 ? [made("li", "", "Nothing counted yet")] : row.counted.map((line) => made("li", "", line))));
    details.append(list);
    item.append(details);
    return item;
  }));
  const open = opened === null ? undefined : reply.rows.find((row) => row.book === opened?.book && row.entry.id === opened.entry.id);
  if (open !== undefined && /** @type {HTMLDialogElement} */ (part("worklog-sheet")).open) {
    opened = open;
    drawPhotos(open);
    drawSent(open);
  }
}

function hideEntries() {
  shown = null;
  part("worklog-count").textContent = "";
  for (const id of ["worklog-rows", "worklog-best"]) part(id).replaceChildren();
  for (const id of ["notebook-new", "worklog-find", "worklog-tools", "worklog-more", "worklog-best-head", "worklog-none", "worklog-unmarked", "worklog-empty", "worklog-damaged"]) part(id).hidden = true;
  shutSheet();
}

function shutSheet() {
  const sheet = /** @type {HTMLDialogElement} */ (part("worklog-sheet"));
  if (sheet.open) sheet.close();
}

export async function showNewestLogged() {
  asked.words = "";
  asked.show = null;
  filter = "all";
  showAll = false;
  /** @type {HTMLInputElement} */ (part("worklog-query")).value = "";
  /** @type {HTMLSelectElement} */ (part("worklog-filter")).value = "all";
  return loadWorklog();
}

/**
 * @returns {Promise<Response>}
 */
function ask() {
  const upto = showAll ? { upto: 2000 } : {};
  const show = asked.show === null ? {} : { show: asked.show };
  if (asked.words !== "") return fetch("/api/workshop-log/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: asked.words, ...show, ...upto }) });
  const query = new URLSearchParams(Object.entries({ ...show, ...upto }).map(([key, value]) => [key, String(value)])).toString();
  return fetch(`/api/workshop-log/all${query === "" ? "" : `?${query}`}`);
}

export async function loadWorklog() {
  const status = part("worklog-status");
  const run = ++asked.run;
  try {
    const response = await ask();
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (run !== asked.run) return null;
    if (!response.ok) {
      if (response.status === 423) hideEntries();
      sayLoad(status, `Couldn't load the workshop log: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
      return false;
    }
    if (!isLogReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showWorklog(reply);
    return true;
  } catch {
    if (run !== asked.run) return null;
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {Row} row
 * @returns {{ url: string, body: Record<string, unknown> }}
 */
function typed(row) {
  const worked = /** @type {HTMLSelectElement} */ (part("worklog-worked")).value;
  const title = /** @type {HTMLInputElement} */ (part("worklog-title")).value.trim();
  const notes = /** @type {HTMLTextAreaElement} */ (part("worklog-notes")).value;
  const said = { ...(title === "" ? {} : { title }), notes, worked: worked === "yes" || worked === "partly" || worked === "no" ? worked : null };
  if (row.book === "notebook") return { url: `/api/workshop-log/notebook/${row.entry.id}`, body: said };
  const tag = /** @type {HTMLInputElement} */ (part("worklog-tag")).value.trim();
  const wrong = [...part("worklog-wrong").querySelectorAll("input")].filter((box) => box.checked).map((box) => box.value);
  return { url: `/api/workshop-log/${row.entry.id}`, body: { ...said, tag: tag === "" ? null : tag, wrong: worked === "no" || worked === "partly" ? wrong : [], ...(row.entry.print === null ? {} : modelEdit(/** @type {HTMLSelectElement} */ (part("worklog-model")).value, row.entry.model, choices)) } };
}

async function save() {
  if (asOpened === null || bookOf(asOpened.row) === null) return;
  const button = /** @type {HTMLButtonElement} */ (part("worklog-save"));
  const was = asOpened.body;
  const { url, body } = typed(asOpened.row);
  const sent = half.sending();
  const changed = Object.fromEntries(Object.entries(body).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(was[key])));
  button.disabled = true;
  const done = Object.keys(changed).length === 0 ? /** @type {const} */ ({ ok: true }) : await send(url, "PUT", changed);
  button.disabled = false;
  const here = half.still(sent);
  if (!done.ok) {
    if (here) part("worklog-sheet-status").textContent = done.says;
    else part("worklog-status").textContent = `${done.says} ${openAgainWords}`;
    return;
  }
  half.saved(sent);
  if (here) /** @type {HTMLDialogElement} */ (part("worklog-sheet")).close();
  part("worklog-status").textContent = "Saved.";
  await loadWorklog();
}

async function toBrain() {
  const row = opened;
  const url = row === null ? null : bookOf(row);
  if (row === null || url === null) return;
  const button = /** @type {HTMLButtonElement} */ (part("worklog-brain"));
  button.disabled = true;
  const done = await send(`${url}/brain`, "POST");
  button.disabled = false;
  tell(row, done.ok ? "Sent to the brain's inbox, as it was last saved." : done.says);
  await loadWorklog();
}

async function remove() {
  const row = opened;
  const url = row === null ? null : changeOf(row);
  if (row === null || url === null) return;
  if (!removeAsked) {
    removeAsked = true;
    part("worklog-remove").textContent = "Tap again to delete it and its photos";
    return;
  }
  const done = await send(url, "DELETE");
  if (!done.ok) return tell(row, done.says);
  if (onShow(row)) shutSheet();
  part("worklog-status").textContent = "Entry deleted.";
  await loadWorklog();
}

/**
 * @param {Row} row
 * @param {string} photo
 */
async function removePhoto(row, photo) {
  const url = changeOf(row);
  if (url === null || !(row.book === "log" ? photoPattern : handPhotoPattern).test(photo)) return;
  const done = await send(`${url}/photos/${photo}`, "DELETE");
  tell(row, done.ok ? "Photo removed." : done.says);
  await loadWorklog();
}

/**
 * @param {HTMLInputElement} input
 */
async function addPhoto(input) {
  const file = input.files?.[0];
  input.value = "";
  const row = opened;
  const url = row === null ? null : bookOf(row);
  if (file === undefined || row === null || url === null) return;
  const canvas = /** @type {HTMLCanvasElement} */ (part("worklog-canvas"));
  tell(row, "Adding the photo…");
  try {
    const bitmap = await createImageBitmap(file);
    const drawn = drawnOn(bitmap, canvas, photoLongSide);
    bitmap.close();
    const jpeg = drawn ? await jpegOf(canvas) : null;
    wiped(canvas);
    if (jpeg === null) {
      return tell(row, "That picture couldn't be made into a photo the hub takes.");
    }
    const one = await photoSave(`${url}/photos`, file);
    const done = await send(`${url}/photos`, "POST", undefined, jpeg, keyUntilSaved(one));
    if (done.ok) saveAnswered(one);
    tell(row, done.ok ? "Photo added." : done.says);
  } catch {
    wiped(canvas);
    tell(row, "That file isn't a picture this phone can read.");
  }
  await loadWorklog();
}

let wired = false;

/**
 * @param {Sheets} sheets
 * @param {(id: string, from: HTMLElement) => Promise<"open" | "gone" | "unread">} [openPast]
 */
export function showWorklogCard(sheets, openPast) {
  part("worklog-card").hidden = false;
  if (wired) return;
  wired = true;
  cardSheets = sheets;
  playPast = openPast ?? playPast;
  part("worklog-kinds").replaceChildren(.../** @type {(Show | null)[]} */ ([null, ...Object.keys(showWords)]).map((show) => {
    const chip = /** @type {HTMLButtonElement} */ (made("button", "nb-chip", show === null ? "All" : showWords[show]));
    chip.type = "button";
    if (show !== null) chip.dataset.show = show;
    chip.setAttribute("aria-pressed", String(show === null));
    chip.addEventListener("click", () => {
      asked.show = show;
      showAll = false;
      void loadWorklog();
    });
    return chip;
  }));
  const words = /** @type {HTMLInputElement} */ (part("worklog-query"));
  const find = () => {
    if (words.value.trim() === asked.words) return;
    asked.words = words.value.trim();
    showAll = false;
    void loadWorklog();
  };
  part("worklog-search").addEventListener("submit", (event) => {
    event.preventDefault();
    find();
  });
  words.addEventListener("search", find);
  const pick = /** @type {HTMLSelectElement} */ (part("worklog-filter"));
  pick.addEventListener("change", () => {
    filter = pick.value === "worked" || pick.value === "not" || pick.value === "unmarked" ? pick.value : "all";
    if (shown !== null) showWorklog(shown);
  });
  part("worklog-more").addEventListener("click", () => {
    const waiting = (shown?.more ?? 0) > 0;
    showAll = waiting || !showAll;
    if (waiting) void loadWorklog();
    else if (shown !== null) showWorklog(shown);
  });
  part("worklog-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void save();
  });
  part("worklog-worked").addEventListener("change", showWrong);
  part("worklog-sheet").addEventListener("close", () => {
    if (!(/** @type {HTMLDialogElement} */ (part("worklog-sheet")).open)) half.shut();
  });
  const suggest = part("worklog-suggest");
  suggest.addEventListener("click", () => {
    /** @type {HTMLInputElement} */ (part("worklog-tag")).value = suggest.dataset.tag ?? "";
  });
  part("worklog-brain").addEventListener("click", () => void toBrain());
  part("worklog-project").addEventListener("click", () => {
    if (opened !== null) void addToProject(pieceOf(opened), part("worklog-project"));
  });
  part("worklog-remove").addEventListener("click", () => void remove());
  const file = /** @type {HTMLInputElement} */ (part("worklog-photo-file"));
  part("worklog-photo-add").addEventListener("click", () => file.click());
  file.addEventListener("change", () => void addPhoto(file));
  const lapse = part("worklog-lapse");
  lapse.addEventListener("click", () => {
    const row = opened;
    if (row === null || row.book !== "log" || row.entry.print === null) return;
    const { id } = row.entry.print;
    const sheet = /** @type {HTMLDialogElement} */ (part("worklog-sheet"));
    sheet.addEventListener("close", () => void playPast(id, part("worklog-card")).then((how) => {
      if (how !== "open") part("worklog-status").textContent = lapseWords[how];
    }), { once: true });
    sheet.close();
  });
}
