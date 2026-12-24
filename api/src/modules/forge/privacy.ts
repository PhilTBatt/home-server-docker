import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { ideasFile, mostNodes, type IdeasDesk } from "./ideas.js";
import { forgeFile, mostDesigns, type ForgeStore } from "./store.js";

export function forgeStore(store: ForgeStore, file = forgeFile, ideas?: IdeasDesk, treeFile = ideasFile): PersonalStore {
  return {
    id: "forge",
    title: "Your saved designs",
    holds: "Each design saved in the Design studio: its name, parts, shapes, sizes, joints, and when and by what it last changed; which one is open; and the tree of ideas Claude gave you with the words you asked with",
    kept: `Until you remove it in the studio or forget them here, up to ${mostDesigns} designs (forge.json) and one tree of up to ${mostNodes} ideas (forge-ideas.json)`,
    place: "disk",
    async count() {
      const held = await store.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "designs", bytes: await bytesOn([file, treeFile]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await store.forget();
      await ideas?.forget();
      return "forgot";
    },
  };
}
