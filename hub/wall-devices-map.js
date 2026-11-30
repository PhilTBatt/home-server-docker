// @ts-check

import { agoWords, kindWords, scoutWords } from "./wall-devices.js";

export const mapKindOrder = ["network", "server", "computer", "phone", "tablet", "watch", "tv", "console", "speaker", "smart-home", "printer", "other"];
export const mapShown = 14;
export const mapCentre = { x: 640, y: 330 };
export const outerRing = { rx: 470, ry: 195 };
export const innerRing = { rx: 285, ry: 125 };
export const arcFrom = 135;
export const arcSpan = 270;
export const mostPackets = 3;
export const freshMs = 24 * 3_600_000;
export const centreName = "Home network";
export const housePath = "M530 300 L640 250 L750 300 L750 390 L530 390 Z";
export const devicesMapNote = "Laid out by kind round the house. Where each one really is comes later. Names are yours, from the hub app.";

const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const hexPair = "[0-9a-f]{2}";
const addressLike = [
  new RegExp(`${hexPair}(?:[^\\p{L}\\p{N}\\s]{1,3}${hexPair}){5}`, "giu"),
  new RegExp(`${hexPair}(?:\\s${hexPair}){5}`, "giu"),
  /[0-9a-f]{4}(?:[^\p{L}\p{N}\s]{1,3}[0-9a-f]{4}){2}/giu,
  /[0-9a-f]{12,}/giu,
  /\d{1,3}(?:[^\p{L}\p{N}]{1,3}\d{1,3}){3}/gu,
  /(?<![\p{L}\p{N}:])(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?|::[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)(?:%[\p{L}\p{N}]+)?(?![\p{L}\p{N}:])/giu,
  /(?<![\p{L}\p{N}:])[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){7}(?![\p{L}\p{N}:])/giu,
];
const trailingHex = /[0-9a-f]{6,}(?=[^\p{L}\p{N}]*$)/iu;

/**
 * @typedef {import("./wall-devices.js").Device} Device
 * @typedef {import("./wall-devices.js").DevicesPage} DevicesPage
 * @typedef {{ l: number, w: number }} Span
 * @typedef {{ key: string, name: string, kind: string, kindWord: string, online: "on" | "off" | "unknown", fresh: boolean, x: number, y: number, size: number, above: boolean, seen: string, spans: Span[] | null, dayLabel: string }} MapNode
 * @typedef {{ key: string, x: number, y: number, len: number, deg: number, on: boolean, fresh: boolean, packet: { seconds: number, delay: number } | null }} MapLink
 * @typedef {{ key: string, name: string, line: string, spans: Span[] | null, dayLabel: string }} FreshCard
 * @typedef {{ here: string, away: string, centre: { x: number, y: number, name: string }, house: string, nodes: MapNode[], links: MapLink[], fresh: FreshCard | null, freshMore: string, nowPct: number | null, more: string, scout: string, scoutState: string, guest: string, empty: string, dropped: string, note: string, still: boolean, moving: number }} DevicesMapView
 */

/**
 * @param {unknown} picture
 * @returns {boolean}
 */
export function isDevicesR9(picture) {
  return typeof picture === "object" && picture !== null && !Array.isArray(picture) && /** @type {{ devicesR9?: unknown }} */ (picture).devicesR9 === true;
}

/**
 * @param {string} name
 * @returns {string}
 */
export function guestName(name) {
  const source = name.normalize("NFKC");
  /** @type {[number, number][]} */
  const spans = [];
  for (const pattern of addressLike) for (const found of source.matchAll(pattern)) spans.push([found.index, found.index + found[0].length]);
  const tail = trailingHex.exec(source);
  if (tail !== null && /\d/.test(tail[0])) spans.push([tail.index, tail.index + tail[0].length]);
  spans.sort((one, other) => one[0] - other[0]);
  let out = "";
  let at = 0;
  for (const [start, end] of spans) {
    if (end <= at) continue;
    out += source.slice(at, Math.max(at, start)) + " ";
    at = end;
  }
  out += source.slice(at);
  const tidy = out.replace(/\(\s*\)|\[\s*\]/g, " ").replace(/\s+/g, " ").replace(/^[\s:_.,/-]+|[\s:_.,/-]+$/g, "").trim();
  return tidy === "" ? "Unnamed device" : tidy;
}

/**
 * @param {number} now
 * @returns {{ hour: number, minute: number, clock: string }}
 */
export function londonNow(now) {
  const clock = londonClock.format(new Date(now));
  const [hour, minute] = clock.split(":").map(Number);
  return { hour, minute, clock };
}

/**
 * @param {number} now
 * @returns {number}
 */
export function nowPercent(now) {
  const { hour, minute } = londonNow(now);
  return Math.round(((hour + minute / 60) / 24) * 1000) / 10;
}

/**
 * @param {string} hours
 * @param {number | null} nowPct
 * @returns {Span[]}
 */
export function daySpans(hours, nowPct) {
  /** @type {Span[]} */
  const spans = [];
  let start = -1;
  for (let hour = 0; hour <= 24; hour++) {
    const lit = hour < 24 && hours[hour] === "1";
    if (lit && start < 0) start = hour;
    if (!lit && start >= 0) {
      const l = Math.round((start / 24) * 1000) / 10;
      const end = Math.round((hour / 24) * 1000) / 10;
      const r = nowPct !== null && l < nowPct ? Math.min(end, nowPct) : end;
      spans.push({ l, w: Math.round((Math.max(r, l + 0.5) - l) * 10) / 10 });
      start = -1;
    }
  }
  return spans;
}

/**
 * @param {number} hour
 * @returns {string}
 */
function hourText(hour) {
  return `${String(hour).padStart(2, "0")}:00`;
}

/**
 * @param {string} hours
 * @param {{ now: boolean, hour: number }} today
 * @returns {string}
 */
export function hoursWords(hours, today) {
  /** @type {string[]} */
  const parts = [];
  let start = -1;
  for (let hour = 0; hour <= 24; hour++) {
    const lit = hour < 24 && hours[hour] === "1";
    if (lit && start < 0) start = hour;
    if (!lit && start >= 0) {
      parts.push(`${hourText(start)} to ${today.now && hour > today.hour ? "now" : hour === 24 ? "midnight" : hourText(hour)}`);
      start = -1;
    }
  }
  return parts.join(", ");
}

/**
 * @param {string} name
 * @param {string | null} today
 * @param {boolean} online
 * @param {number} now
 * @returns {string}
 */
export function dayLabel(name, today, online, now) {
  if (today === null) return "";
  const words = hoursWords(today, { now: online, hour: londonNow(now).hour });
  return words === "" ? `${name} today: not seen` : `${name} today: seen ${words}`;
}

/**
 * @param {Device} device
 * @param {number} now
 * @returns {boolean}
 */
export function isFresh(device, now) {
  return device.online === true && device.firstSeen !== null && now - Date.parse(device.firstSeen) < freshMs;
}

/**
 * @param {Device} device
 * @param {boolean} guest
 * @param {number} now
 * @returns {string}
 */
export function mapSeen(device, guest, now) {
  if (device.online === true) return !guest && isFresh(device, now) ? "new" : "now";
  if (device.online === null) return "not known";
  if (guest || device.lastSeen === null) return "away";
  return agoWords(now - Date.parse(device.lastSeen));
}

/**
 * @param {Device} device
 * @returns {number}
 */
function kindRank(device) {
  return mapKindOrder.indexOf(device.kind);
}

/**
 * @param {Device[]} devices
 * @param {boolean} guest
 * @param {number} now
 * @returns {Device[]}
 */
export function mapPicked(devices, guest, now) {
  const rank = (/** @type {Device} */ device) => (!guest && isFresh(device, now) ? 0 : device.online === true ? 1 : device.online === null ? 2 : 3);
  const seenAt = (/** @type {Device} */ device) => (device.lastSeen === null ? 0 : Date.parse(device.lastSeen));
  const picked = [...devices].sort((one, other) => rank(one) - rank(other) || seenAt(other) - seenAt(one) || (one.id < other.id ? -1 : one.id > other.id ? 1 : 0)).slice(0, mapShown);
  return picked.sort((one, other) => kindRank(one) - kindRank(other) || (one.id < other.id ? -1 : one.id > other.id ? 1 : 0));
}

/**
 * @param {number} i
 * @param {number} count
 * @returns {{ x: number, y: number, above: boolean }}
 */
export function slotAt(i, count) {
  const degrees = count === 1 ? 270 : arcFrom + (arcSpan * (i + 0.5)) / count;
  const ring = count > 1 && i % 2 === 1 ? innerRing : outerRing;
  const turn = (degrees * Math.PI) / 180;
  const x = Math.round(mapCentre.x + ring.rx * Math.cos(turn));
  const y = Math.round(mapCentre.y + ring.ry * Math.sin(turn));
  return { x, y, above: y < mapCentre.y };
}

/**
 * @param {string} kind
 * @returns {number}
 */
function sizeOf(kind) {
  if (kind === "server") return 24;
  if (kind === "network" || kind === "tv" || kind === "computer") return 22;
  if (kind === "smart-home") return 14;
  return 16;
}

/**
 * @param {DevicesPage} page
 * @param {{ now: number, guestNow?: boolean, dropped?: number, still?: boolean }} options
 * @returns {DevicesMapView}
 */
export function devicesMapView(page, options) {
  const guest = page.guest || options.guestNow === true;
  const still = options.still === true;
  const now = options.now;
  const nowPct = guest ? null : nowPercent(now);
  const picked = mapPicked(page.devices, guest, now);
  const nameOf = (/** @type {Device} */ device) => (guest ? guestName(device.name) : device.name);
  const nodes = picked.map((device, i) => {
    const slot = slotAt(i, picked.length);
    const fresh = !guest && isFresh(device, now);
    const today = guest ? null : device.today;
    return {
      key: device.id,
      name: nameOf(device),
      kind: device.kind,
      kindWord: kindWords[device.kind],
      online: /** @type {"on" | "off" | "unknown"} */ (device.online === null ? "unknown" : device.online ? "on" : "off"),
      fresh,
      x: slot.x,
      y: slot.y,
      size: sizeOf(device.kind),
      above: slot.above,
      seen: mapSeen(device, guest, now),
      spans: today === null ? null : daySpans(today, nowPct),
      dayLabel: dayLabel(nameOf(device), today, device.online === true, now),
    };
  });
  let packets = 0;
  const links = nodes.map((node, i) => {
    const dx = node.x - mapCentre.x;
    const dy = node.y - mapCentre.y;
    const on = node.online === "on";
    const packet = !still && on && packets < mostPackets ? { seconds: [3.2, 4, 4.8][packets % 3], delay: -((packets++ * 13) % 40) / 10 } : null;
    return { key: node.key, x: mapCentre.x, y: mapCentre.y, len: Math.round(Math.hypot(dx, dy)), deg: Math.round((Math.atan2(dy, dx) * 180) / Math.PI * 10) / 10, on, fresh: node.fresh, packet, i };
  }).map(({ i, ...link }) => link);
  const freshOnes = guest ? [] : page.devices.filter((device) => isFresh(device, now));
  const first = freshOnes[0];
  const fresh = first === undefined ? null : {
    key: first.id,
    name: first.name,
    line: [`New`, `first seen ${first.firstSeen === null ? "today" : londonNow(Date.parse(first.firstSeen)).clock}`, first.named ? "named" : "not named yet"].join(" · "),
    spans: first.today === null ? null : daySpans(first.today, nowPct),
    dayLabel: dayLabel(first.name, first.today, true, now),
  };
  const more = page.devices.length - picked.length + Math.max(0, page.counts.known - page.devices.length);
  const dropped = options.dropped ?? 0;
  const moving = still ? 0 : links.filter((link) => link.packet !== null).length + 1 + (fresh === null ? 0 : 1);
  const away = Math.max(0, page.counts.known - page.counts.online);
  return {
    here: page.scout.state === "ok" ? `${page.counts.online} here` : "Here now: not known",
    away: page.scout.state === "ok" ? `${away} away` : `${page.counts.known} known`,
    centre: { x: mapCentre.x, y: mapCentre.y, name: centreName },
    house: housePath,
    nodes,
    links,
    fresh,
    freshMore: freshOnes.length > 1 ? `and ${freshOnes.length - 1} more new today` : "",
    nowPct,
    more: more > 0 ? `and ${more} more in the hub app` : "",
    scout: scoutWords(page.scout, now),
    scoutState: page.scout.state,
    guest: guest ? "Guest mode: names and who's here only." : "",
    empty: page.devices.length === 0 ? (page.scout.state === "failed" ? "No devices yet: the scout hasn't looked." : "No devices seen yet.") : "",
    dropped: dropped > 0 ? `${dropped} ${dropped === 1 ? "device" : "devices"} left out: the hub sent something the wall didn't expect.` : "",
    note: devicesMapNote,
    still,
    moving,
  };
}
