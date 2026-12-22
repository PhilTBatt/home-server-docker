import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostBytes, mostFileBytes, mostFiles, type PrintFiles } from "./prints.js";

export function printFilesStore(files: PrintFiles, manifest: string): PersonalStore {
  return {
    id: "print-files",
    title: "Sliced files for the printer",
    holds: "Each sliced file you've sent to the hub to print: the file itself, the name it came with, when it arrived, and its plates with their time, filament and picture",
    kept: `Until you remove one, at most ${mostFiles} files of up to ${mostFileBytes / (1024 * 1024)} MB each and ${mostBytes / (1024 * 1024 * 1024)} GB in all, the oldest going first; the one that's printing is never trimmed`,
    place: "disk",
    async count() {
      const held = await files.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "files", bytes: held === null ? await bytesOn([manifest]) : held.bytes + ((await bytesOn([manifest])) ?? 0), oldest: held?.oldest ?? null };
    },
    async forget() {
      await files.forget();
      return "forgot";
    },
  };
}
