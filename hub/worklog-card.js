// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";
import { photoLongSide } from "./notebook.js";
import { drawnOn, jpegOf, wiped } from "./photo-in.js";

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
 * @typedef {{ guest?: true, damaged: boolean, count: number, entries: Entry[], more: number, best: Best, wrong: string[], most: { entries: number, photos: number, notes: number } }} LogReply
 * @typedef {"all" | "worked" | "not" | "unmarked"} Filter
 * @typedef {{ id: string, title: string, meta: string, chip: string, tone: "ok" | "warn" | "bad" | "quiet" }} LogRow
 * @typedef {{ line: string, counted: string[] }} BestLine
 * @typedef {{ kind: "library" | "list", id: string, title: string }} ModelLink
 * @typedef {{ value: string, label: string, link: ModelLink | null }} ModelChoice
 */

export const worklogEveryMs = 60_000;
export const worklogShownFirst = 6;
export const entryPattern = /^[0-9a-f]{12}$/;
export const photoPattern = /^[0-9a-f]{12}-[0-9a-f]{8}$/;
export const emptyWords = "Nothing logged yet. Each print gets an entry when it ends, and so does each board you build.";
export const damagedWords = "The hub couldn't read its workshop log, so nothing can be changed. Forget Your workshop log under What the hub knows about me to start again.";
export const workedWords = /** @type {const} */ ({ yes: "Worked", partly: "Partly", no: "Didn't work" });
export const resultWords = /** @type {const} */ ({ finished: "Finished", failed: "Failed", stopped: "Stopped", unknown: "Ended, the hub didn't see how" });
const hiddenCharacters = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" });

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
 * @param {unknown} reply
 * @returns {reply is LogReply}
 */
export function isLogReply(reply) {
  if (!isObject(reply) || (reply.guest !== undefined && reply.guest !== true) || typeof reply.damaged !== "boolean" || !numberOrNone(reply.count, 1000) || reply.count === null || !numberOrNone(reply.more, 1000) || reply.more === null) return false;
  const best = reply.best;
  if (!isObject(best) || !Array.isArray(best.filaments) || !Array.isArray(best.kinds) || !Array.isArray(best.picks) || [best.filaments, best.kinds, best.picks].some((rows) => rows.length > 100 || !rows.every(isRow)) || !(best.builds === null || isRow(best.builds))) return false;
  return Array.isArray(reply.entries) && reply.entries.length <= 100 && reply.entries.every(isEntry) && Array.isArray(reply.wrong) && reply.wrong.length <= 20 && reply.wrong.every((one) => words(one, 30));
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
 * @param {Entry} entry
 * @returns {LogRow}
 */
export function logRow(entry) {
  const when = day.format(new Date(entry.at));
  const about = entry.print === null ? "A board you built" : `${resultWords[entry.print.result]}${entry.print.minutes === null ? "" : ` in ${tookWords(entry.print.minutes)}`} · ${filamentWords(entry.print.filament)}`;
  return { id: entry.id, title: entry.title, meta: `${about} · ${when}`, chip: entry.worked === null ? "Did it work?" : workedWords[entry.worked], tone: entry.worked === null ? "quiet" : entry.worked === "yes" ? "ok" : entry.worked === "partly" ? "warn" : "bad" };
}

/**
 * @param {Entry} entry
 * @param {Filter} filter
 * @returns {boolean}
 */
export function passes(entry, filter) {
  return filter === "all" || (filter === "worked" && entry.worked === "yes") || (filter === "not" && (entry.worked === "no" || entry.worked === "partly")) || (filter === "unmarked" && entry.worked === null);
}

/**
 * @param {Entry} entry
 * @returns {string[]}
 */
export function entryFacts(entry) {
  /** @type {string[]} */
  const facts = [`${entry.kind === "print" ? "Ended" : "Logged"} on ${day.format(new Date(entry.at))}`];
  if (entry.print !== null) {
    const print = entry.print;
    facts.push(`${resultWords[print.result]}${print.minutes === null ? "" : ` in ${tookWords(print.minutes)}`}${print.plate === null ? "" : `, plate ${print.plate}`}`);
    const filament = filamentWords(print.filament);
    facts.push(`${filament.startsWith("filament not known") ? `F${filament.slice(1)}` : `Filament: ${filament}`}${print.grams === null ? ", grams not known" : `, ${Math.round(print.grams * 10) / 10} g`}`);
    facts.push(`Settings: ${entry.settingsLine ?? "settings not known"}`);
    const cost = entry.cost;
    if (cost !== null && (cost.electricityPence !== null || cost.filamentPence !== null)) facts.push(`Cost: ${cost.totalPence !== null ? `${moneyWords(cost.totalPence)} (electricity ${moneyWords(/** @type {number} */ (cost.electricityPence))}, filament ${moneyWords(/** @type {number} */ (cost.filamentPence))})` : cost.filamentPence !== null ? `filament ${moneyWords(cost.filamentPence)}, electricity not known` : `electricity ${moneyWords(/** @type {number} */ (cost.electricityPence))}, filament not known`}`);
    else facts.push("Cost: not known");
    if (print.name !== null && print.name !== entry.title) facts.push(`File: ${print.name}`);
  }
  if (entry.guide !== null) facts.push("Built with the hub's walk-through");
  if (entry.model !== null) facts.push(`${entry.model.kind === "library" ? "Model" : "On the print list"}: ${entry.model.title}${entry.model.by === "name" ? " (matched by its name)" : ""}`);
  return facts;
}

/**
 * @param {Best} best
 * @param {Entry[]} entries
 * @returns {BestLine[]}
 */
export function bestLines(best, entries) {
  /** @type {Map<string, string>} */
  const titles = new Map(entries.map((entry) => [entry.id, `${entry.title}: ${entry.worked === null ? "not marked" : workedWords[entry.worked].toLowerCase()}`]));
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
  const rows = reply.entries.filter((entry) => passes(entry, filter)).map(logRow);
  const unmarked = reply.best.unmarked;
  return { guest: false, count: reply.count === 0 ? "" : `${reply.count} ${reply.count === 1 ? "entry" : "entries"}`, empty: reply.count === 0 && !reply.damaged ? emptyWords : "", damaged: reply.damaged ? damagedWords : "", rows, none: reply.count > 0 && rows.length === 0 ? "Nothing in the log fits that." : "", best: bestLines(reply.best, reply.entries), unmarked: unmarked === 0 ? "" : `${unmarked} ${unmarked === 1 ? "entry isn't" : "entries aren't"} marked yet, so ${unmarked === 1 ? "it isn't" : "they aren't"} counted. Under ${reply.best.fewest} marked is too few to say.` };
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

/** @type {Sheets | null} */
let cardSheets = null;
/** @type {LogReply | null} */
let shown = null;
/** @type {Filter} */
let filter = "all";
let showAll = false;
/** @type {string | null} */
let openId = null;
let removeAsked = false;
/** @type {ModelChoice[]} */
let choices = [];
/** @type {(id: string, from: HTMLElement) => Promise<"open" | "gone" | "unread">} */
let playPast = async () => "gone";
const lapseWords = {
  gone: "That print isn't in Past prints on the Printer card any more, so its timelapse has gone.",
  unread: "Couldn't read the past prints just now, so the timelapse didn't open. Try again in a moment.",
};

/**
 * @param {string} url
 * @param {"POST" | "PUT" | "DELETE"} method
 * @param {unknown} [body]
 * @param {Blob} [photo]
 * @returns {Promise<{ ok: true, reply: unknown } | { ok: false, says: string }>}
 */
async function send(url, method, body, photo) {
  try {
    const response = await fetch(url, { method, ...(photo !== undefined ? { headers: { "Content-Type": "image/jpeg" }, body: photo } : body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return response.ok ? { ok: true, reply } : { ok: false, says: `Couldn't keep that: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.` };
  } catch {
    return { ok: false, says: "Couldn't reach the API." };
  }
}

/**
 * @param {Entry} entry
 */
function drawPhotos(entry) {
  part("worklog-photos").replaceChildren(...entry.photos.map((photo, index) => {
    const item = made("li", "worklog-photo", "");
    const picture = document.createElement("img");
    picture.alt = `Photo ${index + 1} of ${entry.title}`;
    picture.loading = "lazy";
    picture.src = `/api/workshop-log/photos/${photo}`;
    const remove = /** @type {HTMLButtonElement} */ (made("button", "lists-tick", "×"));
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove photo ${index + 1}`);
    remove.addEventListener("click", () => void removePhoto(entry.id, photo));
    item.append(picture, remove);
    return item;
  }));
  part("worklog-photo-add").hidden = entry.photos.length >= 6;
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
  if (openId !== entry.id) return;
  drawChoices(entry, linksFrom(library, list));
  if (library === null && list === null) part("worklog-sheet-status").textContent = "Couldn't read your models and print list, so there's nothing new to link it to just now.";
}

/**
 * @param {HTMLElement | null} from
 * @param {Entry} entry
 */
function openEntry(from, entry) {
  openId = entry.id;
  removeAsked = false;
  /** @type {HTMLInputElement} */ (part("worklog-title")).value = entry.title;
  part("worklog-sheet-title").textContent = entry.kind === "print" ? "A print" : "A build";
  part("worklog-facts").replaceChildren(...entryFacts(entry).map((fact) => made("li", "small", fact)));
  const holder = part("worklog-picture");
  holder.replaceChildren();
  if (entry.print !== null && entry.frame) {
    const picture = document.createElement("img");
    picture.className = "printer-camera-img";
    picture.alt = "The last picture the printer's camera took of this print";
    picture.src = `/api/printer/prints/${entry.print.id}/frame`;
    holder.append(picture);
  }
  part("worklog-lapse").hidden = entry.print === null || !entry.inPast;
  /** @type {HTMLSelectElement} */ (part("worklog-worked")).value = entry.worked ?? "";
  const wrong = part("worklog-wrong");
  wrong.replaceChildren(...(shown?.wrong ?? []).map((choice) => {
    const label = made("label", "worklog-choice", "");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = choice;
    box.checked = entry.wrong.includes(choice);
    label.append(box, made("span", "", choice));
    return label;
  }));
  wrong.hidden = entry.worked !== "no" && entry.worked !== "partly";
  /** @type {HTMLInputElement} */ (part("worklog-tag")).value = entry.tag ?? "";
  const suggest = part("worklog-suggest");
  suggest.hidden = entry.suggest === null;
  suggest.textContent = entry.suggest === null ? "" : `Use “${entry.suggest}”`;
  suggest.dataset.tag = entry.suggest ?? "";
  /** @type {HTMLTextAreaElement} */ (part("worklog-notes")).value = entry.notes;
  drawPhotos(entry);
  part("worklog-model-row").hidden = entry.print === null;
  choices = [];
  drawChoices(entry, []);
  part("worklog-remove").textContent = "Delete this entry";
  part("worklog-sheet-status").textContent = "";
  if (entry.print !== null) void loadChoices(entry);
  if (from !== null) cardSheets?.open(/** @type {HTMLDialogElement} */ (part("worklog-sheet")), from);
}

/**
 * @param {LogReply} reply
 */
export function showWorklog(reply) {
  shown = reply;
  const view = logView(reply, filter);
  part("worklog-guest").hidden = !view.guest;
  part("worklog-count").textContent = view.count;
  part("worklog-tools").hidden = view.guest || reply.damaged;
  part("worklog-build").hidden = view.guest || reply.damaged;
  for (const [id, text] of /** @type {const} */ ([["worklog-empty", view.empty], ["worklog-damaged", view.damaged], ["worklog-none", view.none], ["worklog-unmarked", view.unmarked]])) {
    part(id).textContent = text;
    part(id).hidden = text === "";
  }
  const more = part("worklog-more");
  more.hidden = view.rows.length <= worklogShownFirst;
  more.textContent = showAll ? "Show fewer" : `Show all ${view.rows.length}`;
  const entries = reply.entries.filter((entry) => passes(entry, filter));
  part("worklog-rows").replaceChildren(...view.rows.slice(0, showAll ? view.rows.length : worklogShownFirst).map((row, index) => {
    const item = made("li", "", "");
    const button = /** @type {HTMLButtonElement} */ (made("button", "upkeep-row", ""));
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    const text = made("span", "upkeep-words", "");
    text.append(made("span", "printer-file-title", row.title), made("span", "printer-past-more", row.meta));
    button.append(text, made("span", `upkeep-chip upkeep-${row.tone}`, row.chip));
    button.addEventListener("click", () => openEntry(button, entries[index]));
    item.append(button);
    return item;
  }));
  part("worklog-best-head").hidden = view.best.length === 0;
  part("worklog-best").replaceChildren(...view.best.map((row) => {
    const item = made("li", "", "");
    const details = document.createElement("details");
    details.append(made("summary", "worklog-best-line", row.line));
    const list = made("ul", "worklog-counted small", "");
    list.append(...(row.counted.length === 0 ? [made("li", "", "Nothing counted yet")] : row.counted.map((line) => made("li", "", line))));
    details.append(list);
    item.append(details);
    return item;
  }));
  const open = openId === null ? undefined : reply.entries.find((entry) => entry.id === openId);
  if (open !== undefined && /** @type {HTMLDialogElement} */ (part("worklog-sheet")).open) drawPhotos(open);
}

function hideEntries() {
  shown = null;
  part("worklog-count").textContent = "";
  for (const id of ["worklog-rows", "worklog-best"]) part(id).replaceChildren();
  for (const id of ["worklog-tools", "worklog-build", "worklog-more", "worklog-best-head", "worklog-none", "worklog-unmarked", "worklog-empty", "worklog-damaged"]) part(id).hidden = true;
  const sheet = /** @type {HTMLDialogElement} */ (part("worklog-sheet"));
  if (sheet.open) sheet.close();
}

export async function loadWorklog() {
  const status = part("worklog-status");
  try {
    const response = await fetch("/api/workshop-log");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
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
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @returns {{ title?: string, tag: string | null, notes: string, worked: Worked | null, wrong: string[], model?: ModelLink | null }}
 */
function typed() {
  const entry = shown?.entries.find((one) => one.id === openId);
  const worked = /** @type {HTMLSelectElement} */ (part("worklog-worked")).value;
  const title = /** @type {HTMLInputElement} */ (part("worklog-title")).value.trim();
  const tag = /** @type {HTMLInputElement} */ (part("worklog-tag")).value.trim();
  const wrong = [...part("worklog-wrong").querySelectorAll("input")].filter((box) => box.checked).map((box) => box.value);
  return { ...(title === "" ? {} : { title }), tag: tag === "" ? null : tag, notes: /** @type {HTMLTextAreaElement} */ (part("worklog-notes")).value, worked: worked === "yes" || worked === "partly" || worked === "no" ? worked : null, wrong: worked === "no" || worked === "partly" ? wrong : [], ...(entry === undefined || entry.print === null ? {} : modelEdit(/** @type {HTMLSelectElement} */ (part("worklog-model")).value, entry.model, choices)) };
}

async function save() {
  if (openId === null || !entryPattern.test(openId)) return;
  const button = /** @type {HTMLButtonElement} */ (part("worklog-save"));
  button.disabled = true;
  const done = await send(`/api/workshop-log/${openId}`, "PUT", typed());
  button.disabled = false;
  if (!done.ok) {
    part("worklog-sheet-status").textContent = done.says;
    return;
  }
  /** @type {HTMLDialogElement} */ (part("worklog-sheet")).close();
  part("worklog-status").textContent = "Saved.";
  await loadWorklog();
}

async function remove() {
  if (openId === null || !entryPattern.test(openId)) return;
  if (!removeAsked) {
    removeAsked = true;
    part("worklog-remove").textContent = "Tap again to delete it and its photos";
    return;
  }
  const done = await send(`/api/workshop-log/${openId}`, "DELETE");
  if (!done.ok) {
    part("worklog-sheet-status").textContent = done.says;
    return;
  }
  /** @type {HTMLDialogElement} */ (part("worklog-sheet")).close();
  part("worklog-status").textContent = "Entry deleted.";
  await loadWorklog();
}

/**
 * @param {string} id
 * @param {string} photo
 */
async function removePhoto(id, photo) {
  if (!entryPattern.test(id) || !photoPattern.test(photo)) return;
  const done = await send(`/api/workshop-log/${id}/photos/${photo}`, "DELETE");
  part("worklog-sheet-status").textContent = done.ok ? "Photo removed." : done.says;
  await loadWorklog();
}

/**
 * @param {HTMLInputElement} input
 */
async function addPhoto(input) {
  const file = input.files?.[0];
  input.value = "";
  const id = openId;
  const status = part("worklog-sheet-status");
  if (file === undefined || id === null || !entryPattern.test(id)) return;
  const canvas = /** @type {HTMLCanvasElement} */ (part("worklog-canvas"));
  status.textContent = "Adding the photo…";
  try {
    const bitmap = await createImageBitmap(file);
    const drawn = drawnOn(bitmap, canvas, photoLongSide);
    bitmap.close();
    const jpeg = drawn ? await jpegOf(canvas) : null;
    wiped(canvas);
    if (jpeg === null) {
      status.textContent = "That picture couldn't be made into a photo the hub takes.";
      return;
    }
    const done = await send(`/api/workshop-log/${id}/photos`, "POST", undefined, jpeg);
    status.textContent = done.ok ? "Photo added." : done.says;
  } catch {
    wiped(canvas);
    status.textContent = "That file isn't a picture this phone can read.";
  }
  await loadWorklog();
}

async function logBuild() {
  const input = /** @type {HTMLInputElement} */ (part("worklog-build-title"));
  const title = input.value.trim();
  if (title === "") return;
  const done = await send("/api/workshop-log", "POST", { title });
  part("worklog-status").textContent = done.ok ? "Logged. Tap it to say whether it worked and add photos." : done.says;
  if (done.ok) input.value = "";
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
  const pick = /** @type {HTMLSelectElement} */ (part("worklog-filter"));
  pick.addEventListener("change", () => {
    filter = pick.value === "worked" || pick.value === "not" || pick.value === "unmarked" ? pick.value : "all";
    if (shown !== null) showWorklog(shown);
  });
  part("worklog-more").addEventListener("click", () => {
    showAll = !showAll;
    if (shown !== null) showWorklog(shown);
  });
  part("worklog-build").addEventListener("submit", (event) => {
    event.preventDefault();
    void logBuild();
  });
  part("worklog-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void save();
  });
  part("worklog-worked").addEventListener("change", () => {
    const worked = /** @type {HTMLSelectElement} */ (part("worklog-worked")).value;
    part("worklog-wrong").hidden = worked !== "no" && worked !== "partly";
  });
  const suggest = part("worklog-suggest");
  suggest.addEventListener("click", () => {
    /** @type {HTMLInputElement} */ (part("worklog-tag")).value = suggest.dataset.tag ?? "";
  });
  part("worklog-remove").addEventListener("click", () => void remove());
  const file = /** @type {HTMLInputElement} */ (part("worklog-photo-file"));
  part("worklog-photo-add").addEventListener("click", () => file.click());
  file.addEventListener("change", () => void addPhoto(file));
  const lapse = part("worklog-lapse");
  lapse.addEventListener("click", () => {
    const entry = shown?.entries.find((one) => one.id === openId);
    if (entry === undefined || entry.print === null) return;
    const { id } = entry.print;
    const sheet = /** @type {HTMLDialogElement} */ (part("worklog-sheet"));
    sheet.addEventListener("close", () => void playPast(id, part("worklog-card")).then((how) => {
      if (how !== "open") part("worklog-status").textContent = lapseWords[how];
    }), { once: true });
    sheet.close();
  });
}
