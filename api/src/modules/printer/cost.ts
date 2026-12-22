import type { PrintRecord } from "./history.js";

export type PrintCost = { energyWh: number | null; pencePerKwh: number | null; electricityPence: number | null; filamentPence: number | null; totalPence: number | null };
export type FilamentCost = (print: PrintRecord) => number | null;
export type PrintCosts = { filamentCostFor: FilamentCost; useFilament(cost: FilamentCost): void; of(print: PrintRecord): PrintCost | null };

export const mostPence = 1_000_000;

export function pence(value: number): number {
  return Math.round(value * 10) / 10;
}

export function electricityPence(energyWh: number, pencePerKwh: number): number {
  return pence((energyWh / 1000) * pencePerKwh);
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
    of(print) {
      const filamentPence = filamentCostFor(print);
      if (options.pencePerKwh === null && filamentPence === null) return null;
      const electricity = options.pencePerKwh === null || print.energyWh === null ? null : electricityPence(print.energyWh, options.pencePerKwh);
      return { energyWh: options.pencePerKwh === null ? null : print.energyWh, pencePerKwh: options.pencePerKwh, electricityPence: electricity, filamentPence, totalPence: electricity === null || filamentPence === null ? null : pence(electricity + filamentPence) };
    },
  };
}
