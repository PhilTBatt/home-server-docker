import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostEntries, mostEntryPhotos, type WorkshopLog } from "./log.js";

export function workshopLogStore(log: WorkshopLog, file: string): PersonalStore {
  return {
    id: "workshop-log",
    title: "Your workshop log",
    holds: "An entry for each print and each board you build: what it was, the filament and the sliced file's settings, how long it took, how it ended, the model linked, your tag, notes and photos, and whether it worked",
    kept: `Until you forget it or delete an entry, at most ${mostEntries} entries with up to ${mostEntryPhotos} photos each, the oldest entry going first`,
    place: "disk",
    async count() {
      const held = await log.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "entries", bytes: held === null ? await bytesOn([file]) : held.bytes + ((await bytesOn([file])) ?? 0), oldest: held?.oldest ?? null };
    },
    async forget() {
      await log.forget();
      return "forgot";
    },
  };
}
