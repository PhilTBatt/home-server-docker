import { gadgetIdPattern, mostGadgets } from "../gadgets/gadgets.js";

export type RoomTwinSettings = { on: true };

export const defaultRoomTwinFile = "/data/room-twin.json";
export const roomLooksName = "room-looks.json";
export const defaultRoomGadgetsFile = "/data/room-gadgets.json";
export const itemKinds = ["bed", "desk", "sofa", "chair", "table", "shelf", "wardrobe", "drawers", "tv-stand", "rug", "lamp", "plant", "speaker", "screen", "door", "window", "box"] as const;
export type ItemKind = (typeof itemKinds)[number];
export const partKinds = ["main", "clock", "card"] as const;
export type PartKind = (typeof partKinds)[number];
export const layoutBys = ["app", "ai"] as const;
export type LayoutBy = (typeof layoutBys)[number];

export const smallestRoom = 100;
export const largestRoom = 2000;
export const lowestCeiling = 180;
export const highestCeiling = 500;
export const mostLayouts = 8;
export const mostItems = 60;
export const mostPlaced = 40;
export const mostParts = 3;
export const mostKnown = 60;
export const mostNameLength = 32;
export const mostItemNameLength = 24;
export const mostSide = 500;
export const mostRaise = 400;
export const leastThrow = 0.3;
export const mostThrow = 3;
export const leastTilt = -60;
export const mostTilt = 90;
export const mostFileBytes = 256 * 1024;

export type RoomSize = { width: number; depth: number; height: number };
export type Turn = 0 | 90 | 180 | 270;
export type Item = { id: string; kind: ItemKind; name: string; x: number; y: number; z: number; width: number; depth: number; height: number; turn: Turn };
export type Spot = { x: number; y: number; z: number };
export type Placed = { id: string } & Spot;
export type GadgetPlace = { id: string } & Spot;
export type Part = { kind: PartKind; left: number; top: number; width: number; height: number };
export type Projector = { x: number; y: number; z: number; aim: number; tilt: number; throw: number; parts: Part[] };
export type Layout = { id: string; name: string; by: LayoutBy; items: Item[]; devices: Placed[]; projector: Projector | null };
export type LayoutBody = { name: string; items: Item[]; devices: Placed[]; projector: Projector | null };
export type RoomTwinFile = { room: RoomSize | null; layouts: Layout[]; current: string | null; shown: string | null };

export const emptyRoomTwin: RoomTwinFile = { room: null, layouts: [], current: null, shown: null };
export const roomTwinOff = { error: "The 3D room is switched off: set ROOM_TWIN to on in api/.env" };
export const roomHelp = `Send { width, depth, height }: the room's inside in whole centimetres, width and depth from ${smallestRoom} to ${largestRoom}, height from ${lowestCeiling} to ${highestCeiling}`;
export const layoutHelp = `Send { name, items, devices, projector }: a name of up to ${mostNameLength} characters; up to ${mostItems} items, each { id, kind, name, x, y, z, width, depth, height, turn } in whole centimetres (kind one of ${itemKinds.join(", ")}; turn 0, 90, 180 or 270; an id of up to 12 small letters and digits used once); up to ${mostPlaced} devices, each { id, x, y, z } with a device id used once; projector null or { x, y, z, aim, tilt, throw, parts } (aim 0 to 359 degrees, 0 facing the back wall and 90 the right wall; tilt ${leastTilt} to ${mostTilt}; throw ${leastThrow} to ${mostThrow}; up to ${mostParts} parts, each { kind, left, top, width, height } as fractions of the picture, kind one of ${partKinds.join(", ")})`;
export const spotHelp = `Send exactly { x, y, z } in whole centimetres: x and y from 0 to ${largestRoom}, z from 0 to ${highestCeiling}`;
export const pickHelp = "Send { id }: a layout's id";

export function isWhole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most;
}

function isBetween(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

export function fieldsOf(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !keys.includes(key))) return null;
  return fields;
}

export function isLayoutId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}$/.test(value);
}

export function isItemId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]{1,12}$/.test(value);
}

export function tidyName(text: string, most: number): string {
  const flat = text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034f\u2800]+/gu, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  for (const one of flat) {
    if (cut.length + one.length > most) break;
    cut += one;
  }
  return cut.trim();
}

export function readRoom(value: unknown): RoomSize | null {
  const fields = fieldsOf(value, ["width", "depth", "height"]);
  if (fields === null) return null;
  const { width, depth, height } = fields;
  if (!isWhole(width, smallestRoom, largestRoom) || !isWhole(depth, smallestRoom, largestRoom) || !isWhole(height, lowestCeiling, highestCeiling)) return null;
  return { width, depth, height };
}

export function readItem(value: unknown): Item | null {
  const fields = fieldsOf(value, ["id", "kind", "name", "x", "y", "z", "width", "depth", "height", "turn"]);
  if (fields === null) return null;
  const { id, kind, name, x, y, z, width, depth, height, turn } = fields;
  if (!isItemId(id)) return null;
  if (typeof kind !== "string" || !(itemKinds as readonly string[]).includes(kind)) return null;
  if (typeof name !== "string" || name.length > 200) return null;
  if (!isWhole(x, 0, largestRoom) || !isWhole(y, 0, largestRoom) || !isWhole(z, 0, mostRaise)) return null;
  if (!isWhole(width, 1, mostSide) || !isWhole(depth, 1, mostSide) || !isWhole(height, 1, mostSide)) return null;
  if (turn !== 0 && turn !== 90 && turn !== 180 && turn !== 270) return null;
  return { id, kind: kind as ItemKind, name: tidyName(name, mostItemNameLength), x, y, z, width, depth, height, turn };
}

export function readSpot(value: unknown): Spot | null {
  const fields = fieldsOf(value, ["x", "y", "z"]);
  if (fields === null) return null;
  const { x, y, z } = fields;
  if (!isWhole(x, 0, largestRoom) || !isWhole(y, 0, largestRoom) || !isWhole(z, 0, highestCeiling)) return null;
  return { x, y, z };
}

export function readRoomGadgetsFile(text: string): GadgetPlace[] | null {
  if (text.length > mostFileBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const fields = fieldsOf(parsed, ["v", "places"]);
  if (fields === null || fields.v !== 1 || !Array.isArray(fields.places) || fields.places.length > mostGadgets) return null;
  const places: GadgetPlace[] = [];
  for (const one of fields.places) {
    const { id, ...rest } = fieldsOf(one, ["id", "x", "y", "z"]) ?? {};
    const spot = readSpot(rest);
    if (typeof id !== "string" || !gadgetIdPattern.test(id) || spot === null || places.some((place) => place.id === id)) return null;
    places.push({ id, ...spot });
  }
  return places;
}

export function readPlaced(value: unknown): Placed | null {
  const fields = fieldsOf(value, ["id", "x", "y", "z"]);
  if (fields === null) return null;
  const { id, ...rest } = fields;
  const spot = readSpot(rest);
  if (typeof id !== "string" || !/^[0-9a-f]{12}$/.test(id) || spot === null) return null;
  return { id, ...spot };
}

export function readPart(value: unknown): Part | null {
  const fields = fieldsOf(value, ["kind", "left", "top", "width", "height"]);
  if (fields === null) return null;
  const { kind, left, top, width, height } = fields;
  if (typeof kind !== "string" || !(partKinds as readonly string[]).includes(kind)) return null;
  if (!isBetween(left, 0, 1) || !isBetween(top, 0, 1) || !isBetween(width, 0.02, 1) || !isBetween(height, 0.02, 1)) return null;
  if (left + width > 1.0011 || top + height > 1.0011) return null;
  const round = (one: number) => Math.round(one * 1000) / 1000;
  const fit = (from: number, size: number) => Math.min(round(size), round(1 - round(from)));
  const [wide, high] = [fit(left, width), fit(top, height)];
  if (wide < 0.02 || high < 0.02) return null;
  return { kind: kind as PartKind, left: round(left), top: round(top), width: wide, height: high };
}

export function readProjector(value: unknown): Projector | null | "bad" {
  if (value === null) return null;
  const fields = fieldsOf(value, ["x", "y", "z", "aim", "tilt", "throw", "parts"]);
  if (fields === null) return "bad";
  const { x, y, z, aim, tilt, parts } = fields;
  const ratio = fields.throw;
  if (!isWhole(x, 0, largestRoom) || !isWhole(y, 0, largestRoom) || !isWhole(z, 0, highestCeiling)) return "bad";
  if (!isWhole(aim, 0, 359) || !isWhole(tilt, leastTilt, mostTilt) || !isBetween(ratio, leastThrow, mostThrow)) return "bad";
  if (!Array.isArray(parts) || parts.length > mostParts) return "bad";
  const read: Part[] = [];
  for (const one of parts) {
    const part = readPart(one);
    if (part === null) return "bad";
    read.push(part);
  }
  return { x, y, z, aim, tilt, throw: Math.round(ratio * 100) / 100, parts: read };
}

export function readLayoutBody(value: unknown, extra: readonly string[] = []): LayoutBody | null {
  const fields = fieldsOf(value, ["name", "items", "devices", "projector", ...extra]);
  if (fields === null) return null;
  const { name, items, devices } = fields;
  if (typeof name !== "string" || name.length > 200) return null;
  const tidied = tidyName(name, mostNameLength);
  if (tidied === "") return null;
  if (!Array.isArray(items) || items.length > mostItems || !Array.isArray(devices) || devices.length > mostPlaced) return null;
  const readItems: Item[] = [];
  for (const one of items) {
    const item = readItem(one);
    if (item === null || readItems.some((other) => other.id === item.id)) return null;
    readItems.push(item);
  }
  const readDevices: Placed[] = [];
  for (const one of devices) {
    const placed = readPlaced(one);
    if (placed === null || readDevices.some((other) => other.id === placed.id)) return null;
    readDevices.push(placed);
  }
  const projector = readProjector(fields.projector ?? null);
  if (projector === "bad") return null;
  return { name: tidied, items: readItems, devices: readDevices, projector };
}

export function readRoomTwinFile(text: string): RoomTwinFile | null {
  if (text.length > mostFileBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const fields = fieldsOf(parsed, ["room", "layouts", "current", "shown"]);
  if (fields === null) return null;
  const room = fields.room === null ? null : readRoom(fields.room);
  if (fields.room !== null && room === null) return null;
  if (!Array.isArray(fields.layouts) || fields.layouts.length > mostLayouts) return null;
  const layouts: Layout[] = [];
  for (const one of fields.layouts) {
    const head = typeof one === "object" && one !== null && !Array.isArray(one) ? (one as Record<string, unknown>) : null;
    if (head === null || !isLayoutId(head.id) || typeof head.by !== "string" || !(layoutBys as readonly string[]).includes(head.by)) return null;
    const { id, by, ...rest } = head;
    const body = readLayoutBody(rest);
    if (body === null || layouts.some((other) => other.id === id)) return null;
    layouts.push({ id: id as string, by: by as LayoutBy, ...body });
  }
  const pick = (value: unknown): string | null | "bad" => (value === null ? null : isLayoutId(value) && layouts.some((layout) => layout.id === value) ? value : "bad");
  const current = pick(fields.current);
  const shown = pick(fields.shown);
  if (current === "bad" || shown === "bad") return null;
  return { room, layouts, current, shown };
}

export function footprint(item: Pick<Item, "width" | "depth" | "turn">): { across: number; along: number } {
  return item.turn === 90 || item.turn === 270 ? { across: item.depth, along: item.width } : { across: item.width, along: item.depth };
}

export function isOutside(item: Item, room: RoomSize): boolean {
  const { across, along } = footprint(item);
  return item.x - across / 2 < 0 || item.x + across / 2 > room.width || item.y - along / 2 < 0 || item.y + along / 2 > room.depth || item.z + item.height > room.height;
}
