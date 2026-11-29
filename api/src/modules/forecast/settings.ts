import type { ForecastSourceName } from "./types.js";

export type ForecastSourceSetting = "openmeteo" | "metoffice" | "both";
export type ForecastSettings = { on: boolean; source: ForecastSourceSetting; latitude: number; longitude: number; metofficeKey: string };

export const forecastSourceChoices = ["openmeteo", "metoffice", "both"] as const;

export function readCoordinate(text: string, most: number): number | null {
  if (!/^-?\d{1,3}(\.\d{1,12})?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < -most || value > most) return null;
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

export function validMetofficeKey(text: string): boolean {
  return /^[\x21-\x7E]{10,400}$/.test(text);
}

export function sourcesOf(setting: ForecastSourceSetting): ForecastSourceName[] {
  return setting === "both" ? ["openmeteo", "metoffice"] : [setting];
}

export function coordinateText(value: number): string {
  return (Math.round(value * 100) / 100).toFixed(2);
}
