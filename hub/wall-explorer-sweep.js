// @ts-check

import { guestName } from "./wall-devices-map.js";
import { explorerNote, lookedWords, sweptState, useWords } from "./wall-explorer.js";
import { wideOf, wrapped, wrappedNames } from "./wall-wrap.js";

export const sweepCentre = { x: 350, y: 310, r: 185 };
export const sweepRings = [0.35, 0.68, 1];
export const sweepSeconds = 16;
export const sweepTurns = 4;
export const blipsShown = 8;
export const rowsShown = 12;
export const tagRoom = { px: 14, room: 138, most: 2 };
export const rowRoom = { px: 16, room: 236, most: 2 };
const usesRoom = 150;
const rowsTall = 318;

/**
 * @typedef {import("./wall-explorer.js").ExplorerPage} ExplorerPage
 * @typedef {import("./wall-explorer.js").HeardDevice} HeardDevice
 * @typedef {{ key: string, name: string, nameLines: string[], can: string, canLines: string[], x: number, y: number, side: string, delay: number }} Blip
 * @typedef {{ key: string, name: string, nameLines: string[], can: string, couldUse: boolean }} ReportRow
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
 * @param {HeardDevice} device
 * @param {number} [most]
 * @returns {string[]}
 */
export function tagUses(device, most = 2) {
  const useful = device.uses.filter((use) => use !== "other").map((use) => useWords[use]);
  if (useful.length === 0) return ["no use yet"];
  /** @type {string[]} */
  const lines = [];
  for (const [i, use] of useful.entries()) {
    const joined = lines.length === 0 ? "" : `${lines[lines.length - 1]} \u00b7 ${use}`;
    const left = useful.length - i - 1;
    if (joined !== "" && wideOf(`${joined}${left > 0 && lines.length === most ? " +9" : ""}`, tagRoom.px) <= tagRoom.room) lines[lines.length - 1] = joined;
    else if (lines.length < most) lines.push(use);
    else return [...lines.slice(0, -1), `${lines[lines.length - 1]} +${left + 1}`];
  }
  return lines;
}

/**
 * @param {{ name: string, nameLines: string[], can: string, couldUse: boolean }} row
 * @returns {number}
 */
function rowTall(row) {
  return 11 + 19 * row.nameLines.length + Math.max(row.couldUse ? 23 : 17, 17 * wrapped(row.can, { px: 14, room: row.couldUse ? usesRoom : rowRoom.room, most: 4 }).length);
}

/**
 * @template {{ name: string, nameLines: string[], can: string, couldUse: boolean }} Row
 * @param {Row[]} rows
 * @returns {Row[]}
 */
function rowsThatFit(rows) {
  let left = rowsTall;
  let shown = 0;
  while (shown < rows.length) {
    const pair = rows.slice(shown, shown + 2);
    left -= Math.max(...pair.map(rowTall));
    if (left < 0) break;
    shown += pair.length;
  }
  return rows.slice(0, shown);
}

/**
 * @param {ExplorerPage} page
 * @returns {{ status: string, heading: string, empty: string }}
 */
function sweptWords(page) {
  const count = page.counts.devices;
  const state = sweptState(page);
  const said = {
    ok: { status: `Swept \u00b7 ${count} answered`, heading: "Nothing answered", empty: "Nothing answered the explorer's questions." },
    waiting: { status: "Not swept yet", heading: "Nothing has answered yet", empty: "Nothing heard yet: the explorer asks once an hour." },
    stale: { status: "Not swept lately", heading: "Nothing fresh to show", empty: "What it heard before is too old to show." },
    failed: { status: "The sweep didn\u2019t work", heading: "Couldn\u2019t look", empty: "The explorer couldn\u2019t ask, so what\u2019s out there isn\u2019t known." },
    unread: { status: "Can\u2019t see the last sweep", heading: "Couldn\u2019t be read", empty: "What the explorer heard couldn\u2019t be read." },
  }[state === "failed" && page.lastLooked === null ? "unread" : state];
  return { ...said, heading: count > 0 ? `Found ${count} ${count === 1 ? "thing that answers" : "things that answer"}` : said.heading, empty: page.devices.length > 0 ? "" : said.empty };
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
  const tagNames = wrappedNames(heard.map(nameOf), tagRoom);
  const blips = heard.map((device, i) => {
    const at = blipAt(i, heard.length);
    return { key: keyOf(device, i), name: nameOf(device), nameLines: tagNames[i], can: canWords(device), canLines: tagUses(device, at.side.includes("-") && tagNames[i].length > 1 ? 1 : 2), x: at.x, y: at.y, side: at.side, delay: Math.round(((at.bearing / 360) * sweepSeconds - sweepSeconds) * 100) / 100 };
  });
  const listed = page.devices.slice(0, rowsShown);
  const rowNames = wrappedNames(listed.map(nameOf), rowRoom);
  const rows = rowsThatFit(listed.map((device, i) => ({ key: keyOf(device, i), name: nameOf(device), nameLines: rowNames[i], can: canWords(device), couldUse: device.uses.some((use) => use !== "other") })));
  const words = sweptWords(page);
  const more = page.devices.length - rows.length + page.more;
  const dropped = options.dropped ?? 0;
  const states = [page.looks.mdns.state, page.looks.ssdp.state];
  const lookState = states.includes("failed") ? "failed" : states.includes("stale") ? "stale" : states.every((state) => state === "waiting") ? "waiting" : "ok";
  return {
    found: String(page.counts.devices),
    status: words.status,
    heading: words.heading,
    centre: sweepCentre,
    rings: sweepRings.map((ring) => Math.round(ring * sweepCentre.r)),
    blips,
    rows,
    more: more > 0 ? `and ${more} more in the hub app` : "",
    looked: lookedWords(page, options.now),
    lookState,
    guest: guest ? "Guest mode: names and uses only." : "",
    empty: words.empty,
    dropped: dropped > 0 ? `${dropped} ${dropped === 1 ? "device" : "devices"} left out: the hub sent something the wall didn't expect.` : "",
    note: explorerNote,
    seconds: sweepSeconds,
    turns: still ? 0 : sweepTurns,
    still,
    moving: still ? 0 : 1 + blips.length,
  };
}
