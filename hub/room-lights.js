// @ts-check
import { tileRead } from "./tile-reads.js";
import { within } from "./kept.js";
import { clearActed, clearLoad, clockAt, sayActed, sayLoad } from "./load-line.js";

export const lightColours = ["red", "orange", "yellow", "green", "mint", "blue", "purple", "pink"];
export const lightsMost = 20;
export const setMostMs = 15_000;
export const noLightsSays = "No lights are set up yet.";
export const notAnsweringSays = "Not answering. Is the wall switch on?";
export const stripSilentSays = "Not answering.";
/** @type {Record<string, string>} */
const waitingFor = { WLED: " for a light strip", PICO_GADGETS: " for the room box's lamp" };
export const lampSilentSays = "Not answering. Check the room box is plugged in and has its light ticked on the Gadgets page.";

/**
 * @typedef {object} Light
 * @property {string} id
 * @property {string} name
 * @property {"bulb" | "strip" | "lamp"} kind
 * @property {"ceiling" | "lamp" | "strip"} role
 * @property {boolean} answering
 * @property {boolean | null} on
 * @property {number | null} brightness
 * @property {number | null} warmth
 * @property {string | null} colour
 */

/**
 * @typedef {object} LightsReply
 * @property {Light[]} lights
 * @property {string[]} groups
 * @property {string[]} colours
 * @property {string[]} [waiting]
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
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function wholeIn(value, least, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @returns {value is Light}
 */
export function isLight(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/.test(value.id) || value.id.length > 24) return false;
  if (typeof value.name !== "string" || !/^[a-z0-9]+(?: [a-z0-9]+){0,2}$/.test(value.name) || value.name.length > 24) return false;
  if (value.kind !== "bulb" && value.kind !== "strip" && value.kind !== "lamp") return false;
  if (value.role !== "ceiling" && value.role !== "lamp" && value.role !== "strip") return false;
  if (value.answering === false) return value.on === null && value.brightness === null && value.warmth === null && value.colour === null;
  if (value.answering !== true || typeof value.on !== "boolean" || !wholeIn(value.brightness, 1, 100)) return false;
  if (value.warmth !== null && !wholeIn(value.warmth, 0, 100)) return false;
  return value.colour === null || value.colour === "other" || (typeof value.colour === "string" && lightColours.includes(value.colour));
}

/**
 * @param {unknown} reply
 * @returns {reply is LightsReply}
 */
export function isLightsReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.lights) || reply.lights.length > lightsMost || !reply.lights.every(isLight)) return false;
  if (new Set(reply.lights.map((light) => light.id)).size !== reply.lights.length) return false;
  if (!Array.isArray(reply.groups) || !reply.groups.every((group) => ["all", "lamps", "strips", "ceiling"].includes(group))) return false;
  if (!Array.isArray(reply.colours) || reply.colours.length > 12 || !reply.colours.every((colour) => lightColours.includes(colour))) return false;
  if (reply.waiting === undefined) return true;
  return Array.isArray(reply.waiting) && reply.waiting.length <= 4 && reply.waiting.every((name) => typeof name === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(name));
}

/**
 * @param {string} name
 * @returns {string}
 */
export function lightTitle(name) {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/**
 * @param {Light} light
 * @returns {string}
 */
export function lightLine(light) {
  if (!light.answering) return light.kind === "bulb" ? notAnsweringSays : light.kind === "lamp" ? lampSilentSays : stripSilentSays;
  if (light.on !== true) return "Off";
  const look = light.colour === "other" ? "its own colour" : light.colour !== null ? light.colour : light.warmth === null ? "" : light.warmth >= 67 ? "warm" : light.warmth <= 33 ? "cool" : "white";
  return `On, ${light.brightness}%${look === "" ? "" : `, ${look}`}`;
}

/**
 * @param {string[]} waiting
 * @returns {string}
 */
export function waitingLine(waiting) {
  if (waiting.length === 0) return "";
  const [first, ...rest] = waiting;
  return `Waiting for ${first}${rest.length === 0 ? "" : `, or ${rest.map((name) => `${name}${waitingFor[name] ?? ""}`).join(" or ")}`}. Off until it has its line in api/.env on the server.`;
}

/**
 * @param {{ changed?: unknown, silent?: unknown }} reply
 * @param {Light[]} [lights]
 * @returns {string}
 */
export function setLine(reply, lights = []) {
  const bulbs = !Array.isArray(reply.silent) || reply.silent.every((id) => (lights.find((light) => light.id === id)?.kind ?? "bulb") === "bulb");
  const silent = Array.isArray(reply.silent) ? reply.silent.length : 0;
  const changed = Array.isArray(reply.changed) ? reply.changed.length : 0;
  if (silent === 0) return changed === 0 ? "Nothing changed." : "Done.";
  return `${changed === 0 ? "" : "Done. "}${silent === 1 ? "One light isn't" : `${silent} lights aren't`} answering.${bulbs ? " Is the wall switch on?" : ""}`;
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
 * @param {string} text
 * @param {string} label
 * @param {() => void} tapped
 * @param {string} [more]
 * @returns {HTMLButtonElement}
 */
function button(text, label, tapped, more = "") {
  const made = document.createElement("button");
  made.type = "button";
  made.className = `rl-button${more === "" ? "" : ` ${more}`}`;
  made.textContent = text;
  made.setAttribute("aria-label", label);
  made.addEventListener("click", tapped);
  return made;
}

/** @type {{ reply: LightsReply, at: number } | null} */
let last = null;
let sliding = false;
let reads = 0;

/**
 * @param {string} target
 * @param {Record<string, unknown>} change
 * @returns {Promise<string>}
 */
export async function setLights(target, change) {
  const status = part("lights-status");
  const signal = within(setMostMs);
  let wrong = "";
  try {
    const response = await fetch("/api/lights/set", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target, ...change }), signal });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) wrong = `Couldn't set it: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
    else sayActed(status, setLine(isObject(reply) ? reply : {}, last?.reply.lights));
  } catch {
    wrong = signal.aborted ? "The hub took too long to answer. Look at the light before you try again." : "Couldn't reach the API.";
  }
  if (wrong !== "") sayActed(status, wrong);
  if ((await loadLights()) === false && last !== null && !sliding) showLights(last.reply);
  return wrong;
}

export const lightsBusy = () => sliding;

/**
 * @param {Light} light
 * @param {string[]} colours
 * @returns {HTMLElement}
 */
function lightRow(light, colours) {
  const row = document.createElement("li");
  row.className = "rl-light";
  const head = document.createElement("div");
  head.className = "rl-head";
  const words = document.createElement("div");
  const name = document.createElement("h3");
  name.className = "rl-name";
  name.textContent = lightTitle(light.name);
  const line = document.createElement("p");
  line.className = "small rl-line";
  line.textContent = lightLine(light);
  words.append(name, line);
  const title = lightTitle(light.name);
  const turn = light.on === true ? button("Turn off", `Turn ${title} off`, () => void setLights(light.id, { on: false })) : button("Turn on", `Turn ${title} on`, () => void setLights(light.id, { on: true }));
  head.append(words, turn);
  row.append(head);
  if (!light.answering) return row;
  const slider = document.createElement("input");
  slider.type = "range";
  slider.className = "rl-slider";
  slider.min = "1";
  slider.max = "100";
  slider.step = "1";
  slider.value = String(light.brightness ?? 100);
  slider.setAttribute("aria-label", `${title} brightness`);
  slider.addEventListener("pointerdown", () => {
    sliding = true;
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) slider.addEventListener(name, () => {
    sliding = false;
  });
  slider.addEventListener("change", () => {
    sliding = false;
    void setLights(light.id, { brightness: Number(slider.value) });
  });
  if (light.kind === "lamp") {
    row.append(slider);
    return row;
  }
  const looks = document.createElement("div");
  looks.className = "rl-looks";
  looks.append(
    button("Warm", `Make ${title} warm`, () => void setLights(light.id, { warmth: 100 })),
    button("Cool", `Make ${title} cool`, () => void setLights(light.id, { warmth: 0 })),
    ...colours.map((colour) => button("", `Make ${title} ${colour}`, () => void setLights(light.id, { colour }), `rl-chip rl-${colour}`)),
  );
  row.append(slider, looks);
  return row;
}

/**
 * @param {LightsReply} reply
 */
function showLights(reply) {
  const none = reply.lights.length === 0;
  part("lights-empty").hidden = !none;
  part("lights-waiting").textContent = none ? waitingLine(reply.waiting ?? []) : "";
  part("lights-all").hidden = none;
  part("lights-list").replaceChildren(...reply.lights.map((light) => lightRow(light, reply.colours)));
}

/**
 * @param {string} words
 */
function failed(words) {
  sayLoad(part("lights-load"), last === null || last.reply.lights.length === 0 ? words : `${words} This is how they were at ${clockAt(last.at)}.`);
  return false;
}

export async function loadLights() {
  reads += 1;
  const mine = reads;
  try {
    const response = await fetch("/api/lights");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (mine !== reads) return true;
    if (sliding) return null;
    if (!response.ok) return failed(`Couldn't load the lights: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
    if (!isLightsReply(reply)) return failed("Couldn't read the API's reply.");
    clearLoad(part("lights-load"));
    clearActed(part("lights-status"));
    last = { reply, at: Date.now() };
    tileRead("lights-card", reply);
    showLights(reply);
    return true;
  } catch {
    return mine === reads ? failed("Couldn't reach the API.") : true;
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showLightsCard(on) {
  part("lights-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("lights-all-off").addEventListener("click", () => void setLights("all", { on: false }));
  part("lights-all-on").addEventListener("click", () => void setLights("all", { on: true }));
}
