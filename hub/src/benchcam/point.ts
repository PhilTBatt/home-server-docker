import type { Found } from "./board-find.js";
import { eyeOf, leanAt } from "./eye.js";
import { flatColumns, flatHeights, flatRows, type FlatBoard, type Spot } from "./flat.js";
import { straightened } from "./lattice.js";
import { backwards, through } from "./plane.js";
import type { Pointed } from "./types.js";

export type Finger = { tip: Spot; joint: Spot; knuckle: Spot };

export const pointSettings = { pastTip: 0.2, above: 2.5, reach: 1.2, doubt: 0.5 } as const;

export function fingerOf(points: readonly { x: number; y: number }[], width: number, height: number): Finger | null {
  const [knuckle, joint, tip] = [points[6], points[7], points[8]];
  if (knuckle === undefined || joint === undefined || tip === undefined) return null;
  const at = (one: { x: number; y: number }): Spot => ({ x: one.x * width, y: one.y * height });
  return { tip: at(tip), joint: at(joint), knuckle: at(knuckle) };
}

export function pointedAt({ tip, joint }: Finger, found: Found): Spot {
  const { pastTip, above } = pointSettings;
  const end = straightened(found.lens, { x: tip.x + (tip.x - joint.x) * pastTip, y: tip.y + (tip.y - joint.y) * pastTip });
  const over = through(backwards(found.lens.h), end.x, end.y);
  const lean = leanAt(eyeOf(found.lens), over.x, over.y);
  return { x: over.x - lean.x * above, y: over.y - lean.y * above };
}

export function pointedHole(finger: Finger, found: Found, board: FlatBoard): Pointed {
  const { reach, doubt } = pointSettings;
  const at = pointedAt(finger, found);
  const near: { hole: string; gap: number }[] = [];
  flatRows.forEach((row, index) => {
    const off = row === "bn" || row === "bp" ? found.rails.top : row === "tn" || row === "tp" ? found.rails.bottom : { x: 0, y: 0 };
    for (let column = 1; column <= flatColumns[board]; column += 1) {
      const gap = Math.hypot(at.x - (column - 1 + off.x), at.y - (flatHeights[index] + off.y));
      if (gap < reach && !found.missing.includes(`${row}${column}`)) near.push({ hole: `${row}${column}`, gap });
    }
  });
  near.sort((a, b) => a.gap - b.gap);
  const [first, second] = near;
  if (first === undefined) return { holes: [], sure: false };
  return second === undefined || second.gap - first.gap > doubt ? { holes: [first.hole], sure: true } : { holes: [first.hole, second.hole], sure: false };
}
