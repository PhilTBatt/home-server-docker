import { readFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import type { Place, Wanted } from "./shared.js";

export const raceFile = join(dataDir, "drive-race.json");
export const raceMostBytes = 512 * 1024;
export const stepsMost = 2000;
const farthestMm = 300_000;

export type Step = [t: number, x: number, y: number, turn: number];
export type RaceKept = { anchor: Place; boot: string; finish: Place | null; rings: { x: number; y: number }[]; best: { ms: number; top: number; path: Step[] } };
export type RacesKept = Record<Wanted, RaceKept | null>;
export type RaceStore = { load(): Promise<void>; read(which: Wanted): RaceKept | null; keep(which: Wanted, race: RaceKept): void; forget(): Promise<void>; settled(): Promise<void> };

const only = (value: unknown, names: string): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).sort().join(",") === names;
const number = (value: unknown, most = farthestMm): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= most;
const isPlace = (value: unknown): value is Place => only(value, "turn,x,y") && number(value.x) && number(value.y) && number(value.turn, 360);
const isSpot = (value: unknown): boolean => only(value, "x,y") && number(value.x) && number(value.y);
const isStep = (value: unknown): value is Step => Array.isArray(value) && value.length === 4 && value.every((one) => number(one));

function isRace(value: unknown): value is RaceKept {
  if (!only(value, "anchor,best,boot,finish,rings") || !isPlace(value.anchor) || typeof value.boot !== "string") return false;
  if (value.finish !== null && !isPlace(value.finish)) return false;
  if (!Array.isArray(value.rings) || value.rings.length > 100 || !value.rings.every(isSpot)) return false;
  const { best } = value;
  if (!only(best, "ms,path,top") || !number(best.ms) || best.ms <= 0 || !number(best.top, 100)) return false;
  const { path } = best;
  return Array.isArray(path) && path.length >= 2 && path.length <= stepsMost && path.every(isStep) && path.every((step, i) => i === 0 || step[0] >= (path[i - 1] as Step)[0]);
}

export function readRaces(text: string): RacesKept | null {
  if (Buffer.byteLength(text) > raceMostBytes) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (!only(value, "pretend,real,v") || value.v !== 1) return null;
    const [pretend, real] = [value.pretend, value.real];
    return (pretend === null || isRace(pretend)) && (real === null || isRace(real)) ? { pretend, real } : null;
  } catch {
    return null;
  }
}

export function createRaceStore(options: { file?: string; save?: Save; note?: (line: string) => void } = {}): RaceStore {
  const file = options.file ?? raceFile;
  const save = options.save ?? saveAtomically;
  let races: RacesKept = { pretend: null, real: null };
  let stuck = false;
  let queue: Promise<unknown> = Promise.resolve();
  return {
    async load() {
      let text: string | null = null;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      }
      const read = text === null ? null : readRaces(text);
      if (read !== null) return void (races = read);
      stuck = await rename(file, `${file}.bad`).then(
        () => false,
        () => true,
      );
      options.note?.(stuck ? "the best laps couldn't be read or moved aside, so new ones aren't kept" : "the best laps couldn't be read, so they were moved to drive-race.json.bad");
    },
    read: (which) => races[which],
    keep(which, race) {
      races = { ...races, [which]: race };
      const text = `${JSON.stringify({ v: 1, ...races })}\n`;
      queue = queue.then(async () => {
        if (stuck) throw new Error("the old file is still there and can't be read");
        await save(file, text);
      }).catch(() => options.note?.("a best lap couldn't be saved, so it's gone after a restart"));
    },
    async forget() {
      races = { pretend: null, real: null };
      const gone = queue.then(async () => {
        for (const one of [file, `${file}.bad`]) {
          await unlink(one).catch((error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
          });
        }
        stuck = false;
      });
      queue = gone.catch(() => undefined);
      await gone;
    },
    async settled() {
      await queue;
    },
  };
}
