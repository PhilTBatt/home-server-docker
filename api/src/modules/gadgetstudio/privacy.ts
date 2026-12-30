import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { gadgetStudioFile, mostGadgets, robotsFileOf, type GadgetStudioStore } from "./store.js";

export function gadgetStudioPersonal(store: GadgetStudioStore, file = gadgetStudioFile): PersonalStore {
  return {
    id: "gadget-studio",
    title: "Gadgets you've designed",
    holds: "Each gadget saved in the Gadget studio: its name, the parts in it, the sizes you measured, and which saved circuit and design were made from it",
    kept: `Until you bin it on the page or forget them here, up to ${mostGadgets} (gadget-studio.json, and gadget-robots.json for robots). The circuits and designs made from them stay in their own studios`,
    place: "disk",
    async count() {
      const held = await store.all().catch(() => null);
      return { items: held?.length ?? null, unit: "gadgets", bytes: await bytesOn([file, robotsFileOf(file)]), oldest: held?.map((one) => one.changed).sort()[0] ?? null };
    },
    async forget() {
      await store.forget();
      return "forgot";
    },
  };
}
