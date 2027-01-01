import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { fieldsOf, isItemId, isLayoutId, mostItems, mostLayouts, type Layout } from "./settings.js";

export type RoomColours = { floor: string; walls: string; ceiling: string };
export type ItemColours = Record<string, string>;
export type RoomLooks = { room: RoomColours | null; layouts: Record<string, ItemColours> };
export type WallLooks = { room: RoomColours | null; items: ItemColours };
export type LooksChange = { room: RoomColours | null } | { layout: string; item: string; colour: string | null };
export type LooksStore = { read(): Promise<RoomLooks>; write(next: RoomLooks): Promise<boolean> };
export type LooksFacts = Record<string, number | string>;
export type LooksOptions = { file: string; save?: (file: string, text: string) => Promise<void>; log?: (facts: LooksFacts, line: string) => void };
type Painted = Pick<Layout, "id" | "items">;

export const roomLooksCouldNotRead = "the 3D room's colours couldn't be read";
export const roomLooksBroken = "the 3D room's colours are damaged";
export const mostLooksBytes = 64 * 1024;
export const noLooks: RoomLooks = { room: null, layouts: {} };
export const looksHelp = "Send exactly { room: { floor, walls, ceiling } }, or { room: null } for the usual colours, or { layout, item, colour } with a layout's id, an item's id and a colour or null. A colour is # and six of 0 to 9 and a to f";

export function readColour(value: unknown): string | null {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}

export function readRoomColours(value: unknown): RoomColours | null {
  const fields = fieldsOf(value, ["floor", "walls", "ceiling"]);
  if (fields === null) return null;
  const [floor, walls, ceiling] = [readColour(fields.floor), readColour(fields.walls), readColour(fields.ceiling)];
  return floor === null || walls === null || ceiling === null ? null : { floor, walls, ceiling };
}

export function readItemColours(value: unknown): ItemColours | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > mostItems) return null;
  const colours: ItemColours = {};
  for (const [id, one] of entries) {
    const colour = readColour(one);
    if (!isItemId(id) || colour === null) return null;
    colours[id] = colour;
  }
  return colours;
}

export function readLooksFile(text: string): RoomLooks | null {
  if (text.length > mostLooksBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const fields = fieldsOf(parsed, ["v", "room", "layouts"]);
  if (fields === null || fields.v !== 1 || fields.room === undefined) return null;
  const room = fields.room === null ? null : readRoomColours(fields.room);
  if (fields.room !== null && room === null) return null;
  if (typeof fields.layouts !== "object" || fields.layouts === null || Array.isArray(fields.layouts)) return null;
  const entries = Object.entries(fields.layouts);
  if (entries.length > mostLayouts) return null;
  const layouts: RoomLooks["layouts"] = {};
  for (const [id, one] of entries) {
    const colours = readItemColours(one);
    if (!isLayoutId(id) || colours === null) return null;
    layouts[id] = colours;
  }
  return { room, layouts };
}

export function readLooksChange(body: unknown): LooksChange | null {
  const whole = fieldsOf(body, ["room"]);
  if (whole !== null && "room" in whole) {
    const room = whole.room === null ? null : readRoomColours(whole.room);
    return whole.room !== null && room === null ? null : { room };
  }
  const one = fieldsOf(body, ["layout", "item", "colour"]);
  if (one === null || !isLayoutId(one.layout) || !isItemId(one.item) || one.colour === undefined) return null;
  const colour = one.colour === null ? null : readColour(one.colour);
  return one.colour !== null && colour === null ? null : { layout: one.layout, item: one.item, colour };
}

export function coloursIn(looks: RoomLooks, layout: Painted): ItemColours {
  const kept = Object.hasOwn(looks.layouts, layout.id) ? looks.layouts[layout.id] : {};
  return Object.fromEntries(layout.items.flatMap((item) => (Object.hasOwn(kept, item.id) ? [[item.id, kept[item.id]]] : [])));
}

export function looksFor(looks: RoomLooks, layouts: readonly Painted[]): RoomLooks {
  const painted = layouts.map((layout) => [layout.id, coloursIn(looks, layout)] as const).filter(([, colours]) => Object.keys(colours).length > 0);
  return { room: looks.room, layouts: Object.fromEntries(painted) };
}

export function createLooksStore(options: LooksOptions): LooksStore {
  const { file } = options;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const log = options.log ?? (() => undefined);
  let held: RoomLooks | null = null;
  let told = false;

  return {
    async read() {
      if (held !== null) return held;
      let text: string | null = null;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          if (!told) log({ event: "unreadable" }, "the 3D room's colours couldn't be read, so none are shown or changed until they can be");
          told = true;
          throw new Error(roomLooksCouldNotRead);
        }
      }
      const read = text === null ? noLooks : readLooksFile(text);
      if (read === null) {
        if (!told) log({ event: "bad file" }, "the 3D room's colours weren't the right shape, so none are shown or changed until they're put right");
        told = true;
        throw new Error(roomLooksBroken);
      }
      told = false;
      held = read;
      return held;
    },
    async write(next) {
      try {
        await save(file, `${JSON.stringify({ v: 1, ...next })}\n`);
      } catch {
        log({ event: "not saved" }, "the 3D room's colours couldn't be saved");
        return false;
      }
      held = next;
      return true;
    },
  };
}
