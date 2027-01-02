import { randomBytes } from "node:crypto";
import { mkdir, open, readdir, readFile, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { readFilm, type Film } from "./film.js";
import { isFileName, mostCrafts, mostFlights, newestFirst, pathFileMostBytes, readFlightsFile, readPath, rowOf, shapeOf, type Craft, type CraftDraft, type Flight, type FlightChange, type FlightDraft, type FlightRow, type FlightsState, type Kept, type Point } from "./flights.js";

export const flightsFolder = join(dataDir, "flights");
export const freeLeastBytes = 3 * 1024 ** 3;
export type FlightsNote = (facts: Record<string, string | number>, line: string) => void;
export type FlightsList = { crafts: Craft[]; flights: FlightRow[]; damaged?: true };

export class FlightsFileBad extends Error {
  constructor() {
    super("the saved flights' file is bad");
  }
}

export class FlightsRefused extends Error {
  constructor(readonly why: "no flight" | "no craft" | "no such craft" | "no film" | "not a film" | "full" | "crafts full" | "path lost" | "no room") {
    super(why);
  }
}

export type FlightStore = {
  list(): Promise<FlightsList>;
  get(id: string): Promise<Flight>;
  add(draft: FlightDraft, at: Date, own?: string): Promise<Flight>;
  change(id: string, change: FlightChange): Promise<Flight>;
  remove(id: string): Promise<void>;
  putFilm(id: string, bytes: Buffer): Promise<Film>;
  film(id: string): Promise<Buffer>;
  addCraft(draft: CraftDraft, own?: string): Promise<Craft>;
  putCraft(id: string, draft: CraftDraft): Promise<Craft>;
  removeCraft(id: string): Promise<void>;
  held(): Promise<{ items: number; oldest: string | null }>;
  forget(): Promise<void>;
};

async function namesIn(folder: string): Promise<string[]> {
  return readdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
}

async function freeOn(folder: string): Promise<number> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const { bavail, bsize } = await statfs(folder);
  return bavail * bsize;
}

async function writeNew(folder: string, name: string, words: string | Buffer): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, name);
  const handle = await open(file, "wx", 0o600);
  try {
    try {
      await handle.writeFile(words);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    await rm(file, { force: true }).catch(() => undefined);
    throw error;
  }
}

export function createFlightStore(options: { folder?: string; note?: FlightsNote; save?: Save; newId?: (bytes: number) => string; free?: (folder: string) => Promise<number> } = {}): FlightStore {
  const folder = options.folder ?? flightsFolder;
  const file = join(folder, "flights.json");
  const paths = join(folder, "paths");
  const films = join(folder, "films");
  const save = options.save ?? saveAtomically;
  const newId = options.newId ?? ((bytes: number) => randomBytes(bytes).toString("hex"));
  const pathAt = (name: string): string => join(paths, `${name}.json`);
  const filmAt = (name: string): string => join(films, `${name}.film`);
  let state: FlightsState | null = null;
  let bad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const isOurs = (name: string, ending: string): boolean => name.endsWith(ending) && isFileName(name.slice(0, -ending.length));
  const anyLeft = async (): Promise<boolean> => (await namesIn(paths)).some((name) => isOurs(name, ".json")) || (await namesIn(films)).some((name) => isOurs(name, ".film"));
  const sweep = async (where: string, ending: string, named: ReadonlySet<string>): Promise<number> => {
    let gone = 0;
    const listed = (await stat(file)).mtimeMs;
    for (const name of await namesIn(where).catch(() => [])) {
      if (!isOurs(name, ending) || named.has(name.slice(0, -ending.length))) continue;
      const made = await stat(join(where, name)).then((one) => one.mtimeMs, () => Infinity);
      if (made >= listed) continue;
      if (await rm(join(where, name)).then(() => true, () => false)) gone += 1;
    }
    return gone;
  };
  const tidied = async (read: FlightsState): Promise<FlightsState> => {
    const there = await namesIn(films).catch(() => null);
    const flights = there === null ? read.flights : read.flights.map((one) => (one.film === null || there.includes(`${one.film.file}.film`) ? one : { ...one, film: null }));
    const strays = (await sweep(films, ".film", new Set(flights.flatMap((one) => (one.film === null ? [] : [one.film.file]))))) + (await sweep(paths, ".json", new Set(flights.map((one) => one.pathFile))));
    if (strays > 0) options.note?.({ event: "strays removed", count: strays }, "files no saved flight names were left from a save that was cut off, so they've been removed");
    return { ...read, flights };
  };
  const loaded = async (): Promise<FlightsState> => {
    if (state !== null) return state;
    let text: string | null = null;
    let unreadable = false;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      unreadable = (error as NodeJS.ErrnoException).code !== "ENOENT" || (await anyLeft().catch(() => true));
    }
    const read = text === null ? { crafts: [], flights: [] } : readFlightsFile(text);
    if (unreadable || read === null) {
      if (!bad) options.note?.({ event: unreadable ? "unreadable" : "bad file" }, "the saved flights' file couldn't be read, so it shows none and changes nothing until it's put back");
      bad = true;
      return { crafts: [], flights: [] };
    }
    bad = false;
    if (text === null) return read;
    state = await tidied(read);
    return state;
  };
  const sound = async (): Promise<FlightsState> => {
    const now = await loaded();
    if (bad) throw new FlightsFileBad();
    return now;
  };
  const keep = async (next: FlightsState): Promise<void> => {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await save(file, `${JSON.stringify({ v: 1, crafts: next.crafts, flights: next.flights })}\n`);
    state = next;
  };
  const withFile = async <T>(where: string, name: string, words: string | Buffer, work: () => Promise<T>): Promise<T> => {
    await writeNew(where, name, words);
    try {
      return await work();
    } catch (error) {
      await rm(join(where, name), { force: true }).catch(() => undefined);
      throw error;
    }
  };
  const swapped = (before: FlightsState, flight: Kept): FlightsState => ({ ...before, flights: before.flights.map((one) => (one.id === flight.id ? flight : one)) });
  const found = (now: FlightsState, id: string): Kept => {
    const flight = now.flights.find((one) => one.id === id);
    if (flight === undefined) throw new FlightsRefused("no flight");
    return flight;
  };
  const pathOf = async (flight: Kept): Promise<Point[]> => {
    const text = await readFile(pathAt(flight.pathFile), "utf8").catch(() => null);
    let path: Point[] | null = null;
    try {
      path = text === null || Buffer.byteLength(text) > pathFileMostBytes ? null : readPath(JSON.parse(text), flight.view);
    } catch {
      path = null;
    }
    if (path === null) throw new FlightsRefused("path lost");
    return path;
  };
  const fresh = (taken: readonly { id: string }[]): string => {
    let id = newId(6);
    while (taken.some((one) => one.id === id)) id = newId(6);
    return id;
  };
  return {
    list: () =>
      inTurn(async () => {
        const now = await loaded();
        return { crafts: [...now.crafts], flights: newestFirst(now.flights), ...(bad ? { damaged: true as const } : {}) };
      }),
    get: (id) =>
      inTurn(async () => {
        const flight = found(await sound(), id);
        return { ...rowOf(flight), path: await pathOf(flight) };
      }),
    add: (draft, at, own) =>
      inTurn(async () => {
        const before = await sound();
        const mine = own === undefined ? undefined : before.flights.find((one) => one.id === own);
        if (mine === undefined && before.flights.length >= mostFlights) throw new FlightsRefused("full");
        const { path, ...details } = draft;
        const pathFile = newId(8);
        const flight: Kept = { id: own ?? fresh(before.flights), savedAt: mine?.savedAt ?? at.toISOString(), ...details, pathFile, film: mine?.film ?? null };
        if (mine !== undefined && isDeepStrictEqual({ ...flight, pathFile: mine.pathFile }, mine) && isDeepStrictEqual(await pathOf(mine).catch(() => null), path)) return { ...rowOf(mine), path };
        await withFile(paths, `${pathFile}.json`, JSON.stringify(path), () => keep(mine === undefined ? { ...before, flights: [...before.flights, flight] } : swapped(before, flight)));
        if (mine !== undefined) await rm(pathAt(mine.pathFile), { force: true }).catch(() => undefined);
        return { ...rowOf(flight), path };
      }),
    change: (id, change) =>
      inTurn(async () => {
        const before = await sound();
        const old = found(before, id);
        const path = await pathOf(old);
        const flight: Kept = { ...old, ...(change.note === undefined ? {} : { note: change.note }), ...(change.launch === undefined ? {} : { launch: change.launch }) };
        if (change.craftId !== undefined && change.craftId !== old.craftId) {
          const craft = change.craftId === null ? null : before.crafts.find((one) => one.id === change.craftId);
          if (craft === undefined) throw new FlightsRefused("no such craft");
          flight.craftId = change.craftId;
          flight.craft = craft === null ? null : shapeOf(craft);
        }
        await keep(swapped(before, flight));
        return { ...rowOf(flight), path };
      }),
    remove: (id) =>
      inTurn(async () => {
        const before = await sound();
        const old = found(before, id);
        if (old.film !== null) {
          await rm(filmAt(old.film.file), { force: true });
          state = swapped(before, { ...old, film: null });
        }
        await keep({ ...before, flights: before.flights.filter((one) => one.id !== id) });
        await rm(pathAt(old.pathFile), { force: true }).catch(() => undefined);
      }),
    putFilm: (id, bytes) =>
      inTurn(async () => {
        const before = await sound();
        const old = found(before, id);
        const film = readFilm(bytes);
        if (film === null) throw new FlightsRefused("not a film");
        if ((await (options.free ?? freeOn)(folder)) < freeLeastBytes) throw new FlightsRefused("no room");
        const name = newId(8);
        await withFile(films, `${name}.film`, bytes, () => keep(swapped(before, { ...old, film: { file: name, ...film } })));
        if (old.film !== null) await rm(filmAt(old.film.file), { force: true }).catch(() => undefined);
        return film;
      }),
    film: (id) =>
      inTurn(async () => {
        const { film } = found(await sound(), id);
        const bytes = film === null ? null : await readFile(filmAt(film.file)).catch(() => null);
        if (film === null || bytes === null || bytes.length !== film.bytes) throw new FlightsRefused("no film");
        return bytes;
      }),
    addCraft: (draft, own) =>
      inTurn(async () => {
        const before = await sound();
        const mine = own !== undefined && before.crafts.some((one) => one.id === own);
        if (!mine && before.crafts.length >= mostCrafts) throw new FlightsRefused("crafts full");
        const craft: Craft = { id: own ?? fresh(before.crafts), ...draft };
        await keep({ ...before, crafts: mine ? before.crafts.map((one) => (one.id === own ? craft : one)) : [...before.crafts, craft] });
        return craft;
      }),
    putCraft: (id, draft) =>
      inTurn(async () => {
        const before = await sound();
        if (!before.crafts.some((one) => one.id === id)) throw new FlightsRefused("no craft");
        const craft: Craft = { id, ...draft };
        await keep({ ...before, crafts: before.crafts.map((one) => (one.id === id ? craft : one)) });
        return craft;
      }),
    removeCraft: (id) =>
      inTurn(async () => {
        const before = await sound();
        if (!before.crafts.some((one) => one.id === id)) throw new FlightsRefused("no craft");
        await keep({ ...before, crafts: before.crafts.filter((one) => one.id !== id) });
      }),
    held: () =>
      inTurn(async () => {
        const now = await sound();
        return { items: now.flights.length, oldest: now.flights.map((one) => one.at).sort()[0] ?? null };
      }),
    forget: () =>
      inTurn(async () => {
        state = null;
        for (const gone of [films, paths, folder]) await rm(gone, { recursive: true, force: true });
        bad = false;
        options.note?.({ event: "forgotten" }, "every saved flight was forgotten");
      }),
  };
}
