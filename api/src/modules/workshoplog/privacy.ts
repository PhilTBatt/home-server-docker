import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostEntries, mostEntryPhotos, type WorkshopLog } from "./log.js";
import type { LogMarks } from "./marks.js";

export function workshopLogStore(log: WorkshopLog, marks: Pick<LogMarks, "forgetLog">, file: string, marksFile: string): PersonalStore {
  return {
    id: "workshop-log",
    title: "Your workshop log",
    holds: "Each print and board you build: the filament, settings, time, how it ended, the model, your tag, notes and photos, whether it worked, when it went to the brain; and whether what you logged by hand (the lab notebook) worked",
    kept: `Until you forget it or delete an entry, at most ${mostEntries} entries with up to ${mostEntryPhotos} photos each, the oldest entry going first. Forgetting it keeps whether your hand-logged ones worked`,
    place: "disk",
    async count() {
      const held = await log.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "entries", bytes: held === null ? await bytesOn([file, marksFile]) : held.bytes + ((await bytesOn([file, marksFile])) ?? 0), oldest: held?.oldest ?? null };
    },
    async forget() {
      await log.forget();
      await marks.forgetLog();
      return "forgot";
    },
  };
}
