import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { buttonsFile, type SavedButtons } from "./buttons.js";
import { gadgetsFile, mostGadgets, oldPhonesFileName, type Gadgets } from "./gadgets.js";
import { optionsFileName } from "./options.js";
import { dirname, join } from "node:path";
import { padsFileName } from "./pads.js";
import { partsFile } from "./pico.js";

export function gadgetsStore(gadgets: Gadgets, file: string = gadgetsFile, saved?: SavedButtons, changes: string = buttonsFile, fitted: string = partsFile): PersonalStore {
  return {
    id: "gadgets",
    title: "Your gadgets",
    holds: "Each gadget you've let join: name, kind, when it joined, a print of its token, and what you've changed (a playlist by address). A game controller's own name. A tag's made-up name, never its number. What a test board prints, in memory",
    kept: `Until you remove a gadget on the phone, for up to ${mostGadgets} gadgets (gadgets.json, old-phones.json, gadget-buttons.json, gadget-pads.json, gadget-parts.json, gadget-options.json)`,
    place: "disk",
    shown: () => gadgets.list().length > 0,
    async count() {
      const held = gadgets.list();
      return { items: held.length, unit: "gadgets", bytes: await bytesOn([file, join(dirname(file), oldPhonesFileName), fitted, join(dirname(fitted), optionsFileName), ...(saved === undefined ? [] : [changes, join(dirname(changes), padsFileName)])]), oldest: held.map((gadget) => gadget.addedAt).sort()[0] ?? null };
    },
    noForget: "Remove a gadget on the phone's Gadgets page instead: that stops its token working and puts its buttons back",
  };
}
