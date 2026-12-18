// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 */

/**
 * @typedef {object} Turn
 * @property {string} day
 * @property {string} at
 * @property {string} when
 */

/**
 * @typedef {object} RoutineView
 * @property {string} id
 * @property {string} name
 * @property {string[]} steps
 * @property {string} createdAt
 * @property {{ days: "daily" | "weekdays" | "office", at: string }} [start]
 * @property {Turn | null} [next]
 * @property {Turn[]} [skipped]
 * @property {string} [missed]
 */

/**
 * @typedef {object} RoutinesView
 * @property {number} most
 * @property {number} mostSteps
 * @property {boolean} [offices]
 * @property {(Turn & { id: string, name: string }) | null} [next]
 * @property {RoutineView[]} routines
 */

/** @type {Readonly<Record<string, string>>} */
const dayWords = { daily: "every day", weekdays: "on weekdays", office: "on office days" };

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is Turn}
 */
function isTurn(value) {
  return isObject(value) && typeof value.day === "string" && typeof value.at === "string" && typeof value.when === "string";
}

/**
 * @param {Record<string, unknown>} value
 * @returns {boolean}
 */
function startsWell(value) {
  if (value.start === undefined) return true;
  return isObject(value.start) && typeof value.start.days === "string" && Object.hasOwn(dayWords, value.start.days) && typeof value.start.at === "string" && (value.next === null || isTurn(value.next)) && Array.isArray(value.skipped) && value.skipped.every(isTurn) && (value.missed === undefined || typeof value.missed === "string");
}

/**
 * @param {unknown} value
 * @returns {value is RoutineView}
 */
function isRoutine(value) {
  return isObject(value) && typeof value.id === "string" && typeof value.name === "string" && Array.isArray(value.steps) && value.steps.length > 0 && value.steps.every((step) => typeof step === "string") && typeof value.createdAt === "string" && startsWell(value);
}

/**
 * @param {unknown} reply
 * @returns {reply is RoutinesView}
 */
export function isRoutinesView(reply) {
  return isObject(reply) && typeof reply.most === "number" && typeof reply.mostSteps === "number" && (reply.next === undefined || reply.next === null || (isTurn(reply.next) && "id" in reply.next && "name" in reply.next)) && Array.isArray(reply.routines) && reply.routines.every(isRoutine);
}

/**
 * @param {Turn} turn
 * @returns {string}
 */
export function turnWords(turn) {
  return `${turn.at} ${turn.when === "today" || turn.when === "tomorrow" ? turn.when : `on ${turn.when}`}`;
}

/**
 * @param {RoutineView} routine
 * @param {boolean} offices
 * @returns {string}
 */
export function startLine(routine, offices) {
  if (routine.start === undefined) return "";
  const off = routine.start.days === "office" && !offices ? " Office days are off in the hub, so it never does." : "";
  return `Starts itself at ${routine.start.at} ${dayWords[routine.start.days]}.${off}${routine.missed === undefined ? "" : ` It didn't start at ${routine.missed} today: Jarvis was off or busy, or the house was resting.`}`;
}

/**
 * @param {RoutinesView} view
 * @returns {{ id: string, name: string, words: string, turn: Turn, skip: boolean }[]}
 */
export function nextLines(view) {
  const next = view.next ?? null;
  const skipped = view.routines.flatMap((one) => (one.skipped ?? []).map((turn) => ({ id: one.id, name: one.name, words: `Skipped: ${one.name}, ${turnWords(turn)}`, turn, skip: false })));
  return [...(next === null ? [] : [{ id: next.id, name: next.name, words: `Next: ${next.name}, ${turnWords(next)}`, turn: next, skip: true }]), ...skipped];
}

/**
 * @param {string} days
 * @param {string} at
 * @returns {{ days: string, at?: string } | string}
 */
export function startAsk(days, at) {
  if (days === "never") return { days };
  return /^\d\d:\d\d/.test(at) ? { days, at: at.slice(0, 5) } : "Pick a time.";
}

/**
 * @param {RoutineView} routine
 * @returns {{ head: string, steps: string }}
 */
export function routineLines(routine) {
  return { head: `"${routine.name}"`, steps: routine.steps.map((step, index) => `${index + 1}. "${step}"`).join("  ") };
}

/**
 * @param {RoutinesView} view
 * @returns {string}
 */
export function routinesNote(view) {
  if (view.routines.length === 0) return `No routines yet. Ask Jarvis to make one, like "when I say I'm heading out, end the morning and keep the trains up". Up to ${view.most}.`;
  return `${view.routines.length} of ${view.most}. Say a routine's name in the room and Jarvis does its steps in turn, or set a time and he starts it himself. Ask him to change or remove one.`;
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

/** @type {Sheets | null} */
let opener = null;
/** @type {RoutineView | null} */
let setting = null;

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

/**
 * @param {"PUT" | "POST"} method
 * @param {string} path
 * @param {object} body
 * @returns {Promise<string | null>}
 */
async function send(method, path, body) {
  try {
    const response = await fetch(`/api/routines/${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return response.ok ? null : errorText(reply, response.status);
  } catch {
    return "the API couldn't be reached";
  }
}

/**
 * @param {ReturnType<typeof nextLines>[number]} line
 * @param {HTMLButtonElement} button
 */
async function skipOne(line, button) {
  button.disabled = true;
  const wrong = await send("POST", `${line.id}/skip`, { day: line.turn.day, skip: line.skip });
  button.disabled = false;
  if (await loadRoutines()) part("routines-said").textContent = wrong === null ? "" : `Couldn't do that: ${wrong}.`;
}

/**
 * @param {RoutineView} routine
 * @param {boolean} offices
 * @param {HTMLElement} from
 */
function openStart(routine, offices, from) {
  setting = routine;
  part("routines-days-label").textContent = `"${routine.name}" starts itself`;
  const days = /** @type {HTMLSelectElement} */ (part("routines-days"));
  /** @type {HTMLOptionElement} */ (part("routines-office")).disabled = !offices;
  days.value = routine.start?.days ?? "never";
  /** @type {HTMLInputElement} */ (part("routines-at")).value = routine.start?.at ?? "";
  part("routines-at-row").hidden = days.value === "never";
  part("routines-form-status").textContent = offices ? "" : "For office days, set OFFICE_DAYS on the server first.";
  opener?.open(/** @type {HTMLDialogElement} */ (part("routines-sheet")), from);
}

/**
 * @param {Event} event
 */
async function saveStart(event) {
  event.preventDefault();
  if (setting === null) return;
  const status = part("routines-form-status");
  const asked = startAsk(/** @type {HTMLSelectElement} */ (part("routines-days")).value, /** @type {HTMLInputElement} */ (part("routines-at")).value);
  if (typeof asked === "string") {
    status.textContent = asked;
    return;
  }
  const button = /** @type {HTMLButtonElement} */ (part("routines-save"));
  button.disabled = true;
  const wrong = await send("PUT", `${setting.id}/start`, asked);
  button.disabled = false;
  if (wrong !== null) {
    status.textContent = `Couldn't save it: ${wrong}.`;
    return;
  }
  /** @type {HTMLDialogElement} */ (part("routines-sheet")).close();
  await loadRoutines();
}

/**
 * @param {RoutinesView} view
 */
function showNext(view) {
  part("routines-next").replaceChildren(
    ...nextLines(view).map((line) => {
      const item = document.createElement("li");
      item.className = "row";
      const words = document.createElement("span");
      words.className = "row-words";
      words.textContent = line.words;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = line.skip ? "Skip" : "Put back";
      button.setAttribute("aria-label", `${line.skip ? "Skip" : "Put back"} ${line.name}, ${turnWords(line.turn)}`);
      button.addEventListener("click", () => void skipOne(line, button));
      item.append(words, button);
      return item;
    }),
  );
}

/**
 * @param {RoutinesView} view
 */
function showView(view) {
  part("routines-status").textContent = routinesNote(view);
  part("routines-said").textContent = "";
  showNext(view);
  part("routines-list").replaceChildren(
    ...view.routines.map((routine) => {
      const lines = routineLines(routine);
      const item = document.createElement("li");
      item.className = "row";
      const words = document.createElement("span");
      words.className = "row-words";
      const name = document.createElement("span");
      name.className = "door-name";
      name.textContent = lines.head;
      const steps = document.createElement("span");
      steps.className = "row-sub";
      steps.textContent = lines.steps;
      words.append(name, steps);
      const line = startLine(routine, view.offices === true);
      if (line !== "") {
        const starts = document.createElement("span");
        starts.className = "row-sub";
        starts.textContent = line;
        words.append(starts);
      }
      const set = document.createElement("button");
      set.type = "button";
      set.textContent = routine.start === undefined ? "Set a time" : "Change";
      set.setAttribute("aria-label", `${set.textContent}: when ${routine.name} starts itself`);
      set.setAttribute("aria-haspopup", "dialog");
      set.addEventListener("click", () => openStart(routine, view.offices === true, set));
      item.append(words, set);
      return item;
    }),
  );
}

export async function loadRoutines() {
  const status = part("routines-status");
  try {
    const response = await fetch("/api/routines");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      sayLoad(status, `Couldn't load the routines: ${errorText(reply, response.status)}.`);
      if (response.status === 403) {
        part("routines-said").textContent = "";
        for (const list of ["routines-next", "routines-list"]) part(list).replaceChildren();
      }
      return response.status === 403;
    }
    if (!isRoutinesView(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    showView(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

let wired = false;

/**
 * @param {boolean} on
 * @param {Sheets} sheets
 */
export function showRoutines(on, sheets) {
  part("routines-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  opener = sheets;
  part("routines-days").addEventListener("change", () => {
    part("routines-at-row").hidden = /** @type {HTMLSelectElement} */ (part("routines-days")).value === "never";
  });
  part("routines-form").addEventListener("submit", (event) => void saveStart(event));
}
