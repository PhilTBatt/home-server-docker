// @ts-check
import { createHalfTyped, halfTypedWords, openAgainWords, saveWaitMs, stillTypingWords } from "./half-typed.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { createFormKey, saveKeyHeader } from "./save-key.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 * @typedef {{ at: string, print: string | null, grams: number | null, left: number, pence: number | null, why: "print" | "part print" | "by hand" | "not known" }} SpoolUse
 * @typedef {{ id: string, type: string, colour: { name: string, hex: string }, brand: string | null, pricePence: number | null, bought: string | null, shop: string | null, gramsNew: number, gramsLeft: number, boxed: boolean, since: string, on: string | null, added: string, outMinutes: number | null, limitHours: number | null, dry: boolean, perKg: number | null, printerPercent: number | null, uses: SpoolUse[] }} Spool
 * @typedef {{ at: string, label: string, type: string | null, colour: string | null, printerPercent: number | null, active: boolean, spool: string | null, suggest: string | null }} Position
 * @typedef {{ state: "no sensor" | "quiet" | "fine" | "damp", humidity: number | null, temp: number | null, at: string | null, above: number, dampSince: string | null, line: string }} Box
 * @typedef {{ type: string, grams: number, spools: number, low: boolean, guide: number | null, guideFrom: "paid" | "typical" | null, watched: boolean }} TypeStock
 * @typedef {{ print: string, at: string, grams: number | null, why: "print" | "part print" | "not known" }} Uncounted
 * @typedef {{ guest?: true, damaged: boolean, spools: Spool[], positions: Position[], uncounted: Uncounted[], box: Box | null, types: TypeStock[], lowGrams: number, deals: boolean }} FilamentReply
 * @typedef {{ id: string, hex: string, title: string, meta: string, chip: string, tone: "bad" | "warn" | "ok" | "quiet" }} SpoolRow
 * @typedef {{ type: string, colour: { name: string, hex: string }, brand: string | null, pricePence: number | null, bought: string | null, shop: string | null, gramsNew: number, gramsLeft: number }} SpoolFields
 * @typedef {{ print: string, words: string, choices: { value: string, label: string }[] }} Missed
 */

export const filamentEveryMs = 60_000;
export const filamentMost = 100;
export const idPattern = /^[0-9a-f]{8}$/;
export const printPattern = /^[0-9a-f]{12}$/;
export const leastGramsNew = 50;
export const leaveUncounted = "none";
export const positionPattern = /^(external|ams-[0-3]-[0-3])$/;
export const emptyWords = "No spools yet. Add the ones you have and the hub keeps count as you print.";
export const damagedWords = "The hub couldn't read its filament list, so nothing can be changed. Forget Your filament under What the hub knows about me to start again.";
const hexPattern = /^#[0-9A-F]{6}$/;
const typePattern = /^[A-Za-z0-9][A-Za-z0-9 +_.-]{0,23}$/;
const wordsPattern = /^[A-Za-z0-9][A-Za-z0-9 .,&'()+_/-]{0,39}$/;
const whys = ["print", "part print", "by hand", "not known"];
const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });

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
function amount(value, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function amountOrNone(value, most) {
  return value === null || amount(value, most);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function when(value) {
  return typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function wordsOrNone(value) {
  return value === null || (typeof value === "string" && wordsPattern.test(value));
}

/**
 * @param {unknown} value
 * @returns {value is SpoolUse}
 */
function isUse(value) {
  return isObject(value) && when(value.at) && (value.print === null || (typeof value.print === "string" && printPattern.test(value.print))) && amountOrNone(value.grams, 10_000) && amount(value.left, 10_000) && amountOrNone(value.pence, 100_000) && typeof value.why === "string" && whys.includes(value.why);
}

/**
 * @param {unknown} value
 * @returns {value is Spool}
 */
function isSpool(value) {
  if (!isObject(value) || typeof value.id !== "string" || !idPattern.test(value.id) || typeof value.type !== "string" || !typePattern.test(value.type)) return false;
  const colour = value.colour;
  if (!isObject(colour) || typeof colour.name !== "string" || !wordsPattern.test(colour.name) || typeof colour.hex !== "string" || !hexPattern.test(colour.hex)) return false;
  if (!wordsOrNone(value.brand) || !wordsOrNone(value.shop) || !amountOrNone(value.pricePence, 100_000) || !(value.bought === null || (typeof value.bought === "string" && /^\d{4}-\d\d-\d\d$/.test(value.bought)))) return false;
  if (!amount(value.gramsNew, 10_000) || !amount(value.gramsLeft, 10_000) || typeof value.boxed !== "boolean" || !when(value.since) || !(value.on === null || (typeof value.on === "string" && positionPattern.test(value.on)))) return false;
  if (!amountOrNone(value.outMinutes, 100_000_000) || !amountOrNone(value.limitHours, 100_000) || typeof value.dry !== "boolean" || !amountOrNone(value.perKg, 1000) || !amountOrNone(value.printerPercent, 100)) return false;
  return Array.isArray(value.uses) && value.uses.length <= 200 && value.uses.every(isUse);
}

/**
 * @param {unknown} value
 * @returns {value is Uncounted}
 */
function isUncounted(value) {
  return isObject(value) && typeof value.print === "string" && printPattern.test(value.print) && when(value.at) && amountOrNone(value.grams, 10_000) && typeof value.why === "string" && whys.includes(value.why);
}

/**
 * @param {unknown} value
 * @returns {value is Position}
 */
function isPosition(value) {
  if (!isObject(value) || typeof value.at !== "string" || !positionPattern.test(value.at) || typeof value.label !== "string" || !/^[A-Za-z0-9 ]{1,30}$/.test(value.label)) return false;
  if (!(value.type === null || (typeof value.type === "string" && typePattern.test(value.type))) || !(value.colour === null || (typeof value.colour === "string" && hexPattern.test(value.colour)))) return false;
  return amountOrNone(value.printerPercent, 100) && typeof value.active === "boolean" && [value.spool, value.suggest].every((id) => id === null || (typeof id === "string" && idPattern.test(id)));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isBox(value) {
  if (value === null) return true;
  return isObject(value) && typeof value.state === "string" && ["no sensor", "quiet", "fine", "damp"].includes(value.state) && amountOrNone(value.humidity, 100) && (value.temp === null || (typeof value.temp === "number" && Number.isFinite(value.temp) && value.temp > -60 && value.temp < 120)) && amount(value.above, 100) && typeof value.line === "string" && value.line.length <= 200;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isType(value) {
  return isObject(value) && typeof value.type === "string" && typePattern.test(value.type) && amount(value.grams, 1_000_000) && typeof value.low === "boolean" && amountOrNone(value.guide, 1000) && typeof value.watched === "boolean" && (value.guideFrom === null || value.guideFrom === "paid" || value.guideFrom === "typical");
}

/**
 * @param {unknown} reply
 * @returns {reply is FilamentReply}
 */
export function isFilamentReply(reply) {
  if (!isObject(reply) || (reply.guest !== undefined && reply.guest !== true) || typeof reply.damaged !== "boolean" || typeof reply.deals !== "boolean" || !amount(reply.lowGrams, 5000)) return false;
  return Array.isArray(reply.spools) && reply.spools.length <= filamentMost && reply.spools.every(isSpool) && Array.isArray(reply.positions) && reply.positions.length <= 20 && reply.positions.every(isPosition) && Array.isArray(reply.uncounted) && reply.uncounted.length <= 20 && reply.uncounted.every(isUncounted) && isBox(reply.box) && Array.isArray(reply.types) && reply.types.length <= filamentMost && reply.types.every(isType);
}

/**
 * @param {number} grams
 * @returns {string}
 */
export function gramsWords(grams) {
  return grams >= 1000 ? `${Math.round(grams / 10) / 100} kg` : `${Math.round(grams)} g`;
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function outWords(minutes) {
  if (minutes < 60) return "out for under an hour";
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `out for ${hours} hour${hours === 1 ? "" : "s"}`;
  return `out for ${Math.floor(hours / 24)} days`;
}

/**
 * @param {Spool} spool
 * @param {Position[]} positions
 * @param {number} lowGrams
 * @returns {SpoolRow}
 */
export function spoolRow(spool, positions, lowGrams) {
  const place = spool.on !== null ? `on the printer${spool.on === "external" ? "" : ` (${positions.find((one) => one.at === spool.on)?.label ?? "AMS"})`}` : spool.boxed ? "in the box" : "out of the box";
  const out = spool.outMinutes === null ? "" : ` · ${outWords(spool.outMinutes)}`;
  const own = spool.printerPercent === null ? "" : ` · the printer says ${spool.printerPercent}%`;
  const chip = spool.dry ? "Dry it" : spool.gramsLeft === 0 ? "Empty" : spool.gramsLeft < lowGrams ? "Low" : spool.on !== null ? "Loaded" : "";
  return { id: spool.id, hex: spool.colour.hex, title: `${spool.colour.name} ${spool.type}${spool.brand === null ? "" : ` · ${spool.brand}`}`, meta: `${gramsWords(spool.gramsLeft)} left of ${gramsWords(spool.gramsNew)}${own} · ${place}${out}`, chip, tone: spool.dry ? "bad" : chip === "Low" || chip === "Empty" ? "warn" : chip === "Loaded" ? "ok" : "quiet" };
}

/**
 * @param {Box | null} box
 * @returns {string}
 */
export function boxWords(box) {
  if (box === null) return "";
  if (box.state === "no sensor" || box.state === "quiet" || box.humidity === null) return box.line;
  return `Filament box: ${Math.round(box.humidity)}% humidity${box.temp === null ? "" : `, ${Math.round(box.temp * 10) / 10}°C`}. ${box.line}.`;
}

/**
 * @param {FilamentReply} reply
 * @returns {string[]}
 */
export function lowWords(reply) {
  return reply.types.filter((one) => one.low).map((one) => {
    const start = `${one.type} is running low: ${gramsWords(one.grams)} left`;
    if (!reply.deals) return `${start}.`;
    return one.guide === null ? `${start}. Give a ${one.type} spool the price you paid and the deal watcher can look for a cheap one.` : `${start}. The deal watcher is handed a search for it, with £${one.guide.toFixed(2)} a kilo as the guide (${one.guideFrom === "paid" ? "what you've paid" : "a typical price"}).`;
  });
}

/**
 * @param {FilamentReply} reply
 * @returns {{ at: string, spool: string, words: string } | null}
 */
export function suggestion(reply) {
  for (const position of reply.positions) {
    const spool = position.suggest === null ? undefined : reply.spools.find((one) => one.id === position.suggest);
    if (spool !== undefined && position.type !== null) return { at: position.at, spool: spool.id, words: `The printer says ${position.type} is in ${position.label.toLowerCase()}, and one spool matches its colour: ${spool.colour.name} ${spool.type}. Is that the one?` };
  }
  return null;
}

/**
 * @param {FilamentReply} reply
 * @returns {Missed | null}
 */
export function missedView(reply) {
  const missed = reply.uncounted[0];
  if (missed === undefined || reply.damaged || reply.spools.length === 0) return null;
  const more = reply.uncounted.length - 1;
  const at = new Date(missed.at);
  return {
    print: missed.print,
    words: `The print that ended on ${day.format(at)} at ${clock.format(at)} (${missed.grams === null ? "grams not known" : gramsWords(missed.grams)}) went uncounted: the hub couldn't tell which spool it came off.${more === 0 ? "" : ` ${more} more ${more === 1 ? "is" : "are"} waiting after it.`}`,
    choices: [{ value: "", label: "Pick the spool" }, ...reply.spools.map((spool) => ({ value: spool.id, label: `${spool.colour.name} ${spool.type}${spool.brand === null ? "" : ` · ${spool.brand}`}, ${gramsWords(spool.gramsLeft)} left` })), { value: leaveUncounted, label: "Leave it uncounted" }],
  };
}

/**
 * @param {FilamentReply} reply
 * @returns {{ guest: boolean, count: string, box: string, empty: string, damaged: string, low: string[], rows: SpoolRow[], suggest: ReturnType<typeof suggestion>, missed: Missed | null }}
 */
export function filamentView(reply) {
  if (reply.guest === true) return { guest: true, count: "", box: "", empty: "", damaged: "", low: [], rows: [], suggest: null, missed: null };
  const total = reply.spools.reduce((sum, one) => sum + one.gramsLeft, 0);
  return { guest: false, count: reply.spools.length === 0 ? "" : `${reply.spools.length} spool${reply.spools.length === 1 ? "" : "s"} · ${gramsWords(total)}`, box: boxWords(reply.box), empty: reply.spools.length === 0 && !reply.damaged ? emptyWords : "", damaged: reply.damaged ? damagedWords : "", low: lowWords(reply), rows: reply.spools.map((spool) => spoolRow(spool, reply.positions, reply.lowGrams)), suggest: reply.damaged ? null : suggestion(reply), missed: missedView(reply) };
}

/**
 * @param {SpoolUse} use
 * @returns {string}
 */
export function useWords(use) {
  const date = day.format(new Date(use.at));
  if (use.why === "by hand") return `${date}: set by hand to ${gramsWords(use.left)}`;
  if (use.why === "not known" || use.grams === null) return `${date}: a print whose grams the hub didn't know, so the count was left alone`;
  return `${date}: ${use.why === "part print" ? "part of a print" : "a print"} took ${Math.round(use.grams * 10) / 10} g${use.pence === null ? "" : ` (${use.pence < 100 ? `${Math.round(use.pence)}p` : `£${(use.pence / 100).toFixed(2)}`})`}, leaving ${gramsWords(use.left)}`;
}

/**
 * @param {Record<"type" | "name" | "hex" | "brand" | "price" | "bought" | "shop" | "gramsNew" | "gramsLeft", string>} typed
 * @returns {{ ok: true, fields: SpoolFields } | { ok: false, says: string }}
 */
export function fieldsOf(typed) {
  const type = typed.type.trim();
  const name = typed.name.trim();
  const hex = typed.hex.trim().toUpperCase();
  const brand = typed.brand.trim();
  const shop = typed.shop.trim();
  if (!typePattern.test(type)) return { ok: false, says: "Give the type in plain letters, like PLA or PETG." };
  if (!wordsPattern.test(name)) return { ok: false, says: "Give the colour a plain name, like White." };
  if (!hexPattern.test(hex)) return { ok: false, says: "Pick the colour." };
  if (brand !== "" && !wordsPattern.test(brand)) return { ok: false, says: "The brand takes plain letters and numbers, 40 at most." };
  if (shop !== "" && !wordsPattern.test(shop)) return { ok: false, says: "Where you bought it takes plain letters and numbers, 40 at most." };
  const price = typed.price.trim() === "" ? null : Number(typed.price);
  if (price !== null && !(Number.isFinite(price) && price >= 0 && price <= 1000)) return { ok: false, says: "The price is in pounds, like 18 or 15.30." };
  const bought = typed.bought.trim();
  if (bought !== "" && !/^\d{4}-\d\d-\d\d$/.test(bought)) return { ok: false, says: "Pick the day you bought it, or leave it empty." };
  const gramsNew = typed.gramsNew.trim() === "" ? 1000 : Number(typed.gramsNew);
  if (!(Number.isFinite(gramsNew) && gramsNew >= leastGramsNew && gramsNew <= 10_000)) return { ok: false, says: `Grams when new is in grams, from ${leastGramsNew} to 10000: a 1 kg spool is 1000.` };
  const gramsLeft = typed.gramsLeft.trim() === "" ? gramsNew : Number(typed.gramsLeft);
  if (!(Number.isFinite(gramsLeft) && gramsLeft >= 0 && gramsLeft <= gramsNew)) return { ok: false, says: "Grams left is a number from 0 up to its grams when new." };
  return { ok: true, fields: { type, colour: { name, hex }, brand: brand === "" ? null : brand, pricePence: price === null ? null : Math.round(price * 100), bought: bought === "" ? null : bought, shop: shop === "" ? null : shop, gramsNew, gramsLeft } };
}

/**
 * @param {Spool | null} spool
 * @param {Position[]} positions
 * @returns {{ value: string, label: string }[]}
 */
export function whereChoices(spool, positions) {
  const places = positions.length === 0 ? [{ at: "external", label: "The spool holder" }] : positions;
  return [{ value: "box", label: "In the box" }, { value: "out", label: "Out of the box" }, ...places.map((one) => ({ value: one.at, label: places.length === 1 ? "On the printer now" : `On the printer now: ${one.label}` }))];
}

/**
 * @param {Spool | null} spool
 * @returns {string}
 */
export function whereOf(spool) {
  return spool === null || (spool.boxed && spool.on === null) ? "box" : (spool.on ?? "out");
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
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function input(id) {
  return /** @type {HTMLInputElement} */ (part(id));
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
/** @type {FilamentReply | null} */
let shown = null;
/** @type {string | null} */
let editing = null;
let leftAsOpened = "";
let removeAsked = false;
const formKey = createFormKey();
const typed = createHalfTyped(() => ["type", "colour-name", "colour-hex", "brand", "price", "bought", "shop", "grams-new", "grams-left", "where"].map((one) => input(`filament-${one}`)));
/** @type {FilamentReply} */
const hidden = { guest: true, damaged: false, spools: [], positions: [], uncounted: [], box: null, types: [], lowGrams: 0, deals: false };

/**
 * @param {HTMLElement} from
 * @param {Spool | null} spool
 */
function openSpool(from, spool) {
  editing = spool?.id ?? null;
  removeAsked = false;
  part("filament-sheet-title").textContent = spool === null ? "New spool" : `${spool.colour.name} ${spool.type}`;
  input("filament-type").value = spool?.type ?? "PLA";
  input("filament-colour-name").value = spool?.colour.name ?? "";
  input("filament-colour-hex").value = (spool?.colour.hex ?? "#FFFFFF").toLowerCase();
  input("filament-brand").value = spool?.brand ?? "";
  input("filament-price").value = spool?.pricePence === null || spool === null ? "" : (spool.pricePence / 100).toFixed(2);
  input("filament-bought").value = spool?.bought ?? "";
  input("filament-shop").value = spool?.shop ?? "";
  input("filament-grams-new").value = String(spool?.gramsNew ?? 1000);
  leftAsOpened = spool === null ? "" : String(spool.gramsLeft);
  input("filament-grams-left").value = leftAsOpened;
  const where = /** @type {HTMLSelectElement} */ (part("filament-where"));
  where.replaceChildren(...whereChoices(spool, shown?.positions ?? []).map((choice) => {
    const option = /** @type {HTMLOptionElement} */ (made("option", "", choice.label));
    option.value = choice.value;
    return option;
  }));
  where.value = whereOf(spool);
  part("filament-own").textContent = spool === null || spool.printerPercent === null ? "" : `The printer's own figure for this spool is ${spool.printerPercent}%. The grams here are the hub's count, and the two aren't mixed.`;
  part("filament-own").hidden = part("filament-own").textContent === "";
  part("filament-limit").textContent = spool === null || spool.limitHours === null ? "" : `${spool.type} soaks up water: the hub pings once it's been out for ${spool.limitHours >= 48 ? `${Math.round(spool.limitHours / 24)} days` : `${spool.limitHours} hours`} (the hub's guess, not a maker's figure).`;
  part("filament-limit").hidden = part("filament-limit").textContent === "";
  part("filament-uses").replaceChildren(...(spool?.uses ?? []).map((use) => made("li", "", useWords(use))));
  part("filament-uses-head").hidden = spool === null || spool.uses.length === 0;
  const remove = part("filament-remove");
  remove.hidden = spool === null;
  remove.textContent = "Remove this spool";
  part("filament-save").textContent = spool === null ? "Add the spool" : "Save";
  part("filament-sheet-status").textContent = typed.opened(spool?.id ?? "new") ? halfTypedWords : "";
  cardSheets?.open(/** @type {HTMLDialogElement} */ (part("filament-sheet")), from);
}

/**
 * @param {Missed | null} missed
 */
function drawMissed(missed) {
  const box = part("filament-missed");
  const pick = /** @type {HTMLSelectElement} */ (part("filament-missed-spool"));
  const picked = box.dataset.print === missed?.print ? pick.value : "";
  box.hidden = missed === null;
  box.dataset.print = missed?.print ?? "";
  part("filament-missed-words").textContent = missed?.words ?? "";
  pick.replaceChildren(...(missed?.choices ?? []).map((choice) => {
    const option = /** @type {HTMLOptionElement} */ (made("option", "", choice.label));
    option.value = choice.value;
    return option;
  }));
  pick.value = missed?.choices.some((choice) => choice.value === picked) === true ? picked : "";
}

/**
 * @param {FilamentReply} reply
 */
export function showFilament(reply) {
  shown = reply;
  const view = filamentView(reply);
  part("filament-guest").hidden = !view.guest;
  part("filament-count").textContent = view.count;
  part("filament-add").hidden = view.guest || reply.damaged;
  for (const [id, text] of /** @type {const} */ ([["filament-box", view.box], ["filament-empty", view.empty], ["filament-damaged", view.damaged]])) {
    part(id).textContent = text;
    part(id).hidden = text === "";
  }
  part("filament-low").replaceChildren(...view.low.map((line) => made("li", "", line)));
  part("filament-low").hidden = view.low.length === 0;
  part("filament-suggest").hidden = view.suggest === null;
  part("filament-suggest-words").textContent = view.suggest?.words ?? "";
  drawMissed(view.missed);
  part("filament-rows").replaceChildren(...view.rows.map((row, index) => {
    const item = made("li", "", "");
    const button = /** @type {HTMLButtonElement} */ (made("button", "upkeep-row", ""));
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    const swatch = made("span", "printer-swatch filament-swatch", "");
    swatch.style.background = row.hex;
    swatch.setAttribute("aria-hidden", "true");
    const text = made("span", "upkeep-words", "");
    text.append(made("span", "printer-file-title", row.title), made("span", "printer-past-more", row.meta));
    button.append(swatch, text);
    if (row.chip !== "") button.append(made("span", `upkeep-chip upkeep-${row.tone}`, row.chip));
    button.addEventListener("click", () => openSpool(button, reply.spools[index]));
    item.append(button);
    return item;
  }));
}

export async function loadFilament() {
  const status = part("filament-status");
  try {
    const response = await fetch("/api/filament");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 423) {
        showFilament(hidden);
        /** @type {HTMLDialogElement} */ (part("filament-sheet")).close();
      }
      sayLoad(status, `Couldn't load the filament: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
      return false;
    }
    if (!isFilamentReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showFilament(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {string} url
 * @param {"POST" | "PUT" | "DELETE"} method
 * @param {unknown} [body]
 * @param {string} [key]
 * @returns {Promise<{ ok: true, reply: unknown } | { ok: false, says: string }>}
 */
async function send(url, method, body, key) {
  try {
    const response = await fetch(url, { method, signal: within(saveWaitMs), ...(body === undefined ? {} : { headers: { "Content-Type": "application/json", ...(key === undefined ? {} : { [saveKeyHeader]: key }) }, body: JSON.stringify(body) }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return response.ok ? { ok: true, reply } : { ok: false, says: `Couldn't keep that: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.` };
  } catch {
    return { ok: false, says: "Couldn't reach the API." };
  }
}

/**
 * @param {string} id
 * @param {string} where
 * @returns {Promise<{ ok: true, reply: unknown } | { ok: false, says: string }>}
 */
function place(id, where) {
  return where === "box" || where === "out" ? send(`/api/filament/spools/${id}/box`, "POST", { boxed: where === "box" }) : send(`/api/filament/spools/${id}/on`, "POST", { on: where });
}

async function save() {
  const status = part("filament-sheet-status");
  const read = fieldsOf({ type: input("filament-type").value, name: input("filament-colour-name").value, hex: input("filament-colour-hex").value, brand: input("filament-brand").value, price: input("filament-price").value, bought: input("filament-bought").value, shop: input("filament-shop").value, gramsNew: input("filament-grams-new").value, gramsLeft: input("filament-grams-left").value });
  if (!read.ok) {
    status.textContent = read.says;
    return;
  }
  const { gramsLeft: _left, ...untouched } = read.fields;
  const fields = editing !== null && input("filament-grams-left").value === leftAsOpened ? untouched : read.fields;
  const where = /** @type {HTMLSelectElement} */ (part("filament-where")).value;
  const button = /** @type {HTMLButtonElement} */ (part("filament-save"));
  const id = editing;
  const sent = typed.sending();
  button.disabled = true;
  const kept = id === null ? await send("/api/filament/spools", "POST", read.fields, formKey.keyFor(JSON.stringify([read.fields, where]))) : idPattern.test(id) ? await send(`/api/filament/spools/${id}`, "PUT", fields) : { ok: /** @type {const} */ (false), says: "That spool has gone." };
  const made = kept.ok && isObject(kept.reply) && isObject(kept.reply.spool) && typeof kept.reply.spool.id === "string" && idPattern.test(kept.reply.spool.id) ? kept.reply.spool.id : null;
  const now = kept.ok && isObject(kept.reply) && isObject(kept.reply.spool) ? /** @type {Spool} */ (/** @type {unknown} */ (kept.reply.spool)) : null;
  const moved = kept.ok && made !== null && where !== whereOf(now) && (where === "box" || where === "out" || positionPattern.test(where)) ? await place(made, where) : kept;
  button.disabled = false;
  const here = typed.still(sent);
  if (!moved.ok && (here || id !== null || !kept.ok)) {
    if (here) status.textContent = moved.says;
    else part("filament-status").textContent = `${moved.says} ${openAgainWords}`;
    await loadFilament();
    return;
  }
  if (id === null) formKey.answered();
  typed.saved(sent);
  if (here) /** @type {HTMLDialogElement} */ (part("filament-sheet")).close();
  else if (id === null && typed.reopened(sent)) status.textContent = stillTypingWords;
  part("filament-status").textContent = id === null ? "Spool added." : "Saved.";
  await loadFilament();
  if (!moved.ok) part("filament-status").textContent = `Spool added, but where it is may not be saved. ${moved.says} Open the spool to check.`;
}

async function remove() {
  const button = part("filament-remove");
  const id = editing;
  if (id === null || !idPattern.test(id)) return;
  if (!removeAsked) {
    removeAsked = true;
    button.textContent = "Tap again to remove it and its history";
    return;
  }
  const done = await send(`/api/filament/spools/${id}`, "DELETE");
  if (!done.ok) {
    part(editing === id ? "filament-sheet-status" : "filament-status").textContent = done.says;
    return;
  }
  if (editing === id) /** @type {HTMLDialogElement} */ (part("filament-sheet")).close();
  part("filament-status").textContent = "Spool removed.";
  await loadFilament();
}

async function acceptSuggestion() {
  const found = shown === null ? null : suggestion(shown);
  if (found === null || !idPattern.test(found.spool) || !positionPattern.test(found.at)) return;
  const done = await place(found.spool, found.at);
  part("filament-status").textContent = done.ok ? "Marked as on the printer." : done.says;
  await loadFilament();
}

async function countMissed() {
  const print = part("filament-missed").dataset.print ?? "";
  const picked = /** @type {HTMLSelectElement} */ (part("filament-missed-spool")).value;
  const status = part("filament-status");
  if (!printPattern.test(print)) return;
  if (picked !== leaveUncounted && !idPattern.test(picked)) {
    status.textContent = "Pick the spool that print came off, or Leave it uncounted.";
    return;
  }
  const done = await send(`/api/filament/prints/${print}/spool`, "POST", { spool: picked === leaveUncounted ? null : picked });
  status.textContent = !done.ok ? done.says : picked === leaveUncounted ? "Left uncounted." : "Counted: that print is on the spool's history now.";
  await loadFilament();
}

let wired = false;

/**
 * @param {boolean} on
 * @param {Sheets} sheets
 */
export function showFilamentCard(on, sheets) {
  part("filament-card").hidden = !on;
  if (wired || !on) return;
  wired = true;
  cardSheets = sheets;
  const add = part("filament-add");
  add.addEventListener("click", () => openSpool(add, null));
  part("filament-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void save();
  });
  part("filament-remove").addEventListener("click", () => void remove());
  part("filament-sheet").addEventListener("close", () => {
    if (/** @type {HTMLDialogElement} */ (part("filament-sheet")).open) return;
    typed.shut();
    formKey.closed();
    editing = null;
  });
  part("filament-suggest-yes").addEventListener("click", () => void acceptSuggestion());
  part("filament-missed-save").addEventListener("click", () => void countMissed());
}
