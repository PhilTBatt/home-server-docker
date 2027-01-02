import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, rename, unlink, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";

export type FileStoreOptions = { dir: string; mostBytes: number; mostFiles: number; mostFileBytes: number; now?: () => Date };
export type StoredFile = { name: string; bytes: number; at: string };
export type FilePart = { start: number; end: number };
export type FileRefusal = "name" | "big" | "link" | "folder";
export type FileStore = {
  put(name: string, data: Buffer | AsyncIterable<Buffer | Uint8Array>, keep?: ReadonlySet<string>): Promise<StoredFile>;
  read(name: string): Promise<Buffer | null>;
  stream(name: string, part?: FilePart): Promise<{ bytes: number; at: string; stream: Readable } | null>;
  has(name: string): Promise<boolean>;
  list(): Promise<StoredFile[]>;
  remove(name: string): Promise<boolean>;
  trim(keep?: ReadonlySet<string>): Promise<string[]>;
  bytes(): Promise<number>;
};

export const fileNamePattern = /^[a-z0-9][a-z0-9._-]{0,80}$/;
export const savingPattern = /^\.[0-9a-f]{16}\.saving$/;
export const savingLeftMs = 60 * 60_000;

export class FileRefused extends Error {
  constructor(
    readonly why: FileRefusal,
    words: string,
  ) {
    super(words);
  }
}

function gone(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

function linked(error: unknown): boolean {
  return ["ELOOP", "EMLINK", "ENOTDIR", "EISDIR"].includes(String((error as NodeJS.ErrnoException).code));
}

export function isFileName(name: unknown): name is string {
  return typeof name === "string" && fileNamePattern.test(name) && !name.includes("..");
}

export function createFileStore(options: FileStoreOptions): FileStore {
  for (const most of [options.mostBytes, options.mostFiles, options.mostFileBytes]) if (!Number.isSafeInteger(most) || most < 1) throw new Error("a file store's limits are whole numbers of 1 or more");
  const { dir } = options;
  const now = options.now ?? (() => new Date());
  let queue: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  const named = (name: string): string => {
    if (!isFileName(name)) throw new FileRefused("name", "a stored file's name is 1 to 81 lowercase letters, digits, dots, dashes or underscores, starting with a letter or digit");
    return join(dir, name);
  };

  async function folder(make: boolean): Promise<boolean> {
    if (make) await mkdir(dir, { recursive: true, mode: 0o700 });
    try {
      const found = await lstat(dir);
      if (!found.isDirectory()) throw new FileRefused("folder", "the store's folder isn't a plain folder");
      return true;
    } catch (error) {
      if (gone(error)) return false;
      throw error;
    }
  }

  async function plain(name: string): Promise<FileHandle | null> {
    const path = named(name);
    if (!(await folder(false))) return null;
    let handle: FileHandle;
    try {
      handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    } catch (error) {
      if (gone(error)) return null;
      if (linked(error)) throw new FileRefused("link", "that name isn't a plain file here");
      throw error;
    }
    try {
      if (!(await handle.stat()).isFile()) throw new FileRefused("link", "that name isn't a plain file here");
    } catch (error) {
      await handle.close();
      throw error;
    }
    return handle;
  }

  async function list(): Promise<StoredFile[]> {
    if (!(await folder(false))) return [];
    const found: StoredFile[] = [];
    for (const name of await readdir(dir)) {
      if (!isFileName(name)) continue;
      try {
        const one = await lstat(join(dir, name));
        if (one.isFile()) found.push({ name, bytes: one.size, at: one.mtime.toISOString() });
      } catch (error) {
        if (!gone(error)) throw error;
      }
    }
    return found.sort((a, b) => (a.at === b.at ? (a.name < b.name ? -1 : 1) : a.at < b.at ? -1 : 1));
  }

  async function leftovers(): Promise<void> {
    for (const name of await readdir(dir)) {
      if (!savingPattern.test(name)) continue;
      try {
        const one = await lstat(join(dir, name));
        if (now().getTime() - one.mtime.getTime() >= savingLeftMs) await unlink(join(dir, name));
      } catch (error) {
        if (!gone(error)) throw error;
      }
    }
  }

  async function trimNow(keep: ReadonlySet<string>): Promise<string[]> {
    if (!(await folder(false))) return [];
    await leftovers();
    const files = await list();
    let bytes = files.reduce((sum, file) => sum + file.bytes, 0);
    let count = files.length;
    const removed: string[] = [];
    for (const file of files) {
      if (bytes <= options.mostBytes && count <= options.mostFiles) break;
      if (keep.has(file.name)) continue;
      await unlink(join(dir, file.name)).catch((error: unknown) => {
        if (!gone(error)) throw error;
      });
      bytes -= file.bytes;
      count -= 1;
      removed.push(file.name);
    }
    return removed;
  }

  async function stage(data: Buffer | AsyncIterable<Buffer | Uint8Array>): Promise<string> {
    await folder(true);
    const temporary = join(dir, `.${randomBytes(8).toString("hex")}.saving`);
    let made = false;
    try {
      const handle = await open(temporary, "wx", 0o600);
      made = true;
      let bytes = 0;
      try {
        await handle.chmod(0o600);
        for await (const piece of Buffer.isBuffer(data) ? [data] : data) {
          bytes += piece.byteLength;
          if (bytes > options.mostFileBytes) throw new FileRefused("big", `a file here is at most ${options.mostFileBytes} bytes`);
          await handle.writeFile(piece);
        }
        await handle.sync();
      } finally {
        await handle.close();
      }
      made = false;
      return temporary;
    } finally {
      if (made) await unlink(temporary).catch(() => undefined);
    }
  }

  async function place(temporary: string, name: string): Promise<StoredFile> {
    const path = named(name);
    let placed = false;
    try {
      try {
        if (!(await lstat(path)).isFile()) throw new FileRefused("link", "that name isn't a plain file here");
      } catch (error) {
        if (!gone(error)) throw error;
      }
      await rename(temporary, path);
      placed = true;
      const saved = await lstat(path);
      return { name, bytes: saved.size, at: saved.mtime.toISOString() };
    } finally {
      if (!placed) await unlink(temporary).catch(() => undefined);
    }
  }

  return {
    async put(name, data, keep) {
      named(name);
      const temporary = await stage(data);
      return inTurn(async () => {
        const saved = await place(temporary, name);
        await trimNow(new Set([...(keep ?? []), name]));
        return saved;
      });
    },
    async read(name) {
      const handle = await plain(name);
      if (handle === null) return null;
      try {
        if ((await handle.stat()).size > options.mostFileBytes) throw new FileRefused("big", `a file here is at most ${options.mostFileBytes} bytes`);
        return await handle.readFile();
      } finally {
        await handle.close();
      }
    },
    async stream(name, part) {
      const handle = await plain(name);
      if (handle === null) return null;
      const found = await handle.stat();
      return { bytes: found.size, at: found.mtime.toISOString(), stream: handle.createReadStream(part) };
    },
    async has(name) {
      const path = named(name);
      try {
        if (!(await folder(false))) return false;
        return (await lstat(path)).isFile();
      } catch (error) {
        if (gone(error) || linked(error) || error instanceof FileRefused) return false;
        throw error;
      }
    },
    list,
    remove: (name) =>
      inTurn(async () => {
        const path = named(name);
        try {
          if (!(await folder(false))) return false;
          if (!(await lstat(path)).isFile()) throw new FileRefused("link", "that name isn't a plain file here");
          await unlink(path);
          return true;
        } catch (error) {
          if (gone(error)) return false;
          throw error;
        }
      }),
    trim: (keep) => inTurn(() => trimNow(keep ?? new Set())),
    bytes: async () => (await list()).reduce((sum, file) => sum + file.bytes, 0),
  };
}
