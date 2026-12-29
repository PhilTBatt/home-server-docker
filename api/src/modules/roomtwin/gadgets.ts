import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { LiveGadget } from "../gadgets/live.js";
import type { BoardView } from "../sensors/sensors.js";
import { defaultRoomGadgetsFile, readRoomGadgetsFile, readSpot, type GadgetPlace, type Spot } from "./settings.js";

export type GadgetReadings = { temperature: number | null; humidity: number | null; light: number | null; open: boolean | null; moving: boolean | null };
export type RoomGadget = LiveGadget & { place: Spot | null; readings: GadgetReadings | null };
export type RoomGadgetsPage = { guest: boolean; gadgets: RoomGadget[] };
export const roomGadgetsCouldNotRead = "the 3D room's gadget places couldn't be read";
export const roomGadgetsBroken = "the 3D room's gadget places are damaged";
export type PlaceResult = "ok" | "bad" | "unknown" | "not saved";
export type RoomGadgetsFacts = Record<string, number | string>;
export type RoomGadgets = {
  page(guest: boolean): Promise<RoomGadgetsPage>;
  placed(guest: boolean): Promise<RoomGadget[]>;
  put(id: string, body: unknown): Promise<PlaceResult>;
  remove(id: string): Promise<PlaceResult>;
  forget(id: string): Promise<void>;
};
export type RoomGadgetsOptions = {
  file?: string;
  live: () => LiveGadget[];
  readable?: () => boolean;
  boards?: () => BoardView[];
  save?: (file: string, text: string) => Promise<void>;
  log?: (facts: RoomGadgetsFacts, line: string) => void;
};

function readingsOf(board: BoardView | undefined): GadgetReadings | null {
  return board === undefined || board.quiet ? null : { temperature: board.temp, humidity: board.humidity, light: board.light, open: board.open?.now ?? null, moving: board.motion?.now ?? null };
}

export function createRoomGadgets(options: RoomGadgetsOptions): RoomGadgets {
  const file = options.file ?? defaultRoomGadgetsFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  const log = options.log ?? (() => undefined);
  let held: GadgetPlace[] | null = null;
  let told = false;
  let queue: Promise<unknown> = Promise.resolve();

  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const loaded = async (): Promise<GadgetPlace[]> => {
    if (held !== null) return held;
    let text: string | null = null;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        if (!told) log({ event: "unreadable" }, "the 3D room's gadget places couldn't be read, so none are shown or changed until they can be");
        told = true;
        throw new Error(roomGadgetsCouldNotRead);
      }
    }
    const read = text === null ? [] : readRoomGadgetsFile(text);
    if (read === null) {
      if (!told) log({ event: "bad file" }, "the 3D room's gadget places weren't the right shape, so none are shown or changed until they're put right");
      told = true;
      throw new Error(roomGadgetsBroken);
    }
    told = false;
    held = read;
    return held;
  };

  const write = async (places: GadgetPlace[], event: string, line: string): Promise<PlaceResult> => {
    const known = new Set(options.live().map((gadget) => gadget.id));
    const next = options.readable?.() === false ? places : places.filter((place) => known.has(place.id));
    try {
      await save(file, `${JSON.stringify({ v: 1, places: next })}\n`);
    } catch {
      log({ event: "not saved" }, "the 3D room's gadget places couldn't be saved");
      return "not saved";
    }
    held = next;
    log({ event, places: next.length }, line);
    return "ok";
  };

  const shown = async (): Promise<RoomGadget[]> => {
    const places = new Map((await serial(loaded)).map(({ id, ...spot }) => [id, spot]));
    const boards = options.boards?.() ?? [];
    return options.live().map((gadget) => ({ ...gadget, place: places.get(gadget.id) ?? null, readings: readingsOf(boards.find((board) => board.id === gadget.id)) }));
  };

  return {
    async page(guest) {
      return { guest, gadgets: guest ? [] : await shown() };
    },
    async placed(guest) {
      return guest ? [] : (await shown()).filter((gadget) => gadget.place !== null);
    },
    put(id, body) {
      return serial(async () => {
        const places = await loaded();
        if (!options.live().some((gadget) => gadget.id === id)) return "unknown";
        const spot = readSpot(body);
        if (spot === null) return "bad";
        return write([...places.filter((place) => place.id !== id), { id, ...spot }], "gadget placed", "a gadget was put in the 3D room");
      });
    },
    remove(id) {
      return serial(async () => {
        const places = await loaded();
        if (!places.some((place) => place.id === id)) return "unknown";
        return write(places.filter((place) => place.id !== id), "gadget taken out", "a gadget was taken out of the 3D room");
      });
    },
    forget(id) {
      return serial(async () => {
        const places = await loaded().catch(() => []);
        if (places.some((place) => place.id === id)) await write(places.filter((place) => place.id !== id), "gadget forgotten", "a removed gadget's place in the 3D room was forgotten");
      });
    },
  };
}
