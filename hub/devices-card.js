// @ts-check
import { londonDay } from "./london.js";

/**
 * @typedef {object} LoginSession
 * @property {string} id
 * @property {string} label
 * @property {string} createdAt
 * @property {string} lastSeenAt
 * @property {boolean} current
 */

const isTime = (/** @type {unknown} */ value) => typeof value === "string" && Number.isFinite(Date.parse(value));

/**
 * @param {unknown} session
 * @returns {session is LoginSession}
 */
function isLoginSession(session) {
  if (typeof session !== "object" || session === null || Array.isArray(session)) return false;
  const fields = /** @type {Record<string, unknown>} */ (session);
  return typeof fields.id === "string" && /^[0-9a-f]{12}$/.test(fields.id) && typeof fields.label === "string" && fields.label.length > 0 && fields.label.length <= 60 && isTime(fields.createdAt) && isTime(fields.lastSeenAt) && typeof fields.current === "boolean";
}

/**
 * @param {unknown} reply
 * @returns {LoginSession[] | null}
 */
export function sessionsFrom(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return null;
  const sessions = /** @type {Record<string, unknown>} */ (reply).sessions;
  if (!Array.isArray(sessions) || !sessions.every(isLoginSession)) return null;
  return sessions;
}

/**
 * @param {LoginSession} session
 * @param {(at: string) => string} timeOf
 * @returns {{ name: string, sub: string }}
 */
export function sessionWords(session, timeOf) {
  return { name: session.label, sub: session.current ? "This device" : `Last seen ${timeOf(session.lastSeenAt)}` };
}

/**
 * @param {LoginSession[]} sessions
 * @returns {number}
 */
export function othersCount(sessions) {
  return sessions.filter((session) => !session.current).length;
}

/**
 * @param {number} count
 * @returns {string}
 */
export function loggedOutText(count) {
  if (count === 0) return "No other devices were logged in.";
  return `Logged out ${count} other device${count === 1 ? "" : "s"}.`;
}

export const recentDays = 6;

/**
 * @param {string} lastSeenAt
 * @param {number} now
 * @returns {Intl.DateTimeFormatOptions}
 */
export function seenFormat(lastSeenAt, now) {
  const age = now - Date.parse(lastSeenAt);
  if (age <= recentDays * 24 * 60 * 60 * 1000) return { weekday: "short", hour: "2-digit", minute: "2-digit" };
  const sameYear = londonDay(Date.parse(lastSeenAt)).slice(0, 4) === londonDay(now).slice(0, 4);
  return sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" };
}

/**
 * @param {string} at
 * @param {number} now
 * @returns {string}
 */
export function seenWords(at, now) {
  return new Date(at).toLocaleString("en-GB", { timeZone: "Europe/London", ...seenFormat(at, now) });
}

/**
 * @param {number} status
 * @param {boolean} current
 * @returns {"login" | "reload" | "error"}
 */
export function afterLogOut(status, current) {
  if (status === 401) return "login";
  const done = (status >= 200 && status < 300) || status === 404;
  if (!done) return "error";
  return current ? "login" : "reload";
}

/**
 * @param {Record<string, unknown>} features
 * @param {Record<string, string>} labels
 * @returns {string[]}
 */
export function switchesOff(features, labels) {
  return Object.entries(features)
    .filter(([name, on]) => name !== "loginSessions" && !on)
    .map(([name]) => labels[name] ?? name);
}
