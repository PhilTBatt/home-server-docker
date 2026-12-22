import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostScenes, scenesFile, type SceneStore } from "./scenes.js";

export function scenesStore(store: SceneStore, file = scenesFile): PersonalStore {
  return {
    id: "scenes",
    title: "Your room scenes",
    holds: "Each scene you have made or changed for your room: its name, what each light is set to, which TV it switches, and the Spotify playlist or album, device and volume it plays",
    kept: `Until you remove it on the phone or forget them here, up to ${mostScenes} of your own (scenes.json); the built-in ones go back to how they came`,
    place: "disk",
    async count() {
      const held = await store.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "scenes", bytes: await bytesOn([file]), oldest: null };
    },
    async forget() {
      await store.forget();
      return "forgot";
    },
  };
}
