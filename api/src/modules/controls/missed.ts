import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { londonDayOf } from "../rtt/clock.js";

export const missedWhys = ["nothing that way", "nothing to choose", "still opening", "hub said no", "not drawn", "not read", "too late"] as const;
export type MissedWhy = (typeof missedWhys)[number];
export const missedFile = join(dataDir, "wall-missed.json");
export const missedDays = 14;
export const mostMissed = 99_999;
export const missedMostBytes = 512 * 1024;
export const missedSaveMs = 5_000;

export type MissedDay = Record<string, Partial<Record<MissedWhy, number>>>;
export type MissedView = { days: { day: string; pages: { page: string; why: MissedWhy; count: number }[] }[] };
export type Missed = { load(at?: Date): Promise<void>; add(page: string, why: MissedWhy, at: Date): void; view(at: Date): MissedView; forget(): Promise<void>; settled(): Promise<void> };

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const pagePattern = /^[a-z]{1,20}$/;

function kept(days: Readonly<Record<string, MissedDay>>, at: Date): [string, MissedDay][] {
  const oldest = new Date(Date.parse(`${londonDayOf(at.getTime())}T12:00:00Z`) - (missedDays - 1) * 86_400_000).toISOString().slice(0, 10);
  return Object.entries(days).filter(([day]) => day >= oldest).sort(([a], [b]) => a.localeCompare(b)).slice(-missedDays);
}

export function isMissedWhy(value: unknown): value is MissedWhy {
  return (missedWhys as readonly unknown[]).includes(value);
}

export function readMissed(text: string): Record<string, MissedDay> | null {
  if (Buffer.byteLength(text) > missedMostBytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const fine = Object.entries(parsed).every(
    ([day, pages]) =>
      dayPattern.test(day) &&
      typeof pages === "object" &&
      pages !== null &&
      !Array.isArray(pages) &&
      Object.entries(pages as object).every(([page, whys]) => pagePattern.test(page) && typeof whys === "object" && whys !== null && !Array.isArray(whys) && Object.entries(whys as object).every(([why, count]) => isMissedWhy(why) && Number.isInteger(count) && (count as number) > 0 && (count as number) <= mostMissed)),
  );
  return fine ? (parsed as Record<string, MissedDay>) : null;
}

export function createMissed(options: { file?: string; save?: Save; read?: (file: string) => Promise<string>; later?: (work: () => void, ms: number) => void; note?: (line: string) => void } = {}): Missed {
  const file = options.file ?? missedFile;
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  const later = options.later ?? ((work: () => void, ms: number) => void setTimeout(work, ms).unref());
  let days: Record<string, MissedDay> = {};
  let waiting = false;
  let saving: Promise<void> = Promise.resolve();
  const write = async (held: Record<string, MissedDay>) => {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await save(file, `${JSON.stringify(held)}\n`);
  };
  const keep = () => {
    waiting = false;
    saving = saving.then(() => write(days)).catch(() => options.note?.("the count of presses that did nothing couldn't be saved"));
  };
  return {
    async load(at = new Date()) {
      try {
        const found = readMissed(await read(file));
        if (found === null) options.note?.("the count of presses that did nothing couldn't be read, so it starts again");
        else {
          days = Object.fromEntries(kept(found, at));
          if (Object.keys(days).length < Object.keys(found).length) keep();
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") options.note?.("the count of presses that did nothing couldn't be read, so it starts again");
      }
    },
    add(page, why, at) {
      const day = londonDayOf(at.getTime());
      const today = days[day] ?? {};
      const whys = today[page] ?? {};
      days = Object.fromEntries(kept({ ...days, [day]: { ...today, [page]: { ...whys, [why]: Math.min(mostMissed, (whys[why] ?? 0) + 1) } } }, at));
      if (waiting) return;
      waiting = true;
      later(keep, missedSaveMs);
    },
    view: (at) => ({ days: kept(days, at).reverse().map(([day, pages]) => ({ day, pages: Object.entries(pages).flatMap(([page, whys]) => Object.entries(whys).map(([why, count]) => ({ page, why: why as MissedWhy, count: count as number }))).sort((a, b) => b.count - a.count) })) }),
    forget() {
      const gone = saving.then(async () => {
        await write({});
        days = {};
      });
      saving = gone.catch(() => undefined);
      return gone;
    },
    settled: () => saving,
  };
}
