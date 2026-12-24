import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { buttonsFile, type SavedButtons } from "./buttons.js";
import { gadgetsFile, mostGadgets, type Gadgets } from "./gadgets.js";
import { optionsFileName } from "./options.js";
import { dirname, join } from "node:path";
import { partsFile } from "./pico.js";

export function gadgetsStore(gadgets: Gadgets, file: string = gadgetsFile, saved?: SavedButtons, changes: string = buttonsFile, fitted: string = partsFile): PersonalStore {
  return {
    id: "gadgets",
    title: "Your gadgets",
    holds: "Each gadget you've let join: its name, kind, when it joined and a fingerprint of its token, plus the buttons (a playlist by its address), parts and options you've changed. A tag is a name its reader made, never its number. No press is kept",
    kept: `Until you remove a gadget on the phone, for up to ${mostGadgets} gadgets (gadgets.json, gadget-buttons.json, gadget-parts.json, gadget-options.json)`,
    place: "disk",
    shown: () => gadgets.list().length > 0,
    async count() {
      const held = gadgets.list();
      return { items: held.length, unit: "gadgets", bytes: await bytesOn([file, fitted, join(dirname(fitted), optionsFileName), ...(saved === undefined ? [] : [changes])]), oldest: held.map((gadget) => gadget.addedAt).sort()[0] ?? null };
    },
    noForget: "Remove a gadget on the phone's Gadgets page instead: that stops its token working and puts its buttons back",
  };
}
