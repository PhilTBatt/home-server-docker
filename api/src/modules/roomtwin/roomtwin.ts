import { randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { DevicesPage } from "../devices/devices.js";
import type { DeviceKind } from "../devices/settings.js";
import { beamOf, type Beam } from "./beam.js";
import { readRoomImport } from "./import.js";
import { coloursIn, createLooksStore, looksFor, noLooks, readLooksChange, type ItemColours, type RoomLooks, type WallLooks } from "./looks.js";
import { defaultRoomTwinFile, emptyRoomTwin, mostKnown, isLayoutId, isOutside, mostLayouts, readLayoutBody, readRoom, readRoomTwinFile, roomLooksName, type Item, type Layout, type LayoutBody, type LayoutBy, type Placed, type Projector, type RoomSize, type RoomTwinFile } from "./settings.js";

export type ItemView = Item & { outside: boolean };
export type PlacedView = Placed & { name: string; kind: DeviceKind | null; online: boolean | null; known: boolean };
export type LayoutView = { id: string; name: string; by: LayoutBy; current: boolean; shown: boolean; items: ItemView[]; devices: PlacedView[]; projector: Projector | null; beam: Beam | null; beamWhy: string | null };
export type KnownDevice = { id: string; name: string; kind: DeviceKind; online: boolean | null };
export type DevicesState = "off" | "ok" | "stale" | "failed";
export type RoomTwinPage = {
  kind: "room";
  guest: boolean;
  room: RoomSize | null;
  current: string | null;
  shown: string | null;
  layouts: LayoutView[];
  devices: { state: DevicesState; list: KnownDevice[] };
  counts: { layouts: number; drafts: number };
  looks: RoomLooks;
};
export type RoomWallPage = { kind: "room"; guest: boolean; room: RoomSize | null; layout: LayoutView | null; layouts: number; devices: DevicesState; looks: WallLooks };
export const roomTwinCouldNotRead = "the 3D room's file couldn't be read";
export const roomTwinBroken = "the 3D room's file is damaged";
export type SaveResult = "ok" | "bad" | "unknown" | "full" | "current" | "not yours" | "not saved";
export type LooksResult = "ok" | "bad" | "unknown" | "no item" | "not saved";
export type BringResult = { result: "ok" | "bad" | "full" | "not saved"; id: string | null; free: number };
export type AddResult = { result: SaveResult; id: string | null };
export type RoomTwinFacts = Record<string, number | string>;
export type RoomTwin = {
  page(guest: boolean): Promise<RoomTwinPage>;
  wallPage(guest: boolean): Promise<RoomWallPage>;
  room(body: unknown): Promise<SaveResult>;
  add(body: unknown, by: LayoutBy): Promise<AddResult>;
  save(id: string, body: unknown): Promise<SaveResult>;
  remove(id: string): Promise<SaveResult>;
  makeCurrent(body: unknown): Promise<SaveResult>;
  show(body: unknown): Promise<SaveResult>;
  looks(body: unknown): Promise<LooksResult>;
  bring(body: unknown, own?: string): Promise<BringResult>;
};
export type RoomTwinOptions = {
  file?: string;
  looksFile?: string;
  devices?: { page(guest: boolean): Promise<DevicesPage> };
  newId?: () => string;
  save?: (file: string, text: string) => Promise<void>;
  log?: (facts: RoomTwinFacts, line: string) => void;
};

type Seen = { state: DevicesState; byId: Map<string, { name: string; kind: DeviceKind; online: boolean | null }> };

function seenOf(page: DevicesPage | null, on: boolean, guest: boolean): Seen {
  const byId = new Map<string, { name: string; kind: DeviceKind; online: boolean | null }>();
  if (!on) return { state: "off", byId };
  if (page === null) return { state: "failed", byId };
  for (const device of page.devices) byId.set(device.id, { name: guest ? "" : device.name, kind: device.kind, online: guest ? null : device.online });
  return { state: page.scout.state, byId };
}

export function layoutView(layout: Layout, file: RoomTwinFile, seen: Seen): LayoutView {
  const { beam, why } = beamOf(layout.projector, file.room, layout.items);
  const room = file.room;
  return {
    id: layout.id,
    name: layout.name,
    by: layout.by,
    current: file.current === layout.id,
    shown: file.shown === layout.id,
    items: layout.items.map((item) => ({ ...item, outside: room !== null && isOutside(item, room) })),
    devices: layout.devices.map((placed) => {
      const known = seen.byId.get(placed.id);
      return { ...placed, name: known?.name ?? "", kind: known?.kind ?? null, online: seen.state === "ok" ? (known?.online ?? null) : null, known: known !== undefined };
    }),
    projector: layout.projector,
    beam,
    beamWhy: why,
  };
}

export function roomTwinPage(file: RoomTwinFile, devices: DevicesPage | null, devicesOn: boolean, guest: boolean, looks: RoomLooks = noLooks): RoomTwinPage {
  const seen = seenOf(devices, devicesOn, guest);
  const list: KnownDevice[] = [...seen.byId].map(([id, device]) => ({ id, ...device }));
  list.sort((a, b) => Number(b.online === true) - Number(a.online === true));
  return {
    kind: "room",
    guest,
    room: file.room,
    current: file.current,
    shown: file.shown,
    layouts: file.layouts.map((layout) => layoutView(layout, file, seen)),
    devices: { state: seen.state, list: list.slice(0, mostKnown) },
    counts: { layouts: file.layouts.length, drafts: file.layouts.filter((layout) => layout.id !== file.current).length },
    looks: looksFor(looks, file.layouts),
  };
}

export function roomWallPage(file: RoomTwinFile, devices: DevicesPage | null, devicesOn: boolean, guest: boolean, looks: RoomLooks = noLooks): RoomWallPage {
  const seen = seenOf(devices, devicesOn, guest);
  const id = file.shown ?? file.current;
  const layout = file.layouts.find((one) => one.id === id) ?? null;
  return { kind: "room", guest, room: file.room, layout: layout === null ? null : layoutView(layout, file, seen), layouts: file.layouts.length, devices: seen.state, looks: { room: looks.room, items: layout === null ? {} : coloursIn(looks, layout) } };
}

function painted(before: ItemColours | undefined, item: string, colour: string | null): ItemColours {
  const rest = Object.fromEntries(Object.entries(before ?? {}).filter(([id]) => id !== item));
  return colour === null ? rest : { ...rest, [item]: colour };
}

function idOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "id")) return null;
  return isLayoutId(fields.id) ? fields.id : null;
}

export function createRoomTwin(options: RoomTwinOptions): RoomTwin {
  const file = options.file ?? defaultRoomTwinFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const log = options.log ?? (() => undefined);
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const paint = createLooksStore({ file: options.looksFile ?? join(dirname(file), roomLooksName), save: options.save, log });
  let held: RoomTwinFile | null = null;
  let told = false;
  let queue: Promise<unknown> = Promise.resolve();

  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const loaded = async (): Promise<RoomTwinFile> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!told) log({ event: "unreadable" }, "the 3D room's file couldn't be read, so nothing is shown or changed until it can be");
        told = true;
        throw new Error(roomTwinCouldNotRead);
      }
    }
    const read = text === null ? emptyRoomTwin : readRoomTwinFile(text);
    if (read === null) {
      if (!told) log({ event: "bad file" }, "the 3D room's file wasn't the right shape, so nothing is shown or changed until it's put right");
      told = true;
      throw new Error(roomTwinBroken);
    }
    told = false;
    held = read;
    return held;
  };

  const write = async (next: RoomTwinFile, facts: RoomTwinFacts, line: string): Promise<SaveResult> => {
    try {
      await save(file, `${JSON.stringify(next)}\n`);
    } catch {
      log({ event: "not saved" }, "the 3D room's file couldn't be saved");
      return "not saved";
    }
    held = next;
    log(facts, line);
    return "ok";
  };

  const looksNow = (): Promise<RoomLooks> => paint.read().catch(() => noLooks);

  const both = async () => ({ map: await loaded(), looks: await looksNow() });

  const withLooks = async <T extends { result: string }>(next: RoomLooks, layouts: readonly Layout[], notSaved: T, work: () => Promise<T>): Promise<T> => {
    const before = await paint.read();
    if (!(await paint.write(looksFor(next, layouts)))) return notSaved;
    const done = await work();
    if (done.result !== "ok") await paint.write(before);
    return done;
  };

  const forget = async (layouts: readonly Layout[]): Promise<void> => {
    const looks = await looksNow();
    const kept = looksFor(looks, layouts);
    const count = (one: RoomLooks) => Object.values(one.layouts).reduce((sum, items) => sum + 1 + Object.keys(items).length, 0);
    if (count(kept) !== count(looks)) await paint.write(kept);
  };

  const freshId = (taken: readonly string[]): string => {
    let id = newId();
    while (taken.includes(id)) id = newId();
    return id;
  };

  const devicesPage = async (guest: boolean): Promise<DevicesPage | null> => (options.devices === undefined ? null : options.devices.page(guest).catch(() => null));

  const bodyFrom = (map: RoomTwinFile, body: unknown): LayoutBody | null => {
    const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
    if (fields !== null && "from" in fields) {
      if (Object.keys(fields).some((key) => key !== "from" && key !== "name")) return null;
      const from = map.layouts.find((layout) => layout.id === fields.from);
      if (from === undefined) return null;
      return readLayoutBody({ name: fields.name, items: from.items, devices: from.devices, projector: from.projector });
    }
    return readLayoutBody(body, ["replace"]);
  };

  return {
    async page(guest) {
      const [{ map, looks }, devices] = await Promise.all([serial(both), devicesPage(guest)]);
      return roomTwinPage(map, devices, options.devices !== undefined, guest, looks);
    },
    async wallPage(guest) {
      const [{ map, looks }, devices] = await Promise.all([serial(both), devicesPage(guest)]);
      return roomWallPage(map, devices, options.devices !== undefined, guest, looks);
    },
    room(body) {
      return serial(async () => {
        const map = await loaded();
        const room = readRoom(body);
        if (room === null) return "bad";
        return write({ ...map, room }, { event: "room" }, "the 3D room's size was saved");
      });
    },
    add(body, by) {
      return serial(async (): Promise<AddResult> => {
        const map = await loaded();
        const read = bodyFrom(map, body);
        if (read === null) return { result: "bad", id: null };
        const replace = by === "ai" && typeof body === "object" && body !== null ? (body as Record<string, unknown>).replace : undefined;
        if (replace !== undefined) {
          const old = map.layouts.find((layout) => layout.id === replace);
          if (old === undefined) return { result: "unknown", id: null };
          if (old.by !== "ai" || map.current === old.id) return { result: "not yours", id: null };
          const layouts = map.layouts.map((layout) => (layout.id === old.id ? { id: old.id, by, ...read } : layout));
          const result = await write({ ...map, layouts }, { event: "replaced", by, items: read.items.length }, "a layout was saved in the 3D room");
          if (result === "ok") await forget(layouts);
          return { result, id: result === "ok" ? old.id : null };
        }
        if (typeof body === "object" && body !== null && "replace" in body) return { result: "bad", id: null };
        if (map.layouts.length >= mostLayouts) return { result: "full", id: null };
        const id = freshId(map.layouts.map((layout) => layout.id));
        const layouts = [...map.layouts, { id, by, ...read }];
        const copied = typeof body === "object" && body !== null && "from" in body;
        const current = map.current ?? (by === "app" && !copied ? id : null);
        const put = async (): Promise<AddResult> => {
          const result = await write({ ...map, layouts, current, shown: map.shown ?? current }, { event: "added", by, layouts: layouts.length, items: read.items.length }, "a layout was added to the 3D room");
          return { result, id: result === "ok" ? id : null };
        };
        const looks = copied ? await looksNow() : noLooks;
        const colours = copied ? coloursIn(looks, { id: (body as { from: string }).from, items: read.items }) : {};
        if (Object.keys(colours).length === 0) return put();
        return withLooks({ ...looks, layouts: { ...looks.layouts, [id]: colours } }, layouts, { result: "not saved", id: null }, put);
      });
    },
    save(id, body) {
      return serial(async () => {
        const map = await loaded();
        if (!map.layouts.some((layout) => layout.id === id)) return "unknown";
        const read = readLayoutBody(body);
        if (read === null) return "bad";
        const layouts = map.layouts.map((layout) => (layout.id === id ? { id, by: layout.by, ...read } : layout));
        const result = await write({ ...map, layouts }, { event: "saved", items: read.items.length, devices: read.devices.length }, "a layout was saved in the 3D room");
        if (result === "ok") await forget(layouts);
        return result;
      });
    },
    remove(id) {
      return serial(async () => {
        const map = await loaded();
        if (!map.layouts.some((layout) => layout.id === id)) return "unknown";
        if (map.current === id) return "current";
        const layouts = map.layouts.filter((layout) => layout.id !== id);
        const result = await write({ ...map, layouts, shown: map.shown === id ? map.current : map.shown }, { event: "removed", layouts: layouts.length }, "a layout was deleted from the 3D room");
        if (result === "ok") await forget(layouts);
        return result;
      });
    },
    makeCurrent(body) {
      return serial(async () => {
        const map = await loaded();
        const id = idOf(body);
        if (id === null) return "bad";
        if (!map.layouts.some((layout) => layout.id === id)) return "unknown";
        return write({ ...map, current: id }, { event: "current" }, "a layout became how the room is now");
      });
    },
    show(body) {
      return serial(async () => {
        const map = await loaded();
        const id = idOf(body);
        if (id === null) return "bad";
        if (!map.layouts.some((layout) => layout.id === id)) return "unknown";
        return write({ ...map, shown: id }, { event: "shown" }, "a layout was picked to show");
      });
    },
    looks(body) {
      return serial(async (): Promise<LooksResult> => {
        const map = await loaded();
        const change = readLooksChange(body);
        if (change === null) return "bad";
        const layout = "layout" in change ? map.layouts.find((one) => one.id === change.layout) : undefined;
        if ("layout" in change && layout === undefined) return "unknown";
        if ("layout" in change && layout?.items.some((item) => item.id === change.item) !== true) return "no item";
        const looks = await paint.read();
        const next = "room" in change ? { ...looks, room: change.room } : { ...looks, layouts: { ...looks.layouts, [change.layout]: painted(looks.layouts[change.layout], change.item, change.colour) } };
        if (!(await paint.write(looksFor(next, map.layouts)))) return "not saved";
        log({ event: "room" in change ? "room colours" : "item colour" }, "the 3D room's colours were saved");
        return "ok";
      });
    },
    bring(body, own) {
      return serial(async (): Promise<BringResult> => {
        const map = await loaded();
        const read = readRoomImport(body);
        const free = mostLayouts - map.layouts.length;
        if (read === null) return { result: "bad", id: null, free };
        if (own !== undefined && map.layouts.some((layout) => layout.id === own)) return { result: "ok", id: own, free };
        if (read.layouts.length > free) return { result: "full", id: null, free };
        const added: Layout[] = [];
        const colours: RoomLooks["layouts"] = {};
        for (const [at, { colours: one, ...layout }] of read.layouts.entries()) {
          const id = own !== undefined && at === read.current ? own : freshId([...(own === undefined ? [] : [{ id: own }]), ...map.layouts, ...added].map((other) => other.id));
          added.push({ id, by: "app", ...layout });
          colours[id] = one;
        }
        const layouts = [...map.layouts, ...added];
        const current = added[read.current].id;
        const notSaved: BringResult = { result: "not saved", id: null, free };
        const put = async (): Promise<BringResult> => {
          const result = await write({ room: read.room, layouts, current, shown: current }, { event: "brought in", added: added.length, layouts: layouts.length }, "layouts from a file were added to the 3D room");
          return result === "ok" ? { result, id: current, free: free - added.length } : notSaved;
        };
        if (read.looks === null && Object.values(colours).every((one) => Object.keys(one).length === 0)) return put();
        const looks = await paint.read();
        return withLooks({ room: read.looks ?? looks.room, layouts: { ...looks.layouts, ...colours } }, layouts, notSaved, put);
      });
    },
  };
}
