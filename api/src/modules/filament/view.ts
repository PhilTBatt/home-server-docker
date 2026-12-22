import type { PrinterView } from "../printer/state.js";
import { boxView, outForMs, outLimitHours, tooLongOut, type BoxReading, type BoxView } from "./climate.js";
import { typeStock, type TypeStock } from "./deals.js";
import { sameFilament, type BoxKept, type Spool, type SpoolUse, type Uncounted } from "./stock.js";

export type Position = { at: string; label: string; type: string | null; colour: string | null; printerPercent: number | null; active: boolean; spool: string | null; suggest: string | null };
export type SpoolView = Omit<Spool, "uses" | "toldOut"> & { outMinutes: number | null; limitHours: number | null; dry: boolean; perKg: number | null; printerPercent: number | null; uses: SpoolUse[] };
export type FilamentView = { at: string; guest?: true; damaged: boolean; spools: SpoolView[]; positions: Position[]; uncounted: Uncounted[]; box: BoxView | null; types: TypeStock[]; lowGrams: number; deals: boolean; most: { spools: number; grams: number }; limitsGuessed: boolean };
export type FilamentFacts = { spools: Spool[]; uncounted: Uncounted[]; box: BoxKept; reading: BoxReading | null; sensors: boolean; printer: PrinterView | null; damaged: boolean; dryHumidity: number; lowGrams: number; deals: boolean };

export const usesShown = 30;
export const externalPosition = "external";
export const mostPerKg = 1000;

export function positionsOf(printer: PrinterView | null, spools: readonly Spool[]): Position[] {
  const seen: Omit<Position, "spool" | "suggest">[] = [{ at: externalPosition, label: "The spool holder", type: printer?.external?.type ?? null, colour: printer?.external?.colour ?? null, printerPercent: printer?.external != null && printer.external.bambu && typeof printer.external.remain === "number" ? printer.external.remain : null, active: printer?.external?.active === true }];
  for (const unit of printer?.ams ?? []) {
    if (!Number.isInteger(unit.id) || unit.id < 0 || unit.id > 3) continue;
    for (const tray of unit.trays) {
      if (!Number.isInteger(tray.slot) || tray.slot < 0 || tray.slot > 3) continue;
      seen.push({ at: `ams-${unit.id}-${tray.slot}`, label: `AMS${unit.id === 0 ? "" : ` ${unit.id + 1}`} slot ${tray.slot + 1}`, type: tray.empty ? null : tray.type, colour: tray.empty ? null : tray.colour, printerPercent: !tray.empty && tray.bambu && typeof tray.remain === "number" ? tray.remain : null, active: tray.active });
    }
  }
  return seen.map((one) => {
    const on = spools.find((spool) => spool.on === one.at) ?? null;
    const fits = on !== null ? [] : spools.filter((spool) => spool.on === null && sameFilament({ type: spool.type, hex: spool.colour.hex }, { type: one.type, hex: one.colour }));
    return { ...one, spool: on?.id ?? null, suggest: fits.length === 1 ? fits[0].id : null };
  });
}

export function activePosition(printer: PrinterView | null): string | null {
  return positionsOf(printer, []).find((one) => one.active)?.at ?? null;
}

export function perKgOf(spool: Pick<Spool, "pricePence" | "gramsNew">): number | null {
  const pounds = spool.pricePence === null ? null : Math.round((spool.pricePence / spool.gramsNew) * 1000) / 100;
  return pounds === null || pounds > mostPerKg ? null : pounds;
}

export function filamentView(now: number, facts: FilamentFacts): FilamentView {
  const positions = positionsOf(facts.printer, facts.spools);
  const spools = facts.spools.map((spool) => {
    const { uses, toldOut: _told, ...rest } = spool;
    const out = outForMs(spool, now);
    return { ...rest, outMinutes: out === null ? null : Math.floor(out / 60_000), limitHours: outLimitHours(spool.type), dry: tooLongOut(spool, now), perKg: perKgOf(spool), printerPercent: positions.find((one) => one.at === spool.on)?.printerPercent ?? null, uses: uses.slice(0, usesShown) };
  });
  return { at: new Date(now).toISOString(), damaged: facts.damaged, spools, positions, uncounted: facts.uncounted, box: boxView(now, facts.box, facts.reading, facts.dryHumidity, facts.sensors), types: typeStock(facts.spools, facts.lowGrams), lowGrams: facts.lowGrams, deals: facts.deals, most: { spools: 100, grams: 10_000 }, limitsGuessed: true };
}

export function guestView(now: number, lowGrams: number): FilamentView {
  return { at: new Date(now).toISOString(), guest: true, damaged: false, spools: [], positions: [], uncounted: [], box: null, types: [], lowGrams, deals: false, most: { spools: 100, grams: 10_000 }, limitsGuessed: true };
}
