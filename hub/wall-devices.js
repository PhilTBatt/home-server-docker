// @ts-check

export const deviceKinds = ["phone", "computer", "tablet", "tv", "console", "speaker", "watch", "printer", "network", "smart-home", "server", "other"];
export const kindWords = { phone: "Phone", computer: "Computer", tablet: "Tablet", tv: "TV", console: "Console", speaker: "Speaker", watch: "Watch", printer: "Printer", network: "Network kit", "smart-home": "Smart home", server: "Server", other: "Device" };
export const scoutStates = ["ok", "stale", "failed"];
export const pingStates = ["off", "ok", "failed"];
export const mostDevices = 60;

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const instantPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ipPattern = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const macPattern = /^[0-9a-f]{2}(?::[0-9a-f]{2}){5}$/;

/**
 * @typedef {"phone" | "computer" | "tablet" | "tv" | "console" | "speaker" | "watch" | "printer" | "network" | "smart-home" | "server" | "other"} DeviceKind
 * @typedef {{ date: string, hours: string }} DeviceDay
 * @typedef {{ id: string, name: string, named: boolean, kind: DeviceKind, online: boolean | null, firstSeen: string | null, lastSeen: string | null, today: string | null, days: DeviceDay[], ip: string | null, mac: string | null, random: boolean | null }} Device
 * @typedef {{ state: "ok" | "stale" | "failed", why: string | null, at: string | null, ping: "off" | "ok" | "failed", pingWhy: string | null, answered: number | null, others: string[] }} Scout
 * @typedef {{ known: number, online: number, newToday: number, named: number }} Counts
 * @typedef {{ kind: "devices", guest: boolean, scout: Scout, counts: Counts, devices: Device[] }} DevicesPage
 * @typedef {{ page: DevicesPage, dropped: number }} ReadPage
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
 * @returns {boolean}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1000;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isInstant(value) {
  return typeof value === "string" && instantPattern.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isHours(value) {
  return typeof value === "string" && /^[01]{24}$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is Device}
 */
export function isDevice(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{12}$/.test(value.id) || !isText(value.name, 32) || typeof value.named !== "boolean" || !deviceKinds.includes(String(value.kind))) return false;
  if (!(value.online === null || typeof value.online === "boolean") || !(value.random === null || typeof value.random === "boolean")) return false;
  if (!(value.firstSeen === null || isInstant(value.firstSeen)) || !(value.lastSeen === null || isInstant(value.lastSeen)) || !(value.today === null || isHours(value.today))) return false;
  if (!(value.ip === null || (typeof value.ip === "string" && ipPattern.test(value.ip))) || !(value.mac === null || (typeof value.mac === "string" && macPattern.test(value.mac)))) return false;
  return Array.isArray(value.days) && value.days.length <= 7 && value.days.every((day) => isObject(day) && typeof day.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day.date) && isHours(day.hours));
}

/**
 * @param {unknown} value
 * @returns {Scout | null}
 */
function scoutOf(value) {
  if (!isObject(value) || !scoutStates.includes(String(value.state)) || !pingStates.includes(String(value.ping))) return null;
  if (!(value.why === null || isText(value.why, 80)) || !(value.pingWhy === null || isText(value.pingWhy, 80)) || !(value.at === null || isInstant(value.at)) || !(value.answered === null || isCount(value.answered))) return null;
  if (!Array.isArray(value.others) || value.others.length > 16 || !value.others.every((one) => typeof one === "string" && /^[a-z]{1,16}$/.test(one))) return null;
  return /** @type {Scout} */ ({ state: value.state, why: value.why, at: value.at, ping: value.ping, pingWhy: value.pingWhy, answered: value.answered, others: value.others });
}

/**
 * @param {unknown} value
 * @returns {ReadPage | null}
 */
export function readDevicesPage(value) {
  if (!isObject(value) || value.kind !== "devices" || typeof value.guest !== "boolean" || !Array.isArray(value.devices) || value.devices.length > mostDevices) return null;
  const scout = scoutOf(value.scout);
  const counts = value.counts;
  if (scout === null || !isObject(counts) || !isCount(counts.known) || !isCount(counts.online) || !isCount(counts.newToday) || !isCount(counts.named)) return null;
  const guest = value.guest;
  const devices = value.devices.filter(isDevice).map((device) => (guest ? { ...device, ip: null, mac: null, random: null, firstSeen: null, lastSeen: null, today: null, days: [] } : device));
  return { page: { kind: "devices", guest, scout, counts: { known: Number(counts.known), online: Number(counts.online), newToday: Number(counts.newToday), named: Number(counts.named) }, devices }, dropped: value.devices.length - devices.length };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isDevicesPage(value) {
  return readDevicesPage(value) !== null;
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function agoWords(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/**
 * @param {Scout} scout
 * @param {number} now
 * @returns {string}
 */
export function scoutWords(scout, now) {
  if (scout.state === "failed") return scout.why ?? "The scout couldn't look";
  const at = scout.at === null ? "" : ` ${agoWords(now - Date.parse(scout.at))}`;
  const first = scout.state === "stale" ? `${scout.why ?? "The scout hasn't looked for a while"}.` : `Looked${at}.`;
  const ping = scout.ping === "off" ? "Ping sweep off: quiet devices show as away." : scout.ping === "failed" ? `${scout.pingWhy ?? "The ping sweep failed"}.` : `${scout.answered ?? 0} answered the ping sweep.`;
  return `${first} ${ping}`;
}
