import { createReadStream } from "node:fs";
import type { LibraryModel, LibraryNote, ModelLibrary } from "./library.js";

export type TakesSliced = (data: AsyncIterable<Buffer | Uint8Array>, title: unknown) => Promise<{ ok: boolean }>;

export async function handSliced(library: Pick<ModelLibrary, "path">, model: LibraryModel, take: TakesSliced | undefined, note: LibraryNote): Promise<boolean> {
  if (take === undefined) return false;
  try {
    const found = await library.path(model.id);
    if (found === null || !found.file.sliced) return false;
    const taken = await take(createReadStream(found.path), model.title);
    note({ event: taken.ok ? "sliced file handed to the printer's files" : "sliced file not taken by the printer's files", bytes: found.file.bytes }, "a sliced model reached the library");
    return taken.ok;
  } catch {
    note({ event: "sliced file not handed on" }, "a sliced model reached the library");
    return false;
  }
}
