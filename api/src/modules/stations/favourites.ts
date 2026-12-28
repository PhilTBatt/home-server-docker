import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { text } from "../trains/board.js";
import type { StationBoards } from "./board.js";
import { crsPattern } from "./settings.js";

export type StationFavourite = { crs: string; name: string };
export type StationFavouritesView = { chosen: boolean; most: number; list: StationFavourite[]; damaged?: true };
export type FavouritesNote = (facts: Record<string, string | number>, line: string) => void;
export type StationFavourites = {
  list(): Promise<StationFavourite[]>;
  set(list: readonly StationFavourite[]): Promise<void>;
  forget(): Promise<void>;
};
export type OwnStations = { from: string; change: string | null; to: string };

export const favouritesFile = "/data/station-favourites.json";
export const mostFavourites = 4;
export const favouriteNameMost = 40;
export const favouritesMostBytes = 4 * 1024;

export class FavouritesFileBad extends Error {
  constructor() {
    super("the favourite stations' file is bad");
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readOne(value: unknown): StationFavourite | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "crs,name") return null;
  if (typeof value.crs !== "string" || !crsPattern.test(value.crs) || typeof value.name !== "string" || text(value.name, favouriteNameMost) !== value.name) return null;
  return { crs: value.crs, name: value.name };
}

export function readFavouritesFile(words: string): StationFavourite[] | null {
  if (Buffer.byteLength(words) > favouritesMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(words);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "favourites" || !Array.isArray(value.favourites) || value.favourites.length > mostFavourites) return null;
  const list = value.favourites.map(readOne);
  if (list.some((one) => one === null)) return null;
  const read = list as StationFavourite[];
  return new Set(read.map((one) => one.crs)).size === read.length ? read : null;
}

export function readFavouritesAsk(body: unknown): string[] | "too many" | null {
  if (!isObject(body) || Object.keys(body).join(",") !== "stations" || !Array.isArray(body.stations)) return null;
  const codes = body.stations;
  if (!codes.every((one): one is string => typeof one === "string" && crsPattern.test(one)) || new Set(codes).size !== codes.length) return null;
  return codes.length > mostFavourites ? "too many" : codes;
}

export function ownStations(own: OwnStations | undefined): string[] {
  if (own === undefined) return [];
  return [...new Set([own.from, own.change, own.to])].filter((one): one is string => one !== null && crsPattern.test(one));
}

export function createStationFavourites(options: { file?: string; note?: FavouritesNote; save?: (file: string, text: string) => Promise<void> } = {}): StationFavourites {
  const file = options.file ?? favouritesFile;
  const save =
    options.save ??
    (async (path: string, words: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, words);
    });
  let kept: StationFavourite[] | null = null;
  let told = false;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const loaded = async (): Promise<StationFavourite[]> => {
    if (kept !== null) return kept;
    let words: string | null = null;
    try {
      words = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return (kept = []);
    }
    const read = words === null ? null : readFavouritesFile(words);
    if (read === null) {
      if (!told) options.note?.({ event: "bad file" }, "the favourite stations' file couldn't be read, so your own trains' stations show and none can be picked until it's fixed or removed");
      told = true;
      throw new FavouritesFileBad();
    }
    told = false;
    return (kept = read);
  };
  return {
    list: () => inTurn(async () => (await loaded()).map((one) => ({ ...one }))),
    set: (list) =>
      inTurn(async () => {
        await loaded();
        const next = list.map((one) => ({ crs: one.crs, name: one.name }));
        await save(file, `${JSON.stringify({ favourites: next })}\n`);
        kept = next;
        options.note?.({ event: "set", favourites: next.length }, "favourite stations saved");
      }),
    forget: () =>
      inTurn(async () => {
        await rm(file, { force: true });
        kept = [];
        told = false;
        options.note?.({ event: "forgotten" }, "favourite stations forgotten");
      }),
  };
}

export async function favouritesNow(boards: StationBoards, favourites: StationFavourites | undefined, own: OwnStations | undefined): Promise<StationFavouritesView> {
  let damaged = false;
  const chosen = favourites === undefined ? [] : await favourites.list().catch(() => {
    damaged = true;
    return [];
  });
  const list = chosen.length > 0 ? chosen : ownStations(own).map((crs) => ({ crs, name: boards.nameOf(crs) ?? crs }));
  return { chosen: chosen.length > 0, most: mostFavourites, list, ...(damaged ? { damaged: true as const } : {}) };
}
