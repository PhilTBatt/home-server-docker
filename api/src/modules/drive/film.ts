import { createWriteStream } from "node:fs";
import { mkdir, open, readdir, readFile, rename, rm, statfs } from "node:fs/promises";
import { finished } from "node:stream/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";

export const filmsFolder = join(dataDir, "drive-films");
export const filmMostBytes = 1024 ** 3;
export const freeLeastBytes = 3 * 1024 ** 3;
const waitingMostBytes = 8 * 1024 * 1024;

export type Film = { v: 1; bytes: number; frames: [t: number, bytes: number][] };
export type FilmTold = { frames: number; bytes: number };
export type FilmWriter = { add(t: number, picture: Buffer): "kept" | "full" | "gone"; end(keep: boolean): void };
export type FilmStore = {
  list(): Promise<ReadonlyMap<string, FilmTold>>;
  times(id: string): Promise<number[] | null>;
  frame(id: string, n: number): Promise<Buffer | null>;
  room(): Promise<boolean>;
  write(id: string): FilmWriter;
  remove(id: string): Promise<boolean>;
  forget(): Promise<void>;
  settled(): Promise<void>;
};

function readFilm(text: string): Film | null {
  try {
    const film = JSON.parse(text) as Film;
    const whole = film.v === 1 && Array.isArray(film.frames) && film.frames.length > 0 && film.frames.every((one) => Array.isArray(one) && Number.isInteger(one[0]) && Number.isInteger(one[1]) && one[1] > 0);
    return whole && film.frames.reduce((sum, [, bytes]) => sum + bytes, 0) === film.bytes ? film : null;
  } catch {
    return null;
  }
}

async function freeOn(folder: string): Promise<number> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const { bavail, bsize } = await statfs(folder);
  return bavail * bsize;
}

export function createFilmStore(options: { folder?: string; free?: (folder: string) => Promise<number>; most?: number; note?: (event: string) => void } = {}): FilmStore {
  const folder = options.folder ?? filmsFolder;
  const most = options.most ?? filmMostBytes;
  const note = options.note ?? (() => undefined);
  const videoOf = (id: string): string => join(folder, `${id}.film`);
  const listOf = (id: string): string => join(folder, `${id}.json`);
  const writing = new Set<() => void>();
  let loading: Promise<Map<string, Film>> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const load = async (): Promise<Map<string, Film>> => {
    const names = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [] as string[];
      throw error;
    });
    const films = new Map<string, Film>();
    const unread = new Set<string>();
    for (const name of names) {
      const id = /^([0-9a-f]{8})\.json$/.exec(name)?.[1];
      if (id === undefined || !names.includes(`${id}.film`)) continue;
      const text = await readFile(listOf(id), "utf8").catch(() => null);
      const film = text === null ? null : readFilm(text);
      if (text === null) unread.add(id);
      if (film !== null) films.set(id, film);
    }
    const whole = (name: string): boolean => /^\.(?:json|film)$/.test(name.slice(8)) && (films.has(name.slice(0, 8)) || unread.has(name.slice(0, 8)));
    const lost = names.filter((name) => /^[0-9a-f]{8}\./.test(name) && !whole(name));
    for (const name of lost) await rm(join(folder, name), { force: true }).catch(() => undefined);
    if (lost.length > 0) note("unfinished videos removed");
    return films;
  };
  const loaded = (): Promise<Map<string, Film>> => {
    loading ??= load().catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
    return loading;
  };
  return {
    async list() {
      await queue;
      return new Map([...(await loaded())].map(([id, film]) => [id, { frames: film.frames.length, bytes: film.bytes }]));
    },
    times: async (id) => (await loaded()).get(id)?.frames.map(([t]) => t) ?? null,
    async frame(id, n) {
      const film = (await loaded()).get(id);
      const size = film?.frames[n]?.[1];
      if (film === undefined || size === undefined) return null;
      const from = film.frames.slice(0, n).reduce((sum, [, bytes]) => sum + bytes, 0);
      const handle = await open(videoOf(id), "r").catch(() => null);
      if (handle === null) return null;
      try {
        const { buffer, bytesRead } = await handle.read(Buffer.alloc(size), 0, size, from);
        return bytesRead === size ? buffer : null;
      } finally {
        await handle.close();
      }
    },
    room: async () => (await (options.free ?? freeOn)(folder)) >= freeLeastBytes,
    write(id) {
      const film: Film = { v: 1, bytes: 0, frames: [] };
      const part = `${videoOf(id)}.part`;
      let broken = false;
      let ended = false;
      let waiting = 0;
      const stream = inTurn(async () => {
        await loaded();
        await mkdir(folder, { recursive: true, mode: 0o700 });
        const file = createWriteStream(part, { flags: "wx", mode: 0o600 });
        file.on("error", () => (broken = true));
        return file;
      });
      stream.catch(() => (broken = true));
      const close = async (keep: boolean): Promise<void> => {
        try {
          const file = await stream;
          file.end();
          await finished(file);
          if (!keep || broken || film.frames.length === 0) return;
          await rename(part, videoOf(id));
          await saveAtomically(listOf(id), `${JSON.stringify(film)}\n`);
          (await loaded()).set(id, film);
        } finally {
          await rm(part, { force: true });
        }
      };
      const end = (keep: boolean): void => {
        if (ended) return;
        ended = true;
        writing.delete(drop);
        void inTurn(() => close(keep)).catch(() => {
          note("video not saved");
          return rm(videoOf(id), { force: true }).catch(() => undefined);
        });
      };
      const drop = (): void => end(false);
      writing.add(drop);
      return {
        add(t, picture) {
          if (broken || ended) return "gone";
          if (film.bytes + picture.length > most || waiting > waitingMostBytes) return "full";
          film.frames.push([t, picture.length]);
          film.bytes += picture.length;
          waiting += picture.length;
          void stream.then((file) => file.write(picture, () => (waiting -= picture.length)), () => undefined);
          return "kept";
        },
        end,
      };
    },
    remove: (id) =>
      inTurn(async () => {
        const films = await loaded();
        if (!films.has(id)) return false;
        await rm(videoOf(id), { force: true });
        await rm(listOf(id), { force: true });
        films.delete(id);
        return true;
      }),
    forget() {
      for (const drop of [...writing]) drop();
      return inTurn(async () => {
        const names = await readdir(folder).catch(() => [] as string[]);
        for (const name of names) if (/^[0-9a-f]{8}\./.test(name)) await rm(join(folder, name));
        loading = Promise.resolve(new Map());
      });
    },
    settled: async () => {
      await queue;
    },
  };
}
