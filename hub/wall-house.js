// @ts-check

import { deviceKinds, kindWords } from "./wall-devices.js";

export const gridWidth = 48;
export const gridHeight = 27;
export const cellPx = 18;
export const mostRooms = 16;
export const mostPlaced = 120;
export const mostWaiting = 40;
export const waitingShown = 5;
export const houseWaiting = "Drawing the house map. It needs the wall's Preact build: bash host/hub-build.sh on the server.";
export const houseNote = "Home or away only: the map never says which room anyone is in. Rooms and places are yours, from the hub app.";

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const uses = ["cast", "speaker", "printer", "spotify", "media", "tv", "xbox", "other"];

/**
 * @typedef {import("./wall-devices.js").DeviceKind} DeviceKind
 * @typedef {{ name: string, x: number, y: number, width: number, height: number, placed: number, online: number }} HouseRoom
 * @typedef {{ id: string, name: string, kind: DeviceKind, online: boolean | null, x: number, y: number, room: string | null }} PlacedDevice
 * @typedef {{ id: string, name: string, kind: DeviceKind, online: boolean | null, found: string | null, uses: string[] }} WaitingDevice
 * @typedef {{ placed: number, waiting: number, online: number, onlinePlaced: number }} HouseCounts
 * @typedef {{ kind: "house", guest: boolean, grid: { width: number, height: number }, home: "home" | "away" | null, scout: "ok" | "stale" | "failed", rooms: HouseRoom[], placed: PlacedDevice[], waiting: WaitingDevice[], more: number, heardOnly: number, counts: HouseCounts }} HouseMapPage
 * @typedef {{ page: HouseMapPage, dropped: number }} ReadHouse
 * @typedef {{ key: string, name: string, line: string, left: number, top: number, width: number, height: number }} RoomBox
 * @typedef {{ key: string, name: string, kindWord: string, online: "on" | "off" | "unknown", left: number, top: number, below: boolean, side: "start" | "middle" | "end" }} DeviceDot
 * @typedef {{ key: string, name: string, line: string, found: boolean, online: "on" | "off" | "unknown" }} WaitingTile
 * @typedef {{ home: string, homeTone: "home" | "away" | "none", count: string, sub: string, width: number, height: number, rooms: RoomBox[], dots: DeviceDot[], waitingTitle: string, waiting: WaitingTile[], waitingMore: string, empty: string, scout: string, guest: string, note: string }} HouseView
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
  return typeof value === "string" && value.length > 0 && value.length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {value is number}
 */
function isWhole(value, least, most) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isOnline(value) {
  return value === null || typeof value === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is HouseRoom}
 */
export function isHouseRoom(value) {
  if (!isObject(value) || !isText(value.name, 24) || !isWhole(value.x, 0, gridWidth - 2) || !isWhole(value.y, 0, gridHeight - 2)) return false;
  return isWhole(value.width, 2, gridWidth - value.x) && isWhole(value.height, 2, gridHeight - value.y) && isWhole(value.placed, 0, mostPlaced) && isWhole(value.online, 0, mostPlaced);
}

/**
 * @param {unknown} value
 * @returns {value is PlacedDevice}
 */
export function isPlacedDevice(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{12}$/.test(value.id) || !isText(value.name, 32) || !deviceKinds.includes(String(value.kind)) || !isOnline(value.online)) return false;
  return isWhole(value.x, 0, gridWidth - 1) && isWhole(value.y, 0, gridHeight - 1) && (value.room === null || isText(value.room, 24));
}

/**
 * @param {unknown} value
 * @returns {value is WaitingDevice}
 */
export function isWaitingDevice(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{12}$/.test(value.id) || !isText(value.name, 32) || !deviceKinds.includes(String(value.kind)) || !isOnline(value.online)) return false;
  return (value.found === null || isText(value.found, 200)) && Array.isArray(value.uses) && value.uses.length <= uses.length && value.uses.every((one) => uses.includes(String(one)));
}

/**
 * @param {unknown} value
 * @returns {ReadHouse | null}
 */
export function readHouseMap(value) {
  if (!isObject(value) || value.kind !== "house" || typeof value.guest !== "boolean" || !isObject(value.grid) || value.grid.width !== gridWidth || value.grid.height !== gridHeight) return null;
  if (!(value.home === null || value.home === "home" || value.home === "away") || !["ok", "stale", "failed"].includes(String(value.scout))) return null;
  if (!Array.isArray(value.rooms) || value.rooms.length > mostRooms || !Array.isArray(value.placed) || value.placed.length > mostPlaced || !Array.isArray(value.waiting) || value.waiting.length > mostWaiting) return null;
  const counts = value.counts;
  if (!isWhole(value.more, 0, 1000) || !isWhole(value.heardOnly, 0, 1000) || !isObject(counts) || !isWhole(counts.placed, 0, 1000) || !isWhole(counts.waiting, 0, 1000) || !isWhole(counts.online, 0, 1000) || !isWhole(counts.onlinePlaced, 0, 1000)) return null;
  const rooms = value.rooms.filter(isHouseRoom);
  const placed = value.placed.filter(isPlacedDevice);
  const waiting = value.waiting.filter(isWaitingDevice);
  const guest = value.guest;
  const dropped = value.rooms.length - rooms.length + value.placed.length - placed.length + value.waiting.length - waiting.length;
  return {
    page: { kind: "house", guest, grid: { width: gridWidth, height: gridHeight }, home: guest ? null : /** @type {"home" | "away" | null} */ (value.home), scout: /** @type {"ok" | "stale" | "failed"} */ (value.scout), rooms, placed, waiting, more: value.more, heardOnly: guest ? 0 : value.heardOnly, counts: { placed: counts.placed, waiting: counts.waiting, online: counts.online, onlinePlaced: counts.onlinePlaced } },
    dropped,
  };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isHouseMapPage(value) {
  return readHouseMap(value) !== null;
}

/**
 * @param {number} x
 * @param {number} [edge]
 * @returns {"start" | "middle" | "end"}
 */
export function labelSide(x, edge = 4) {
  if (x < edge) return "start";
  if (x > gridWidth - 1 - edge) return "end";
  return "middle";
}

/**
 * @param {boolean | null} online
 * @param {boolean} known
 * @returns {"on" | "off" | "unknown"}
 */
function onlineOf(online, known) {
  if (!known || online === null) return "unknown";
  return online ? "on" : "off";
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * @param {HouseMapPage} page
 * @param {{ guestNow?: boolean, dropped?: number }} options
 * @returns {HouseView}
 */
export function houseView(page, options) {
  const guest = page.guest || options.guestNow === true;
  const known = page.scout === "ok";
  const home = guest ? null : page.home;
  const rooms = page.rooms.map((room) => ({
    key: room.name,
    name: room.name,
    line: room.placed === 0 ? "" : known ? `${room.online} of ${room.placed} on` : counted(room.placed, "device", "devices"),
    left: room.x * cellPx,
    top: room.y * cellPx,
    width: room.width * cellPx,
    height: room.height * cellPx,
  }));
  const dots = page.placed.map((device) => ({
    key: device.id,
    name: device.name,
    kindWord: kindWords[device.kind],
    online: onlineOf(device.online, known),
    left: device.x * cellPx + cellPx / 2,
    top: device.y * cellPx + cellPx / 2,
    below: device.y < gridHeight - 2,
    side: labelSide(device.x),
  }));
  const shown = page.waiting.slice(0, waitingShown);
  const waiting = shown.map((device) => ({
    key: device.id,
    name: device.name,
    line: device.found !== null ? `Found by the explorer. ${device.found}` : `${kindWords[device.kind]}${device.online === true && known ? " · here now" : ""}`,
    found: device.found !== null,
    online: onlineOf(device.online, known),
  }));
  const more = page.counts.waiting - shown.length;
  const heard = guest || page.heardOnly === 0 ? "" : ` ${counted(page.heardOnly, "more was", "more were")} heard by the explorer but not seen by the scout yet.`;
  const dropped = options.dropped ?? 0;
  return {
    home: home === "home" ? "You're home" : home === "away" ? "You're out" : "",
    homeTone: home === "home" ? "home" : home === "away" ? "away" : "none",
    count: known ? `${page.counts.onlinePlaced} glowing` : "Online not known",
    sub: `${counted(page.counts.placed, "device", "devices")} on the map · ${counted(page.rooms.length, "room", "rooms")}`,
    width: gridWidth * cellPx,
    height: gridHeight * cellPx,
    rooms,
    dots,
    waitingTitle: page.counts.waiting === 0 ? "Nothing waiting" : `Waiting to be placed · ${page.counts.waiting}`,
    waiting,
    waitingMore: `${more > 0 ? `and ${more} more in the hub app.` : ""}${heard}`.trim(),
    empty: page.rooms.length === 0 ? "No rooms yet: draw them once in the hub app's House map card, on the Server tab." : page.placed.length === 0 ? "No devices on the map yet: drag them into place in the hub app's House map card." : "",
    scout: page.scout === "ok" ? "" : page.scout === "stale" ? "The scout hasn't looked for a while, so nothing glows." : "The scout couldn't look, so nothing glows.",
    guest: [guest ? "Guest mode: the plan and names only." : "", dropped > 0 ? `${counted(dropped, "thing", "things")} left out: the hub sent something the wall didn't expect.` : ""].filter((one) => one !== "").join(" "),
    note: houseNote,
  };
}
