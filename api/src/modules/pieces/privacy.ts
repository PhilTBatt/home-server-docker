import { libraryModelsMost } from "../modellibrary/library.js";
import type { PersonalStore } from "../privacy/stores.js";
import type { ApartCache } from "./cache.js";
import type { StepsStore } from "./store.js";

export function pieceStepsStore(store: StepsStore, cache: ApartCache, forget: () => Promise<void>): PersonalStore {
  return {
    id: "model-steps",
    title: "How your models go together",
    holds: "For each model you've had steps for: what each step says, which pieces it uses and where they go, and the pieces' names. Beside them, each model's shape taken apart for drawing. A picture waiting for Claude is only in memory",
    kept: `Until you delete the model or its steps on the Workshop page or forget them here, up to ${libraryModelsMost} models (steps.json and the apart folder, in the models folder)`,
    place: "disk",
    async count() {
      const held = await store.held().catch(() => null);
      return { items: held?.items ?? null, unit: "models", bytes: held === null ? null : held.bytes + (await cache.bytes()), oldest: held?.oldest ?? null };
    },
    async forget() {
      await forget();
      return "forgot";
    },
  };
}
