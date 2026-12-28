// @ts-check
import { clockMinutes } from "./london.js";

/**
 * @typedef {{ state: "off today" | "waiting" | "sent" | "stopped" | "done", usual: string, train: string | null, expected: string | null, platform: string | null, usualCancelled: boolean, leaveAt: string | null, lastCall: string | null, stoppedBy: "tap" | "home" | null, bus?: boolean, slowBus?: string }} LeaveView
 */

export const onMyWayHash = "#on-my-way";
export const onTheWayMinutes = 180;
const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const states = ["off today", "waiting", "sent", "stopped", "done"];

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClock(value) {
  return typeof value === "string" && /^\d\d:\d\d$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isClockOrNull(value) {
  return value === null || isClock(value);
}

/**
 * @param {unknown} reply
 * @returns {reply is LeaveView}
 */
export function isLeaveView(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return false;
  const fields = /** @type {Record<string, unknown>} */ (reply);
  const platform = fields.platform === null || (typeof fields.platform === "string" && fields.platform.length <= 10);
  const by = fields.stoppedBy === null || fields.stoppedBy === "tap" || fields.stoppedBy === "home";
  return typeof fields.state === "string" && states.includes(fields.state) && isClock(fields.usual) && isClockOrNull(fields.train) && isClockOrNull(fields.expected) && platform && typeof fields.usualCancelled === "boolean" && isClockOrNull(fields.leaveAt) && isClockOrNull(fields.lastCall) && by;
}

/**
 * @param {LeaveView} view
 * @param {number} minutes
 * @returns {boolean}
 */
export function onTheWay(view, minutes) {
  return view.state === "stopped" && minutes <= clockMinutes(view.train ?? view.usual) + onTheWayMinutes;
}

/**
 * @param {LeaveView} view
 * @param {Date} [now]
 * @returns {string | null}
 */
export function leaveLine(view, now = new Date()) {
  if (view.state === "stopped" && !onTheWay(view, clockMinutes(londonClock.format(now)))) return null;
  if (view.state === "stopped") return view.stoppedBy === "home" ? "On your way: your phone left the Wi-Fi" : "On your way";
  if ((view.state !== "waiting" && view.state !== "sent") || view.train === null || view.leaveAt === null) return null;
  const instead = view.usualCancelled && view.train !== view.usual ? `The ${view.usual} is cancelled. ` : view.slowBus !== undefined ? `The ${view.slowBus} is a bus and gets in no sooner. ` : "";
  const late = `${view.bus === true ? ", a replacement bus" : ""}${view.expected !== null && view.expected !== view.train ? `, expected ${view.expected}` : ""}`;
  if (view.state === "waiting" && londonClock.format(now) < view.leaveAt) return `${instead}Leave at ${view.leaveAt} for the ${view.train}${late}`;
  return `${instead}Time to go for the ${view.train}${late}${view.lastCall === null ? "" : `, last call ${view.lastCall}`}`;
}

/**
 * @param {LeaveView} view
 * @returns {boolean}
 */
export function onMyWayShown(view) {
  return view.state === "waiting" || view.state === "sent";
}

/**
 * @param {string} hash
 * @returns {boolean}
 */
export function wantsOnMyWay(hash) {
  return hash === onMyWayHash;
}

/**
 * @param {string} hash
 * @param {boolean} loggedIn
 * @returns {"send" | "later" | null}
 */
export function onMyWayStep(hash, loggedIn) {
  if (!wantsOnMyWay(hash)) return null;
  return loggedIn ? "send" : "later";
}
