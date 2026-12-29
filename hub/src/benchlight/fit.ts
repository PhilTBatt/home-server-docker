import { backwards, planeFrom, through, type Pair } from "../benchcam/plane.js";
import type { Spot } from "../benchcam/flat.js";

export type Fit = { h: number[]; used: Pair[]; off: number };

const mostTries = 1_500;

export function gapOf(h: readonly number[], { from, to }: Pair): number {
  const at = through(h, from.x, from.y);
  return Math.hypot(at.x - to.x, at.y - to.y);
}

function spreadOut(spots: readonly Spot[]): boolean {
  const x = spots.reduce((sum, one) => sum + one.x, 0) / spots.length;
  const y = spots.reduce((sum, one) => sum + one.y, 0) / spots.length;
  let [xx, xy, yy] = [0, 0, 0];
  for (const one of spots) {
    xx += (one.x - x) ** 2;
    xy += (one.x - x) * (one.y - y);
    yy += (one.y - y) ** 2;
  }
  return xx + yy > 0 && (xx * yy - xy * xy) / (xx + yy) ** 2 > 0.01;
}

export function fitMost(pairs: readonly Pair[], within: number, least: number, share: number): Fit | null {
  if (pairs.length < least) return null;
  const count = pairs.length;
  const all = (count * (count - 1) * (count - 2) * (count - 3)) / 24;
  const stride = Math.max(1, Math.ceil(all / mostTries));
  let best: Pair[] = [];
  let bestGap = Infinity;
  let turn = 0;
  for (let a = 0; a < count; a += 1) {
    for (let b = a + 1; b < count; b += 1) {
      for (let c = b + 1; c < count; c += 1) {
        for (let d = c + 1; d < count; d += 1) {
          turn += 1;
          if (turn % stride !== 0) continue;
          const four = [pairs[a], pairs[b], pairs[c], pairs[d]] as Pair[];
          if (!spreadOut(four.map((one) => one.from)) || !spreadOut(four.map((one) => one.to))) continue;
          const h = planeFrom(four);
          if (h === null) continue;
          const near = pairs.filter((one) => gapOf(h, one) <= within);
          const gap = near.reduce((sum, one) => sum + gapOf(h, one), 0);
          if (near.length > best.length || (near.length === best.length && gap < bestGap)) {
            best = near;
            bestGap = gap;
          }
        }
      }
    }
  }
  if (best.length < least || best.length < count * share) return null;
  const h = planeFrom(best);
  if (h === null || backwards(h).some((one) => !Number.isFinite(one))) return null;
  const gaps = best.map((one) => gapOf(h, one));
  if (Math.max(...gaps) > within * 1.5) return null;
  return { h, used: best, off: gaps.reduce((sum, one) => sum + one, 0) / gaps.length };
}
