import { chmod, mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "../modes/setup.js";
import { download, fileChunks, mostKept, mostName, naptanCredit, readStations, StationsError, type StationPlace, type StationsFile } from "./naptan.js";
import { sameBox, type Box, type RailStationsSettings } from "./settings.js";

export type { StationPlace } from "./naptan.js";

export const stationsFolder = "rail-stations";
export const stationsFile = "stations.json";
export const partFile = "download.xml.part";
export const everyMs = 7 * 86_400_000;
export const retryMs = 6 * 3_600_000;
export const staleMs = 15 * 86_400_000;
export const firstTryMs = 60_000;
export const checkMs = 3_600_000;
export const mostFileBytes = 1024 * 1024;

export const stationsNotYet = "The station places haven't been downloaded yet: the hub fetches NaPTAN's rail stations a minute after it starts and every week after that";

export type StationPlaces = {
  source: "naptan" | "stand-in";
  box: Box;
  built: string | null;
  credit: string;
  positionOf(code: string): StationPlace | null;
  all(): StationPlace[];
};

export type StationsView = { source: "naptan"; built: string | null; stale: boolean; tried: string | null; failed: string | null; kept: number; stations: { code: string; name: string }[]; credit: string };
export type StationsLog = { info?: (facts: Record<string, number | string>, line: string) => void; warn?: (facts: Record<string, number | string>, line: string) => void };
export type RailStations = { refresh(now?: Date): Promise<boolean>; places(): Promise<StationPlaces | null>; view(now?: Date): Promise<StationsView> };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

function isPlace(value: unknown): value is StationPlace {
  return isObject(value) && Object.keys(value).length === 4 && typeof value.code === "string" && /^[A-Z]{3}$/.test(value.code) && typeof value.name === "string" && value.name.length > 0 && [...value.name].length <= mostName && typeof value.lon === "number" && Number.isFinite(value.lon) && Math.abs(value.lon) <= 180 && typeof value.lat === "number" && Number.isFinite(value.lat) && Math.abs(value.lat) <= 90;
}

function isBox(value: unknown): value is Box {
  return isObject(value) && ["west", "south", "east", "north"].every((key) => typeof value[key] === "number" && Number.isFinite(value[key]));
}

export function isStationsFile(value: unknown, most = mostKept): value is StationsFile {
  if (!isObject(value) || value.version !== 1 || value.source !== "naptan" || typeof value.built !== "string" || !Number.isFinite(Date.parse(value.built)) || !isBox(value.box)) return false;
  if (![value.read, value.rail, value.inactive, value.outside, value.kept].every(isCount)) return false;
  if (!Array.isArray(value.stations) || value.stations.length > most || value.stations.length !== value.kept || !value.stations.every(isPlace)) return false;
  return new Set(value.stations.map((one) => one.code)).size === value.stations.length;
}

export function placesOf(file: StationsFile): StationPlaces {
  const byCode = new Map(file.stations.map((one) => [one.code, one]));
  return { source: "naptan", box: file.box, built: file.built, credit: naptanCredit, positionOf: (code) => byCode.get(code) ?? null, all: () => [...file.stations] };
}

function reasonOf(error: unknown): string {
  return error instanceof StationsError ? error.message : "the station file couldn't be read";
}

export function createRailStations(options: { settings: RailStationsSettings; dir?: string; folder?: string; most?: number; setting?: string; fetcher?: typeof fetch; log?: StationsLog; clock?: () => number }): RailStations {
  const folder = join(options.dir ?? dataDir, options.folder ?? stationsFolder);
  const file = join(folder, stationsFile);
  const part = join(folder, partFile);
  const clock = options.clock ?? Date.now;
  let loaded: { at: number; file: StationsFile; places: StationPlaces } | null = null;
  let tried: { at: number; failed: string | null } | null = null;
  let running: Promise<boolean> | null = null;
  const load = async (): Promise<{ file: StationsFile; places: StationPlaces } | null> => {
    let changed: number;
    try {
      const facts = await stat(file);
      if (facts.size > mostFileBytes) return null;
      changed = facts.mtimeMs;
    } catch {
      return null;
    }
    if (loaded !== null && loaded.at === changed) return loaded;
    let value: unknown;
    try {
      value = JSON.parse(await readFile(file, "utf8"));
    } catch {
      return null;
    }
    if (!isStationsFile(value, options.most) || !sameBox(value.box, options.settings.box)) return null;
    loaded = { at: changed, file: value, places: placesOf(value) };
    return loaded;
  };
  const due = async (now: number): Promise<boolean> => {
    if (tried !== null && tried.failed !== null && now - tried.at < retryMs) return false;
    const held = await load();
    return held === null || now - Date.parse(held.file.built) >= everyMs;
  };
  const fetchNow = async (now: Date): Promise<boolean> => {
    const started = clock();
    await mkdir(folder, { recursive: true, mode: 0o700 });
    try {
      const bytes = await download(part, options.fetcher);
      const read = await readStations(fileChunks(part), options.settings.box, now, options.most, options.setting);
      const temporary = `${file}.${process.pid}.tmp`;
      const handle = await open(temporary, "w", 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(read)}\n`);
      } finally {
        await handle.close();
      }
      await chmod(temporary, 0o600);
      await rename(temporary, file);
      tried = { at: now.getTime(), failed: null };
      options.log?.info?.({ step: "downloaded", bytes, read: read.read, rail: read.rail, inactive: read.inactive, outside: read.outside, kept: read.kept, ms: Math.round(clock() - started) }, "rail station places downloaded");
      return true;
    } catch (error) {
      tried = { at: now.getTime(), failed: reasonOf(error) };
      options.log?.warn?.({ step: "failed", ms: Math.round(clock() - started) }, "rail station places download failed");
      return false;
    } finally {
      await rm(part, { force: true });
    }
  };
  const notYet = () => (tried === null || tried.failed === null ? stationsNotYet : `${stationsNotYet}. The last try failed: ${tried.failed}`);
  return {
    async refresh(now = new Date()) {
      if (running !== null) return running;
      running = due(now.getTime())
        .then((go) => (go ? fetchNow(now) : false))
        .finally(() => {
          running = null;
        });
      return running;
    },
    async places() {
      return (await load())?.places ?? null;
    },
    async view(now = new Date()) {
      const held = await load();
      if (held === null) throw new StationsError(notYet());
      return {
        source: "naptan",
        built: held.file.built,
        stale: now.getTime() - Date.parse(held.file.built) > staleMs,
        tried: tried === null ? null : new Date(tried.at).toISOString(),
        failed: tried?.failed ?? null,
        kept: held.file.kept,
        stations: held.file.stations.map((one) => ({ code: one.code, name: one.name })),
        credit: naptanCredit,
      };
    },
  };
}
