import type { FlatBoard, Spot } from "./flat.js";

export const pitchMm = 2.54;
export const markMm: Readonly<{ dot: number; light: number; ring: number; around: number }> = { dot: 4, light: 8, ring: 13, around: 17 };
export const markCorners: readonly ["j1", "j-end", "a-end", "a1"] = ["j1", "j-end", "a-end", "a1"];
export const markSpots: Readonly<Record<FlatBoard, readonly [Spot, Spot, Spot, Spot]>> = {
  half: [
    { x: -6, y: 1 },
    { x: 35, y: 1 },
    { x: 35, y: 16 },
    { x: -6, y: 16 },
  ],
  full: [
    { x: -6, y: 1 },
    { x: 68, y: 1 },
    { x: 68, y: 16 },
    { x: -6, y: 16 },
  ],
};
export const markDots: Readonly<Record<FlatBoard, readonly Spot[]>> = {
  half: [{ x: -6, y: 5 }],
  full: [
    { x: -6, y: 5 },
    { x: -6, y: 12 },
  ],
};
