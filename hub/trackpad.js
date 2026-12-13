// @ts-check
import { hubDown, hubDownSays } from "./settings-view.js";

export const swipeLeastPx = 48;
export const tapMostPx = 12;
export const tapMostMs = 400;
export const swipeMostMs = 900;
export const axisRatio = 1.5;
export const sendGapMs = 300;
export const sendMostMs = 8000;
export const swipeMoves = /** @type {const} */ ({ left: "next", right: "previous", up: "up", down: "close" });
export const movePath = "/api/wall/page/move";

/** @typedef {"left" | "right" | "up" | "down"} Swipe */

/**
 * @param {number} dx
 * @param {number} dy
 * @param {number} ms
 * @returns {Swipe | "tap" | null}
 */
export function strokeOf(dx, dy, ms) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(ms) || ms < 0) return null;
  const across = Math.abs(dx);
  const along = Math.abs(dy);
  if (across <= tapMostPx && along <= tapMostPx && ms <= tapMostMs) return "tap";
  if (ms > swipeMostMs) return null;
  if (across >= swipeLeastPx && across > axisRatio * along) return dx < 0 ? "left" : "right";
  if (along >= swipeLeastPx && along > axisRatio * across) return dy < 0 ? "up" : "down";
  return null;
}

/**
 * @param {Swipe | "tap" | null} stroke
 * @returns {{ path: string, body: { move: string, by: "wand" } } | null}
 */
export function requestFor(stroke) {
  return stroke === null || stroke === "tap" ? null : { path: movePath, body: { move: swipeMoves[stroke], by: "wand" } };
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {string} move
 * @param {number} status
 * @param {unknown} reply
 * @returns {string}
 */
export function statusWords(move, status, reply) {
  const fields = isObject(reply) ? reply : {};
  if (status === 200) {
    if (move === "close") return fields.back === true ? "Closed." : "Nothing was open.";
    if (fields.ended === true) return "That was the last one in the slideshow.";
    const shown = isObject(fields.show) && isObject(fields.show.page) ? fields.show.page.title : fields.title;
    const title = typeof shown === "string" && shown !== "" ? shown.slice(0, 60) : null;
    return title === null ? (move === "up" ? "Up a level." : move === "next" ? "Next." : "Previous.") : title;
  }
  if (status === 401) return "Log in on the hub page again.";
  if (status === 403) return "That one's private while the hub is in guest mode.";
  if (status === 404) return "The trackpad is switched off on the hub.";
  if (status === 409) return typeof fields.error === "string" && fields.error !== "" ? fields.error.slice(0, 120) : "Nothing to move to.";
  return hubDown(status) ? hubDownSays : `The hub replied ${status}.`;
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

let wired = false;

/**
 * @param {boolean} on
 */
export function showTrackpad(on) {
  part("trackpad-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  const pad = part("trackpad-pad");
  const status = part("trackpad-status");
  /** @type {{ id: number, x: number, y: number, at: number } | null} */
  let down = null;
  let busy = false;
  let last = 0;
  pad.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary) return;
    down = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
    pad.setPointerCapture(event.pointerId);
  });
  pad.addEventListener("pointercancel", () => {
    down = null;
  });
  pad.addEventListener("pointerup", async (event) => {
    if (down === null || event.pointerId !== down.id) return;
    const began = down;
    down = null;
    const asked = requestFor(strokeOf(event.clientX - began.x, event.clientY - began.y, event.timeStamp - began.at));
    if (asked === null || busy || event.timeStamp - last < sendGapMs) return;
    busy = true;
    last = event.timeStamp;
    try {
      const response = await fetch(asked.path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(asked.body), ...(typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(sendMostMs) } : {}) });
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      status.textContent = statusWords(asked.body.move, response.status, reply);
    } catch (error) {
      status.textContent = error instanceof Error && error.name === "TimeoutError" ? "The hub didn't answer in time. Look at the wall to see whether it moved." : "Couldn't reach the hub.";
    } finally {
      busy = false;
    }
  });
}
