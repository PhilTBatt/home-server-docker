import type { PersonalStore } from "../privacy/stores.js";
import { libraryModelsMost } from "../modellibrary/library.js";
import type { DesignDesk } from "./desk.js";
import type { DesignStore } from "./store.js";

export function designStore(store: DesignStore, desk: DesignDesk | null): PersonalStore {
  return {
    id: "model-designs",
    title: "Designs Claude wrote for you",
    holds: "For each design you saved: its OpenSCAD source, its named sizes, the words you asked with and, for a remix, the original's title, author, licence and link. The open design and a waiting request are only in memory",
    kept: `Until you delete the model on the Workshop page or forget them here, up to ${libraryModelsMost} designs (designs.json in the models folder)`,
    place: "disk",
    async count() {
      const held = await store.held().catch(() => null);
      return { items: held?.items ?? null, unit: "designs", bytes: held?.bytes ?? null, oldest: held?.oldest ?? null };
    },
    async forget() {
      await store.forget();
      desk?.forget();
      return "forgot";
    },
  };
}
