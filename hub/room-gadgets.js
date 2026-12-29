// @ts-check

export const gadgetWords = { pad: "Game pad", controller: "Controller", shortcuts: "Shortcut pad", roombox: "Room box", filamentbox: "Filament box board", doorboard: "Door board", windowboard: "Window board", test: "Test board", robot: "Robot", nunchuk: "Nunchuk", camera: "Camera", handheld: "3DS", face: "Jarvis's face", littlescreen: "Little screen", clipon: "Clip-on", oldphone: "Old phone or tablet" };
export const mostGadgets = 16;
export const gadgetsEveryMs = 10_000;
export const restsOn = ["desk", "table", "shelf", "drawers", "tv-stand", "wardrobe", "bed", "sofa", "chair", "box"];

export const hangs = ["doorboard", "windowboard"];

/**
 * @typedef {{ x: number, y: number, z: number }} Place
 * @typedef {{ temperature: number | null, humidity: number | null, light: number | null, open: boolean | null, moving: boolean | null }} Readings
 * @typedef {{ id: string, name: string, kind: string, place: Place | null, on: boolean | null, heardAt: string | null, setUp: boolean, update: boolean, readings: Readings | null }} RoomGadget
 * @typedef {{ key: string, kind: string, x: number, y: number, z: number, state: "on" | "off" | "unknown", label: string, picked: boolean }} SceneGadget
 * @typedef {{ guest: boolean, gadgets: RoomGadget[] }} RoomGadgetsReply
 */

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function isWithin(value, least, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @returns {value is Readings}
 */
function isReadings(value) {
  if (!isObject(value)) return false;
  const numbers = [value.temperature, value.humidity, value.light].every((one) => one === null || isWithin(one, -100, 1_000_000));
  return numbers && [value.open, value.moving].every((one) => one === null || typeof one === "boolean");
}

/**
 * @param {unknown} value
 * @returns {value is RoomGadget}
 */
function isRoomGadget(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[a-z0-9-]{1,24}$/.test(value.id)) return false;
  if (typeof value.name !== "string" || value.name === "" || [...value.name].length > 40 || hidden.test(value.name)) return false;
  if (typeof value.kind !== "string" || !/^[a-z]{1,20}$/.test(value.kind)) return false;
  const place = value.place;
  if (place !== null && !(isObject(place) && isWithin(place.x, 0, 2000) && isWithin(place.y, 0, 2000) && isWithin(place.z, 0, 500))) return false;
  if (!(value.on === null || typeof value.on === "boolean") || typeof value.setUp !== "boolean" || typeof value.update !== "boolean") return false;
  if (!(value.heardAt === null || (typeof value.heardAt === "string" && value.heardAt.length <= 30 && !Number.isNaN(Date.parse(value.heardAt))))) return false;
  return value.readings === null || isReadings(value.readings);
}

/**
 * @param {unknown} value
 * @returns {RoomGadget[] | null}
 */
export function readGadgetList(value) {
  return Array.isArray(value) && value.length <= mostGadgets ? value.filter(isRoomGadget) : null;
}

/**
 * @param {unknown} value
 * @returns {RoomGadgetsReply | null}
 */
export function readRoomGadgets(value) {
  if (!isObject(value) || typeof value.guest !== "boolean") return null;
  const gadgets = readGadgetList(value.gadgets);
  return gadgets === null ? null : { guest: value.guest, gadgets };
}

/**
 * @param {RoomGadget} gadget
 * @returns {"on" | "off" | "unknown"}
 */
export function gadgetState(gadget) {
  return gadget.on === null ? "unknown" : gadget.on ? "on" : "off";
}

/**
 * @param {RoomGadget[]} gadgets
 * @param {string | null} [picked]
 * @returns {SceneGadget[]}
 */
export function sceneGadgets(gadgets, picked = null) {
  return gadgets.flatMap((gadget) => (gadget.place === null ? [] : [{ key: `gadget-${gadget.id}`, kind: gadget.kind, ...gadget.place, state: gadgetState(gadget), label: gadget.name, picked: picked === `gadget-${gadget.id}` }]));
}

/**
 * @param {Readings | null} readings
 * @returns {string}
 */
export function readingsWords(readings) {
  if (readings === null) return "";
  const parts = [];
  if (readings.temperature !== null) parts.push(`${readings.temperature.toFixed(1)}\u00b0C`);
  if (readings.humidity !== null) parts.push(`${Math.round(readings.humidity)}% humidity`);
  if (readings.light !== null) parts.push(`${Math.round(readings.light)} lux`);
  if (readings.open !== null) parts.push(readings.open ? "Open" : "Shut");
  if (readings.moving === true) parts.push("movement now");
  return parts.join(" \u00b7 ");
}

/**
 * @param {RoomGadget[]} gadgets
 * @returns {string[]}
 */
export function gadgetWallLines(gadgets) {
  if (gadgets.length === 0) return [];
  const on = gadgets.filter((gadget) => gadget.on === true).length;
  const said = gadgets.flatMap((gadget) => {
    const words = readingsWords(gadget.readings);
    return words === "" ? [] : [`${gadget.name}: ${words}.`];
  });
  return [`${on} of ${gadgets.length} gadget${gadgets.length === 1 ? "" : "s"} on now.`, ...said.slice(0, 2)];
}

/**
 * @param {import("./room-twin.js").Item[]} items
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export function topUnder(items, x, y) {
  const tops = items.filter((item) => restsOn.includes(item.kind)).flatMap((item) => {
    const turned = item.turn === 90 || item.turn === 270;
    const across = turned ? item.depth : item.width;
    const along = turned ? item.width : item.depth;
    return Math.abs(x - item.x) <= across / 2 && Math.abs(y - item.y) <= along / 2 ? [item.z + item.height] : [];
  });
  return Math.min(500, Math.max(0, ...tops));
}

/**
 * @param {import("./room-twin.js").RoomSize} room
 * @param {number} x
 * @param {number} y
 * @param {import("./room-twin.js").Item[]} items
 * @returns {Place}
 */
export function placeAt(room, x, y, items) {
  const inside = (/** @type {number} */ value, /** @type {number} */ most) => Math.min(most, Math.max(0, Math.round(value / 5) * 5));
  const at = { x: inside(x, room.width), y: inside(y, room.depth) };
  return { ...at, z: Math.min(room.height, topUnder(items, at.x, at.y)) };
}

/**
 * @param {(height: number) => { x: number, y: number } | null} spotAt
 * @param {RoomGadget} gadget
 * @param {import("./room-twin.js").RoomSize} room
 * @param {import("./room-twin.js").Item[]} items
 * @returns {Place | null}
 */
export function dropPlace(spotAt, gadget, room, items) {
  if (hangs.includes(gadget.kind) && gadget.place !== null) {
    const spot = spotAt(gadget.place.z);
    return spot === null ? null : { ...placeAt(room, spot.x, spot.y, []), z: gadget.place.z };
  }
  const stands = items.filter((item) => restsOn.includes(item.kind) && item.z + item.height <= room.height);
  const heights = new Set(stands.flatMap((item) => [item.z + item.height, ...Array.from({ length: Math.ceil(item.height / 5) }, (_, i) => item.z + i * 5)]));
  for (const height of [...heights].sort((one, other) => other - one)) {
    const spot = spotAt(height);
    const hit = spot === null ? undefined : stands.filter((item) => item.z <= height && item.z + item.height >= height && topUnder([item], spot.x, spot.y) > 0).sort((one, other) => other.z + other.height - one.z - one.height)[0];
    if (spot !== null && hit !== undefined) return { ...placeAt(room, spot.x, spot.y, []), z: hit.z + hit.height };
  }
  const floor = spotAt(0);
  return floor === null ? null : placeAt(room, floor.x, floor.y, []);
}

/**
 * @param {Place} place
 * @param {import("./room-twin.js").RoomSize} room
 * @returns {boolean}
 */
export function isPastWalls(place, room) {
  return place.x > room.width || place.y > room.depth || place.z > room.height;
}

/**
 * @param {import("./room-twin.js").RoomSize} room
 * @param {import("./room-twin.js").Item[]} items
 * @returns {Place}
 */
export function firstPlace(room, items) {
  const desk = items.find((item) => item.kind === "desk") ?? items.find((item) => item.kind === "table");
  return placeAt(room, desk?.x ?? room.width / 2, desk?.y ?? room.depth / 2, items);
}
