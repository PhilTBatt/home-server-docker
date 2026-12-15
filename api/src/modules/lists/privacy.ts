import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { listItemsMost, listsFile, listsMost, listTextMost, type Lists } from "./lists.js";

export function listsStore(lists: Lists, file = listsFile): PersonalStore {
  return {
    id: "lists",
    title: "Your lists",
    holds: `Each thing on your shopping list and any other list you've named: its words (up to ${listTextMost} characters), which list it's on and when you added it`,
    kept: `Until you tick it off or clear its list, up to ${listItemsMost} things on each of ${listsMost} lists; cleared from the phone, by voice or here`,
    place: "disk",
    async count() {
      const held = await lists.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "items", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await lists.forget();
      return "forgot";
    },
  };
}
