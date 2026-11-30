// @ts-check

export const connectionCaps = { rows: 40, id: 20, name: 40, words: 300, switches: 6, switchName: 40, most: 1_000_000 };
export const connectionsFitFive = 15;
export const connectionStates = ["off", "waiting", "ok", "failing"];
export const connectionPers = ["hour", "day"];
const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const stateWords = { off: "Switched off", waiting: "Not asked yet", ok: "Working", failing: "Not working" };

/**
 * @typedef {"off" | "waiting" | "ok" | "failing"} ConnectionState
 * @typedef {{ most: number, per: "hour" | "day", used: number, near: boolean }} ConnectionLimit
 * @typedef {{ daysLeft: number, overdue: boolean, near: boolean }} ConnectionExpiry
 * @typedef {{ id: string, name: string, state: ConnectionState, switches: string[], lastOkAt: string | null, lastFailedAt: string | null, lastFailure: string | null, limit: ConnectionLimit | null, expiry: ConnectionExpiry | null, needsLook: boolean }} ConnectionsRow
 * @typedef {{ on: number, ok: number, failing: number, waiting: number, off: number, needsLook: number }} ConnectionCounts
 * @typedef {{ kind: "connections", guest: boolean, at: string | null, since: string | null, summary: string, counts: ConnectionCounts | null, rows: ConnectionsRow[] }} ConnectionsPage
 * @typedef {{ text: string, share: number, near: boolean }} ConnectionsMeter
 * @typedef {{ id: string, name: string, state: ConnectionState, stateWords: string, times: string, why: string, meter: ConnectionsMeter | null, expiry: string, expiryNear: boolean, switches: string, look: boolean }} ConnectionsTile
 * @typedef {{ tiles: ConnectionsTile[], summary: string, tone: "ok" | "look" | "failing" | "off", guest: string, note: string }} ConnectionsView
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
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTimeOrNull(value) {
  return value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)));
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isCount(value, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isLimit(value) {
  if (value === null) return true;
  if (!isObject(value) || !isCount(value.most, connectionCaps.most) || !isCount(value.used, connectionCaps.most * 2)) return false;
  return typeof value.per === "string" && connectionPers.includes(value.per) && typeof value.near === "boolean" && /** @type {number} */ (value.most) > 0;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isExpiry(value) {
  if (value === null) return true;
  return isObject(value) && typeof value.daysLeft === "number" && Number.isInteger(value.daysLeft) && Math.abs(value.daysLeft) <= 100_000 && typeof value.overdue === "boolean" && typeof value.near === "boolean";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isRow(value) {
  if (!isObject(value) || !isText(value.id, connectionCaps.id) || !/^[a-z][a-z0-9]*$/.test(value.id) || !isText(value.name, connectionCaps.name)) return false;
  if (typeof value.state !== "string" || !connectionStates.includes(value.state) || typeof value.needsLook !== "boolean") return false;
  if (!Array.isArray(value.switches) || value.switches.length === 0 || value.switches.length > connectionCaps.switches || !value.switches.every((one) => isText(one, connectionCaps.switchName) && /^[A-Z][A-Z0-9_]*$/.test(one))) return false;
  if (!isTimeOrNull(value.lastOkAt) || !isTimeOrNull(value.lastFailedAt)) return false;
  if (value.lastFailure !== null && !isText(value.lastFailure, connectionCaps.words)) return false;
  return isLimit(value.limit) && isExpiry(value.expiry);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCounts(value) {
  return isObject(value) && ["on", "ok", "failing", "waiting", "off", "needsLook"].every((key) => isCount(value[key], connectionCaps.rows));
}

/**
 * @param {unknown} value
 * @returns {value is ConnectionsPage}
 */
export function isConnectionsPage(value) {
  if (!isObject(value) || value.kind !== "connections" || typeof value.guest !== "boolean") return false;
  if (!isTimeOrNull(value.at) || !isTimeOrNull(value.since) || typeof value.summary !== "string" || [...value.summary].length > connectionCaps.words || hidden.test(value.summary)) return false;
  if (!Array.isArray(value.rows) || value.rows.length > connectionCaps.rows || !value.rows.every(isRow)) return false;
  if (new Set(value.rows.map((one) => one.id)).size !== value.rows.length) return false;
  if (value.guest) return value.rows.length === 0 && value.counts === null;
  return isCounts(value.counts);
}

/**
 * @param {unknown} value
 * @returns {ConnectionsPage | null}
 */
export function readConnectionsPage(value) {
  return isConnectionsPage(value) ? value : null;
}

/**
 * @param {string} at
 * @param {string | null} today
 * @returns {string}
 */
export function whenText(at, today) {
  const time = new Date(at).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const day = new Date(at).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
  const now = today === null ? null : new Date(today).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" });
  return day === now ? time : `${day}, ${time}`;
}

/**
 * @param {ConnectionsRow} row
 * @param {string | null} today
 * @returns {string}
 */
export function timesText(row, today) {
  const parts = [];
  if (row.lastOkAt !== null) parts.push(`Last worked ${whenText(row.lastOkAt, today)}`);
  if (row.lastFailedAt !== null) parts.push(`last failed ${whenText(row.lastFailedAt, today)}`);
  if (parts.length === 0) return row.state === "off" ? "" : "Not asked since the hub started";
  const joined = parts.join(", ");
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

/**
 * @param {ConnectionExpiry | null} expiry
 * @returns {string}
 */
export function expiryText(expiry) {
  if (expiry === null) return "";
  if (expiry.overdue) return "Key expired";
  if (expiry.daysLeft === 0) return "Key expires today";
  if (expiry.daysLeft === 1) return "Key expires tomorrow";
  return `Key expires in ${expiry.daysLeft} days`;
}

/**
 * @param {ConnectionLimit | null} limit
 * @returns {ConnectionsMeter | null}
 */
export function meterOf(limit) {
  if (limit === null) return null;
  return { text: `${limit.used} of ${limit.most} this ${limit.per}`, share: Math.min(1, limit.used / limit.most), near: limit.near };
}

/**
 * @param {string} text
 * @returns {string}
 */
function sentence(text) {
  return text === "" ? "" : `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/**
 * @param {ConnectionsPage} page
 * @returns {ConnectionsView}
 */
export function connectionsView(page) {
  if (page.guest) return { tiles: [], summary: "", tone: "off", guest: "Private while guests are here", note: "" };
  const tiles = page.rows.map((row) => ({
    id: row.id,
    name: row.name,
    state: row.state,
    stateWords: stateWords[row.state],
    times: timesText(row, page.at),
    why: row.state === "failing" && row.lastFailure !== null ? sentence(row.lastFailure) : "",
    meter: row.state === "off" ? null : meterOf(row.limit),
    expiry: expiryText(row.expiry),
    expiryNear: row.expiry?.near === true,
    switches: `${row.switches.length === 1 ? "Switch" : "Switches"}: ${row.switches.join(", ")}`,
    look: row.needsLook,
  }));
  const counts = page.counts;
  const tone = counts === null || counts.on === 0 ? "off" : counts.failing > 0 ? "failing" : counts.needsLook > 0 ? "look" : "ok";
  const since = page.since === null ? "" : ` since the hub started at ${whenText(page.since, page.at)}`;
  return { tiles, summary: page.summary, tone, guest: "", note: `Counts and times${since}, kept in memory only. Keys are never shown.` };
}
