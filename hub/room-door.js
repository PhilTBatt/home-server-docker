// @ts-check
import { within } from "./kept.js";
import { clearActed, clearLoad, clockAt, sayActed, sayLoad } from "./load-line.js";

export const doorStates = ["unknown", "open", "opening", "checking", "closing", "closed", "stopped"];
export const doorWhys = ["doorway", "asked", "lockdown", "sensor", "opener", "slow", "lease", "restart", "shutdown", "file"];
export const closeWhys = ["locked", "fault", "moving", "closed", "sensor", "doorway", "opener", "unknown"];
export const movingEveryMs = 1000;
export const doorAnswerMs = 10_000;
export const doorReadMs = 5_000;
export const awayAsks = "You're away. Open the door?";
export const clearAsks = "Check the doorway and the dogs first. Clear the fault?";
export const lockedSays = "The hub is locked down, so the door doesn't open or close.";

const stateWords = { unknown: "Not known until you open it", open: "Open", opening: "Opening", checking: "Closing: checking the doorway", closing: "Closing", closed: "Closed", stopped: "Stopped" };
const whyWords = {
  doorway: "the doorway wasn't clear",
  asked: "it was told to stop",
  lockdown: "the hub was locked down",
  sensor: "the doorway sensor stopped answering",
  opener: "the opener stopped answering",
  slow: "closing took too long",
  lease: "the opener went back to open by itself",
  restart: "the hub restarted while it was closing",
  shutdown: "the hub was shutting down",
  file: "the hub couldn't save the door's state",
};
const closeWords = {
  locked: "The hub is locked down.",
  fault: "It won't close until the fault is cleared.",
  moving: "",
  closed: "",
  sensor: "Close is off: the doorway sensor isn't answering.",
  doorway: "Close is off: the doorway isn't clear.",
  opener: "Close is off: the opener isn't answering.",
  unknown: "The hub doesn't know where the door is yet, as after a restart. Open it first, then you can close it.",
};

/**
 * @typedef {object} DoorReply
 * @property {string} state
 * @property {string | null} stopped
 * @property {{ why: string, at: string } | null} fault
 * @property {{ clear: boolean | null, shut: boolean | null, at: string | null }} doorway
 * @property {boolean | null} answering
 * @property {string | null} closeWhy
 * @property {boolean} moving
 * @property {boolean} away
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
 * @returns {boolean}
 */
function isTime(value) {
  return typeof value === "string" && value.length <= 30 && !Number.isNaN(Date.parse(value));
}

/**
 * @param {unknown} reply
 * @returns {reply is DoorReply}
 */
export function isDoorReply(reply) {
  if (!isObject(reply) || typeof reply.state !== "string" || !doorStates.includes(reply.state)) return false;
  if (reply.stopped !== null && (typeof reply.stopped !== "string" || !doorWhys.includes(reply.stopped))) return false;
  if (reply.fault !== null && (!isObject(reply.fault) || typeof reply.fault.why !== "string" || !doorWhys.includes(reply.fault.why) || !isTime(reply.fault.at))) return false;
  if (!isObject(reply.doorway) || (reply.doorway.clear !== null && typeof reply.doorway.clear !== "boolean") || (reply.doorway.shut !== null && typeof reply.doorway.shut !== "boolean") || (reply.doorway.at !== null && !isTime(reply.doorway.at))) return false;
  if (reply.answering !== null && typeof reply.answering !== "boolean") return false;
  if (reply.closeWhy !== null && (typeof reply.closeWhy !== "string" || !closeWhys.includes(reply.closeWhy))) return false;
  return typeof reply.moving === "boolean" && typeof reply.away === "boolean";
}

/**
 * @param {DoorReply} door
 * @returns {string}
 */
export function doorStateLine(door) {
  if (door.state === "unknown" && door.answering === false) return "Not answering";
  if (door.state === "closed" && door.moving) return "Not shut: something else opened it";
  if (door.state === "open" && door.doorway.shut === true) return "Shut, though the hub last opened it";
  const words = stateWords[/** @type {keyof typeof stateWords} */ (door.state)];
  if ((door.state === "open" || door.state === "closed") && door.answering === false && door.doorway.shut === null) return `${words} when it last answered`;
  if (door.state !== "stopped" || door.stopped === null) return words;
  return `${words}: ${whyWords[/** @type {keyof typeof whyWords} */ (door.stopped)]}`;
}

/**
 * @param {DoorReply} door
 * @returns {string}
 */
export function doorwayLine(door) {
  if (door.doorway.clear === null || door.doorway.shut === null) return "Doorway sensor: not answering";
  return `Doorway: ${door.doorway.clear ? "clear" : "not clear"}. Door: ${door.doorway.shut ? "shut" : "not shut"}`;
}

/**
 * @param {DoorReply} door
 * @returns {string}
 */
export function faultLine(door) {
  return door.fault === null ? "" : `Fault: ${whyWords[/** @type {keyof typeof whyWords} */ (door.fault.why)]}. The door won't close until you clear it.`;
}

/**
 * @param {DoorReply} door
 * @returns {string}
 */
export function closeLine(door) {
  if (door.away && door.closeWhy !== "locked") return "Close is off: you're away, and the door only closes when you're on the home Wi-Fi.";
  return door.closeWhy === null ? "" : closeWords[/** @type {keyof typeof closeWords} */ (door.closeWhy)];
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

/** @type {DoorReply | null} */
let last = null;
let readAt = 0;
let reads = 0;
/** @type {"open" | "clear" | null} */
let asking = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let again = null;

/**
 * @param {DoorReply | null} door
 * @param {boolean} locked
 * @param {boolean} [stopOnly]
 * @param {boolean} [old]
 */
function showDoor(door, locked, stopOnly = false, old = false) {
  last = door;
  if (door === null || (asking === "open" && (!door.away || door.state === "opening")) || (asking === "clear" && door.fault === null)) asking = null;
  const none = door === null;
  part("door-state").textContent = locked ? lockedSays : none ? "" : doorStateLine(door);
  part("door-doorway").textContent = none ? "" : old ? `Last heard at ${clockAt(readAt)}, so it may have moved since.` : doorwayLine(door);
  part("door-fault").textContent = none ? "" : faultLine(door);
  part("door-fault").hidden = none || door.fault === null;
  part("door-close-why").textContent = none ? "" : closeLine(door);
  const moving = none ? locked && stopOnly : door.moving;
  /** @type {HTMLButtonElement} */ (part("door-open")).disabled = none || (door.state === "open" && door.doorway.shut !== true) || door.state === "opening";
  /** @type {HTMLButtonElement} */ (part("door-close")).disabled = none || door.away || door.closeWhy !== null;
  part("door-open").hidden = none;
  part("door-close").hidden = none || door.state === "unknown";
  part("door-buttons").hidden = none && !stopOnly;
  part("door-stop").hidden = !moving && !stopOnly;
  part("door-clear").hidden = none || door.fault === null || asking === "clear";
  part("door-ask").hidden = asking === null;
  part("door-ask-words").textContent = asking === "open" ? awayAsks : asking === "clear" ? clearAsks : "";
  part("door-ask-yes").textContent = asking === "clear" ? "Yes, clear it" : "Yes, open it";
  if (again !== null) clearTimeout(again);
  again = moving && !part("door-card").hidden ? setTimeout(() => void loadDoor(), movingEveryMs) : null;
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
 * @param {string} path
 * @param {Record<string, unknown>} [body]
 * @returns {Promise<{ ok: boolean, status: number, reply: unknown } | null>}
 */
async function send(path, body = {}) {
  const signal = within(doorAnswerMs);
  try {
    const response = await fetch(`/api/door/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) sayActed(part("door-status"), `${whyNot(response, reply)}.`.replace(/\.\.$/, "."));
    return { ok: response.ok, status: response.status, reply };
  } catch {
    sayActed(part("door-status"), signal.aborted ? "The hub took too long to answer. Look at the door before you try again." : "Couldn't reach the API.");
    return null;
  }
}

/**
 * @param {string} path
 * @param {string} done
 * @param {Record<string, unknown>} [body]
 */
async function act(path, done, body = {}) {
  part("door-status").textContent = "Asking the hub...";
  const sent = await send(path, body);
  if (sent?.ok === true) sayActed(part("door-status"), done);
  await loadDoor();
}

async function openAway() {
  part("door-status").textContent = "Asking the hub...";
  const asked = await send("open/ask");
  if (asked === null || !asked.ok) return void (await loadDoor());
  const challenge = isObject(asked.reply) && typeof asked.reply.challenge === "string" ? asked.reply.challenge : "";
  await act("open", "Opening.", { challenge });
}

function tapOpen() {
  if (last === null) return;
  if (!last.away) return void act("open", "Opening.");
  asking = "open";
  showDoor(last, false);
}

function tapYes() {
  const what = asking;
  asking = null;
  if (last !== null) showDoor(last, false);
  if (what === "open") void openAway();
  if (what === "clear") void act("fault/clear", "Cleared.", { yes: "clear" });
}

function tapNo() {
  asking = null;
  if (last !== null) showDoor(last, false);
}

function tapClear() {
  asking = "clear";
  if (last !== null) showDoor(last, false);
}

/**
 * @param {HTMLElement} status
 * @param {string} words
 */
function readFailed(status, words) {
  if (last !== null && last.moving) showDoor(last, false, false, true);
  else showDoor(null, false, true);
  sayLoad(status, words);
}

export async function loadDoor() {
  const status = part("door-load");
  reads += 1;
  const mine = reads;
  try {
    const response = await fetch("/api/door", { signal: within(doorReadMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (mine !== reads) return true;
    if (response.status === 423) {
      clearLoad(status);
      if (!isObject(reply) || reply.moving !== true) clearActed(part("door-status"));
      showDoor(null, true, isObject(reply) && reply.moving === true);
      return true;
    }
    if (!response.ok) {
      readFailed(status, `Couldn't load the door: ${whyNot(response, reply)}.`.replace(/\.\.$/, "."));
      return false;
    }
    if (!isDoorReply(reply)) {
      readFailed(status, "Couldn't read the API's reply.");
      return false;
    }
    clearLoad(status);
    if (!reply.moving) clearActed(part("door-status"));
    readAt = Date.now();
    showDoor(reply, false);
    return true;
  } catch {
    if (mine !== reads) return true;
    readFailed(status, "Couldn't reach the API.");
    return false;
  }
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showDoorCard(on) {
  part("door-card").hidden = !on;
  if (!on && again !== null) {
    clearTimeout(again);
    again = null;
  }
  if (!on || wired) return;
  wired = true;
  part("door-open").addEventListener("click", tapOpen);
  part("door-close").addEventListener("click", () => void act("close", "Checking the doorway, then closing."));
  part("door-stop").addEventListener("click", () => void act("stop", "Stopped."));
  part("door-clear").addEventListener("click", tapClear);
  part("door-ask-yes").addEventListener("click", tapYes);
  part("door-ask-no").addEventListener("click", tapNo);
}
