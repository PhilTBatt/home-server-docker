import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { printItemsMost, printListFile, printNoteMost, printTextMost, type PrintList } from "./printlist.js";

export function printListStore(list: PrintList, file = printListFile): PersonalStore {
  return {
    id: "print-list",
    title: "Your print list",
    holds: `Each thing you've put on the list of things to 3D print: its words (up to ${printTextMost} characters), a note if it has one (up to ${printNoteMost}), when you added it, when you ticked it as made, and the model linked to it`,
    kept: `Until you remove it, up to ${printItemsMost} things; removed from the phone, by voice or here`,
    place: "disk",
    async count() {
      const held = await list.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "items", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await list.forget();
      return "forgot";
    },
  };
}
