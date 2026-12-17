import { ohmsWords } from "./words.js";

export function tidy(value: number): string {
  const size = Math.abs(value);
  if (!Number.isFinite(value) || size === 0) return "0";
  if (size >= 100) return String(Math.round(value));
  return String(Number(value.toPrecision(2)));
}

export function ampsWords(amps: number): string {
  const size = Math.abs(amps);
  if (!Number.isFinite(amps) || size < 1e-7) return "0 mA";
  if (size >= 0.9995) return `${tidy(amps)} A`;
  if (size >= 1e-5) return `${tidy(amps * 1e3)} mA`;
  return `${tidy(amps * 1e6)} µA`;
}

export function voltsWords(volts: number): string {
  const size = Math.abs(volts);
  if (!Number.isFinite(volts) || size < 0.0005) return "0 V";
  if (size < 0.0995) return `${tidy(volts * 1e3)} mV`;
  return `${tidy(volts)} V`;
}

export function wattsWords(watts: number): string {
  const size = Math.abs(watts);
  if (!Number.isFinite(watts) || size < 1e-6) return "0 W";
  if (size >= 0.0995) return `${tidy(watts)} W`;
  if (size >= 0.0000995) return `${tidy(watts * 1e3)} mW`;
  return `${tidy(watts * 1e6)} µW`;
}

export function percentWords(fraction: number): string {
  if (!Number.isFinite(fraction)) return "0%";
  return `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
}

export { ohmsWords };
