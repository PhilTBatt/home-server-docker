import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { readSearches } from "../deals/searches.js";
import type { Spool } from "./stock.js";

export const filamentWantedFile = "filament-wanted.json";
export const filamentEveryMinutes = 360;
export const mostFilamentSearches = 8;
export const filamentAlertsADay = 3;
export const dealSources = ["ebay", "hotukdeals"];
export const typicalPerKg: Readonly<Record<string, number>> = { PLA: 16.5 };
export const leastPerKg = 5;
export const mostPerKg = 200;

export type FilamentSearch = { id: string; name: string; group: "other"; switch: "off"; query: string; conditions: ["new"]; guidePrice: number; maxPrice: number; everyMinutes: number; alertsPerDay: number };
export type TypeStock = { type: string; grams: number; spools: number; low: boolean; guide: number | null; guideFrom: "paid" | "typical" | null; watched: boolean };

export function plainType(type: string): string {
  return type.trim().toUpperCase().replace(/\s+/g, " ");
}

export function typeStock(spools: readonly Spool[], lowGrams: number): TypeStock[] {
  const types = new Map<string, Spool[]>();
  for (const spool of spools) types.set(plainType(spool.type), [...(types.get(plainType(spool.type)) ?? []), spool]);
  return [...types.entries()]
    .map(([type, all]) => {
      const paid = all.filter((one) => one.pricePence !== null).map((one) => ((one.pricePence as number) / 100 / one.gramsNew) * 1000);
      const average = paid.length === 0 ? null : paid.reduce((sum, one) => sum + one, 0) / paid.length;
      const found = average ?? typicalPerKg[type] ?? null;
      const guide = found === null || found < leastPerKg || found > mostPerKg ? null : Math.round(found * 100) / 100;
      const grams = Math.round(all.reduce((sum, one) => sum + one.gramsLeft, 0) * 10) / 10;
      const low = grams < lowGrams;
      return { type, grams, spools: all.length, low, guide, guideFrom: guide === null ? null : average !== null ? ("paid" as const) : ("typical" as const), watched: low && guide !== null && /^[A-Z0-9][A-Z0-9 +-]{0,23}$/.test(type) };
    })
    .sort((a, b) => (a.type < b.type ? -1 : 1));
}

export function filamentSearches(spools: readonly Spool[], lowGrams: number): FilamentSearch[] {
  return typeStock(spools, lowGrams)
    .filter((one) => one.watched)
    .slice(0, mostFilamentSearches)
    .map((one) => ({
      id: `filament-${one.type.toLowerCase().replace(/\+/g, " plus").replace(/[^a-z0-9]+/g, "-")}`.slice(0, 40).replace(/-$/, ""),
      name: `1kg ${one.type} filament`,
      group: "other" as const,
      switch: "off" as const,
      query: `1kg ${one.type} filament`,
      conditions: ["new"] as ["new"],
      guidePrice: one.guide as number,
      maxPrice: one.guide as number,
      everyMinutes: filamentEveryMinutes,
      alertsPerDay: filamentAlertsADay,
    }))
    .filter((one, index, all) => all.findIndex((other) => other.id === one.id) === index);
}

export function filamentWantedText(spools: readonly Spool[], lowGrams: number): string {
  return `${JSON.stringify({ searches: filamentSearches(spools, lowGrams) }, null, 2)}\n`;
}

export function filamentFileFits(text: string): boolean {
  try {
    readSearches(JSON.stringify({ more: [{ file: filamentWantedFile, switch: "on" }], searches: [] }), dealSources, { [filamentWantedFile]: text });
    return true;
  } catch {
    return false;
  }
}

export function filamentDealsHook(options: { dir?: string; lowGrams: number; note?: (event: string, searches?: number) => void; save?: (file: string, text: string) => Promise<void> }): (spools: readonly Spool[]) => Promise<void> {
  const path = join(options.dir ?? "/deals", filamentWantedFile);
  const save = options.save ?? saveAtomically;
  let last: string | null = null;
  let turn: Promise<unknown> = Promise.resolve();
  return (spools) => {
    const next = turn.then(async () => {
      let text = filamentWantedText(spools, options.lowGrams);
      if (!filamentFileFits(text)) {
        options.note?.("not fitting");
        text = `${JSON.stringify({ searches: [] }, null, 2)}\n`;
      }
      if (text === last) return;
      try {
        await save(path, text);
        last = text;
        options.note?.("written", filamentSearches(spools, options.lowGrams).length);
      } catch {
        options.note?.("not written");
      }
    });
    turn = next.catch(() => undefined);
    return next;
  };
}
