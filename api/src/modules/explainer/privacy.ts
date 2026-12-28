import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { explainerFile, mostExplanations, type ExplanationStore } from "./store.js";

export function explainerPersonal(store: ExplanationStore, file = explainerFile): PersonalStore {
  return {
    id: "explainer",
    title: "Your saved explanations",
    holds: "Each explanation saved in Explainers: its name, the design it shows, its moments and the words said in them, its notes and links, and when it last changed",
    kept: `Until you remove it on the page or forget them here, up to ${mostExplanations} (explainer.json)`,
    place: "disk",
    async count() {
      const held = await store.all().catch(() => null);
      return { items: held?.length ?? null, unit: "explanations", bytes: await bytesOn([file]), oldest: held?.map((one) => one.changed).sort()[0] ?? null };
    },
    async forget() {
      await store.forget();
      return "forgot";
    },
  };
}
