import { chmod, mkdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { londonNow } from "../trains/alerts.js";
import { londonMidnight } from "../playtime/log.js";

export const tallyKinds = ["jarvis", "pages", "songs"] as const;
export type TallyKind = (typeof tallyKinds)[number];
export type DayCounts = Record<TallyKind, number[]> & { lastSong: number | null };
export type DayTally = {
  load(): Promise<void>;
  add(kind: "jarvis" | "pages", at: number): Promise<void>;
  songs(played: readonly number[]): Promise<number>;
  lastSong(): number | null;
  day(day: string): DayCounts;
  kept(): Promise<{ days: number; oldest: string | null }>;
  forget(): Promise<void>;
};

export const dayMapFolder = "/data/daymap";
export const tallyFile = "tally.json";
export const hoursKept = 25;
export const tallyDays = 31;
export const mostPerHour = 10_000;

function emptyDay(): DayCounts {
  return { jarvis: new Array<number>(hoursKept).fill(0), pages: new Array<number>(hoursKept).fill(0), songs: new Array<number>(hoursKept).fill(0), lastSong: null };
}

export function hourOf(at: number): { day: string; hour: number } {
  const day = londonNow(new Date(at)).day;
  return { day, hour: Math.min(hoursKept - 1, Math.max(0, Math.floor((at - londonMidnight(day)) / 3_600_000))) };
}

function countsOf(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length !== hoursKept) return null;
  return value.every((one) => Number.isSafeInteger(one) && one >= 0 && one <= mostPerHour) ? (value as number[]) : null;
}

function isDamaged(text: string | "missing"): boolean {
  if (text === "missing") return false;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value !== "object" || value === null || Array.isArray(value);
  } catch {
    return true;
  }
}

export function readTally(text: string | "missing"): Map<string, DayCounts> {
  const days = new Map<string, DayCounts>();
  if (text === "missing") return days;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return days;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return days;
  for (const [day, one] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || typeof one !== "object" || one === null) continue;
    const fields = one as Record<string, unknown>;
    const jarvis = countsOf(fields.jarvis);
    const pages = countsOf(fields.pages);
    const songs = countsOf(fields.songs);
    const lastSong = Number.isSafeInteger(fields.lastSong) ? (fields.lastSong as number) : null;
    if (jarvis === null || pages === null || songs === null) continue;
    days.set(day, { jarvis, pages, songs, lastSong });
  }
  return days;
}

export function createDayTally(options: { folder?: string | null; now?: () => number; log?: (facts: Record<string, string | number>) => void } = {}): DayTally {
  const folder = options.folder === undefined ? dayMapFolder : options.folder;
  const now = options.now ?? Date.now;
  let days = new Map<string, DayCounts>();
  let loaded: Promise<void> | null = null;
  let readable = true;
  let queue: Promise<unknown> = Promise.resolve();
  let last: number | null = null;

  const ensure = () => {
    loaded ??= (async () => {
      if (folder === null) return;
      let text: string | "missing" = "missing";
      try {
        text = await readFile(join(folder, tallyFile), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          if (readable) options.log?.({ event: "unreadable" });
          readable = false;
          loaded = null;
          return;
        }
      }
      if (isDamaged(text)) {
        const moved = await rename(join(folder, tallyFile), join(folder, `${tallyFile}.bad`)).then(() => true, () => false);
        options.log?.({ event: "unreadable" });
        if (!moved) {
          readable = false;
          loaded = null;
          return;
        }
      }
      readable = true;
      days = readTally(text);
      last = [...days.values()].reduce<number | null>((most, one) => (one.lastSong !== null && (most === null || one.lastSong > most) ? one.lastSong : most), null);
    })();
    return loaded;
  };

  const save = async () => {
    for (const day of [...days.keys()].sort().slice(0, Math.max(0, days.size - tallyDays))) days.delete(day);
    if (folder === null) return;
    if (!readable) throw new Error("the day tally's file can't be read, so nothing is written over it");
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await chmod(folder, 0o700);
    await saveAtomically(join(folder, tallyFile), JSON.stringify(Object.fromEntries([...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1)))));
  };

  const queued = (work: () => Promise<void>) => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    next.catch(() => options.log?.({ event: "not saved" }));
    return next;
  };

  const serial = (work: () => Promise<void>) => queued(work).catch(() => undefined);

  const dayOf = (day: string) => {
    const found = days.get(day);
    if (found !== undefined) return found;
    const made = emptyDay();
    days.set(day, made);
    return made;
  };

  return {
    load: ensure,
    add(kind, at) {
      return serial(async () => {
        await ensure();
        if (at > now() + 60_000) return;
        const { day, hour } = hourOf(at);
        const counts = dayOf(day);
        counts[kind][hour] = Math.min(mostPerHour, counts[kind][hour] + 1);
        await save();
      });
    },
    async songs(played) {
      let added = 0;
      await serial(async () => {
        await ensure();
        const fresh = [...new Set(played)].filter((at) => Number.isSafeInteger(at) && at <= now() + 60_000 && (last === null || at > last)).sort((a, b) => a - b);
        for (const at of fresh) {
          const { day, hour } = hourOf(at);
          const counts = dayOf(day);
          counts.songs[hour] = Math.min(mostPerHour, counts.songs[hour] + 1);
          counts.lastSong = at;
          last = at;
          added++;
        }
        if (added > 0) await save();
      });
      return added;
    },
    lastSong: () => last,
    async kept() {
      await ensure();
      const held = [...days.keys()].sort();
      return { days: held.length, oldest: held.length === 0 ? null : `${held[0]}T00:00:00.000Z` };
    },
    forget() {
      return queued(async () => {
        await ensure();
        const before = days;
        days = new Map();
        readable = true;
        await save().catch((error: unknown) => {
          days = before;
          throw error;
        });
        if (folder !== null) await rm(join(folder, `${tallyFile}.bad`), { force: true });
      });
    },
    day(day) {
      const found = days.get(day);
      return found === undefined ? emptyDay() : { jarvis: [...found.jarvis], pages: [...found.pages], songs: [...found.songs], lastSong: found.lastSong };
    },
  };
}
