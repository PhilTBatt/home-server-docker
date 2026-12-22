import type { PersonalStore } from "../privacy/stores.js";
import type { Models } from "./models.js";
import { pictureStoreFiles, type ModelPictures } from "./pictures.js";

export function modelSearchStore(models: Models, pictures: ModelPictures): PersonalStore {
  return {
    id: "model-search",
    title: "Your last model search",
    holds: "What you last searched the model sites for and what came back (titles, authors, licences and links), in memory only, and the pictures of those results, kept on disk so they aren't fetched twice",
    kept: `The search for a day or until the hub restarts; up to ${pictureStoreFiles} pictures, the oldest dropped first (model-pictures)`,
    place: "disk",
    async count() {
      const held = await pictures.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "pictures", bytes: held?.bytes ?? null, oldest: held?.oldest ?? null };
    },
    async forget() {
      models.forget();
      await pictures.forget();
      return "forgot";
    },
  };
}
