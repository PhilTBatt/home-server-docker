// @ts-check
import { applyFacts, emptyApply, readApply, showApply } from "./patches-apply.js";
import { clearLoad, clockAt, sayLoad } from "./load-line.js";
import { createSeeAll } from "./see-all.js";

/**
 * @typedef {{ name: string, patches: number, why: string, subjects: string[] }} Zip
 * @typedef {{ name: string | null, others: number, first: number, last: number, at: string }} ZipIn
 * @typedef {{ title: string, day: string | null }} BrainNote
 * @typedef {{ seenAt: string | null, next: number | null, waiting: Zip[], went: ZipIn[], trouble: { result: string, at: string } | null, notes: { count: number, notes: BrainNote[] } | "failed" | null }} Waiting
 */

export const zipWhys = /** @type {Readonly<Record<string, string>>} */ ({ ready: "ready to go in", "builds on": "ready to go in", "needs another": "needs another zip first", clashes: "clashes, needs a chat", "fails a test": "failed a test, needs a chat", damaged: "damaged, send it again", "part in": "only part in, needs a chat" });
export const zipTroubles = /** @type {Readonly<Record<string, string>>} */ ({ "put back": "it was taken back out by itself", "rebuild failed": "the rebuild failed", "tests failed": "a test failed", "download failed": "a download failed", "bad setting": "a setting was wrong", "adds an ignored file": "a zip would have written over a file of yours", "nothing fitted": "nothing fitted" });
export const zipsFirst = 4;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (/** @type {unknown} */ value) => typeof value === "string" && value !== "" && value.length <= 300;
const isCount = (/** @type {unknown} */ value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isTime = (/** @type {unknown} */ value) => typeof value === "string" && Number.isFinite(Date.parse(value));

/**
 * @param {unknown} reply
 * @returns {reply is Waiting}
 */
export function isWaiting(reply) {
  if (!isObject(reply) || !Array.isArray(reply.waiting) || !Array.isArray(reply.went)) return false;
  const { notes, trouble } = reply;
  return (
    (reply.seenAt === null || isTime(reply.seenAt)) &&
    reply.waiting.every((one) => isObject(one) && isText(one.name) && isCount(one.patches) && typeof one.why === "string" && Object.hasOwn(zipWhys, one.why) && Array.isArray(one.subjects) && one.subjects.every(isText)) &&
    reply.went.every((one) => isObject(one) && (one.name === null || isText(one.name)) && isCount(one.others) && isCount(one.first) && isCount(one.last) && isTime(one.at)) &&
    (trouble === null || (isObject(trouble) && typeof trouble.result === "string" && Object.hasOwn(zipTroubles, trouble.result) && isTime(trouble.at))) &&
    (notes === null || notes === "failed" || (isObject(notes) && isCount(notes.count) && Array.isArray(notes.notes) && notes.notes.every((one) => isObject(one) && isText(one.title) && (one.day === null || isTime(one.day)))))
  );
}

/** @param {string} name */
export const zipName = (name) => `${name.charAt(0).toUpperCase()}${name.slice(1)}`.replace(/-/g, " ");

/** @param {number} count @param {string} one */
const counted = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** @param {Zip} zip */
export const zipSub = (zip) => `${counted(zip.patches, "change")}, ${zipWhys[zip.why]}`;

/** @param {ZipIn} one */
export const wentName = (one) => `${one.name === null ? "A zip" : zipName(one.name)}${one.others === 0 ? "" : ` and ${one.others} more`}`;

/** @param {ZipIn} one @param {number} [now] */
export const wentSub = (one, now) => `${one.first === one.last ? `Number ${one.first}` : `Numbers ${one.first} to ${one.last}`}, ${clockAt(Date.parse(one.at), now)}`;

/** @param {Waiting} read @param {number} [now] */
export function troubleWords(read, now) {
  if (read.trouble !== null) return `The last apply stopped at ${clockAt(Date.parse(read.trouble.at), now)}: ${zipTroubles[read.trouble.result]}.`;
  if (read.seenAt === null) return "No zips seen yet. They show here once bash host/patches.sh has run on the server.";
  return read.waiting.length === 0 ? "No zips waiting." : "";
}

/** @param {string | null} day */
export const dayWords = (day) => (day === null ? "" : new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }).format(new Date(`${day}T12:00:00Z`)));

/** @param {string} id @returns {HTMLElement} */
const part = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} [text]
 */
function made(tag, name, text = "") {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  return element;
}

/** @param {string} title @param {string} sub */
function rowOf(title, sub) {
  const row = made("li", "row");
  const words = made("span", "row-words");
  words.append(made("span", "door-name", title), made("span", "row-sub", sub));
  row.append(words);
  return row;
}

/** @type {Waiting | null} */
let last = null;
/** @type {Set<string>} */
const opened = new Set();
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;

/** @param {Zip} zip */
function zipFold(zip) {
  const fold = /** @type {HTMLDetailsElement} */ (made("details", zip.why === "ready" || zip.why === "builds on" ? "fold zip is-ready" : "fold zip"));
  fold.open = opened.has(zip.name);
  const summary = document.createElement("summary");
  const words = made("span", "fold-words");
  words.append(made("span", "fold-name", zipName(zip.name)), made("span", "fold-sub", zipSub(zip)));
  summary.append(words);
  const list = made("ul", "zip-list");
  list.append(...(zip.subjects.length === 0 ? ["What's in it shows after the next run of bash host/patches.sh"] : zip.subjects).map((subject) => made("li", "", subject)));
  if (zip.subjects.length > 0 && zip.patches > zip.subjects.length) list.append(made("li", "", `And ${zip.patches - zip.subjects.length} more`));
  fold.append(summary, list);
  fold.addEventListener("toggle", () => void (fold.open ? opened.add(zip.name) : opened.delete(zip.name)));
  return fold;
}

/** @param {Waiting} read */
function show(read) {
  last = read;
  const words = troubleWords(read);
  part("patches-waiting").replaceChildren(...(seeAll?.shown(read.waiting) ?? read.waiting).map(zipFold));
  part("patches-trouble").textContent = words;
  part("patches-trouble").hidden = words === "";
  part("patches-went-fold").hidden = read.went.length === 0;
  part("patches-went-sub").textContent = read.went.length === 0 ? "" : `Last: ${wentName(read.went[0])}, ${clockAt(Date.parse(read.went[0].at))}`;
  part("patches-went").replaceChildren(...read.went.map((one) => rowOf(wentName(one), wentSub(one))));
  applyFacts({ ready: read.waiting.filter((one) => one.why === "ready" || one.why === "builds on").length, went: read.went.length > 0 });
  const notes = read.notes;
  const fold = part("patches-notes-fold");
  fold.hidden = notes === null || (notes !== "failed" && notes.count === 0);
  part("patches-notes-sub").textContent = notes === null ? "" : notes === "failed" ? "Couldn't read the brain's inbox" : `${notes.count} to merge`;
  const named = notes === null || notes === "failed" ? [] : notes.notes;
  const more = notes === null || notes === "failed" ? 0 : notes.count - named.length;
  part("patches-notes").replaceChildren(...named.map((one) => rowOf(one.title, dayWords(one.day))), ...(more > 0 ? [rowOf(`And ${more} older`, "")] : []));
}

/** @param {string} words */
function empty(words) {
  last = null;
  for (const id of ["patches-waiting", "patches-went", "patches-notes"]) part(id).replaceChildren();
  for (const id of ["patches-went-fold", "patches-notes-fold", "patches-all"]) part(id).hidden = true;
  part("patches-trouble").textContent = words;
  part("patches-trouble").hidden = false;
  emptyApply();
}

/** @param {boolean} on */
export function showPatches(on) {
  seeAll ??= createSeeAll(part("patches-all"), { most: zipsFirst, all: (total) => `See all ${total} zips`, redraw: () => void (last !== null && show(last)) });
  showApply(() => void loadPatches());
  part("patches-card").hidden = !on;
}

/** @returns {Promise<boolean>} */
export async function loadPatches() {
  const status = part("patches-status");
  const applied = readApply();
  try {
    const response = await fetch("/api/roadmap/waiting");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 423 || (isObject(reply) && reply.guest === true)) {
      empty(response.status === 423 ? "Hidden while the hub's locked down." : "Hidden while the hub's in guest mode.");
      clearLoad(status);
      return true;
    }
    if (!response.ok || !isWaiting(reply)) {
      sayLoad(status, `Couldn't load the zips and notes waiting: ${response.ok ? "the API's reply wasn't what this page expected" : isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
      return false;
    }
    show(reply);
    const why = await applied;
    if (why !== "") sayLoad(status, why);
    else clearLoad(status);
    return why === "";
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}
