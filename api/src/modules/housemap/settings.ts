export type HouseMapSettings = { on: true };

export const defaultHouseMapFile = "/data/house-map.json";
export const gridWidth = 48;
export const gridHeight = 27;
export const mostRooms = 16;
export const smallestRoom = 2;
export const mostRoomNameLength = 24;
export const mostPlaced = 120;
export const mostWaiting = 40;
export const mostFileBytes = 64 * 1024;

export type Room = { name: string; x: number; y: number; width: number; height: number };
export type Spot = { x: number; y: number };
export type HouseMapFile = { rooms: Room[]; placed: Record<string, Spot> };

export const emptyHouseMap: HouseMapFile = { rooms: [], placed: {} };
export const houseMapOff = { error: "The house map is switched off: set HOUSE_MAP (and DEVICES) to on in api/.env" };
export const roomsHelp = `Send { rooms }: up to ${mostRooms} rooms, each { name, x, y, width, height } in whole squares of the ${gridWidth} by ${gridHeight} grid, at least ${smallestRoom} by ${smallestRoom}, inside the grid, not overlapping, with a name of up to ${mostRoomNameLength} characters used once`;
export const spotHelp = `Send { x, y }: whole squares of the ${gridWidth} by ${gridHeight} grid, from 0`;

function isWhole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most;
}

export function tidyRoomName(text: string): string {
  const flat = text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034f\u2800]+/gu, " ").replace(/\s+/g, " ").trim();
  let cut = "";
  for (const one of flat) {
    if (cut.length + one.length > mostRoomNameLength) break;
    cut += one;
  }
  return cut.trim();
}

export function overlaps(a: Room, b: Room): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function readRoom(value: unknown): Room | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !["name", "x", "y", "width", "height"].includes(key))) return null;
  if (typeof fields.name !== "string" || fields.name.length > 200) return null;
  const name = tidyRoomName(fields.name);
  if (name === "" || !isWhole(fields.x, 0, gridWidth - smallestRoom) || !isWhole(fields.y, 0, gridHeight - smallestRoom)) return null;
  if (!isWhole(fields.width, smallestRoom, gridWidth - fields.x) || !isWhole(fields.height, smallestRoom, gridHeight - fields.y)) return null;
  return { name, x: fields.x, y: fields.y, width: fields.width, height: fields.height };
}

export function readRooms(value: unknown): Room[] | null {
  if (!Array.isArray(value) || value.length > mostRooms) return null;
  const rooms: Room[] = [];
  for (const one of value) {
    const room = readRoom(one);
    if (room === null) return null;
    if (rooms.some((other) => other.name.toLowerCase() === room.name.toLowerCase() || overlaps(other, room))) return null;
    rooms.push(room);
  }
  return rooms;
}

export function readSpot(value: unknown): Spot | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "x" && key !== "y")) return null;
  if (!isWhole(fields.x, 0, gridWidth - 1) || !isWhole(fields.y, 0, gridHeight - 1)) return null;
  return { x: fields.x, y: fields.y };
}

export function readHouseMapFile(text: string): HouseMapFile | null {
  if (text.length > mostFileBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const fields = parsed as Record<string, unknown>;
  const rooms = readRooms(fields.rooms);
  const placedIn = fields.placed;
  if (rooms === null || typeof placedIn !== "object" || placedIn === null || Array.isArray(placedIn)) return null;
  const entries = Object.entries(placedIn as Record<string, unknown>);
  if (entries.length > mostPlaced) return null;
  const placed: Record<string, Spot> = {};
  for (const [id, spot] of entries) {
    const read = readSpot(spot);
    if (!/^[0-9a-f]{12}$/.test(id) || read === null) return null;
    placed[id] = read;
  }
  return { rooms, placed };
}

export function roomAt(rooms: readonly Room[], spot: Spot): Room | null {
  return rooms.find((room) => spot.x >= room.x && spot.x < room.x + room.width && spot.y >= room.y && spot.y < room.y + room.height) ?? null;
}
