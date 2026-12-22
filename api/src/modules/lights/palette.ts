import type { Rgb } from "../wled/lights.js";

export const colourNames = ["red", "orange", "yellow", "green", "mint", "blue", "purple", "pink"] as const;
export type ColourName = (typeof colourNames)[number];

export const palette: Record<ColourName, Rgb> = {
  red: [255, 40, 30],
  orange: [255, 120, 20],
  yellow: [255, 210, 40],
  green: [60, 220, 80],
  mint: [94, 227, 176],
  blue: [40, 90, 255],
  purple: [150, 70, 255],
  pink: [255, 80, 170],
};

export const otherColour = "other";
export const warmestKelvin = 2700;
export const coolestKelvin = 6500;
export const warmWhite: Rgb = [255, 172, 96];
export const coolWhite: Rgb = [222, 236, 255];
const near = 10;

export function isColourName(value: unknown): value is ColourName {
  return typeof value === "string" && (colourNames as readonly string[]).includes(value);
}

export function kelvinOf(warmth: number): number {
  return Math.round(coolestKelvin - (Math.min(100, Math.max(0, warmth)) / 100) * (coolestKelvin - warmestKelvin));
}

export function warmthOf(kelvin: number): number {
  return Math.min(100, Math.max(0, Math.round(((coolestKelvin - kelvin) / (coolestKelvin - warmestKelvin)) * 100)));
}

export function whiteOf(warmth: number): Rgb {
  const share = Math.min(100, Math.max(0, warmth)) / 100;
  return [0, 1, 2].map((i) => Math.round(coolWhite[i] + (warmWhite[i] - coolWhite[i]) * share)) as Rgb;
}

function close(one: Rgb, other: Rgb): boolean {
  return one.every((part, i) => Math.abs(part - other[i]) <= near);
}

export function colourOf(rgb: Rgb): ColourName | null {
  return colourNames.find((name) => close(palette[name], rgb)) ?? null;
}

export function whiteWarmthOf(rgb: Rgb): number | null {
  const span = warmWhite[2] - coolWhite[2];
  const warmth = Math.round(((rgb[2] - coolWhite[2]) / span) * 100);
  if (warmth < 0 || warmth > 100) return null;
  return close(whiteOf(warmth), rgb) ? warmth : null;
}
