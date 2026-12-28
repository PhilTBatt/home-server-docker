import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { Devices, DevicesPage } from "../devices/devices.js";
import { isDeviceId, type DeviceKind } from "../devices/settings.js";
import type { Explorer, ExplorerPage } from "../explorer/explorer.js";
import type { Use } from "../explorer/settings.js";
import { defaultHouseMapFile, emptyHouseMap, gridHeight, gridWidth, mostPlaced, mostWaiting, readHouseMapFile, readRooms, readSpot, roomAt, type HouseMapFile } from "./settings.js";

export type HouseRoom = { name: string; x: number; y: number; width: number; height: number; placed: number; online: number };
export type PlacedDevice = { id: string; name: string; kind: DeviceKind; online: boolean | null; x: number; y: number; room: string | null };
export type WaitingDevice = { id: string; name: string; kind: DeviceKind; online: boolean | null; found: string | null; uses: Use[] };
export type HouseMapPage = {
  kind: "house";
  guest: boolean;
  grid: { width: number; height: number };
  home: "home" | "away" | null;
  scout: "ok" | "stale" | "failed";
  rooms: HouseRoom[];
  placed: PlacedDevice[];
  waiting: WaitingDevice[];
  more: number;
  heardOnly: number;
  counts: { placed: number; waiting: number; online: number; onlinePlaced: number };
};
export type HouseMapFacts = Record<string, number | string>;
export const houseMapCouldNotRead = "the house map's file couldn't be read";
export const houseMapBroken = "the house map's file is damaged";
export type SaveResult = "ok" | "bad" | "unknown" | "full" | "not saved";
export type HouseMap = {
  page(guest: boolean): Promise<HouseMapPage>;
  rooms(body: unknown): Promise<SaveResult>;
  place(id: string, body: unknown): Promise<SaveResult>;
  unplace(id: string): Promise<SaveResult>;
  kept(): Promise<{ rooms: number; placed: number }>;
  forget(): Promise<SaveResult>;
};
export type HouseMapOptions = {
  file?: string;
  devices: Pick<Devices, "page">;
  explorer?: Pick<Explorer, "page">;
  mode?: () => string | null;
  save?: (file: string, text: string) => Promise<void>;
  log?: (facts: HouseMapFacts, line: string) => void;
};

export function homeNow(mode: string | null): "home" | "away" | null {
  if (mode === null) return null;
  return mode === "away" ? "away" : "home";
}

type Found = { note: string; uses: Use[] };

function foundOf(explorer: ExplorerPage | null): { byId: Map<string, Found>; heardOnly: number } {
  const byId = new Map<string, Found>();
  let heardOnly = 0;
  for (const device of explorer?.devices ?? []) {
    if (device.deviceId === null) heardOnly++;
    else if (!byId.has(device.deviceId)) byId.set(device.deviceId, { note: device.note, uses: device.uses });
  }
  return { byId, heardOnly };
}

export function houseMapPage(held: HouseMapFile, devices: DevicesPage, explorer: ExplorerPage | null, guest: boolean, home: "home" | "away" | null): HouseMapPage {
  const found = foundOf(explorer);
  const placed: PlacedDevice[] = [];
  const unplaced: WaitingDevice[] = [];
  for (const device of devices.devices) {
    const spot = held.placed[device.id];
    if (spot !== undefined) placed.push({ id: device.id, name: device.name, kind: device.kind, online: device.online, x: spot.x, y: spot.y, room: roomAt(held.rooms, spot)?.name ?? null });
    else {
      const heard = found.byId.get(device.id);
      unplaced.push({ id: device.id, name: device.name, kind: device.kind, online: device.online, found: heard?.note ?? null, uses: heard?.uses ?? [] });
    }
  }
  unplaced.sort((a, b) => Number(b.found !== null) - Number(a.found !== null) || Number(b.online === true) - Number(a.online === true));
  const waiting = unplaced.slice(0, mostWaiting);
  const rooms = held.rooms.map((room) => {
    const inside = placed.filter((device) => device.room === room.name);
    return { ...room, placed: inside.length, online: inside.filter((device) => device.online === true).length };
  });
  return {
    kind: "house",
    guest,
    grid: { width: gridWidth, height: gridHeight },
    home: guest ? null : home,
    scout: devices.scout.state,
    rooms,
    placed,
    waiting,
    more: unplaced.length - waiting.length,
    heardOnly: guest ? 0 : found.heardOnly,
    counts: { placed: placed.length, waiting: unplaced.length, online: devices.counts.online, onlinePlaced: placed.filter((device) => device.online === true).length },
  };
}

export function createHouseMap(options: HouseMapOptions): HouseMap {
  const file = options.file ?? defaultHouseMapFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const log = options.log ?? (() => undefined);
  let held: HouseMapFile | null = null;
  let told = false;
  let queue: Promise<unknown> = Promise.resolve();

  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const loaded = async (): Promise<HouseMapFile> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!told) log({ event: "unreadable" }, "the house map file couldn't be read, so nothing is shown or changed until it can be");
        told = true;
        throw new Error(houseMapCouldNotRead);
      }
    }
    const read = text === null ? emptyHouseMap : readHouseMapFile(text);
    if (read === null) {
      if (!told) log({ event: "bad file" }, "the house map file wasn't the right shape, so nothing is shown or changed until it's put right");
      told = true;
      throw new Error(houseMapBroken);
    }
    told = false;
    held = read;
    return held;
  };

  const write = async (next: HouseMapFile, facts: HouseMapFacts, line: string): Promise<SaveResult> => {
    try {
      await save(file, `${JSON.stringify(next)}\n`);
    } catch {
      log({ event: "not saved" }, "the house map file couldn't be saved");
      return "not saved";
    }
    held = next;
    log(facts, line);
    return "ok";
  };

  const known = async (id: string): Promise<boolean> => {
    const page = await options.devices.page(false).catch(() => null);
    return page !== null && page.devices.some((device) => device.id === id);
  };

  return {
    async page(guest) {
      const [map, devices, explorer] = await Promise.all([serial(loaded), options.devices.page(guest), options.explorer === undefined ? Promise.resolve(null) : options.explorer.page(false).catch(() => null)]);
      return houseMapPage(map, devices, explorer, guest, homeNow(options.mode?.() ?? null));
    },
    rooms(body) {
      return serial(async () => {
        const map = await loaded();
        const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
        if (fields === null || Object.keys(fields).some((key) => key !== "rooms")) return "bad";
        const rooms = readRooms(fields.rooms);
        if (rooms === null) return "bad";
        return write({ ...map, rooms }, { event: "rooms", rooms: rooms.length }, "the house map's rooms were saved");
      });
    },
    place(id, body) {
      return serial(async () => {
        const map = await loaded();
        const spot = readSpot(body);
        if (!isDeviceId(id) || spot === null) return "bad";
        if (map.placed[id] === undefined && Object.keys(map.placed).length >= mostPlaced) return "full";
        if (!(await known(id))) return "unknown";
        const placed = { ...map.placed, [id]: spot };
        return write({ ...map, placed }, { event: "placed", placed: Object.keys(placed).length }, "a device was placed on the house map");
      });
    },
    unplace(id) {
      return serial(async () => {
        const map = await loaded();
        if (!isDeviceId(id) || map.placed[id] === undefined) return "unknown";
        const placed = { ...map.placed };
        delete placed[id];
        return write({ ...map, placed }, { event: "unplaced", placed: Object.keys(placed).length }, "a device was taken off the house map");
      });
    },
    kept() {
      return serial(async () => {
        const map = await loaded();
        return { rooms: map.rooms.length, placed: Object.keys(map.placed).length };
      });
    },
    forget() {
      return serial(async () => {
        const map = await loaded().catch(() => null);
        return write(emptyHouseMap, { event: "forgotten", rooms: map?.rooms.length ?? "unknown", placed: map === null ? "unknown" : Object.keys(map.placed).length }, "the house map was forgotten");
      });
    },
  };
}
