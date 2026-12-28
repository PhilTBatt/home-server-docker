// @ts-check

import { gridHeight, gridWidth, mostRooms } from "./wall-house.js";
import { wideOf, wrappedNames } from "./wall-wrap.js";

export const mostRoomName = 24;
export const smallestRoom = 2;

/**
 * @typedef {{ name: string, x: number, y: number, width: number, height: number }} Room
 * @typedef {{ x: number, y: number }} Cell
 * @typedef {{ left: string, top: string, width: string, height: string }} Box
 * @typedef {{ lines: string[], up: boolean, left: number, top: number | null }} NameSpot
 * @typedef {[number, number, number, number]} Edges
 */

/**
 * @param {number} px
 * @param {number} py
 * @param {number} width
 * @param {number} height
 * @returns {Cell | null}
 */
export function cellAt(px, py, width, height) {
  if (!(width > 0 && height > 0) || px < 0 || py < 0 || px >= width || py >= height) return null;
  return { x: Math.min(gridWidth - 1, Math.floor((px / width) * gridWidth)), y: Math.min(gridHeight - 1, Math.floor((py / height) * gridHeight)) };
}

/**
 * @param {number} px
 * @param {number} py
 * @param {number} width
 * @param {number} height
 * @returns {Cell}
 */
export function nearestCell(px, py, width, height) {
  const x = Math.floor((Math.min(Math.max(px, 0), width - 1) / width) * gridWidth);
  const y = Math.floor((Math.min(Math.max(py, 0), height - 1) / height) * gridHeight);
  return { x: Math.min(gridWidth - 1, Math.max(0, x)), y: Math.min(gridHeight - 1, Math.max(0, y)) };
}

/**
 * @param {Cell} a
 * @param {Cell} b
 * @returns {Omit<Room, "name">}
 */
export function rectFrom(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.abs(a.x - b.x) + 1, height: Math.abs(a.y - b.y) + 1 };
}

/**
 * @param {Omit<Room, "name">} a
 * @param {Omit<Room, "name">} b
 * @returns {boolean}
 */
export function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * @param {string} text
 * @returns {string}
 */
export function tidyName(text) {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * @param {Room[]} rooms
 * @param {Room} room
 * @param {number | null} replacing
 * @returns {string}
 */
export function roomProblem(rooms, room, replacing) {
  const others = rooms.filter((_, i) => i !== replacing);
  const name = tidyName(room.name);
  if (name === "") return "Give the room a name.";
  if ([...name].length > mostRoomName) return `A room's name is up to ${mostRoomName} characters.`;
  if (room.width < smallestRoom || room.height < smallestRoom) return `A room is at least ${smallestRoom} squares each way: drag a bigger box.`;
  if (room.x < 0 || room.y < 0 || room.x + room.width > gridWidth || room.y + room.height > gridHeight) return "A room has to fit inside the plan.";
  if (replacing === null && others.length >= mostRooms) return `The map holds up to ${mostRooms} rooms.`;
  if (others.some((other) => other.name.toLowerCase() === name.toLowerCase())) return "There's already a room with that name.";
  if (others.some((other) => overlaps(other, room))) return "Rooms can touch but not overlap: drag it where there's space.";
  return "";
}

/**
 * @param {Room[]} rooms
 * @returns {{ rooms: Room[] }}
 */
export function roomsBody(rooms) {
  return { rooms: rooms.map((room) => ({ name: tidyName(room.name), x: room.x, y: room.y, width: room.width, height: room.height })) };
}

/**
 * @param {Room[]} rooms
 * @param {Room} room
 * @param {number | null} replacing
 * @returns {Room[]}
 */
export function withRoom(rooms, room, replacing) {
  const tidy = { ...room, name: tidyName(room.name) };
  return replacing === null ? [...rooms, tidy] : rooms.map((one, i) => (i === replacing ? tidy : one));
}

/**
 * @param {Room[]} rooms
 * @param {number} index
 * @returns {Room[]}
 */
export function withoutRoom(rooms, index) {
  return rooms.filter((_, i) => i !== index);
}

/**
 * @param {Omit<Room, "name">} room
 * @returns {Box}
 */
export function boxOf(room) {
  return { left: `${(room.x / gridWidth) * 100}%`, top: `${(room.y / gridHeight) * 100}%`, width: `${(room.width / gridWidth) * 100}%`, height: `${(room.height / gridHeight) * 100}%` };
}

/**
 * @param {Cell} cell
 * @returns {{ left: string, top: string }}
 */
export function spotOf(cell) {
  return { left: `${((cell.x + 0.5) / gridWidth) * 100}%`, top: `${((cell.y + 0.5) / gridHeight) * 100}%` };
}

export const smallestPlan = 258;
export const nameRows = 5;
const namePx = 12;
const nameRoom = 84;
const nameLine = 15;
const namePad = 4;
const pipHalf = 9;
const nameGap = 11;
const roomNameTall = 18;
const slideBy = 5;
const mostSlid = 7;

/** @param {Edges} a @param {Edges} b @returns {boolean} */
function touching(a, b) {
  return Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;
}

/**
 * @param {{ name: string, x: number, y: number }[]} placed
 * @param {Room[]} rooms
 * @param {number} planWide
 * @returns {(NameSpot | null)[]}
 */
export function nameSpots(placed, rooms, planWide) {
  const wide = Math.max(smallestPlan, planWide);
  const cell = wide / gridWidth;
  const high = cell * gridHeight;
  const lines = wrappedNames(placed.map((one) => one.name), { px: namePx, room: nameRoom, most: 2 });
  const middles = placed.map((one) => ({ x: (one.x + 0.5) * cell, y: (one.y + 0.5) * cell }));
  const pips = middles.map(({ x, y }) => /** @type {Edges} */ ([x - pipHalf, y - pipHalf, x + pipHalf, y + pipHalf]));
  const roomNames = rooms.map((room) => /** @type {Edges} */ ([room.x * cell, room.y * cell, room.x * cell + Math.min(room.width * cell, wideOf(room.name, namePx) + 2 * namePad), room.y * cell + roomNameTall]));
  /** @type {Edges[]} */
  const names = [];
  return placed.map((one, i) => {
    const { x, y } = middles[i];
    const across = Math.ceil(Math.max(...lines[i].map((line) => wideOf(line, namePx))) + 2 * namePad);
    const tall = lines[i].length * nameLine;
    const first = one.y >= gridHeight - nameRows ? "up" : "down";
    const other = first === "up" ? "down" : "up";
    /** @param {"up" | "down" | "level"} way @param {"middle" | "right" | "left"} side @param {number} [slid] */
    const spot = (way, side, slid = 0) => {
      const left = side === "right" ? x + nameGap : side === "left" ? x - nameGap - across : Math.min(Math.max(x - across / 2, 1), wide - across - 1);
      const top = way === "down" ? y + nameGap : way === "up" ? y - nameGap - tall : y - tall / 2 + slid;
      return { way, edges: /** @type {Edges} */ ([left, top, left + across, top + tall]) };
    };
    const slides = [0, ...Array.from({ length: mostSlid }, (_, k) => k + 1).flatMap((k) => (first === "up" ? [-k, k] : [k, -k]))].map((k) => k * slideBy);
    const spots = [spot(first, "middle"), spot(first, "right"), spot(first, "left"), ...slides.flatMap((slid) => [spot("level", "right", slid), spot("level", "left", slid)]), spot(other, "middle"), spot(other, "right"), spot(other, "left")].filter(
      ({ edges }) => edges[0] >= 0 && edges[1] >= 0 && edges[2] <= wide && edges[3] <= high && !pips.some((pip, j) => j !== i && touching(edges, pip)) && !names.some((name) => touching(edges, name)),
    );
    const found = spots.find(({ edges }) => !roomNames.some((name) => touching(edges, name))) ?? spots[0];
    if (found === undefined) return null;
    names.push(found.edges);
    return { lines: lines[i], up: found.edges[3] <= y, left: Math.round(found.edges[0] - x), top: found.way === "level" ? Math.round(found.edges[1] - y) : null };
  });
}

/** @param {number} hidden @returns {string} */
export function hiddenNames(hidden) {
  return hidden === 0 ? "" : hidden === 1 ? " One name has no room: tap its dot to see it." : ` ${hidden} names have no room: tap a dot to see its name.`;
}

/**
 * @param {import("./wall-house.js").HouseMapPage} page
 * @returns {string}
 */
export function trayEmptyWords(page) {
  return page.placed.length === 0 ? "No devices to place yet. They come here once one's been seen on the network." : "Every device is on the map.";
}

/**
 * @param {import("./wall-house.js").HouseMapPage} page
 * @returns {string}
 */
export function houseSummary(page) {
  const rooms = page.rooms.length === 0 ? "No rooms yet: choose Draw rooms and drag a box for each." : `${page.rooms.length} ${page.rooms.length === 1 ? "room" : "rooms"}`;
  const placed = `${page.counts.placed} ${page.counts.placed === 1 ? "device" : "devices"} on the map, ${page.counts.waiting} waiting`;
  const home = page.home === "home" ? "Away mode is off." : page.home === "away" ? "Away mode is on." : "";
  return [page.rooms.length === 0 ? rooms : `${rooms}, ${placed}.`, home].filter((one) => one !== "").join(" ");
}

export const roomsHelp = "Drag on the plan to draw a room, then name it. Tap a room to rename or delete it. Rooms are saved when you press Save room.";
export const devicesHelp = "Drag a device from the list onto the plan, or tap it and then tap the plan. Drag a placed device to move it, or off the plan to take it off.";
