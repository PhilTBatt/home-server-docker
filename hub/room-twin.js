// @ts-check
import { gadgetWallLines, readGadgetList, sceneGadgets } from "./room-gadgets.js";
import { liveOf, liveRows, readLooks, readRoomLive, readWallLooks, sceneLive, sceneSky, shapeOf, colourOf } from "./room-live.js";

export const itemKinds = ["bed", "desk", "sofa", "chair", "table", "shelf", "wardrobe", "drawers", "tv-stand", "rug", "lamp", "plant", "speaker", "screen", "door", "window", "box"];
export const kindWords = { bed: "Bed", desk: "Desk", sofa: "Sofa", chair: "Chair", table: "Table", shelf: "Shelf", wardrobe: "Wardrobe", drawers: "Drawers", "tv-stand": "TV stand", rug: "Rug", lamp: "Lamp", plant: "Plant", speaker: "Speaker", screen: "Screen", door: "Door", window: "Window", box: "Box" };
export const deviceWords = { phone: "Phone", computer: "Computer", tablet: "Tablet", tv: "TV", console: "Console", speaker: "Speaker", watch: "Watch", printer: "Printer", network: "Network kit", "smart-home": "Smart home", server: "Server", other: "Device" };
/** @type {Record<string, { width: number, depth: number, height: number, z: number }>} */
export const itemSizes = {
  bed: { width: 140, depth: 200, height: 50, z: 0 },
  desk: { width: 140, depth: 70, height: 75, z: 0 },
  sofa: { width: 200, depth: 90, height: 85, z: 0 },
  chair: { width: 50, depth: 50, height: 90, z: 0 },
  table: { width: 120, depth: 80, height: 75, z: 0 },
  shelf: { width: 80, depth: 30, height: 180, z: 0 },
  wardrobe: { width: 100, depth: 60, height: 200, z: 0 },
  drawers: { width: 80, depth: 45, height: 90, z: 0 },
  "tv-stand": { width: 150, depth: 40, height: 50, z: 0 },
  rug: { width: 160, depth: 230, height: 1, z: 0 },
  lamp: { width: 30, depth: 30, height: 160, z: 0 },
  plant: { width: 40, depth: 40, height: 100, z: 0 },
  speaker: { width: 25, depth: 25, height: 40, z: 0 },
  screen: { width: 200, depth: 4, height: 120, z: 80 },
  door: { width: 85, depth: 4, height: 200, z: 0 },
  window: { width: 120, depth: 4, height: 120, z: 90 },
  box: { width: 50, depth: 50, height: 50, z: 0 },
};
/** @type {Record<string, string>} */
export const itemTones = { bed: "soft", sofa: "soft", chair: "soft", rug: "rug", desk: "wood", table: "wood", shelf: "wood", wardrobe: "wood", drawers: "wood", "tv-stand": "wood", lamp: "metal", speaker: "metal", box: "metal", plant: "plant", screen: "screen", door: "opening", window: "opening" };
export const partKinds = ["main", "clock", "card"];
export const partWords = { main: "Main picture", clock: "Clock", card: "Card" };
/** @type {Record<string, { left: number, top: number, width: number, height: number }>} */
export const partSpots = { main: { left: 0.1, top: 0.1, width: 0.6, height: 0.8 }, clock: { left: 0.75, top: 0.05, width: 0.2, height: 0.25 }, card: { left: 0.72, top: 0.45, width: 0.26, height: 0.45 } };
export const surfaces = ["back wall", "front wall", "left wall", "right wall", "floor", "ceiling", "item"];
export const mostLayouts = 8;
export const mostItems = 60;
export const mostPlaced = 40;
export const mostParts = 3;
export const snapCm = 5;
export const defaultThrow = 1.2;
export const roomNote = "Built by hand from your measurements. Nothing here moves anything in the room.";

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/**
 * @typedef {{ width: number, depth: number, height: number }} RoomSize
 * @typedef {0 | 90 | 180 | 270} Turn
 * @typedef {{ id: string, kind: string, name: string, x: number, y: number, z: number, width: number, depth: number, height: number, turn: Turn }} Item
 * @typedef {Item & { outside: boolean }} ItemView
 * @typedef {{ id: string, x: number, y: number, z: number }} Placed
 * @typedef {Placed & { name: string, kind: string | null, online: boolean | null, known: boolean }} PlacedView
 * @typedef {{ kind: string, left: number, top: number, width: number, height: number }} Part
 * @typedef {{ x: number, y: number, z: number, aim: number, tilt: number, throw: number, parts: Part[] }} Projector
 * @typedef {{ x: number, y: number, z: number, on: string, item: string | null }} Hit
 * @typedef {{ kind: string, corners: Hit[], landsOn: string[] }} PartBeam
 * @typedef {{ lens: { x: number, y: number, z: number }, centre: Hit, corners: Hit[], distance: number, width: number, height: number, surface: string, landsOn: string[], fits: boolean, parts: PartBeam[] }} Beam
 * @typedef {{ id: string, name: string, by: "app" | "ai", current: boolean, shown: boolean, items: ItemView[], devices: PlacedView[], projector: Projector | null, beam: Beam | null, beamWhy: string | null }} Layout
 * @typedef {{ id: string, name: string, kind: string, online: boolean | null }} Waiting
 * @typedef {{ kind: "room", guest: boolean, room: RoomSize | null, current: string | null, shown: string | null, layouts: Layout[], devices: { state: "off" | "ok" | "stale" | "failed", list: Waiting[] }, counts: { layouts: number, drafts: number }, looks?: import("./room-live.js").RoomLooks }} RoomTwinPage
 * @typedef {{ kind: "room", guest: boolean, room: RoomSize | null, layout: Layout | null, layouts: number, devices: "off" | "ok" | "stale" | "failed", gadgets?: import("./room-gadgets.js").RoomGadget[], live?: import("./room-live.js").RoomLive | null, looks?: import("./room-live.js").WallLooks }} RoomWallPage
 * @typedef {{ key: string, x: number, y: number, z: number, across: number, along: number, height: number, tone: string, label: string, picked: boolean, outside: boolean, shape?: string, turn?: Turn, width?: number, depth?: number, colour?: string | null, live?: SceneLive | null }} SceneBox
 * @typedef {{ is: "window" } | { is: "tv", state: "on" | "off" | "unknown", title: string, under: string } | { is: "server", state: "good" | "warn" | "bad" | "unknown" } | { is: "printer", state: "printing" | "idle" | "paused" | "problem" | "off" | "unknown", percent: number | null }} SceneLive
 * @typedef {{ floor: string, walls: string, ceiling: string }} RoomColours
 * @typedef {{ light: number, top: string, bottom: string, stars: boolean }} SceneSky
 * @typedef {{ key: string, x: number, y: number, z: number, state: "on" | "off" | "unknown", label: string, picked: boolean }} SceneDot
 * @typedef {{ key: string, x: number, y: number, z: number, aim: number, tilt: number, picked: boolean }} SceneProjector
 * @typedef {[number, number, number]} Point
 * @typedef {{ lens: Point, corners: Point[], fits: boolean, parts: { kind: string, corners: Point[] }[] }} SceneBeam
 * @typedef {{ room: RoomSize, boxes: SceneBox[], dots: SceneDot[], projector: SceneProjector | null, beam: SceneBeam | null, gadgets?: import("./room-gadgets.js").SceneGadget[], looks?: RoomColours | null, sky?: SceneSky | null }} SceneView
 * @typedef {{ title: string, layout: string, live: import("./room-live.js").LiveRow[], lines: string[], scene: SceneView | null, empty: string, guest: string, note: string }} RoomWallView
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
 * @param {number} least
 * @param {number} most
 * @returns {value is number}
 */
function isNumber(value, least, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isName(value, most) {
  return typeof value === "string" && value.length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is RoomSize}
 */
export function isRoom(value) {
  return isObject(value) && isNumber(value.width, 100, 2000) && isNumber(value.depth, 100, 2000) && isNumber(value.height, 180, 500);
}

/**
 * @param {unknown} value
 * @returns {value is ItemView}
 */
export function isItem(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[a-z0-9]{1,12}$/.test(value.id) || !itemKinds.includes(String(value.kind)) || !isName(value.name, 24)) return false;
  if (!isNumber(value.x, 0, 2000) || !isNumber(value.y, 0, 2000) || !isNumber(value.z, 0, 400) || !isNumber(value.width, 1, 500) || !isNumber(value.depth, 1, 500) || !isNumber(value.height, 1, 500)) return false;
  return [0, 90, 180, 270].includes(Number(value.turn)) && typeof value.outside === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is PlacedView}
 */
function isPlaced(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{12}$/.test(value.id) || !isNumber(value.x, 0, 2000) || !isNumber(value.y, 0, 2000) || !isNumber(value.z, 0, 500)) return false;
  return isName(value.name, 32) && (value.kind === null || Object.hasOwn(deviceWords, String(value.kind))) && (value.online === null || typeof value.online === "boolean") && typeof value.known === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is Part}
 */
function isPart(value) {
  return isObject(value) && partKinds.includes(String(value.kind)) && isNumber(value.left, 0, 1) && isNumber(value.top, 0, 1) && isNumber(value.width, 0, 1) && isNumber(value.height, 0, 1);
}

/**
 * @param {unknown} value
 * @returns {value is Projector}
 */
function isProjector(value) {
  return isObject(value) && isNumber(value.x, 0, 2000) && isNumber(value.y, 0, 2000) && isNumber(value.z, 0, 500) && isNumber(value.aim, 0, 359) && isNumber(value.tilt, -60, 90) && isNumber(value.throw, 0.3, 3) && Array.isArray(value.parts) && value.parts.length <= mostParts && value.parts.every(isPart);
}

/**
 * @param {unknown} value
 * @returns {value is Hit}
 */
function isHit(value) {
  return isObject(value) && isNumber(value.x, -10, 2010) && isNumber(value.y, -10, 2010) && isNumber(value.z, -10, 510) && surfaces.includes(String(value.on)) && (value.item === null || (typeof value.item === "string" && /^[a-z0-9]{1,12}$/.test(value.item)));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWords(value) {
  return Array.isArray(value) && value.length <= 8 && value.every((one) => isName(one, 40));
}

/**
 * @param {unknown} value
 * @returns {value is Beam}
 */
function isBeam(value) {
  if (!isObject(value) || !isObject(value.lens) || !isHit(value.centre) || !Array.isArray(value.corners) || value.corners.length !== 4 || !value.corners.every(isHit)) return false;
  if (!isNumber(value.distance, 0, 5000) || !isNumber(value.width, 0, 20000) || !isNumber(value.height, 0, 20000) || !isName(value.surface, 40) || !isWords(value.landsOn) || typeof value.fits !== "boolean") return false;
  return Array.isArray(value.parts) && value.parts.length <= mostParts && value.parts.every((part) => isObject(part) && partKinds.includes(String(part.kind)) && Array.isArray(part.corners) && part.corners.length === 4 && part.corners.every(isHit) && isWords(part.landsOn));
}

/**
 * @param {unknown} value
 * @returns {value is Layout}
 */
export function isLayout(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id) || !isName(value.name, 32) || (value.by !== "app" && value.by !== "ai")) return false;
  if (typeof value.current !== "boolean" || typeof value.shown !== "boolean") return false;
  if (!Array.isArray(value.items) || value.items.length > mostItems || !value.items.every(isItem) || !Array.isArray(value.devices) || value.devices.length > mostPlaced || !value.devices.every(isPlaced)) return false;
  if (!(value.projector === null || isProjector(value.projector)) || !(value.beam === null || isBeam(value.beam))) return false;
  return value.beamWhy === null || isName(value.beamWhy, 80);
}

/**
 * @param {unknown} value
 * @returns {RoomTwinPage | null}
 */
export function readRoomTwinPage(value) {
  if (!isObject(value) || value.kind !== "room" || typeof value.guest !== "boolean" || !(value.room === null || isRoom(value.room))) return null;
  if (!Array.isArray(value.layouts) || value.layouts.length > mostLayouts || !value.layouts.every(isLayout)) return null;
  const ids = value.layouts.map((layout) => layout.id);
  if (!(value.current === null || ids.includes(String(value.current))) || !(value.shown === null || ids.includes(String(value.shown)))) return null;
  const devices = value.devices;
  if (!isObject(devices) || !["off", "ok", "stale", "failed"].includes(String(devices.state)) || !Array.isArray(devices.list) || devices.list.length > 60) return null;
  const list = devices.list.filter((one) => isObject(one) && typeof one.id === "string" && /^[0-9a-f]{12}$/.test(one.id) && isName(one.name, 32) && Object.hasOwn(deviceWords, String(one.kind)) && (one.online === null || typeof one.online === "boolean"));
  return /** @type {RoomTwinPage} */ ({ kind: "room", guest: value.guest, room: value.room, current: value.current, shown: value.shown, layouts: value.layouts, devices: { state: devices.state, list }, counts: { layouts: value.layouts.length, drafts: value.layouts.filter((layout) => layout.id !== value.current).length }, ...(value.looks === undefined ? {} : { looks: readLooks(value.looks) }) });
}

/**
 * @param {unknown} value
 * @returns {RoomWallPage | null}
 */
export function readRoomWallPage(value) {
  if (!isObject(value) || value.kind !== "room" || typeof value.guest !== "boolean" || !(value.room === null || isRoom(value.room))) return null;
  if (!(value.layout === null || isLayout(value.layout)) || !isNumber(value.layouts, 0, mostLayouts) || !["off", "ok", "stale", "failed"].includes(String(value.devices))) return null;
  return /** @type {RoomWallPage} */ ({ kind: "room", guest: value.guest, room: value.room, layout: value.layout, layouts: value.layouts, devices: value.devices, ...(value.gadgets === undefined ? {} : { gadgets: readGadgetList(value.gadgets) ?? [] }), ...(value.live === undefined ? {} : { live: readRoomLive(value.live) }), ...(value.looks === undefined ? {} : { looks: readWallLooks(value.looks) }) });
}

/**
 * @param {number} value
 * @returns {number}
 */
export function snap(value) {
  return Math.round(value / snapCm) * snapCm;
}

/**
 * @param {Pick<Item, "width" | "depth" | "turn">} item
 * @returns {{ across: number, along: number }}
 */
export function footprint(item) {
  return item.turn === 90 || item.turn === 270 ? { across: item.depth, along: item.width } : { across: item.width, along: item.depth };
}

/**
 * @param {number} value
 * @param {number} least
 * @param {number} most
 * @returns {number}
 */
function clamp(value, least, most) {
  return Math.min(Math.max(value, least), Math.max(least, most));
}

/**
 * @template {Item} T
 * @param {T} item
 * @param {RoomSize} room
 * @returns {T}
 */
export function keepInside(item, room) {
  const { across, along } = footprint(item);
  return { ...item, x: Math.round(clamp(item.x, Math.ceil(across / 2), room.width - Math.ceil(across / 2))), y: Math.round(clamp(item.y, Math.ceil(along / 2), room.depth - Math.ceil(along / 2))), z: Math.round(clamp(item.z, 0, Math.min(400, room.height - item.height))) };
}

/**
 * @param {Item[]} items
 * @param {string[]} [taken]
 * @returns {string}
 */
export function freeId(items, taken = []) {
  for (let n = 1; ; n++) if (!taken.includes(`i${n}`) && !items.some((item) => item.id === `i${n}`)) return `i${n}`;
}

/**
 * @param {string} kind
 * @param {RoomSize} room
 * @param {Item[]} items
 * @param {string[]} [taken]
 * @returns {Item}
 */
export function newItem(kind, room, items, taken = []) {
  const size = itemSizes[kind] ?? itemSizes.box;
  return keepInside({ id: freeId(items, taken), kind: itemKinds.includes(kind) ? kind : "box", name: "", x: Math.round(room.width / 2), y: Math.round(room.depth / 2), z: size.z, width: size.width, depth: size.depth, height: size.height, turn: 0 }, room);
}

/**
 * @param {Item} item
 * @param {RoomSize} room
 * @returns {Item}
 */
export function turned(item, room) {
  return keepInside({ ...item, turn: /** @type {Turn} */ ((item.turn + 90) % 360) }, room);
}

/**
 * @param {RoomSize} room
 * @returns {Projector}
 */
export function newProjector(room) {
  return { x: Math.round(room.width / 2), y: Math.max(1, room.depth - 60), z: Math.min(120, room.height - 10), aim: 0, tilt: 0, throw: defaultThrow, parts: [] };
}

/**
 * @param {string} kind
 * @returns {Part}
 */
export function newPart(kind) {
  const spot = partSpots[kind] ?? partSpots.card;
  return { kind: partKinds.includes(kind) ? kind : "card", ...spot };
}

/**
 * @param {Layout} layout
 * @returns {{ name: string, items: Item[], devices: Placed[], projector: Projector | null }}
 */
export function layoutBody(layout) {
  return {
    name: layout.name,
    items: layout.items.map(({ id, kind, name, x, y, z, width, depth, height, turn }) => ({ id, kind, name, x, y, z, width, depth, height, turn })),
    devices: layout.devices.map(({ id, x, y, z }) => ({ id, x, y, z })),
    projector: layout.projector === null ? null : { ...layout.projector, parts: layout.projector.parts.map((part) => ({ ...part })) },
  };
}

/**
 * @param {number} cm
 * @returns {string}
 */
export function metres(cm) {
  return `${(cm / 100).toFixed(1)} m`;
}

/**
 * @param {Item} item
 * @returns {string}
 */
export function itemLabel(item) {
  return item.name === "" ? /** @type {Record<string, string>} */ (kindWords)[item.kind] ?? "Box" : item.name;
}

/**
 * @param {PlacedView | Waiting} device
 * @returns {string}
 */
export function deviceLabel(device) {
  if (device.name !== "") return device.name;
  return device.kind === null ? "A device the scout no longer sees" : (/** @type {Record<string, string>} */ (deviceWords)[device.kind] ?? "Device");
}

/**
 * @param {RoomTwinPage} page
 * @param {Layout} layout
 * @returns {Waiting[]}
 */
export function unplaced(page, layout) {
  return page.devices.list.filter((device) => !layout.devices.some((one) => one.id === device.id));
}

/**
 * @param {Layout} layout
 * @param {Waiting} device
 * @param {RoomSize} room
 * @returns {Layout}
 */
export function placeDevice(layout, device, room) {
  if (layout.devices.length >= mostPlaced || layout.devices.some((one) => one.id === device.id)) return layout;
  return { ...layout, devices: [...layout.devices, { id: device.id, x: Math.round(room.width / 2), y: Math.round(room.depth / 2), z: 75, name: device.name, kind: device.kind, online: device.online, known: true }] };
}

/**
 * @param {string[]} words
 * @returns {string}
 */
export function surfaceWords(words) {
  const named = words.map((word) => (/^[a-z]/.test(word) ? `the ${word}` : word));
  if (named.length === 0) return "something else";
  return named.length === 1 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
}

/**
 * @param {Layout} layout
 * @param {RoomSize | null} room
 * @returns {string[]}
 */
export function beamLines(layout, room) {
  if (room === null) return ["Set the room's size first."];
  const beam = layout.beam;
  if (beam === null) return [layout.beamWhy ?? "No projector in this layout."];
  const lines = [`Picture ${beam.width} by ${beam.height} cm on ${surfaceWords([beam.surface])}, ${metres(beam.distance)} away.`];
  if (!beam.fits) lines.push(`It spills onto ${surfaceWords(beam.landsOn.filter((one) => one !== beam.surface))}.`);
  for (const part of beam.parts) {
    const word = /** @type {Record<string, string>} */ (partWords)[part.kind] ?? "Part";
    lines.push(`${word} lands on ${surfaceWords(part.landsOn)}.`);
  }
  return lines;
}

/**
 * @param {Hit} hit
 * @returns {Point}
 */
function pointOf(hit) {
  return [hit.x, hit.y, hit.z];
}

/**
 * @param {RoomSize} room
 * @param {Layout} layout
 * @param {{ picked?: string | null, guest?: boolean, live?: import("./room-live.js").RoomLive | null, sky?: SceneSky | null, looks?: RoomColours | null, colours?: Record<string, string> }} [options]
 * @returns {SceneView}
 */
export function sceneOf(room, layout, options = {}) {
  const picked = options.picked ?? null;
  const boxes = layout.items.map((item) => {
    const { across, along } = footprint(item);
    return { key: `item-${item.id}`, x: item.x, y: item.y, z: item.z, across, along, height: item.height, tone: itemTones[item.kind] ?? "metal", label: itemLabel(item), picked: picked === `item-${item.id}`, outside: item.outside, shape: shapeOf(item), turn: item.turn, width: item.width, depth: item.depth, colour: colourOf(options.colours, item.id), live: sceneLive(liveOf(item, layout.items), options.live) };
  });
  /** @type {SceneDot[]} */
  const dots = layout.devices.map((device) => ({ key: `device-${device.id}`, x: device.x, y: device.y, z: device.z, state: options.guest === true || device.online === null ? "unknown" : device.online ? "on" : "off", label: options.guest === true && device.kind !== null ? (/** @type {Record<string, string>} */ (deviceWords)[device.kind] ?? "Device") : deviceLabel(device), picked: picked === `device-${device.id}` }));
  const projector = layout.projector === null ? null : { key: "projector", x: layout.projector.x, y: layout.projector.y, z: layout.projector.z, aim: layout.projector.aim, tilt: layout.projector.tilt, picked: picked === "projector" };
  const beam = layout.beam === null ? null : { lens: /** @type {Point} */ ([layout.beam.lens.x, layout.beam.lens.y, layout.beam.lens.z]), corners: layout.beam.corners.map(pointOf), fits: layout.beam.fits, parts: layout.beam.parts.map((part) => ({ kind: part.kind, corners: part.corners.map(pointOf) })) };
  return { room, boxes, dots, projector, beam, looks: options.looks ?? null, sky: sceneSky(options.live) ?? options.sky ?? null };
}

/**
 * @param {RoomTwinPage} page
 * @param {string | null} keep
 * @returns {string | null}
 */
export function openingLayout(page, keep) {
  if (keep !== null && page.layouts.some((layout) => layout.id === keep)) return keep;
  return page.shown ?? page.current ?? page.layouts[0]?.id ?? null;
}

/**
 * @param {RoomTwinPage} page
 * @returns {string}
 */
export function newLayoutName(page) {
  return page.current === null ? "How it is now" : "New layout";
}

/**
 * @param {RoomWallPage} page
 * @param {{ guestNow: boolean }} options
 * @returns {RoomWallView}
 */
export function roomWallView(page, options) {
  const guest = page.guest || options.guestNow;
  const layout = page.layout;
  const title = page.room === null ? "No room yet" : `${metres(page.room.width)} by ${metres(page.room.depth)}, ${metres(page.room.height)} high`;
  if (page.room === null || layout === null) {
    return { title, layout: "", live: [], lines: [], scene: null, empty: page.room === null ? "Set the room's size in the hub app's Room in 3D page to build it." : page.layouts > 0 ? "Pick a layout to show in the hub app's Room in 3D page." : "Add a layout in the hub app's Room in 3D page to fill the room.", guest: guest ? "Guest mode" : "", note: roomNote };
  }
  const lines = beamLines(layout, page.room).slice(0, 4);
  const placed = layout.devices.length;
  if (placed > 0) {
    const on = guest ? null : layout.devices.filter((device) => device.online === true).length;
    lines.push(on === null || page.devices !== "ok" ? `${placed} device${placed === 1 ? "" : "s"} placed.` : `${on} of ${placed} device${placed === 1 ? "" : "s"} on now.`);
  }
  const gadgets = guest ? [] : (page.gadgets ?? []).filter((gadget) => gadget.place !== null);
  lines.push(...gadgetWallLines(gadgets));
  const outside = layout.items.filter((item) => item.outside).length;
  if (outside > 0) lines.push(`${outside} item${outside === 1 ? " pokes" : "s poke"} past a wall.`);
  const which = layout.current ? "How the room is now" : layout.by === "ai" ? "Suggested by Jarvis or Claude" : "A draft layout";
  const live = !guest ? page.live : page.live === undefined || page.live === null ? undefined : { ...page.live, guest: true, tv: null, server: null, printer: null };
  const scene = sceneOf(page.room, layout, { guest, live, looks: page.looks?.room ?? null, colours: page.looks?.items });
  return { title, layout: `${which}: ${layout.name}`, live: live === undefined ? [] : liveRows(layout.items, live), lines, scene: gadgets.length === 0 ? scene : { ...scene, gadgets: sceneGadgets(gadgets) }, empty: "", guest: guest ? "Guest mode" : "", note: roomNote };
}

/**
 * @param {Layout} layout
 * @param {string} key
 * @param {number} x
 * @param {number} y
 * @param {RoomSize} room
 * @returns {Layout}
 */
export function moveTo(layout, key, x, y, room) {
  const sx = snap(x);
  const sy = snap(y);
  if (key.startsWith("item-")) {
    const id = key.slice(5);
    return { ...layout, items: layout.items.map((item) => (item.id === id ? { ...keepInside({ ...item, x: sx, y: sy }, room), outside: false } : item)) };
  }
  if (key.startsWith("device-")) {
    const id = key.slice(7);
    return { ...layout, devices: layout.devices.map((device) => (device.id === id ? { ...device, x: Math.round(clamp(sx, 0, room.width)), y: Math.round(clamp(sy, 0, room.depth)) } : device)) };
  }
  if (key === "projector" && layout.projector !== null) return { ...layout, projector: { ...layout.projector, x: Math.round(clamp(sx, 1, room.width - 1)), y: Math.round(clamp(sy, 1, room.depth - 1)) } };
  return layout;
}

/**
 * @param {Layout} layout
 * @param {string} key
 * @returns {number}
 */
export function heightOf(layout, key) {
  if (key.startsWith("item-")) return layout.items.find((item) => `item-${item.id}` === key)?.z ?? 0;
  if (key.startsWith("device-")) return layout.devices.find((device) => `device-${device.id}` === key)?.z ?? 0;
  return layout.projector?.z ?? 0;
}

/**
 * @param {Layout} layout
 * @param {string} key
 * @returns {Layout}
 */
export function without(layout, key) {
  if (key.startsWith("item-")) return { ...layout, items: layout.items.filter((item) => `item-${item.id}` !== key) };
  if (key.startsWith("device-")) return { ...layout, devices: layout.devices.filter((device) => `device-${device.id}` !== key) };
  if (key === "projector") return { ...layout, projector: null };
  return layout;
}

/**
 * @param {string} text
 * @param {number} least
 * @param {number} most
 * @returns {number | null}
 */
export function wholeFrom(text, least, most) {
  if (!/^-?\d{1,4}$/.test(text.trim())) return null;
  const value = Number(text.trim());
  return value >= least && value <= most ? value : null;
}

/**
 * @param {Layout} layout
 * @returns {Layout}
 */
export function unsaved(layout) {
  return { ...layout, beam: null, beamWhy: "The beam is worked out again once this is saved." };
}

export const saveAfterMs = 600;
export const saveAgainMs = 5_000;
export const savingSays = "Saving...";
export const savedSays = "Saved.";
export const awaySays = "The hub can't be reached, so that isn't saved yet. Keep this page open: it tries again by itself.";
export const loggedOutSays = "Your login has run out, so that isn't saved yet. Keep this page open and log in on the hub in another tab: it tries again by itself.";
export const againSays = "It isn't saved yet: this page tries again by itself.";

/**
 * @typedef {{ ok: boolean, status: number, json: unknown }} Answered
 */

/**
 * @param {Answered | null} reply
 * @param {boolean} known
 * @returns {string}
 */
export function notLoadedSays(reply, known) {
  const error = reply !== null && isObject(reply.json) && typeof reply.json.error === "string" ? reply.json.error.replace(/[.]$/, "") : "";
  if (error !== "") return known ? `${error}. This is the room as it was last read.` : `${error}.`;
  return known ? "The hub couldn't be reached." : "The hub couldn't be reached. Trying again...";
}

/**
 * @param {{ put: (layout: Layout) => Promise<Answered | null>, say: (text: string, bad: boolean) => void, saved: (id: string) => Promise<unknown> }} how
 */
export function createLayoutSaver({ put, say, saved }) {
  /** @type {Layout | null} */
  let waiting = null;
  /** @type {Promise<boolean> | null} */
  let sending = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  let failed = false;
  let forgotten = 0;

  /** @param {number} ms */
  const later = (ms) => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, ms);
  };

  /** @returns {Promise<boolean>} */
  async function sendAll() {
    /** @type {string | null} */
    let done = null;
    while (waiting !== null) {
      const layout = waiting;
      const then = forgotten;
      waiting = null;
      say(savingSays, false);
      const reply = await put(layout);
      if (reply !== null && reply.ok) {
        failed = false;
        done = layout.id;
        continue;
      }
      if (then !== forgotten) return true;
      const error = reply !== null && isObject(reply.json) && typeof reply.json.error === "string" ? reply.json.error : "";
      if (reply !== null && reply.status >= 400 && reply.status < 500 && ![401, 408, 429].includes(reply.status)) {
        say(error === "" ? "That wasn't saved." : `${error.replace(/[.]$/, "")}. That wasn't saved.`, true);
        return false;
      }
      waiting ??= layout;
      failed = true;
      say(reply === null ? awaySays : reply.status === 401 ? loggedOutSays : `${error === "" ? `The hub replied ${reply.status}` : error.replace(/[.]$/, "")}. ${againSays}`, true);
      later(saveAgainMs);
      return false;
    }
    if (done !== null) {
      await saved(done);
      if (waiting === null) say(savedSays, false);
    }
    return true;
  }

  /** @returns {Promise<boolean>} */
  async function flush() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    while (sending !== null) {
      const went = await sending;
      if (waiting === null || !went) return went;
    }
    sending = sendAll();
    try {
      return await sending;
    } finally {
      sending = null;
    }
  }

  return {
    /**
     * @param {Layout} layout
     * @param {number | null} [afterMs]
     */
    change(layout, afterMs = saveAfterMs) {
      waiting = layout;
      if (afterMs !== null) later(afterMs);
    },
    flush,
    waiting: () => waiting !== null,
    lost: () => failed && (waiting !== null || sending !== null),
    forget() {
      forgotten += 1;
      waiting = null;
      failed = false;
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}
