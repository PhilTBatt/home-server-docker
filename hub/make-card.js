// @ts-check
import { drawPictures } from "./app-picture.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { agoText } from "./projects.js";

/**
 * @typedef {"design" | "robot" | "circuit" | "pc" | "model" | "print" | "to-print" | "log" | "repo"} ThingKind
 * @typedef {{ kind: ThingKind, id: string, name: string, changed: string, now?: true }} Thing
 * @typedef {{ guest: boolean, last: Thing | null }} LastReply
 * @typedef {{ title: string, line: string, art: string }} Carry
 */

/** @type {Readonly<Record<ThingKind, { word: string, icon: string, tone: string }>>} */
export const kindLooks = {
  "design": { word: "Design", icon: "cube", tone: "purple" },
  "robot": { word: "Robot", icon: "wrench", tone: "mint" },
  "circuit": { word: "Circuit", icon: "bolt", tone: "yellow" },
  "pc": { word: "PC build", icon: "chip", tone: "accent" },
  "model": { word: "Model", icon: "cube", tone: "blue" },
  "print": { word: "Print", icon: "printer", tone: "warm" },
  "to-print": { word: "To print", icon: "printer", tone: "muted" },
  "log": { word: "Log entry", icon: "flask", tone: "mint" },
  "repo": { word: "Code", icon: "folder", tone: "accent" },
};
/** @type {Readonly<Record<ThingKind, string>>} */
export const kindArt = { "design": "shapes", "robot": "robots", "circuit": "bench", "pc": "rack", "model": "shapes", "print": "printer", "to-print": "printer", "log": "steps", "repo": "folder" };
export const makeEveryMs = 30_000;
const idPattern = /^[a-z0-9][a-z0-9._/-]{0,79}$/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is Thing}
 */
export function isThing(value) {
  return isObject(value) && typeof value.kind === "string" && Object.hasOwn(kindLooks, value.kind) && typeof value.id === "string" && idPattern.test(value.id) && typeof value.name === "string" && value.name.trim() !== "" && value.name.length <= 80 && typeof value.changed === "string" && Number.isFinite(Date.parse(value.changed)) && (value.now === undefined || value.now === true);
}

/**
 * @param {unknown} reply
 * @returns {reply is LastReply}
 */
export function isLastReply(reply) {
  return isObject(reply) && typeof reply.guest === "boolean" && (reply.last === null || (!reply.guest && isThing(reply.last)));
}

/**
 * @param {Thing} thing
 * @param {number} now
 * @returns {Carry}
 */
export function carryView(thing, now) {
  const look = kindLooks[thing.kind];
  const when = agoText(thing.changed, now);
  const line = thing.kind === "print" ? (thing.now === true ? "Printing now" : `Print, ended ${when}`) : thing.kind === "model" ? `Model, added ${when}` : `${look.word}, changed ${when}`;
  return { title: thing.name, line, art: kindArt[thing.kind] };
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

/** @type {Thing | null} */
let last = null;
/** @type {{ open: (thing: Thing) => Promise<string | null>, says: (line: string | null) => void } | null} */
let deps = null;

/**
 * @param {Thing | null} thing
 */
function showCarry(thing) {
  last = thing;
  const button = part("make-carry");
  button.hidden = thing === null;
  deps?.says(null);
  if (thing === null) return;
  const view = carryView(thing, Date.now());
  part("make-carry-pic").dataset.art = view.art;
  part("make-carry-title").textContent = view.title;
  part("make-carry-line").textContent = view.line;
  drawPictures(button);
  deps?.says(`Carry on: ${view.title}`);
}

export async function loadMake() {
  const status = part("make-status");
  try {
    const response = await fetch("/api/projects/last");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok || !isLastReply(reply)) {
      showCarry(null);
      sayLoad(status, `Couldn't read what you last worked on: ${isObject(reply) && typeof reply.error === "string" ? reply.error : response.ok ? "the reply wasn't one this page knows" : `the API replied ${response.status}`}.`);
      return false;
    }
    clearLoad(status);
    showCarry(reply.last);
    return true;
  } catch {
    showCarry(null);
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

let wired = false;

/**
 * @param {{ open: (thing: Thing) => Promise<string | null>, says: (line: string | null) => void }} given
 */
export function showMakeCard(given) {
  deps = given;
  if (wired) return;
  wired = true;
  part("make-carry").addEventListener("click", async () => {
    if (last === null || deps === null) return;
    const problem = await deps.open(last);
    if (problem !== null) part("make-status").textContent = problem;
  });
}
