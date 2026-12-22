import { createReadStream } from "node:fs";
import type { LibraryModel, LibraryNote, ModelLibrary } from "./library.js";

export type TakesSliced = (data: AsyncIterable<Buffer | Uint8Array>, title: unknown) => Promise<{ ok: true } | { ok: false; line: string }>;
export type HandedOn = { ready: true } | { ready: false; line: string };

export const noPrinterLine = "The printer isn't switched on on the hub";
export const notHandedLine = "The hub couldn't hand it to the printer";
export const notFromPhoneLine = "Only a sliced file sent from the phone goes to the printer";

export async function handSliced(library: Pick<ModelLibrary, "path">, model: LibraryModel, take: TakesSliced | undefined, note: LibraryNote): Promise<HandedOn> {
  if (take === undefined) return { ready: false, line: noPrinterLine };
  try {
    const found = await library.path(model.id);
    if (found === null || !found.file.sliced) return { ready: false, line: notHandedLine };
    const taken = await take(createReadStream(found.path), model.title);
    note({ event: taken.ok ? "sliced file handed to the printer's files" : "sliced file not taken by the printer's files", bytes: found.file.bytes }, "a sliced model reached the library");
    return taken.ok ? { ready: true } : { ready: false, line: taken.line };
  } catch {
    note({ event: "sliced file not handed on" }, "a sliced model reached the library");
    return { ready: false, line: notHandedLine };
  }
}
