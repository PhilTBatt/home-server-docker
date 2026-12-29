import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { filmsFile, type FilmsDesk } from "./films.js";
import { explainerFile, mostExplanations, type ExplanationStore } from "./store.js";
import type { FilmVoice } from "./voice.js";

export function explainerPersonal(store: ExplanationStore, file = explainerFile, clips?: Pick<FilmVoice, "tidy" | "savedBytes">, films?: Pick<FilmsDesk, "stop" | "forget">, madeFile = filmsFile): PersonalStore {
  return {
    id: "explainer",
    title: "Your saved explanations",
    holds: "Each film saved in Explainers: its name, design, moments, words, notes and links, and when it changed. For the ones Jarvis made, what you asked for, when, and whether you've opened it, and the last few things he told you about them",
    kept: `Until you remove it on the page or forget them here, up to ${mostExplanations} (explainer.json, explainer-films.json), and so do Jarvis's clips of the words in them (explainer-clips). The day's count of films and his clips of the ready-made ones stay`,
    place: "disk",
    async count() {
      const held = await store.all().catch(() => null);
      const [saved, sound] = await Promise.all([bytesOn([file, madeFile]), clips?.savedBytes() ?? 0]);
      return { items: held?.length ?? null, unit: "explanations", bytes: saved === null ? null : saved + sound, oldest: held?.map((one) => one.changed).sort()[0] ?? null };
    },
    async forget(now) {
      films?.stop(now.getTime());
      await store.forget();
      await films?.forget(now.getTime());
      await clips?.tidy();
      return "forgot";
    },
  };
}
