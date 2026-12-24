import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dayPattern, londonDayOf } from "../rtt/clock.js";

export const boxDayFile = "/data/parts-box-day.json";
export type DayCount = { load(): Promise<void>; today(at: number): number; add(at: number): void; count(): number; saved(): Promise<void> };

export function readDay(text: string): { day: string; count: number } | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { day, count, ...more } = value as Record<string, unknown>;
  if (Object.keys(more).length > 0 || typeof day !== "string" || !dayPattern.test(day) || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) return null;
  return { day, count };
}

export function createDayCount(options: { file?: string; save?: Save; read?: (file: string) => Promise<string>; note?: (line: string) => void } = {}): DayCount {
  const { file, note } = options;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  const save = options.save ?? (async (path: string, text: string) => {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await saveAtomically(path, text);
  });
  let held = { day: "", count: 0 };
  let saving: Promise<void> = Promise.resolve();
  const today = (at: number) => (held.day === londonDayOf(at) ? held.count : 0);
  return {
    async load() {
      if (file === undefined) return;
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        text = "";
      }
      const kept = readDay(text);
      if (kept === null) note?.("how many photos of old parts went to Claude today couldn't be read, so the count starts again from nothing");
      else held = kept;
    },
    today,
    add(at) {
      held = { day: londonDayOf(at), count: today(at) + 1 };
      if (file === undefined) return;
      const text = `${JSON.stringify(held)}\n`;
      saving = saving.then(() => save(file, text)).catch(() => note?.("how many photos of old parts went to Claude today couldn't be saved, so a restart would start the count again"));
    },
    count: () => held.count,
    saved: () => saving,
  };
}
