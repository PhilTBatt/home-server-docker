import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { sharedFile, sharedMost, sharedTextMost, sharedTitleMost, type Shared } from "./shared.js";

export function sharedStore(shared: Shared, file = sharedFile): PersonalStore {
  return {
    id: "shared",
    title: "Things you shared to the hub",
    holds: `Each thing you shared from another app: its title (up to ${sharedTitleMost} characters), its words (up to ${sharedTextMost}), its link, whether it's marked to print and when you shared it`,
    kept: `Until you remove it, the newest ${sharedMost}; removed from the phone or here`,
    place: "disk",
    async count() {
      const held = await shared.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "items", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await shared.clear();
      return "forgot";
    },
  };
}
