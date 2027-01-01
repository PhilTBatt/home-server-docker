// @ts-check
import { isItemColours, isRoomColours } from "./room-live.js";
import { isItem, isRoom, metres, mostItems, mostLayouts } from "./room-twin.js";

/**
 * @typedef {import("./room-twin.js").Item} Item
 * @typedef {import("./room-twin.js").RoomSize} RoomSize
 * @typedef {{ name: string, items: Item[], colours: Record<string, string> }} FileLayout
 * @typedef {{ kind: "home-hub-room", v: 1, room: RoomSize, looks: import("./room-twin.js").RoomColours | null, layouts: FileLayout[], current: number }} RoomFile
 * @typedef {{ ok: true, file: RoomFile, says: string, names: string, changes: string[] }} GoodFile
 * @typedef {GoodFile | { ok: false, why: string }} ChosenFile
 */

export const mostRoomFileBytes = 256 * 1024;
export const notARoomFile = "That isn't a room file.";
export const brokenRoomFile = "That file can't be read. It may have been cut short or changed, so try saving it again.";
export const newerRoomFile = "That file is from a newer hub than this one. Update the hub first.";
export const bigRoomFile = "That file is too big to be a room.";

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {number} count
 * @param {string} word
 * @returns {string}
 */
function counted(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * @param {RoomSize} room
 * @returns {string}
 */
export function roomSizeWords(room) {
  return `${(room.width / 100).toFixed(1)} by ${metres(room.depth)}`;
}

/**
 * @param {unknown} value
 * @returns {Item | null}
 */
function itemFrom(value) {
  if (!isObject(value) || !isItem({ ...value, outside: false })) return null;
  const { id, kind, name, x, y, z, width, depth, height, turn } = /** @type {Item} */ (/** @type {unknown} */ (value));
  return [x, y, z, width, depth, height].every(Number.isSafeInteger) && typeof turn === "number" ? { id, kind, name, x, y, z, width, depth, height, turn } : null;
}

/**
 * @param {unknown} value
 * @param {number} at
 * @returns {FileLayout | string}
 */
function layoutFrom(value, at) {
  const which = `Layout ${at + 1}`;
  if (!isObject(value) || typeof value.name !== "string" || value.name.trim() === "" || value.name.length > 32 || hidden.test(value.name)) return `${which} has no name, or one the hub can't keep.`;
  if (!Array.isArray(value.items)) return `${value.name} has no list of things in it.`;
  if (value.items.length > mostItems) return `${value.name} has ${value.items.length} things in it. The most is ${mostItems}.`;
  /** @type {Item[]} */
  const items = [];
  for (const [i, one] of value.items.entries()) {
    const item = itemFrom(one);
    if (item === null) return `Thing ${i + 1} in ${value.name} has a size, a place or a name the hub can't use.`;
    if (items.some((other) => other.id === item.id)) return `${value.name} has two things with the same id.`;
    items.push(item);
  }
  const colours = value.colours ?? {};
  if (!isItemColours(colours) || Object.keys(colours).some((id) => !items.some((item) => item.id === id))) return `The colours in ${value.name} can't be used.`;
  return { name: value.name, items, colours };
}

/**
 * @param {string} text
 * @param {{ room: RoomSize | null, layouts: unknown[] }} page
 * @returns {ChosenFile}
 */
export function readRoomFile(text, page) {
  if (text.length > mostRoomFileBytes) return { ok: false, why: bigRoomFile };
  /** @type {unknown} */
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, why: brokenRoomFile };
  }
  if (!isObject(value) || value.kind !== "home-hub-room") return { ok: false, why: notARoomFile };
  if (value.v !== 1) return { ok: false, why: typeof value.v === "number" && value.v > 1 ? newerRoomFile : notARoomFile };
  const room = value.room;
  if (!isRoom(room) || ![room.width, room.depth, room.height].every(Number.isSafeInteger)) return { ok: false, why: "The room's size in that file can't be used. Each side has to be 1 to 20 m, and the height 1.8 to 5 m." };
  const looks = value.looks ?? null;
  if (looks !== null && !isRoomColours(looks)) return { ok: false, why: "The room's colours in that file can't be used." };
  if (!Array.isArray(value.layouts) || value.layouts.length === 0) return { ok: false, why: "There are no layouts in that file." };
  const free = mostLayouts - page.layouts.length;
  if (value.layouts.length > free) return { ok: false, why: `That file has ${counted(value.layouts.length, "layout")} and there's space for ${free === 0 ? "none" : free}. ${value.layouts.length > mostLayouts ? `The most is ${mostLayouts}.` : "Delete some here first."}` };
  /** @type {FileLayout[]} */
  const layouts = [];
  for (const [at, one] of value.layouts.entries()) {
    const layout = layoutFrom(one, at);
    if (typeof layout === "string") return { ok: false, why: layout };
    layouts.push(layout);
  }
  const current = value.current;
  if (typeof current !== "number" || !Number.isSafeInteger(current) || current < 0 || current >= layouts.length) return { ok: false, why: "That file doesn't say which layout is how the room is now." };
  const size = { width: room.width, depth: room.depth, height: room.height };
  /** @type {string[]} */
  const changes = [];
  const was = page.room;
  if (was !== null && (was.width !== size.width || was.depth !== size.depth || was.height !== size.height)) changes.push(`Your room's size changes from ${roomSizeWords(was)}, ${metres(was.height)} high, to ${roomSizeWords(size)}, ${metres(size.height)} high.`);
  if (page.layouts.length > 0) changes.push(`The ${counted(page.layouts.length, "layout")} you have ${page.layouts.length === 1 ? "stays" : "stay"}.`);
  changes.push(`${layouts[current].name} becomes how the room is now.`);
  return {
    ok: true,
    file: { kind: "home-hub-room", v: 1, room: size, looks: looks === null ? null : { floor: looks.floor, walls: looks.walls, ceiling: looks.ceiling }, layouts, current },
    says: `${counted(layouts.length, "layout")}, ${roomSizeWords(size)}`,
    names: layouts.map((layout) => layout.name).join(", "),
    changes,
  };
}
