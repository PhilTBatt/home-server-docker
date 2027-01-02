// @ts-check
import { within } from "./kept.js";
import { saveWaitMs } from "./half-typed.js";
import { createSeeAll } from "./see-all.js";

/**
 * @typedef {{ id: string, name: string, says: string }} ThingSize
 */

export const sizesFirst = 8;
export const noSizesWords = "Measure a thing once and save it here, or tell Jarvis. Prints and cases can then use it.";
export const sizesWords = "Prints and cases can use these. Type a name and a new size to change one.";
export const sizesDamagedWords = "The saved sizes can't be read, so nothing here is shown or changed until api/data/part-sizes.json on the server is fixed or removed.";
export const notASizeWords = "That didn't read as a thing and its size. Try it like: Battery box 73 x 62 x 21 mm.";

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {ThingSize[] | null}
 */
export function readSizes(value) {
  if (!Array.isArray(value) || value.length > 300) return null;
  /** @type {ThingSize[]} */
  const sizes = [];
  for (const one of value) {
    if (!isObject(one) || typeof one.id !== "string" || !/^[0-9a-f]{8}$/.test(one.id) || typeof one.name !== "string" || one.name === "" || one.name.length > 40 || typeof one.says !== "string" || one.says === "" || one.says.length > 80) return null;
    sizes.push({ id: one.id, name: one.name, says: one.says });
  }
  return sizes;
}

/**
 * @param {readonly ThingSize[]} sizes
 * @param {string} name
 * @returns {ThingSize | null}
 */
export function sizeOf(sizes, name) {
  return sizes.find((one) => one.name.toLowerCase() === name.toLowerCase()) ?? null;
}

/**
 * @param {string} name
 * @param {ThingSize | null} size
 * @returns {string}
 */
export function sizeTyped(name, size) {
  return `${name}: ${size?.says ?? ""}`;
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

/** @type {ThingSize[]} */
let sizes = [];
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;
/** @type {() => void} */
let changed = () => undefined;
let changing = "";
let busy = false;

const box = () => /** @type {HTMLInputElement} */ (part("parts-size-text"));

/**
 * @param {string} text
 */
function say(text) {
  part("parts-size-status").textContent = text;
}

/**
 * @param {string} name
 * @returns {ThingSize | null}
 */
export function savedSize(name) {
  return sizeOf(sizes, name);
}

export function sizesShown() {
  return !part("parts-sizes").hidden && !part("parts-size-form").hidden;
}

/**
 * @param {string} name
 */
export function typeSize(name) {
  const size = sizeOf(sizes, name);
  changing = size === null ? "" : `${name}:`;
  box().value = sizeTyped(name, size);
  say("");
  part("parts-sizes").scrollIntoView({ block: "nearest" });
  box().focus();
}

/**
 * @param {ThingSize} one
 * @param {string} label
 * @param {() => void} tapped
 */
function button(one, label, tapped) {
  const made = document.createElement("button");
  made.type = "button";
  made.textContent = label;
  made.setAttribute("aria-label", `${label} ${one.name}'s size`);
  made.addEventListener("click", tapped);
  return made;
}

function draw() {
  part("parts-sizes-note").textContent = sizes.length === 0 ? noSizesWords : sizesWords;
  part("parts-sizes-list").replaceChildren(
    ...(seeAll === null ? sizes : seeAll.shown(sizes)).map((one) => {
      const item = document.createElement("li");
      item.className = "parts-item";
      const words = document.createElement("div");
      words.className = "parts-words";
      const name = document.createElement("span");
      name.className = "parts-name";
      name.textContent = one.name;
      const size = document.createElement("span");
      size.className = "parts-detail";
      size.textContent = one.says;
      words.append(name, size);
      const buttons = document.createElement("div");
      buttons.className = "parts-buttons";
      buttons.append(button(one, "Change", () => typeSize(one.name)), button(one, "Forget", () => void forget(one)));
      item.append(words, buttons);
      return item;
    }),
  );
}

/**
 * @param {unknown} reply
 */
export function takeSizes(reply) {
  const read = isObject(reply) ? readSizes(reply.sizes) : null;
  const damaged = isObject(reply) && reply.sizesDamaged === true;
  part("parts-sizes").hidden = read === null;
  if (read === null) {
    sizes = [];
    return;
  }
  sizes = read;
  draw();
  part("parts-size-form").hidden = damaged;
  if (damaged) part("parts-sizes-note").textContent = sizesDamagedWords;
}

/**
 * @param {string} path
 * @param {RequestInit} init
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function ask(path, init) {
  if (busy) return null;
  busy = true;
  try {
    const response = await fetch(`/api/parts/sizes${path}`, { ...init, signal: within(saveWaitMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok || !isObject(reply)) {
      say(`Couldn't save it: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
      return null;
    }
    takeSizes(reply);
    changed();
    return reply;
  } catch {
    say("Couldn't reach the API.");
    return null;
  } finally {
    busy = false;
  }
}

async function save() {
  const request = box().value.trim();
  if (request === "") return say(notASizeWords);
  const whole = changing !== "" && request.startsWith(changing);
  const reply = await ask("/say", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(whole ? { request, whole } : { request }) });
  if (reply === null) return;
  say(reply.did === "unknown" || typeof reply.says !== "string" ? notASizeWords : reply.says);
  if (reply.did !== "saved") return;
  if (box().value.trim() === request) box().value = "";
  changing = "";
}

/**
 * @param {ThingSize} one
 */
async function forget(one) {
  if (!confirm(`Forget the size of ${one.name}?`)) return;
  if ((await ask(`/${one.id}`, { method: "DELETE" })) !== null) say(`Forgotten: ${one.name}, which was ${one.says}.`);
}

/**
 * @param {() => void} redraw
 */
export function startSizes(redraw) {
  changed = redraw;
  seeAll = createSeeAll(part("parts-sizes-all"), { most: sizesFirst, all: (total) => `See all ${total}`, redraw: draw });
  part("parts-size-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void save();
  });
}
