import { bytesOn, type PersonalStore } from "../privacy/stores.js";
import { mostSpools, mostUses, type Stock } from "./stock.js";

export function filamentStore(stock: Stock, file: string): PersonalStore {
  return {
    id: "filament",
    title: "Your filament",
    holds: "Each spool you've added: its type, colour, brand, what you paid and where, its grams new and left, in the box or out and since when, which one is on the printer, what each print took from it, and prints no spool was counted for",
    kept: `Until you forget it or remove a spool, at most ${mostSpools} spools with the last ${mostUses} uses of each`,
    place: "disk",
    async count() {
      const held = stock.kept();
      return { items: held.items, unit: "spools", bytes: await bytesOn([file]), oldest: held.oldest };
    },
    async forget() {
      await stock.forget();
      return "forgot";
    },
  };
}
