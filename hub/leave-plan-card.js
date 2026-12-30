// @ts-check
import { askMostMs, within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { errorText } from "./train-explorer-card.js";

export const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;
export const stepKinds = ["leave", "station", "train", "change", "off", "tram", "stop", "arrive"];

/**
 * @typedef {{ name: string, stop: string, walk: number }} Place
 * @typedef {{ day: string, train: string }} Chosen
 * @typedef {{ places: Place[], chosen: Chosen[] }} PlacesReply
 * @typedef {{ at: string, kind: string, text: string }} Step
 * @typedef {{ settable: boolean, why: string | null, train: string | null, set: boolean, chosen: string | null }} NudgeCheck
 * @typedef {{ place: string, day: string, dayWord: "today" | "tomorrow", arrive: string, found: boolean, why: string | null, leaveHome: string | null, steps: Step[], nudge: NudgeCheck, credit: string | null, standIn: boolean, tram: { stale: boolean } | null }} PlanReply
 * @typedef {{ head: string, lines: { at: string, text: string, kind: string }[], nudge: string, canSet: boolean, setLabel: string, credit: string, note: string }} PlanView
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
 * @returns {value is string}
 */
function isClock(value) {
  return typeof value === "string" && clockPattern.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is PlacesReply}
 */
export function isPlacesReply(value) {
  if (!isObject(value) || !Array.isArray(value.places) || !Array.isArray(value.chosen) || value.places.length > 8) return false;
  return value.places.every((one) => isObject(one) && typeof one.name === "string" && one.name.length <= 30 && typeof one.stop === "string" && Number.isInteger(one.walk)) && value.chosen.every((one) => isObject(one) && typeof one.day === "string" && isClock(one.train));
}

/**
 * @param {unknown} value
 * @returns {value is NudgeCheck}
 */
function isNudge(value) {
  return isObject(value) && typeof value.settable === "boolean" && (value.why === null || typeof value.why === "string") && (value.train === null || isClock(value.train)) && typeof value.set === "boolean" && (value.chosen === null || isClock(value.chosen));
}

/**
 * @param {unknown} value
 * @returns {value is PlanReply}
 */
export function isPlanReply(value) {
  if (!isObject(value) || typeof value.place !== "string" || typeof value.day !== "string" || (value.dayWord !== "today" && value.dayWord !== "tomorrow") || !isClock(value.arrive) || typeof value.found !== "boolean" || !isNudge(value.nudge)) return false;
  if (value.leaveHome !== null && !isClock(value.leaveHome)) return false;
  if (!Array.isArray(value.steps) || value.steps.length > 20) return false;
  if (value.found && (value.leaveHome === null || value.steps.length === 0)) return false;
  return value.steps.every((step) => isObject(step) && typeof step.at === "string" && step.at.length <= 5 && typeof step.kind === "string" && stepKinds.includes(step.kind) && typeof step.text === "string" && step.text.length <= 200);
}

/**
 * @param {{ place: string, arrive: string, tomorrow: boolean }} fields
 * @returns {{ place: string, arrive: string, day: "today" | "tomorrow" } | string}
 */
export function planAskOf(fields) {
  if (fields.place === "") return "Pick a place.";
  if (!clockPattern.test(fields.arrive)) return "Pick when you need to be there.";
  return { place: fields.place, arrive: fields.arrive, day: fields.tomorrow ? "tomorrow" : "today" };
}

/**
 * @param {PlanReply} reply
 * @returns {PlanView}
 */
export function planView(reply) {
  const when = reply.dayWord === "tomorrow" ? "tomorrow" : "today";
  const credit = reply.credit ?? "";
  const notes = [reply.tram?.stale === true ? "The tram timetable is over two weeks old." : "", "Trams are TfGM's timetable, not live."].filter((one) => one !== "");
  if (!reply.found) return { head: `${reply.place} by ${reply.arrive} ${when}: nothing found`, lines: [], nudge: reply.why ?? "", canSet: false, setLabel: "", credit, note: notes.join(" ") };
  const head = `Leave at ${reply.leaveHome ?? ""} for ${reply.place} by ${reply.arrive} ${when}`;
  const lines = reply.steps.map((step) => ({ at: step.at, text: step.text, kind: step.kind }));
  const train = reply.nudge.train ?? "";
  const nudge = reply.nudge.set ? `The leave-now nudge is set to the ${train} ${when}.` : reply.nudge.settable ? `The leave-now nudge can follow the ${train} ${when}${reply.nudge.chosen === null ? " instead of your usual train" : ` instead of the ${reply.nudge.chosen}`}.` : `The nudge can't take it: ${reply.nudge.why ?? "no reason given"}.`;
  return { head, lines, nudge, canSet: reply.nudge.settable && !reply.nudge.set, setLabel: `Buzz me for the ${train}`, credit, note: notes.join(" ") };
}

/**
 * @param {Chosen[]} chosen
 * @param {string} today
 * @returns {{ empty: string, rows: { day: "today" | "tomorrow", text: string }[] }}
 */
export function chosenView(chosen, today) {
  return {
    empty: chosen.length === 0 ? "The nudge follows your usual train." : "",
    rows: chosen.map((one) => {
      const day = one.day === today ? "today" : "tomorrow";
      return { day, text: `${day === "today" ? "Today" : "Tomorrow"}: the nudge follows the ${one.train}.` };
    }),
  };
}

/**
 * @param {Date} now
 * @returns {string}
 */
export function londonDay(now) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * @param {"today" | "tomorrow"} word
 * @param {string} saidOn
 * @param {string} today
 * @returns {"today" | "tomorrow" | null}
 */
export function dayWordNow(word, saidOn, today) {
  if (saidOn === today) return word;
  const next = new Date(`${saidOn}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return word === "tomorrow" && next.toISOString().slice(0, 10) === today ? "today" : null;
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
 * @param {string} text
 * @param {string} [name]
 * @returns {HTMLElement}
 */
function made(tag, text, name) {
  const one = document.createElement(tag);
  one.textContent = text;
  if (name !== undefined) one.className = name;
  return one;
}

/**
 * @param {string} text
 */
function say(text) {
  part("lpl-status").textContent = text;
}

/**
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<{ status: number, reply: unknown }>}
 */
async function call(path, init) {
  const response = await fetch(path, { cache: "no-store", signal: within(askMostMs), ...init });
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  return { status: response.status, reply };
}

export const foldWords = { plain: "From when you need to be there", failed: "Couldn't read your places" };

/** @type {{ ask: { place: string, arrive: string, day: "today" | "tomorrow" } | null, askedOn: string }} */
const state = { ask: null, askedOn: "" };

/**
 * @param {Chosen[]} chosen
 */
function drawChosen(chosen) {
  const today = londonDay(new Date());
  const view = chosenView(chosen, today);
  part("lpl-usual").textContent = view.empty;
  part("lpl-says").textContent = view.rows[0]?.text ?? foldWords.plain;
  part("lpl-chosen").replaceChildren(
    ...view.rows.map((row) => {
      const item = made("li", "", "lpl-chosen-row");
      const button = made("button", "Back to my usual train", "lpl-clear");
      button.setAttribute("type", "button");
      button.addEventListener("click", () => void clearNudge(row.day, today));
      item.append(made("span", row.text), button);
      return item;
    }),
  );
}

export async function loadLeavePlan() {
  try {
    const { status, reply } = await call("/api/leave-plan");
    if (status !== 200 || !isPlacesReply(reply)) {
      sayLoad(part("lpl-status"), errorText(reply, status));
      part("lpl-says").textContent = foldWords.failed;
      return false;
    }
    clearLoad(part("lpl-status"));
    const select = /** @type {HTMLSelectElement} */ (part("lpl-place"));
    const kept = select.value;
    select.replaceChildren(...reply.places.map((place) => {
      const option = /** @type {HTMLOptionElement} */ (made("option", place.name));
      option.value = place.name;
      return option;
    }));
    if (reply.places.some((place) => place.name === kept)) select.value = kept;
    drawChosen(reply.chosen);
  } catch {
    sayLoad(part("lpl-status"), "The hub didn't answer.");
    part("lpl-says").textContent = foldWords.failed;
    return false;
  }
}

/**
 * @param {PlanReply} reply
 */
function drawPlan(reply) {
  const view = planView(reply);
  part("lpl-head").textContent = view.head;
  part("lpl-steps").replaceChildren(
    ...view.lines.map((line) => {
      const row = made("li", "", `lpl-step lpl-${line.kind}`);
      row.append(made("span", line.at, "lpl-at"), made("span", line.text, "lpl-text"));
      return row;
    }),
  );
  part("lpl-nudge").textContent = view.nudge;
  const button = part("lpl-set");
  button.textContent = view.setLabel;
  button.hidden = !view.canSet;
  part("lpl-note").textContent = view.note;
  part("lpl-credit").textContent = view.credit;
  part("lpl-found").hidden = false;
}

let turn = 0;

async function plan() {
  const select = /** @type {HTMLSelectElement} */ (part("lpl-place"));
  const ask = planAskOf({ place: select.value, arrive: /** @type {HTMLInputElement} */ (part("lpl-time")).value, tomorrow: /** @type {HTMLInputElement} */ (part("lpl-tomorrow")).checked });
  if (typeof ask === "string") {
    say(ask);
    return;
  }
  turn += 1;
  const mine = turn;
  const askedOn = londonDay(new Date());
  say("Working it out... (this can take a few of the hub's Realtime Trains reads)");
  try {
    const { status, reply } = await call(`/api/leave-plan/when?${new URLSearchParams(ask).toString()}`);
    if (mine !== turn) return;
    if (status !== 200 || !isPlanReply(reply)) {
      part("lpl-found").hidden = true;
      say(errorText(reply, status));
      return;
    }
    say("");
    state.ask = ask;
    state.askedOn = askedOn;
    drawPlan(reply);
    part("lpl-found").scrollIntoView({ block: "start" });
  } catch {
    if (mine === turn) say("The hub didn't answer.");
  }
}

async function setNudge() {
  if (state.ask === null) return;
  const day = dayWordNow(state.ask.day, state.askedOn, londonDay(new Date()));
  if (day === null) return say("That plan was for a day that's gone. Work it out again.");
  try {
    const { status, reply } = await call("/api/leave-plan/set", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...state.ask, day, by: "phone" }) });
    const body = isObject(reply) ? reply : {};
    if (isPlanReply(body.plan)) drawPlan(body.plan);
    say(status === 200 ? "Set: your phone will buzz when it's time to go." : errorText(reply, status));
    await loadLeavePlan();
  } catch {
    say("The hub didn't answer.");
  }
}

/**
 * @param {"today" | "tomorrow"} word
 * @param {string} saidOn
 */
async function clearNudge(word, saidOn) {
  const day = dayWordNow(word, saidOn, londonDay(new Date()));
  if (day === null) {
    say("That day's gone, so the nudge follows your usual train.");
    await loadLeavePlan();
    return;
  }
  try {
    const { status, reply } = await call("/api/leave-plan/clear", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ day, by: "phone" }) });
    say(status === 200 ? `Back to your usual train ${day}.` : errorText(reply, status));
    await loadLeavePlan();
  } catch {
    say("The hub didn't answer.");
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showLeavePlan(on) {
  part("lpl-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  part("lpl-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void plan();
  });
  part("lpl-set").addEventListener("click", () => void setNudge());
}
