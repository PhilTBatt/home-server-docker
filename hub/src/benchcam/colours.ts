import type { WireColour } from "../circuits/model.js";

export type Hue = { from: number; to: number };

export const sureHues: Readonly<Partial<Record<WireColour, Hue>>> = {
  red: { from: -16, to: 12 },
  orange: { from: 17, to: 37 },
  yellow: { from: 43, to: 68 },
  green: { from: 95, to: 168 },
  blue: { from: 196, to: 240 },
  purple: { from: 252, to: 312 },
};
export const looseBy = 14;
export const colourSettings = { full: 0.3, fullest: 0.42, lit: 0.1, dark: 0.38, darkFull: 0.45, bright: 0.6, plainFull: 0.22 } as const;

export function hueOf(r: number, g: number, b: number): number {
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const span = most - least;
  if (span <= 0) return 0;
  const turn = most === r ? (g - b) / span : most === g ? 2 + (b - r) / span : 4 + (r - g) / span;
  return turn * 60 > 330 ? turn * 60 - 360 : turn * 60;
}

export function fullOf(r: number, g: number, b: number): number {
  const most = Math.max(r, g, b);
  return most <= 0 ? 0 : (most - Math.min(r, g, b)) / most;
}

export function hueIn(hue: number, band: Hue, slack = 0): boolean {
  return (hue >= band.from - slack && hue <= band.to + slack) || (hue - 360 >= band.from - slack && hue - 360 <= band.to + slack);
}

export function nameOf(r: number, g: number, b: number): WireColour | null {
  const most = Math.max(r, g, b);
  const full = fullOf(r, g, b);
  if (most < colourSettings.dark && full < colourSettings.darkFull) return "black";
  if (full < colourSettings.plainFull) return most > colourSettings.bright ? "white" : null;
  const hue = hueOf(r, g, b);
  for (const [name, band] of Object.entries(sureHues) as [WireColour, Hue][]) if (hueIn(hue, band)) return name;
  return null;
}
