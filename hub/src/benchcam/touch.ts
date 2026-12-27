import type { Found } from "./board-find.js";
import { flatColumns, flatHeights, flatRows, type Spot } from "./flat.js";
import { straightened } from "./lattice.js";
import { backwards, through } from "./plane.js";
import type { Pointed } from "./types.js";

export const touchReach = 0.8;
export const touchDoubt = 0.22;

export function touchedHole(at: Spot, found: Found): Pointed {
  const flat = straightened(found.lens, at);
  const spot = through(backwards(found.lens.h), flat.x, flat.y);
  const near: { hole: string; gap: number }[] = [];
  flatRows.forEach((row, index) => {
    const off = row === "bn" || row === "bp" ? found.rails.top : row === "tn" || row === "tp" ? found.rails.bottom : { x: 0, y: 0 };
    const over = Math.round(spot.x - off.x);
    for (const x of [over - 1, over, over + 1]) {
      const hole = `${row}${x + 1}`;
      const gap = Math.hypot(spot.x - x - off.x, spot.y - (flatHeights[index] as number) - off.y);
      if (x >= 0 && x < flatColumns[found.board] && gap < touchReach && !found.missing.includes(hole)) near.push({ hole, gap });
    }
  });
  near.sort((left, right) => left.gap - right.gap);
  const [first, second] = near;
  if (first === undefined) return { holes: [], sure: false };
  return second === undefined || second.gap - first.gap > touchDoubt ? { holes: [first.hole], sure: true } : { holes: [first.hole, second.hole], sure: false };
}
