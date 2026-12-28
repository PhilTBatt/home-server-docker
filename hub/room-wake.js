// @ts-check
import { clearLoad, clockAt, sayLoad } from "./load-line.js";

export const wakeOffSays = "The wake-up light is switched off. Waiting for WAKE_LIGHT in api/.env on the server.";
export const wakeGuestSays = "Your wake-up times are hidden while the hub's in guest mode.";
export const wakeLockedSays = "No fades while the hub's locked down. The lights still work by hand.";

/**
 * @typedef {{ from: string, when: string }} FadeNext
 * @typedef {{ on: boolean, switch?: string, guest?: boolean, fading?: { kind: string, percent: number } | null, wake?: FadeNext | null, wind?: FadeNext | null, waits?: string[], paused?: string | null }} WakeReply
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
function isNext(value) {
  return value === null || (isObject(value) && typeof value.from === "string" && /^\d\d:\d\d$/.test(value.from) && typeof value.when === "string" && /^(?:today|tomorrow|on (?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day)$/.test(value.when));
}

/**
 * @param {unknown} reply
 * @returns {reply is WakeReply}
 */
export function isWakeReply(reply) {
  if (!isObject(reply) || typeof reply.on !== "boolean") return false;
  if (!reply.on) return reply.switch === "WAKE_LIGHT";
  if (reply.guest !== undefined && reply.guest !== true) return false;
  if (!isNext(reply.wake) || !isNext(reply.wind)) return false;
  if (reply.fading !== null && !(isObject(reply.fading) && (reply.fading.kind === "wake" || reply.fading.kind === "wind") && typeof reply.fading.percent === "number" && reply.fading.percent >= 0 && reply.fading.percent <= 100)) return false;
  if (!Array.isArray(reply.waits) || reply.waits.length > 2 || !reply.waits.every((name) => name === "MORNING" || name === "BEDTIME_FROM")) return false;
  return reply.paused === null || reply.paused === "away" || reply.paused === "guest" || reply.paused === "lockdown";
}

/**
 * @param {WakeReply} reply
 * @returns {{ state: string, lines: string[] }}
 */
export function wakeWords(reply) {
  if (!reply.on) return { state: "Off", lines: [wakeOffSays] };
  if (reply.guest === true) return { state: "On", lines: [wakeGuestSays] };
  if (reply.paused === "lockdown") return { state: "On", lines: [wakeLockedSays] };
  if (reply.paused === "away") return { state: "On", lines: ["No fades while the hub's in away mode."] };
  const waits = reply.waits ?? [];
  const lines = [];
  if (reply.fading?.kind === "wake") lines.push(`Fading up now, ${reply.fading.percent}%.`);
  else if (reply.wake != null) lines.push(`Fades up from ${reply.wake.from} ${reply.wake.when}.`);
  else if (waits.includes("MORNING")) lines.push("No fade up yet: it follows the morning's wake-up time, so it's waiting for MORNING.");
  else lines.push("No fade up is coming.");
  if (reply.fading?.kind === "wind") lines.push("Dimming for bed now. It goes off when bedtime starts.");
  else if (reply.wind != null) lines.push(`Dims from ${reply.wind.from} ${reply.wind.when}, and goes off when bedtime starts.`);
  else if (waits.includes("BEDTIME_FROM")) lines.push("No dimming before bed yet: it's waiting for BEDTIME_FROM.");
  else lines.push("No dimming before bed.");
  return { state: "On", lines };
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
 * @param {{ state: string, lines: string[] }} words
 */
function showWords(words) {
  part("wake-state").textContent = words.state;
  part("wake-lines").replaceChildren(...words.lines.map((line) => {
    const row = document.createElement("p");
    row.textContent = line;
    return row;
  }));
}

let readAt = 0;

/**
 * @param {string} words
 */
function failed(words) {
  sayLoad(part("wake-load"), readAt === 0 ? words : `${words} This is from ${clockAt(readAt)}.`);
  return false;
}

export async function loadWake() {
  const status = part("wake-load");
  try {
    const response = await fetch("/api/wake-light");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 423) {
      readAt = Date.now();
      clearLoad(status);
      showWords({ state: "On", lines: [wakeLockedSays] });
      return true;
    }
    if (!response.ok) return failed(`Couldn't load the wake-up light: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
    if (!isWakeReply(reply)) return failed("Couldn't read the API's reply.");
    readAt = Date.now();
    clearLoad(status);
    showWords(wakeWords(reply));
    return true;
  } catch {
    return failed("Couldn't reach the API.");
  }
}

/**
 * @param {boolean} on
 */
export function showWakeCard(on) {
  part("wake-card").hidden = !on;
}
