import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { footballCaps } from "./types.js";
import type { Watched } from "./spoilers.js";

export type WatchedStore = { load(): Promise<Watched>; add(ids: readonly number[], at: Date): Promise<Watched> };
export type WatchedNote = (facts: Record<string, string | number>, line: string) => void;

export const watchedFile = "/data/football/watched.json";
export const watchedMostBytes = 16 * 1024;

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

export class WatchedFileBad extends Error {
  constructor() {
    super("the football file is bad");
  }
}

export function readWatchedFile(text: string): Watched | null {
  if (text.length > watchedMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "at,ids") return null;
  const { at, ids } = value as { at: unknown; ids: unknown };
  if (typeof at !== "string" || !atPattern.test(at) || !Number.isFinite(Date.parse(at))) return null;
  if (!Array.isArray(ids) || ids.length > footballCaps.watched || !ids.every((id) => typeof id === "number" && Number.isSafeInteger(id) && id >= 1)) return null;
  return { ids: new Set(ids as number[]), at };
}

export function createWatchedStore(options: { file?: string; save?: (file: string, text: string) => Promise<void>; note?: WatchedNote } = {}): WatchedStore {
  const file = options.file ?? watchedFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let known: Watched | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (): Promise<Watched> => {
    if (known !== null) return known;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? null : readWatchedFile(text);
    if (unreadable || (text !== null && read === null)) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the football file couldn't be read, so every result stays hidden until it's fixed or removed");
      bad = true;
      return { ids: new Set(), at: null };
    }
    bad = false;
    known = read ?? { ids: new Set(), at: null };
    return known;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    load: () => inTurn(loaded),
    add(ids, at) {
      return inTurn(async () => {
        const before = await loaded();
        if (bad) throw new WatchedFileBad();
        const all = [...new Set([...before.ids, ...ids])].slice(-footballCaps.watched);
        const after: Watched = { ids: new Set(all), at: at.toISOString() };
        await save(file, `${JSON.stringify({ at: after.at, ids: all })}\n`);
        known = after;
        return after;
      });
    },
  };
}
