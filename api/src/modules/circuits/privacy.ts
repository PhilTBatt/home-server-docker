import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { limits } from "./model.js";
import { circuitsFile, mostCircuits, type CircuitStore } from "./store.js";

export function circuitsStore(store: CircuitStore, file = circuitsFile): PersonalStore {
  return {
    id: "circuits",
    title: "Your saved circuits",
    holds: `Each circuit saved in the circuit studio: its name, parts, wires and the Pico's code (up to ${limits.codeChars} characters), when it last changed and what changed it; also which one is open and the lessons you've done`,
    kept: `Until you remove it in the studio or forget them here, up to ${mostCircuits} circuits (circuits.json)`,
    place: "disk",
    async count() {
      const held = await store.kept().catch(() => null);
      return { items: held?.items ?? null, unit: "circuits", bytes: await bytesOn([file]), oldest: held?.oldest ?? null };
    },
    async forget() {
      await store.forget();
      return "forgot";
    },
  };
}
