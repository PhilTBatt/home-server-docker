import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { explainerFile, mostExplanations, type ExplanationStore } from "./store.js";
import type { FilmVoice } from "./voice.js";

export function explainerPersonal(store: ExplanationStore, file = explainerFile, clips?: Pick<FilmVoice, "tidy" | "savedBytes">): PersonalStore {
  return {
    id: "explainer",
    title: "Your saved explanations",
    holds: "Each explanation saved in Explainers: its name, the design it shows, its moments and the words said in them, its notes and links, and when it last changed",
    kept: `Until you remove it on the page or forget them here, up to ${mostExplanations} (explainer.json), and so do Jarvis's clips of the words in them (explainer-clips). His clips of the ready-made films stay`,
    place: "disk",
    async count() {
      const held = await store.all().catch(() => null);
      const [saved, sound] = await Promise.all([bytesOn([file]), clips?.savedBytes() ?? 0]);
      return { items: held?.length ?? null, unit: "explanations", bytes: saved === null ? null : saved + sound, oldest: held?.map((one) => one.changed).sort()[0] ?? null };
    },
    async forget() {
      await store.forget();
      await clips?.tidy();
      return "forgot";
    },
  };
}
