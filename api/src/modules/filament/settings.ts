export type FilamentSettings = { dryHumidity: number; lowGrams: number };

export const defaultDryHumidity = 20;
export const dryHumidityLeast = 5;
export const dryHumidityMost = 90;
export const defaultLowGrams = 250;
export const lowGramsLeast = 10;
export const lowGramsMost = 5000;
export const filamentForms = {
  FILAMENT_DRY_HUMIDITY: `FILAMENT_DRY_HUMIDITY (a whole number of percent from ${dryHumidityLeast} to ${dryHumidityMost})`,
  FILAMENT_LOW_GRAMS: `FILAMENT_LOW_GRAMS (a whole number of grams from ${lowGramsLeast} to ${lowGramsMost})`,
};

export function readFilamentSettings(env: Record<string, string | undefined>): { settings: FilamentSettings; set: boolean; notAllowed: string[] } {
  const notAllowed: string[] = [];
  const number = (name: keyof typeof filamentForms, fallback: number, least: number, most: number): number => {
    const text = (env[name] ?? "").trim();
    if (text === "") return fallback;
    if (/^\d{1,4}$/.test(text) && Number(text) >= least && Number(text) <= most) return Number(text);
    notAllowed.push(filamentForms[name]);
    return fallback;
  };
  return { settings: { dryHumidity: number("FILAMENT_DRY_HUMIDITY", defaultDryHumidity, dryHumidityLeast, dryHumidityMost), lowGrams: number("FILAMENT_LOW_GRAMS", defaultLowGrams, lowGramsLeast, lowGramsMost) }, set: (env.FILAMENT_DRY_HUMIDITY ?? "").trim() !== "" || (env.FILAMENT_LOW_GRAMS ?? "").trim() !== "", notAllowed };
}
