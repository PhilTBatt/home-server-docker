// @ts-check

import { guestName } from "./wall-devices-map.js";
import { explorerNote, lookedWords, useWords } from "./wall-explorer.js";

export const sweepCentre = { x: 350, y: 320, r: 185 };
export const sweepRings = [0.35, 0.68, 1];
export const sweepSeconds = 16;
export const sweepTurns = 4;
export const blipsShown = 8;
export const rowsShown = 12;

/**
 * @typedef {import("./wall-explorer.js").ExplorerPage} ExplorerPage
 * @typedef {import("./wall-explorer.js").HeardDevice} HeardDevice
 * @typedef {{ key: string, name: string, can: string, x: number, y: number, side: string, delay: number }} Blip
 * @typedef {{ key: string, name: string, can: string, couldUse: boolean }} ReportRow
 * @typedef {{ found: string, status: string, heading: string, centre: { x: number, y: number, r: number }, rings: number[], blips: Blip[], rows: ReportRow[], more: string, looked: string, lookState: string, guest: string, empty: string, dropped: string, note: string, seconds: number, turns: number, still: boolean, moving: number }} SweepView
 */

/**
 * @param {HeardDevice} device
 * @returns {string}
 */
export function canWords(device) {
  const useful = device.uses.filter((use) => use !== "other");
  return useful.length === 0 ? "answers, nothing the hub uses yet" : useful.map((use) => useWords[use]).join(" · ");
}

/**
 * @param {number} bearing
 * @returns {"left" | "right" | "up-left" | "up-right" | "down-left" | "down-right"}
 */
export function tagSide(bearing) {
  const left = bearing > 180;
  if (bearing <= 30 || bearing >= 330) return left ? "up-left" : "up-right";
  if (bearing >= 150 && bearing <= 210) return left ? "down-left" : "down-right";
  return left ? "left" : "right";
}

/**
 * @param {number} i
 * @param {number} count
 * @returns {{ x: number, y: number, side: "left" | "right" | "up-left" | "up-right" | "down-left" | "down-right", bearing: number }}
 */
export function blipAt(i, count) {
  const bearing = Math.round(((20 + (360 * i) / Math.max(1, count)) % 360) * 10) / 10;
  const reach = sweepCentre.r * (i % 2 === 0 ? 0.9 : 0.76);
  const turn = (bearing * Math.PI) / 180;
  const x = Math.round(sweepCentre.x + reach * Math.sin(turn));
  const y = Math.round(sweepCentre.y - reach * Math.cos(turn));
  return { x, y, side: tagSide(bearing), bearing };
}

/**
 * @param {ExplorerPage} page
 * @param {{ now: number, guestNow?: boolean, dropped?: number, still?: boolean }} options
 * @returns {SweepView}
 */
export function sweepView(page, options) {
  const guest = page.guest || options.guestNow === true;
  const still = options.still === true;
  const nameOf = (/** @type {HeardDevice} */ device) => (guest ? guestName(device.name) : device.name);
  const keyOf = (/** @type {HeardDevice} */ device, /** @type {number} */ i) => device.deviceId ?? `heard-${i}`;
  const heard = page.devices.slice(0, blipsShown);
  const blips = heard.map((device, i) => {
    const at = blipAt(i, heard.length);
    return { key: keyOf(device, i), name: nameOf(device), can: canWords(device), x: at.x, y: at.y, side: at.side, delay: Math.round(((at.bearing / 360) * sweepSeconds - sweepSeconds) * 100) / 100 };
  });
  const rows = page.devices.slice(0, rowsShown).map((device, i) => ({ key: keyOf(device, i), name: nameOf(device), can: canWords(device), couldUse: device.uses.some((use) => use !== "other") }));
  const count = page.counts.devices;
  const more = page.devices.length - rows.length + page.more;
  const dropped = options.dropped ?? 0;
  const states = [page.looks.mdns.state, page.looks.ssdp.state];
  const lookState = states.includes("failed") ? "failed" : states.includes("stale") ? "stale" : states.every((state) => state === "waiting") ? "waiting" : "ok";
  return {
    found: String(count),
    status: page.lastLooked === null ? "Not swept yet" : `Swept · ${count} answered`,
    heading: count === 0 ? "Nothing has answered yet" : `Found ${count} ${count === 1 ? "thing that answers" : "things that answer"}`,
    centre: sweepCentre,
    rings: sweepRings.map((ring) => Math.round(ring * sweepCentre.r)),
    blips,
    rows,
    more: more > 0 ? `and ${more} more in the hub app` : "",
    looked: lookedWords(page, options.now),
    lookState,
    guest: guest ? "Guest mode: names and uses only." : "",
    empty: page.devices.length === 0 ? (page.lastLooked === null ? "Nothing heard yet: the explorer asks once an hour." : "Nothing answered the explorer's questions.") : "",
    dropped: dropped > 0 ? `${dropped} ${dropped === 1 ? "device" : "devices"} left out: the hub sent something the wall didn't expect.` : "",
    note: explorerNote,
    seconds: sweepSeconds,
    turns: still ? 0 : sweepTurns,
    still,
    moving: still ? 0 : 1 + blips.length,
  };
}
