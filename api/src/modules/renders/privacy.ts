import type { PersonalStore } from "../privacy/stores.js";
import type { RenderDesk } from "./desk.js";
import { mostRenders, mostRendersBytes, type RenderStore } from "./store.js";

export function rendersStore(store: RenderStore, desk: RenderDesk): PersonalStore {
  return {
    id: "renders",
    title: "Blender pictures of your models",
    holds: "Each picture and turning film Blender made of a model you saved, with the model's title, when it was made, how long it took and its size. What's being made now is only in memory",
    kept: `Until you delete one, its model or them all here, the newest ${mostRenders} or ${mostRendersBytes / 1024 / 1024} MB (renders.json and renders in the models folder)`,
    place: "disk",
    async count() {
      const held = await store.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "pictures", bytes: held?.bytes ?? null, oldest: held?.oldest ?? null };
    },
    async forget() {
      await desk.forget();
      return "forgot";
    },
  };
}
