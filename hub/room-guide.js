// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

export const openEveryMs = 2000;
export const lockedSays = "The hub is locked down, so no walk-through is open.";
export const noneSays = "Pick one to be taken through it a step at a time. Jarvis does the same when you say walk me through the room board.";

/**
 * @typedef {{ guide: string, title: string, step: number, of: number, short?: string, say: string, done: string, show: { kind: "board" | "diagram" | "words", name: string } }} OpenGuide
 * @typedef {{ id: string, title: string, steps: number }} GuideListed
 * @typedef {{ open: OpenGuide | null, guides: GuideListed[] }} GuideReply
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
  if (!isObject(value) || !words(value.guide, 24) || !words(value.title, 40) || !words(value.say, 300) || typeof value.done !== "string" || value.done.length > 160) return false;
  if (value.short !== undefined && !words(value.short, 16)) return false;
  if (typeof value.of !== "number" || !Number.isInteger(value.of) || value.of < 1 || value.of > 40 || typeof value.step !== "number" || !Number.isInteger(value.step) || value.step < 1 || value.step > value.of) return false;
  return isObject(value.show) && (value.show.kind === "board" || value.show.kind === "diagram" || value.show.kind === "words") && words(value.show.name, 40);
}

/**
 * @param {unknown} reply
 * @returns {reply is GuideReply}
 */
export function isGuideReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.guides) || reply.guides.length > 20) return false;
  if (!reply.guides.every((one) => isObject(one) && typeof one.id === "string" && /^[a-z-]{1,24}$/.test(one.id) && words(one.title, 40) && typeof one.steps === "number" && Number.isInteger(one.steps) && one.steps >= 1 && one.steps <= 40)) return false;
  return reply.open === null || isOpenGuide(reply.open);
}

/**
 * @param {OpenGuide} open
 * @returns {string}
 */
export function stepLine(open) {
  return `${open.title} · step ${open.step} of ${open.of}`;
}

/**
 * @param {OpenGuide} open
 * @returns {string}
 */
export function wallLine(open) {
  return open.show.kind === "words" ? "Say show me my circuit to put the step on the wall." : `${open.show.name} is on the wall's circuit page, with this step's wire lit.`;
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
  part("guide-none").hidden = open !== null || reply === null;
  part("guide-open").hidden = open === null;
  part("guide-state").textContent = locked ? lockedSays : open !== null ? stepLine(open) : reply === null ? "" : noneSays;
  if (reply !== null && open === null) {
    const key = reply.guides.map((one) => `${one.id} ${one.title} ${one.steps}`).join("|");
    if (key !== listed) {
      listed = key;
      part("guide-list").replaceChildren(
        ...reply.guides.map((one) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "rl-button gd-pick";
          button.dataset.guide = one.id;
          button.textContent = `${one.title} · ${one.steps} steps`;
          button.addEventListener("click", () => void act("open", { guide: one.id }));
          return button;
        }),
      );
    }
  }
  if (open === null) return;
  part("guide-say").textContent = open.say;
  part("guide-done").textContent = open.done === "" ? "" : `Done when: ${open.done}`;
  part("guide-wall").textContent = wallLine(open);
  /** @type {HTMLButtonElement} */ (part("guide-back")).disabled = open.step === 1;
  /** @type {HTMLButtonElement} */ (part("guide-next")).disabled = open.step === open.of;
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

/**
 * @param {"open" | "open/move" | "close"} what
 * @param {Record<string, unknown>} [body]
 */
async function act(what, body) {
  const status = part("guide-status");
  status.textContent = "";
  try {
    const response = what === "close" ? await fetch("/api/guides/open", { method: "DELETE" }) : await fetch(`/api/guides/${what}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok && !(what !== "open" && response.status === 404)) status.textContent = `${whyNot(response, reply)}.`.replace(/\.\.$/, ".");
  } catch {
    status.textContent = "Couldn't reach the API.";
  }
  await loadGuide();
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
    if (!response.ok) {
      showGuide(null, false);
      sayLoad(status, `Couldn't load the walk-throughs: ${whyNot(response, reply)}.`.replace(/\.\.$/, "."));
      return false;
    }
    if (!isGuideReply(reply)) {
      showGuide(null, false);
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showGuide(reply, false);
    return true;
  } catch {
    showGuide(null, false);
    sayLoad(status, "Couldn't reach the API.");
    return false;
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
}
