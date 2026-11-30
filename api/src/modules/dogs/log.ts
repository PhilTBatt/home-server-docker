import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { londonNow } from "../trains/alerts.js";

export const dogThings = ["fed", "walked"] as const;
export type DogThing = (typeof dogThings)[number];
export const dogBys = ["phone", "voice"] as const;
export type DogBy = (typeof dogBys)[number];
export type DogEntry = { what: DogThing; at: string; by: DogBy };
export type DogLast = { last: string | null; by: DogBy | null; today: number };
export type DogView = { day: string; fed: DogLast; walked: DogLast; recent: DogEntry[] };
export type DogLogged = { logged: boolean; entry: DogEntry };
export type DogLogNote = (facts: Record<string, string | number>, line: string) => void;
export type DogKept = { entries: number; oldest: string | null };
export type DogLog = { log(what: DogThing, by: DogBy, at: Date): Promise<DogLogged>; view(at: Date): Promise<DogView>; kept?(at: Date): Promise<DogKept>; forget?(): Promise<void> };

export const dogLogFile = "/data/dogs.json";
export const keptDays = 8;
export const keptMost = 100;
export const shownMost = 20;
export const sameWithinMs = 60_000;
export const dogFileMostBytes = 64 * 1024;

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readDogEntry(value: unknown): DogEntry | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "at,by,what") return null;
  const what = dogThings.find((one) => one === value.what);
  const by = dogBys.find((one) => one === value.by);
  if (what === undefined || by === undefined || typeof value.at !== "string" || !atPattern.test(value.at) || !Number.isFinite(Date.parse(value.at))) return null;
  return { what, at: value.at, by };
}

export function readDogFile(text: string): DogEntry[] | null {
  if (text.length > dogFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "entries" || !Array.isArray(value.entries) || value.entries.length > keptMost) return null;
  const entries: DogEntry[] = [];
  for (const one of value.entries) {
    const entry = readDogEntry(one);
    if (entry === null) return null;
    entries.push(entry);
  }
  return entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function keptEntries(entries: readonly DogEntry[], at: Date): DogEntry[] {
  const since = at.getTime() - keptDays * 86_400_000;
  return entries.filter((entry) => Date.parse(entry.at) >= since).slice(-keptMost);
}

export function dogView(entries: readonly DogEntry[], at: Date): DogView {
  const day = londonNow(at).day;
  const kept = keptEntries(entries, at).filter((entry) => Date.parse(entry.at) <= at.getTime());
  const lastOf = (what: DogThing): DogLast => {
    const done = kept.filter((entry) => entry.what === what);
    const last = done.at(-1) ?? null;
    return { last: last?.at ?? null, by: last?.by ?? null, today: done.filter((entry) => londonNow(new Date(entry.at)).day === day).length };
  };
  return { day, fed: lastOf("fed"), walked: lastOf("walked"), recent: kept.slice(-shownMost).reverse() };
}

export class DogFileBad extends Error {
  constructor() {
    super("the dog log's file is bad");
  }
}

export function createDogLog(options: { file?: string; note?: DogLogNote; save?: (file: string, text: string) => Promise<void> } = {}): DogLog {
  const file = options.file ?? dogLogFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let entries: DogEntry[] | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const loaded = async (at: Date): Promise<DogEntry[]> => {
    if (entries !== null) return entries;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
    const read = text === null ? null : readDogFile(text);
    if (unreadable || (text !== null && read === null)) {
      if (!bad) options.note?.(unreadable ? { event: "unreadable" } : { event: "bad file" }, unreadable ? "the dog log couldn't be read, so it shows empty and logs nothing until it's fixed" : "the dog log's file wasn't the right shape, so it shows empty and logs nothing until it's fixed");
      bad = true;
      return [];
    }
    bad = false;
    const all = read ?? [];
    const kept = keptEntries(all, at);
    if (kept.length < all.length) {
      try {
        await save(file, `${JSON.stringify({ entries: kept })}\n`);
      } catch {
        options.note?.({ event: "trim not saved" }, "the dog log's old entries couldn't be trimmed from its file");
      }
    }
    entries = kept;
    return entries;
  };
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    log(what, by, at) {
      return inTurn(async () => {
        const before = await loaded(at);
        if (bad) throw new DogFileBad();
        const last = [...before].reverse().find((entry) => entry.what === what);
        if (last !== undefined && Math.abs(at.getTime() - Date.parse(last.at)) < sameWithinMs) return { logged: false, entry: last };
        const entry: DogEntry = { what, at: at.toISOString(), by };
        const after = keptEntries([...before, entry], at);
        await save(file, `${JSON.stringify({ entries: after })}\n`);
        entries = after;
        return { logged: true, entry };
      });
    },
    view(at) {
      return inTurn(async () => dogView(await loaded(at), at));
    },
    kept(at) {
      return inTurn(async () => {
        const all = keptEntries(await loaded(at), at);
        return { entries: all.length, oldest: all[0]?.at ?? null };
      });
    },
    forget() {
      return inTurn(async () => {
        await rm(file, { force: true });
        entries = [];
        bad = false;
      });
    },
  };
}
