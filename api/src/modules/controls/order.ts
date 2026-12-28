import { mkdir, readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";

export const sectionIds = ["favourites", "pages", "music", "lights", "scenes", "timer", "nunchuk", "jarvis"] as const;
export type SectionId = (typeof sectionIds)[number];
export const sectionTitles: Readonly<Record<SectionId, string>> = { favourites: "Favourite pages", pages: "Every page", music: "Music", lights: "Lights", scenes: "Room scenes", timer: "Timer", nunchuk: "Nunchuk", jarvis: "Jarvis" };
export type MenuOrder = { order: SectionId[]; off: SectionId[] };
export const usualOrder: Readonly<MenuOrder> = { order: [...sectionIds], off: [] };
export const orderFile = join(dataDir, "wall-menu.json");
export const orderMostBytes = 1024;

function isSection(value: unknown): value is SectionId {
  return (sectionIds as readonly unknown[]).includes(value);
}

function orderOf(value: unknown): MenuOrder | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "off,order") return null;
  const { order, off } = value as { order: unknown; off: unknown };
  if (!Array.isArray(order) || !Array.isArray(off) || !order.every(isSection) || !off.every(isSection)) return null;
  if (new Set(order).size !== order.length || new Set(off).size !== off.length) return null;
  return { order: [...order], off: [...off] };
}

export function readOrder(value: unknown): MenuOrder | null {
  const found = orderOf(value);
  return found === null || found.order.length !== sectionIds.length ? null : found;
}

export type MenuOrderStore = { load(): Promise<void>; now(): MenuOrder; set(next: MenuOrder): Promise<"saved" | "not saved">; readable(): boolean };

export function createMenuOrder(options: { file?: string; save?: Save; read?: (file: string) => Promise<string>; note?: (line: string) => void } = {}): MenuOrderStore {
  const file = options.file ?? orderFile;
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let held: MenuOrder = { order: [...usualOrder.order], off: [] };
  let damaged = false;
  let turn: Promise<unknown> = Promise.resolve();
  return {
    async load() {
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        damaged = true;
        options.note?.("the wall menu's order couldn't be read, so it's in the usual order");
        return;
      }
      let value: unknown = null;
      try {
        value = Buffer.byteLength(text) > orderMostBytes ? null : JSON.parse(text);
      } catch {
        value = null;
      }
      const found = orderOf(value);
      if (found === null) {
        damaged = true;
        options.note?.("the wall menu's order couldn't be read, so it's in the usual order");
        return;
      }
      held = { order: [...found.order, ...sectionIds.filter((id) => !found.order.includes(id))], off: found.off };
    },
    now: () => ({ order: [...held.order], off: [...held.off] }),
    set(next) {
      const saved = turn.then(async (): Promise<"saved" | "not saved"> => {
        try {
          await mkdir(dirname(file), { recursive: true, mode: 0o700 });
          if (damaged) {
            await rename(file, `${file}.bad`).catch((error: unknown) => {
              if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            });
          }
          await save(file, `${JSON.stringify(next)}\n`);
        } catch {
          options.note?.("the wall menu's order couldn't be saved, so nothing was changed");
          return "not saved";
        }
        held = { order: [...next.order], off: [...next.off] };
        damaged = false;
        return "saved";
      });
      turn = saved.catch(() => undefined);
      return saved;
    },
    readable: () => !damaged,
  };
}
