import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostPrints, type Prints } from "./history.js";
import { mostFrames, mostFramesBytes, type LastFrames } from "./frames.js";
import { mostBytes, mostFileBytes, mostFiles, type PrintFiles } from "./prints.js";
import { mostLapseBytes, mostLapseFrames, type Lapses } from "./timelapse.js";
import type { Upkeep } from "./upkeep.js";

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

export function printFramesStore(frames: LastFrames): PersonalStore {
  return {
    id: "print-frames",
    title: "Last camera picture of each print",
    holds: "One picture from the printer's camera for each print, taken as it finished or failed. It shows the printer and whatever of your room is behind it. Nothing else the camera sees is kept",
    kept: `Until you forget them, at most ${mostFrames} pictures and ${mostFramesBytes / (1024 * 1024)} MB in all, the oldest going first`,
    place: "disk",
    async count() {
      const held = await frames.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "pictures", bytes: held?.bytes ?? null, oldest: held?.oldest ?? null };
    },
    async forget() {
      await frames.forget();
      return "forgot";
    },
  };
}

export function pastPrintsStore(prints: Prints, file: string, after?: () => Promise<unknown>): PersonalStore {
  return {
    id: "past-prints",
    title: "Past prints",
    holds: "Each print the hub saw the printer make: the file's name, when it started and ended, how it ended, its layers, time, filament and any fault, and the total hours printed",
    kept: `Until you forget them, at most ${mostPrints} prints, the oldest going first; forgetting them also forgets each one's last camera picture and the hours count`,
    place: "disk",
    async count() {
      const held = await prints.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "prints", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await prints.forget();
      await after?.();
      return "forgot";
    },
  };
}

export function printLapsesStore(lapses: Lapses): PersonalStore {
  return {
    id: "print-lapses",
    title: "Print timelapses",
    holds: "A picture from the printer's camera for each layer of a print, played back as a timelapse. They show the printer and whatever of your room is behind it, only while a print was running, with no sound",
    kept: `Until you forget them, at most ${mostLapseFrames} pictures a print and ${mostLapseBytes / (1024 * 1024 * 1024)} GB in all, the oldest print's going first and never the one that's printing; forgetting past prints forgets theirs too`,
    place: "disk",
    async count() {
      const held = await lapses.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "timelapses", bytes: held?.bytes ?? null, oldest: held?.oldest ?? null };
    },
    async forget() {
      await lapses.forget();
      return "forgot";
    },
  };
}

export function printerUpkeepStore(upkeep: Upkeep, file: string): PersonalStore {
  return {
    id: "printer-upkeep",
    title: "Printer upkeep",
    holds: "When you last did each of the printer's maintenance jobs and at how many print hours, any job you've snoozed, and when the hub started counting",
    kept: "Until you forget it, which starts every job's count again from now",
    place: "disk",
    async count() {
      const held = upkeep.kept();
      return { items: held.items, unit: "jobs done", bytes: await bytesOn([file]), oldest: held.oldest };
    },
    async forget() {
      await upkeep.forget();
      return "forgot";
    },
  };
}
