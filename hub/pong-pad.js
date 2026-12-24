// @ts-check
import { aimFrom, clamp } from "./wand.js";

/**
 * @typedef {"left" | "right"} Seat
 * @typedef {"none" | "waiting" | "playing" | "over"} PadState
 * @typedef {{ seat: Seat, state: PadState, score: [number, number], winner: Seat | null, others: boolean, startsInMs: number }} SeatView
 */

export const aimsPerSecond = 30;
export const heartbeatMs = 2_000;
export const meEveryMs = 1_000;
export const leastChange = 0.01;
export const padStates = ["waiting", "playing", "over"];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {SeatView | null}
 */
export function seatViewFrom(value) {
  if (!isObject(value)) return null;
  const { seat, state, score, winner, others, startsInMs } = value;
  if (seat !== "left" && seat !== "right") return null;
  if (typeof state !== "string" || !padStates.includes(state)) return null;
  if (!Array.isArray(score) || score.length !== 2 || !score.every((one) => Number.isSafeInteger(one) && one >= 0 && one <= 99)) return null;
  if (winner !== null && winner !== "left" && winner !== "right") return null;
  if (typeof others !== "boolean" || typeof startsInMs !== "number" || !Number.isFinite(startsInMs) || startsInMs < 0) return null;
  return { seat, state: /** @type {PadState} */ (state), score: [score[0], score[1]], winner, others, startsInMs };
}

/**
 * @param {string} text
 * @returns {string | null}
 */
export function codeFrom(text) {
  const digits = text.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

/**
 * @param {import("./wand.js").Reading} reading
 * @param {import("./wand.js").Centre} centre
 * @param {number} angle
 * @returns {number}
 */
export function aimFromTilt(reading, centre, angle) {
  const y = aimFrom(reading, centre, angle).y;
  return y === 0 ? 0 : y;
}

/**
 * @param {number} clientY
 * @param {number} top
 * @param {number} height
 * @returns {number}
 */
export function aimFromTouch(clientY, top, height) {
  if (!(height > 0)) return 0;
  return clamp(((clientY - top) / height) * 2 - 1, -1, 1);
}

/**
 * @param {number | null} sent
 * @param {number} next
 * @param {number} sinceMs
 * @returns {boolean}
 */
export function shouldSend(sent, next, sinceMs) {
  if (sent === null) return true;
  return Math.abs(next - sent) >= leastChange || sinceMs >= heartbeatMs;
}

/**
 * @param {number} value
 * @returns {number}
 */
export function roundAim(value) {
  const rounded = Math.round(clamp(value, -1, 1) * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

/**
 * @param {SeatView} view
 * @returns {{ title: string, line: string }}
 */
export function padLines(view) {
  const side = view.seat === "left" ? "left" : "right";
  const mine = view.seat === "left" ? view.score[0] : view.score[1];
  const theirs = view.seat === "left" ? view.score[1] : view.score[0];
  if (view.state === "waiting") return { title: `You're on the ${side}`, line: view.others ? "Starting..." : "Waiting for a second player to join." };
  if (view.state === "playing") {
    if (view.startsInMs > 0) return { title: `Starting in ${Math.ceil(view.startsInMs / 1000)}`, line: `You're on the ${side}. Tilt the phone, or slide a finger here, to move your paddle.` };
    return { title: `You ${mine} - ${theirs} Them`, line: `You're on the ${side}.` };
  }
  if (view.winner !== null) return { title: view.winner === view.seat ? "You won!" : "They won", line: `You ${mine} - ${theirs} Them` };
  return { title: "Game over", line: `You ${mine} - ${theirs} Them` };
}

/**
 * @param {number} status
 * @param {unknown} body
 * @returns {string}
 */
export function joinRefusedLine(status, body) {
  const error = isObject(body) && typeof body.error === "string" && body.error.length <= 120 && /^[\x20-\x7e]+$/.test(body.error) ? body.error : "";
  if (status === 404) return "Games are switched off on the hub.";
  if (status === 403 || status === 409 || status === 400 || status === 415) return error || "The hub said no.";
  if (status === 429) return "Too many tries: wait a moment.";
  return "Couldn't reach the hub. Try again in a moment.";
}

/**
 * @param {number} status
 * @returns {string}
 */
export function startRefusedLine(status) {
  if (status === 401) return "Only the hub's own phone can start a game: ask for one to be started, then type the code on the wall.";
  if (status === 404) return "Games are switched off on the hub.";
  if (status === 409) return "A game is being played already.";
  return "Couldn't start a game. Try again in a moment.";
}
