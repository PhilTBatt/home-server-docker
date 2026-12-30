// @ts-check
import { wirePad } from "./bench-pad.js";
import { saidFirst } from "./guide-said.js";
import { asideWords, clearLoad, sayLoad } from "./load-line.js";

export const openEveryMs = 2000;
export const stepsMost = 240;
export const madeUp = /^(?:circuit|starter|drawn|model)-/;
export const lockedSays = "The hub is locked down, so no walk-through is open.";
const buildsFile = "how far you'd got in each build";
const buildsGone = "any you'd begun before then start from the top";

/**
 * @typedef {{ guide: string, title: string, step: number, of: number, short?: string, kind?: string, say: string, done: string, show: { kind: "board" | "diagram" | "words", name: string }, apart?: boolean }} OpenGuide
 * @typedef {{ id: string, title: string, steps: number }} GuideListed
 * @typedef {{ id: string, title: string, step: number, of: number }} HalfBuilt
 * @typedef {{ open: OpenGuide | null, guides: GuideListed[], builds?: HalfBuilt[] }} GuideReply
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
 * @returns {value is string}
 */
function words(value, most) {
  return typeof value === "string" && value.length >= 1 && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {value is OpenGuide}
 */
export function isOpenGuide(value) {
  if (!isObject(value) || !words(value.guide, 60) || !words(value.title, 40) || !words(value.say, 300) || typeof value.done !== "string" || value.done.length > 160) return false;
  if (value.short !== undefined && !words(value.short, 16)) return false;
  if (value.kind !== undefined && !words(value.kind, 10)) return false;
  if (value.apart !== undefined && typeof value.apart !== "boolean") return false;
  if (typeof value.of !== "number" || !Number.isInteger(value.of) || value.of < 1 || value.of > stepsMost || typeof value.step !== "number" || !Number.isInteger(value.step) || value.step < 1 || value.step > value.of) return false;
  return isObject(value.show) && (value.show.kind === "board" || value.show.kind === "diagram" || value.show.kind === "words") && words(value.show.name, 40);
}

/**
 * @param {unknown} reply
 * @returns {reply is GuideReply}
 */
export function isGuideReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.guides) || reply.guides.length > 20) return false;
  if (!reply.guides.every((one) => isObject(one) && typeof one.id === "string" && /^[a-z-]{1,24}$/.test(one.id) && words(one.title, 40) && typeof one.steps === "number" && Number.isInteger(one.steps) && one.steps >= 1 && one.steps <= 40)) return false;
  if (reply.builds !== undefined && !(Array.isArray(reply.builds) && reply.builds.length <= 5 && reply.builds.every(isHalfBuilt))) return false;
  return reply.open === null || isOpenGuide(reply.open);
}

/**
 * @param {unknown} value
 * @returns {value is HalfBuilt}
 */
function isHalfBuilt(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[a-z][a-z0-9-]{0,59}$/.test(value.id) || !words(value.title, 40)) return false;
  return typeof value.of === "number" && Number.isInteger(value.of) && value.of >= 1 && value.of <= stepsMost && typeof value.step === "number" && Number.isInteger(value.step) && value.step >= 1 && value.step <= value.of;
}

/**
 * @param {string} text
 * @param {Record<string, unknown>} body
 * @returns {HTMLButtonElement}
 */
function pick(text, body) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "rl-button gd-pick";
  button.textContent = text;
  button.addEventListener("click", () => void act("open", body));
  return button;
}

/**
 * @param {OpenGuide} open
 * @returns {string}
 */
export function stepLine(open) {
  return open.apart === true ? `${open.title} · the parts` : `${open.title} · step ${open.step} of ${open.of}`;
}

/**
 * @param {OpenGuide} open
 * @returns {boolean}
 */
export function canWait(open) {
  return open.apart !== true && (open.kind === "part" || open.kind === "wire");
}

/**
 * @param {OpenGuide} open
 * @returns {string}
 */
export function wallLine(open) {
  return `The wall's workbench shows ${open.show.kind === "words" || madeUp.test(open.guide) ? "this step" : `the ${open.show.name.charAt(0).toLowerCase()}${open.show.name.slice(1)}, with this step lit`}. If it's gone, tap On the wall.`;
}

/**
 * @param {string} guide
 * @returns {{ what: "walk" | "pc" | "case", id: string }}
 */
export function benchAsk(guide) {
  const other = /^(pc|case)-(.+)$/.exec(guide);
  return other === null ? { what: "walk", id: guide } : { what: /** @type {"pc" | "case"} */ (other[1]), id: other[2] };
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

/** @type {ReturnType<typeof setTimeout> | null} */
let again = null;
let listed = "";
/** @type {string | null} */
let openGuide = null;

/**
 * @param {GuideReply | null} reply
 * @param {boolean} locked
 */
function showGuide(reply, locked) {
  if (again !== null) {
    clearTimeout(again);
    again = null;
  }
  const open = reply?.open ?? null;
  part("guide-none").hidden = reply === null;
  part("guide-card").classList.toggle("card", open !== null);
  part("guide-open").hidden = open === null;
  part("guide-turn").hidden = open === null;
  openGuide = open?.guide ?? null;
  part("guide-state").textContent = locked ? lockedSays : open !== null ? stepLine(open) : asideWords(reply, buildsFile, "bench-builds.json", buildsGone);
  part("guide-half").hidden = open !== null || (reply?.builds ?? []).length === 0;
  if (reply !== null) {
    const builds = reply.builds ?? [];
    const key = [...builds.map((one) => `${one.id} ${one.title} ${one.step} ${one.of}`), ...reply.guides.map((one) => `${one.id} ${one.title} ${one.steps}`)].join("|");
    if (key !== listed) {
      listed = key;
      part("guide-heading").textContent = `Build walk-throughs, ${reply.guides.length}`;
      part("guide-half").replaceChildren(...builds.map((one) => pick(`Carry on with ${one.title} · step ${one.step} of ${one.of}`, { resume: one.id })));
      part("guide-list").replaceChildren(
        ...reply.guides.map((one) => {
          const button = pick(`${one.title} · ${one.steps} steps`, { guide: one.id });
          button.dataset.guide = one.id;
          return button;
        }),
      );
    }
  }
  if (open === null) return;
  part("guide-say").textContent = open.say;
  part("guide-done").textContent = open.done === "" ? "" : `Done when: ${open.done}`;
  part("guide-wall").textContent = wallLine(open);
  /** @type {HTMLButtonElement} */ (part("guide-back")).disabled = open.step === 1 || open.apart === true;
  /** @type {HTMLButtonElement} */ (part("guide-next")).disabled = open.step === open.of;
  part("guide-later").hidden = !canWait(open);
  part("guide-stop").textContent = open.step === open.of ? "Done" : "Stop";
  if (!part("guide-card").hidden) again = setTimeout(() => void loadGuide(), openEveryMs);
}

/**
 * @param {Response} response
 * @param {unknown} reply
 * @returns {string}
 */
function whyNot(response, reply) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`;
}

async function carryOn() {
  const status = part("guide-status");
  try {
    const response = await fetch("/api/benchcam/wait", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: false }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    const still = isObject(reply) && reply.waiting === true && typeof reply.say === "string" ? reply.say : null;
    part("guide-carry").hidden = response.ok ? still === null : response.status === 404;
    status.textContent = still ?? (response.ok || response.status === 404 ? "" : `${whyNot(response, reply)}.`.replace(/\.\.$/, "."));
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  await loadGuide();
}

/**
 * @param {"open" | "open/move" | "close"} what
 * @param {Record<string, unknown>} [body]
 */
async function act(what, body) {
  const status = part("guide-status");
  status.textContent = "";
  part("guide-carry").hidden = true;
  try {
    const response = what === "close" ? await fetch("/api/guides/open", { method: "DELETE" }) : await fetch(`/api/guides/${what}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok && !(what !== "open" && response.status === 404)) status.textContent = `${whyNot(response, reply)}.`.replace(/\.\.$/, ".");
    else {
      status.textContent = saidFirst(reply);
      /** @type {HTMLDetailsElement} */ (part("guide-none")).open = false;
      part("guide-carry").hidden = !(isObject(reply) && reply.held === true);
    }
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  await loadGuide();
}

/**
 * @param {string} says
 * @returns {boolean}
 */
function notRead(says) {
  if (openGuide === null) showGuide(null, false);
  else {
    if (again !== null) clearTimeout(again);
    again = part("guide-card").hidden ? null : setTimeout(() => void loadGuide(), openEveryMs);
  }
  sayLoad(part("guide-load"), says);
  return false;
}

/**
 * @returns {Promise<boolean>}
 */
export async function loadGuide() {
  const status = part("guide-load");
  try {
    const response = await fetch("/api/guides");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 423) {
      clearLoad(status);
      showGuide(null, true);
      return true;
    }
    if (!response.ok) return notRead(`Couldn't load the walk-throughs: ${whyNot(response, reply)}.`.replace(/\.\.$/, "."));
    if (!isGuideReply(reply)) return notRead("Couldn't read the API's reply.");
    clearLoad(status);
    showGuide(reply, false);
    return true;
  } catch {
    return notRead("Couldn't reach the API.");
  }
}

async function putUp() {
  if (openGuide === null) return;
  const status = part("guide-status");
  status.textContent = "";
  try {
    const response = await fetch("/api/bench/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(benchAsk(openGuide)) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    status.textContent = response.ok ? (isObject(reply) && typeof reply.say === "string" ? reply.say : "It's on the wall.") : `${whyNot(response, reply)}.`.replace(/\.\.$/, ".");
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
}

let wired = false;

export function showGuideCard() {
  part("guide-card").hidden = false;
  if (wired) return;
  wired = true;
  part("guide-back").addEventListener("click", () => void act("open/move", { to: "back" }));
  part("guide-next").addEventListener("click", () => void act("open/move", { to: "next" }));
  part("guide-stop").addEventListener("click", () => void act("close"));
  part("guide-later").addEventListener("click", () => void act("open/move", { to: "later" }));
  part("guide-carry").addEventListener("click", () => void carryOn());
  const pad = wirePad(part("guide-pad"), (words) => void (part("guide-status").textContent = words));
  part("guide-straighten").addEventListener("click", () => void pad.straighten());
  part("guide-show").addEventListener("click", () => void putUp());
}
