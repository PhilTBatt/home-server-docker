import type { PersonalStore } from "../privacy/stores.js";
import { libraryModelsMost, type ModelLibrary } from "./library.js";
import type { ModelViews } from "./view.js";

export function modelLibraryStore(library: ModelLibrary, views: ModelViews): PersonalStore {
  return {
    id: "model-library",
    title: "Your 3D models",
    holds: "Every model file you uploaded or shared to the hub (3MF and STL), each with its title, author, licence, source link, size and checksum, the drawings made from them for the 3D view, and a small picture of each",
    kept: `Until you delete a model on the Workshop page or forget them all here, up to ${libraryModelsMost} models (the models folder)`,
    place: "disk",
    async count() {
      const held = await library.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "models", bytes: held?.bytes ?? null, oldest: held?.oldest ?? null };
    },
    async forget() {
      await library.forget();
      views.forget();
      return "forgot";
    },
  };
}
