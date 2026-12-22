import type { PrintRecord } from "./history.js";

export type PrintCost = { energyWh: number | null; pencePerKwh: number | null; electricityPence: number | null; filamentPence: number | null; totalPence: number | null };
export type FilamentCost = (print: PrintRecord) => number | null;
export type PrintCosts = { filamentCostFor: FilamentCost; useFilament(cost: FilamentCost): void; of(print: PrintRecord, settling?: boolean): PrintCost | null };

export const mostPence = 1_000_000;

export function pence(value: number): number {
  return Math.round(value * 10) / 10;
}

export function electricityPence(energyWh: number, pencePerKwh: number): number {
  return pence((energyWh / 1000) * pencePerKwh);
}

export function withFilament(cost: PrintCost | null, filamentPence: number | null): PrintCost {
  const was = cost ?? { energyWh: null, pencePerKwh: null, electricityPence: null, filamentPence: null, totalPence: null };
  return { ...was, filamentPence, totalPence: was.electricityPence === null || filamentPence === null ? null : pence(was.electricityPence + filamentPence) };
}

export function createPrintCosts(options: { pencePerKwh: number | null }): PrintCosts {
  let filament: FilamentCost = () => null;

  function filamentCostFor(print: PrintRecord): number | null {
    let found: number | null = null;
    try {
      found = filament(print);
    } catch {
      found = null;
    }
    return typeof found === "number" && Number.isFinite(found) && found >= 0 && found <= mostPence ? pence(found) : null;
  }

  return {
    filamentCostFor,
    useFilament(cost) {
      filament = cost;
    },
    of(print, settling = false) {
      const filamentPence = print.filamentPence ?? (settling || print.result === "running" ? filamentCostFor(print) : null);
      const pencePerKwh = print.pencePerKwh ?? options.pencePerKwh;
      if (pencePerKwh === null && filamentPence === null) return null;
      const energyWh = pencePerKwh === null ? null : print.energyWh;
      return withFilament({ energyWh, pencePerKwh, electricityPence: pencePerKwh === null || energyWh === null ? null : electricityPence(energyWh, pencePerKwh), filamentPence: null, totalPence: null }, filamentPence);
    },
  };
}
