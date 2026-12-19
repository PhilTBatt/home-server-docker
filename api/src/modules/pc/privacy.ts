import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostBuilds, pcFile, type PcStore } from "./store.js";

export function pcStore(store: PcStore, file = pcFile): PersonalStore {
  return {
    id: "pc",
    title: "Your saved PC builds",
    holds: "Each build saved in the PC studio: its name, its parts and their facts, what you've paid, what's fitted and plugged in, your budget, and when and by what it last changed; also which one is open and the lessons you've done",
    kept: `Until you remove it in the studio or forget them here, up to ${mostBuilds} builds (pc.json)`,
    place: "disk",
    async count() {
      const held = await store.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "builds", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await store.forget();
      return "forgot";
    },
  };
}
