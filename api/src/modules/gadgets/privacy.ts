import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { buttonsFile, type SavedButtons } from "./buttons.js";
import { gadgetsFile, mostGadgets, type Gadgets } from "./gadgets.js";
import { partsFile } from "./pico.js";

export function gadgetsStore(gadgets: Gadgets, file: string = gadgetsFile, saved?: SavedButtons, changes: string = buttonsFile, fitted: string = partsFile): PersonalStore {
  return {
    id: "gadgets",
    title: "Your gadgets",
    holds: "Each gadget you've let join: its name, kind, when it joined and a fingerprint of its token, never the token itself, plus the buttons and fitted parts you've changed. Which buttons were last pressed is only in memory, and no press is kept",
    kept: `Until you remove a gadget on the phone, for up to ${mostGadgets} gadgets (gadgets.json, gadget-buttons.json, gadget-parts.json)`,
    place: "disk",
    shown: () => gadgets.list().length > 0,
    async count() {
      const held = gadgets.list();
      return { items: held.length, unit: "gadgets", bytes: await bytesOn([file, fitted, ...(saved === undefined ? [] : [changes])]), oldest: held.map((gadget) => gadget.addedAt).sort()[0] ?? null };
    },
    noForget: "Remove a gadget on the phone's Gadgets page instead: that stops its token working and puts its buttons back",
  };
}
