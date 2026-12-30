// @ts-check

import { agoWords, kindWords } from "./wall-devices.js";
import { daySpans, guestName, hoursWords, isFresh, londonNow, nowPercent } from "./wall-devices-map.js";
import { useWords } from "./wall-explorer.js";

export const hereShown = 7;
export const awayShown = 4;
export const noneSeenWords = "No devices seen yet. The scout, a small script on the server, looks every 5 minutes.";
export const noneFoundWords = "No devices yet. The scout, a small script on the server, finds them: it looks every 5 minutes once its timer is on. To start it, follow \"Installing it\" under \"Every device\" in the README.";
export const offersNote = "Found by the explorer. None of these are wired up yet.";

/**
 * @typedef {import("./wall-devices.js").Device} Device
 * @typedef {import("./wall-devices.js").DevicesPage} DevicesPage
 * @typedef {import("./wall-explorer.js").HeardDevice} HeardDevice
 * @typedef {import("./wall-devices-map.js").Span} Span
 * @typedef {{ id: string, name: string, seen: string, online: "on" | "off" | "unknown" }} AppRow
 * @typedef {{ id: string, name: string, line: string, spans: Span[] | null, nowPct: number | null, dayLabel: string }} AppFresh
 * @typedef {{ counts: string, fresh: AppFresh[], here: AppRow[], hereMore: AppRow[], moreLabel: string, away: AppRow[], awayMore: AppRow[], awayLabel: string, unknown: AppRow[], empty: string }} DevicesAppView
 * @typedef {{ word: string, note: string }} Offer
 * @typedef {{ id: string, name: string, kindLine: string, seenText: string, online: boolean, spans: Span[] | null, nowPct: number | null, dayLabel: string, yesterday: string, firstSeen: string, address: string, offers: Offer[], offersNote: string, suggestions: string[] }} DeviceDetail
 */

/**
 * @param {Device} device
 * @param {boolean} guest
 * @returns {string}
 */
function nameOf(device, guest) {
  return guest ? guestName(device.name) : device.name;
}

/**
 * @param {Device} device
 * @param {boolean} guest
 * @param {number} now
 * @returns {string}
 */
export function rowSeen(device, guest, now) {
  if (device.online === true) return "now";
  if (device.online === null) return "not known";
  if (guest || device.lastSeen === null) return "away";
  return agoWords(now - Date.parse(device.lastSeen));
}

/**
 * @param {DevicesPage} page
 * @param {{ now: number, later?: ReadonlySet<string> }} options
 * @returns {DevicesAppView}
 */
export function devicesAppView(page, options) {
  const guest = page.guest;
  const now = options.now;
  const later = options.later ?? new Set();
  const nowPct = guest ? null : nowPercent(now);
  const fresh = guest ? [] : page.devices.filter((device) => isFresh(device, now) && !device.named && !later.has(device.id));
  const row = (/** @type {Device} */ device) => ({ id: device.id, name: nameOf(device, guest), seen: rowSeen(device, guest, now), online: /** @type {"on" | "off" | "unknown"} */ (device.online === null ? "unknown" : device.online ? "on" : "off") });
  const freshIds = new Set(fresh.map((device) => device.id));
  const here = page.devices.filter((device) => device.online === true && !freshIds.has(device.id)).map(row);
  const away = page.devices.filter((device) => device.online === false).map(row);
  const unknown = page.devices.filter((device) => device.online === null).map(row);
  const hereMore = here.slice(hereShown);
  const awayMore = away.length > awayShown + 1 ? away.slice(awayShown) : [];
  const moreSays = (/** @type {AppRow[]} */ rows) => (rows.length === 0 ? "" : `Show ${rows.length} more: ${rows.slice(0, 3).map((one) => one.name).join(", ")}${rows.length > 3 ? " and others" : ""}`);
  const awayCount = Math.max(0, page.counts.known - page.counts.online);
  return {
    counts: page.counts.known === 0 ? "" : page.scout.state === "ok" ? `${page.counts.online} here now · ${awayCount} away` : `${page.counts.known} known · here now not known`,
    fresh: fresh.map((device) => ({
      id: device.id,
      name: device.name,
      line: [`First seen ${device.firstSeen === null ? "today" : londonNow(Date.parse(device.firstSeen)).clock}`, "not named yet", "here now"].join(" · "),
      spans: device.today === null ? null : daySpans(device.today, nowPct),
      nowPct,
      dayLabel: device.today === null ? "" : `Seen today ${hoursWords(device.today, { now: true, hour: londonNow(now).hour })}`,
    })),
    here: here.slice(0, hereShown),
    hereMore,
    moreLabel: moreSays(hereMore),
    away: away.slice(0, away.length - awayMore.length),
    awayMore,
    awayLabel: moreSays(awayMore),
    unknown,
    empty: page.devices.length > 0 ? "" : page.scout.state === "ok" ? noneSeenWords : page.scout.why === null || page.scout.why.startsWith("The scout hasn't run yet") ? noneFoundWords : `No devices yet. ${page.scout.why}.`,
  };
}

/**
 * @param {string} hours
 * @param {number} hour
 * @returns {number | null}
 */
export function onSince(hours, hour) {
  if (hours[hour] !== "1") return null;
  let start = hour;
  while (start > 0 && hours[start - 1] === "1") start--;
  return start;
}

/**
 * @param {string} kind
 * @returns {string}
 */
function kindLine(kind) {
  const word = kindWords[/** @type {keyof typeof kindWords} */ (kind)] ?? "Device";
  if (kind === "other") return "A device";
  if (kind === "network") return "Network kit";
  if (kind === "smart-home") return "A smart home device";
  return `${/^[AEIOU]/.test(word) ? "An" : "A"} ${word === "TV" ? word : word.toLowerCase()}`;
}

/**
 * @param {Device} device
 * @param {HeardDevice[]} heard
 * @returns {HeardDevice | undefined}
 */
export function heardFor(device, heard) {
  return heard.find((one) => one.deviceId === device.id);
}

/**
 * @param {Device} device
 * @param {HeardDevice[]} heard
 * @returns {string[]}
 */
export function nameSuggestions(device, heard) {
  const found = heardFor(device, heard);
  const word = kindWords[device.kind];
  const all = [found !== undefined && !found.named ? found.name : "", device.kind === "other" ? "" : word].map((one) => one.trim()).filter((one) => one !== "" && [...one].length <= 32 && one !== device.name);
  return [...new Set(all)];
}

/**
 * @param {Device} device
 * @param {DevicesPage} page
 * @param {HeardDevice[]} heard
 * @param {number} now
 * @returns {DeviceDetail}
 */
export function deviceDetail(device, page, heard, now) {
  const guest = page.guest;
  const { hour } = londonNow(now);
  const nowPct = guest ? null : nowPercent(now);
  const since = device.online === true && device.today !== null ? onSince(device.today, hour) : null;
  const seenText = device.online === true ? (since === null ? "now" : `now · since ${String(since).padStart(2, "0")}:00`) : rowSeen(device, guest, now);
  const yesterday = device.days.length >= 2 ? device.days[device.days.length - 2] : null;
  const yesterdayWords = yesterday === null ? "" : hoursWords(yesterday.hours, { now: false, hour: 0 });
  const found = heardFor(device, heard);
  const offers = found === undefined ? [] : found.uses.filter((use) => use !== "other").map((use) => ({ word: useWords[use], note: "could use" }));
  const mac = device.mac === null ? "" : device.random ? `${device.mac} (made-up MAC)` : device.mac;
  return {
    id: device.id,
    name: nameOf(device, guest),
    kindLine: kindLine(device.kind),
    seenText,
    online: device.online === true,
    spans: guest || device.today === null ? null : daySpans(device.today, nowPct),
    nowPct,
    dayLabel: guest || device.today === null ? "" : (() => {
      const words = hoursWords(device.today, { now: device.online === true, hour });
      return words === "" ? "Not seen today" : `Today: seen ${words}`;
    })(),
    yesterday: guest || yesterday === null ? "" : yesterdayWords === "" ? "Yesterday: not seen" : `Yesterday: ${yesterdayWords}`,
    firstSeen: guest || device.firstSeen === null ? "" : `First seen ${agoWords(now - Date.parse(device.firstSeen))}`,
    address: guest ? "" : [device.ip ?? "", mac].filter((one) => one !== "").join(" · "),
    offers,
    offersNote: offers.length === 0 ? (found === undefined ? "The explorer hasn't heard anything from it." : "It answered the explorer, but nothing the hub could use.") : offersNote,
    suggestions: guest ? [] : nameSuggestions(device, heard),
  };
}
