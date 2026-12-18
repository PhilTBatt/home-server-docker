// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";

/**
 * @typedef {object} RoutineView
 * @property {string} id
 * @property {string} name
 * @property {string[]} steps
 * @property {string} createdAt
 */

/**
 * @typedef {object} RoutinesView
 * @property {number} most
 * @property {number} mostSteps
 * @property {RoutineView[]} routines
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
 * @returns {value is RoutineView}
 */
function isRoutine(value) {
  return isObject(value) && typeof value.id === "string" && typeof value.name === "string" && Array.isArray(value.steps) && value.steps.length > 0 && value.steps.every((step) => typeof step === "string") && typeof value.createdAt === "string";
}

/**
 * @param {unknown} reply
 * @returns {reply is RoutinesView}
 */
export function isRoutinesView(reply) {
  return isObject(reply) && typeof reply.most === "number" && typeof reply.mostSteps === "number" && Array.isArray(reply.routines) && reply.routines.every(isRoutine);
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
  return `${view.routines.length} of ${view.most}. Say a routine's name in the room and Jarvis does its steps in turn; ask him to change or remove one.`;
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
 * @param {RoutinesView} view
 */
function showView(view) {
  part("routines-status").textContent = routinesNote(view);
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
      item.append(words);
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
      sayLoad(status, `Couldn't load the routines: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
      if (response.status === 403) part("routines-list").replaceChildren();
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

/**
 * @param {boolean} on
 */
export function showRoutines(on) {
  part("routines-card").hidden = !on;
}
