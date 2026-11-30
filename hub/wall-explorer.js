// @ts-check

import { agoWords, deviceKinds } from "./wall-devices.js";

export const explorerUses = ["cast", "speaker", "printer", "spotify", "media", "tv", "xbox", "other"];
export const useWords = { cast: "Cast", speaker: "Speaker", printer: "Printer", spotify: "Spotify Connect", media: "Media", tv: "TV launcher", xbox: "Xbox", other: "Other" };
export const lookStates = ["ok", "stale", "failed", "waiting"];
export const mostHeard = 40;
export const heardTilesShown = 12;
export const servicesShown = 2;
export const explorerNote = "Read-only: the hub only asks the questions devices on a home network answer anyway. It never logs in, sends commands or checks ports.";

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const instantPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ipPattern = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const mdnsTypePattern = /^_[a-z0-9-]{1,30}\._(?:tcp|udp)$/;
const ssdpTypePattern = /^[A-Za-z0-9:._-]{1,100}$/;

/**
 * @typedef {"cast" | "speaker" | "printer" | "spotify" | "media" | "tv" | "xbox" | "other"} Use
 * @typedef {{ from: "mdns" | "ssdp", type: string, what: string, use: Use, name: string, detail: string }} HeardService
 * @typedef {{ deviceId: string | null, name: string, named: boolean, kind: string | null, ip: string | null, uses: Use[], note: string, services: HeardService[] }} HeardDevice
 * @typedef {{ state: "ok" | "stale" | "failed" | "waiting", why: string | null, at: string | null, asked: number, heard: number, cut: boolean }} Look
 * @typedef {{ kind: "explorer", guest: boolean, everyMinutes: number, lastLooked: string | null, looks: { mdns: Look, ssdp: Look }, counts: { devices: number, services: number, couldUse: number }, devices: HeardDevice[], more: number }} ExplorerPage
 * @typedef {{ page: ExplorerPage, dropped: number }} ReadExplorer
 * @typedef {{ use: Use, word: string }} UseChip
 * @typedef {{ key: string, name: string, uses: UseChip[], note: string, lines: string[], address: string, more: string }} HeardTile
 * @typedef {{ found: string, foundLabel: string, sub: string, tiles: HeardTile[], more: string, looked: string, lookState: string, guest: string, empty: string, dropped: string }} ExplorerView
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
 * @param {boolean} [empty]
 * @returns {boolean}
 */
function isText(value, most, empty = false) {
  return typeof value === "string" && (empty || value.length > 0) && value.length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 100_000;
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
 * @returns {value is HeardService}
 */
function isService(value) {
  if (!isObject(value) || !explorerUses.includes(String(value.use)) || !isText(value.what, 64) || !isText(value.name, 64, true) || !isText(value.detail, 64, true)) return false;
  if (value.from === "mdns") return typeof value.type === "string" && mdnsTypePattern.test(value.type);
  return value.from === "ssdp" && typeof value.type === "string" && (value.type === "" || ssdpTypePattern.test(value.type));
}

/**
 * @param {unknown} value
 * @returns {value is HeardDevice}
 */
export function isHeardDevice(value) {
  if (!isObject(value) || !isText(value.name, 64) || typeof value.named !== "boolean" || !isText(value.note, 400)) return false;
  if (!(value.deviceId === null || (typeof value.deviceId === "string" && /^[0-9a-f]{12}$/.test(value.deviceId)))) return false;
  if (!(value.kind === null || deviceKinds.includes(String(value.kind)))) return false;
  if (!(value.ip === null || (typeof value.ip === "string" && ipPattern.test(value.ip)))) return false;
  if (!Array.isArray(value.uses) || value.uses.length === 0 || value.uses.length > explorerUses.length || !value.uses.every((use) => explorerUses.includes(String(use)))) return false;
  return Array.isArray(value.services) && value.services.length > 0 && value.services.length <= 48 && value.services.every(isService);
}

/**
 * @param {unknown} value
 * @returns {Look | null}
 */
function lookOf(value) {
  if (!isObject(value) || !lookStates.includes(String(value.state)) || !(value.why === null || isText(value.why, 80)) || !(value.at === null || isInstant(value.at))) return null;
  if (!isCount(value.asked) || !isCount(value.heard) || typeof value.cut !== "boolean") return null;
  return /** @type {Look} */ ({ state: value.state, why: value.why, at: value.at, asked: value.asked, heard: value.heard, cut: value.cut });
}

/**
 * @param {unknown} value
 * @returns {ReadExplorer | null}
 */
export function readExplorerPage(value) {
  if (!isObject(value) || value.kind !== "explorer" || typeof value.guest !== "boolean" || !isCount(value.everyMinutes) || !(value.lastLooked === null || isInstant(value.lastLooked)) || !isCount(value.more)) return null;
  if (!isObject(value.looks) || !Array.isArray(value.devices) || value.devices.length > mostHeard) return null;
  const mdns = lookOf(value.looks.mdns);
  const ssdp = lookOf(value.looks.ssdp);
  const counts = value.counts;
  if (mdns === null || ssdp === null || !isObject(counts) || !isCount(counts.devices) || !isCount(counts.services) || !isCount(counts.couldUse)) return null;
  const guest = value.guest;
  const devices = value.devices.filter(isHeardDevice).map((device) => (guest ? { ...device, ip: null } : device));
  return {
    page: { kind: "explorer", guest, everyMinutes: Number(value.everyMinutes), lastLooked: /** @type {string | null} */ (value.lastLooked), looks: { mdns, ssdp }, counts: { devices: Number(counts.devices), services: Number(counts.services), couldUse: Number(counts.couldUse) }, devices, more: Number(value.more) },
    dropped: value.devices.length - devices.length,
  };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isExplorerPage(value) {
  return readExplorerPage(value) !== null;
}

/**
 * @param {HeardService} service
 * @returns {string}
 */
export function serviceLine(service) {
  const extra = service.detail !== "" ? service.detail : service.name;
  return extra === "" || extra === service.what ? service.what : `${service.what} \u00b7 ${extra}`;
}

/**
 * @param {Look} look
 * @param {string} name
 * @returns {string}
 */
function lookWords(look, name) {
  if (look.state === "ok") return `${name}: ${look.heard} answered${look.cut ? " (more than the hub keeps)" : ""}`;
  return `${name}: ${look.why ?? (look.state === "waiting" ? "not asked yet" : "the look failed")}`;
}

/**
 * @param {ExplorerPage} page
 * @param {number} now
 * @returns {string}
 */
export function lookedWords(page, now) {
  const when = page.lastLooked === null ? "Not looked yet." : `Looked ${agoWords(now - Date.parse(page.lastLooked))}.`;
  return `${when} ${lookWords(page.looks.mdns, "mDNS")} \u00b7 ${lookWords(page.looks.ssdp, "SSDP")}. It asks once ${page.everyMinutes === 60 ? "an hour" : `every ${page.everyMinutes} minutes`}.`;
}

/**
 * @param {ExplorerPage} page
 * @returns {string}
 */
function lookState(page) {
  const states = [page.looks.mdns.state, page.looks.ssdp.state];
  if (states.includes("failed")) return "failed";
  if (states.includes("stale")) return "stale";
  return states.every((state) => state === "waiting") ? "waiting" : "ok";
}

/**
 * @param {ExplorerPage} page
 * @param {{ now: number, guestNow?: boolean, dropped?: number }} options
 * @returns {ExplorerView}
 */
export function explorerView(page, options) {
  const guest = page.guest || options.guestNow === true;
  const tiles = page.devices.slice(0, heardTilesShown).map((device, i) => ({
    key: device.deviceId ?? `heard-${i}`,
    name: device.name,
    uses: device.uses.map((use) => ({ use, word: useWords[use] })),
    note: device.note,
    lines: device.services.slice(0, servicesShown).map(serviceLine),
    address: guest || device.ip === null ? "" : device.ip,
    more: device.services.length > servicesShown ? `and ${device.services.length - servicesShown} more` : "",
  }));
  const more = page.devices.length - tiles.length + page.more;
  const dropped = options.dropped ?? 0;
  return {
    found: String(page.counts.devices),
    foundLabel: page.counts.devices === 1 ? "device answered" : "devices answered",
    sub: `${page.counts.couldUse} the hub could use \u00b7 ${page.counts.services} ${page.counts.services === 1 ? "service" : "services"}`,
    tiles,
    more: more > 0 ? `and ${more} more in the hub app` : "",
    looked: lookedWords(page, options.now),
    lookState: lookState(page),
    guest: guest ? "Guest mode: names and uses only." : "",
    empty: page.devices.length === 0 ? (page.lastLooked === null ? "Nothing heard yet: the explorer asks once an hour." : "Nothing answered the explorer's questions.") : "",
    dropped: dropped > 0 ? `${dropped} ${dropped === 1 ? "device" : "devices"} left out: the hub sent something the wall didn't expect.` : "",
  };
}
