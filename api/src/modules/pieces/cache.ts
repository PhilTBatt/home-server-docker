import { join } from "node:path";
import { encodeMesh } from "../modellibrary/mesh.js";
import { libraryFolder, type LibraryModel, type ModelLibrary } from "../modellibrary/library.js";
import { ModelRefused } from "../modellibrary/threemf.js";
import { createFileStore } from "../workshop/files.js";
import { notReadable, stlApart, threeMfApart, tooDetailed, type Apart, type Taken } from "./pieces.js";
import type { Pause } from "./shells.js";

export const apartFolder = "apart";
export const apartStoreBytes = 512 * 1024 * 1024;
export const apartFileMost = 96 * 1024 * 1024;
export const mostStlBytes = 60 * 1024 * 1024;
export const factsKept = 40;

export type ApartRead = { apart: Apart } | { says: string };
export type ApartCache = {
  facts(model: LibraryModel): Promise<ApartRead>;
  mesh(model: LibraryModel): Promise<Buffer | { says: string }>;
  gone(id: string | null): Promise<void>;
  bytes(): Promise<number>;
};

const breathe: Pause = () => new Promise((done) => setImmediate(done));

export function createApartCache(options: { dir: string; library: ModelLibrary; pause?: Pause; note?: (facts: Record<string, string | number | boolean>, line: string) => void }): ApartCache {
  const files = createFileStore({ dir: join(options.dir, libraryFolder, apartFolder), mostBytes: apartStoreBytes, mostFiles: 200, mostFileBytes: apartFileMost });
  const pause = options.pause ?? breathe;
  const held = new Map<string, ApartRead>();
  const reading = new Map<string, Promise<Buffer | { says: string }>>();
  let working: Promise<unknown> = Promise.resolve();
  const nameOf = (id: string) => `${id}.hhm`;

  const remember = (id: string, read: ApartRead): ApartRead => {
    held.delete(id);
    held.set(id, read);
    while (held.size > factsKept) held.delete(held.keys().next().value as string);
    return read;
  };

  async function takeApart(model: LibraryModel): Promise<Taken> {
    const found = await options.library.path(model.id);
    if (found === null) throw new ModelRefused("broken", notReadable);
    if (found.file.kind === "3mf") return threeMfApart(found.path, model.title, pause);
    if (found.file.bytes > mostStlBytes) throw new ModelRefused("too big", tooDetailed);
    const opened = await options.library.files.stream(found.file.name);
    if (opened === null) throw new ModelRefused("broken", notReadable);
    const pieces: Buffer[] = [];
    for await (const piece of opened.stream) pieces.push(piece as Buffer);
    return stlApart(Buffer.concat(pieces), model.title, pause);
  }

  function work(model: LibraryModel): Promise<ApartRead> {
    const next = working.then(async (): Promise<ApartRead> => {
      const before = held.get(model.id);
      if (before !== undefined && ("says" in before || (await files.has(nameOf(model.id))))) return before;
      try {
        const taken = await takeApart(model);
        await files.put(nameOf(model.id), encodeMesh(taken.mesh, [1]));
        if ((await options.library.get(model.id)) === null) await files.remove(nameOf(model.id));
        options.note?.({ event: "apart", id: model.id, pieces: taken.apart.pieces.length, places: taken.apart.places }, "a model was taken apart into its pieces");
        return remember(model.id, { apart: taken.apart });
      } catch (error) {
        if (error instanceof ModelRefused) return remember(model.id, { says: error.message });
        throw error;
      }
    });
    working = next.catch(() => undefined);
    return next;
  }

  return {
    async facts(model) {
      return held.get(model.id) ?? work(model);
    },
    mesh(model) {
      const already = reading.get(model.id);
      if (already !== undefined) return already;
      const mesh = (async () => {
        const read = await work(model);
        if ("says" in read) return read;
        return (await files.read(nameOf(model.id))) ?? { says: notReadable };
      })().finally(() => reading.delete(model.id));
      reading.set(model.id, mesh);
      return mesh;
    },
    async gone(id) {
      if (id === null) held.clear();
      else held.delete(id);
      for (const file of await files.list().catch(() => [])) if (id === null || file.name === nameOf(id)) await files.remove(file.name).catch(() => false);
    },
    bytes: () => files.bytes().catch(() => 0),
  };
}
