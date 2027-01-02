import { through, times } from "../scan/sums.js";
import type { Seen } from "./follow.js";
import { blobsIn, differs, looksAway } from "./moving.js";
import { corners, type Eye, eyeFor, type Grey, pairsBetween, sheetBetween, stackOf, turnBetween } from "./steady.js";

const still = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function undone(h: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, i, j] = h;
  const out = [e * j - f * i, c * i - b * j, b * f - c * e, f * g - d * j, a * j - c * g, c * d - a * f, d * i - e * g, b * g - a * i, a * e - b * d];
  return out.map((value) => value / out[8]);
}

const levelled = (h: number[]): number[] => h.map((value) => value / h[8]);

export type Watched = { width: number; height: number; times: number[]; sheets: number[][]; frames: Seen[][] };

export function createWatch(width: number, height: number) {
  const eye: Eye = eyeFor(width, height);
  const reach = looksAway[looksAway.length - 1];
  const held = new Map<number, Grey[]>();
  const out: Watched = { width, height, times: [], sheets: [], frames: [] };

  const look = (n: number): void => {
    const now = held.get(n);
    if (now === undefined) return;
    const back = undone(out.sheets[n]);
    const others = looksAway.flatMap((by) => {
      const other = held.get(n + by);
      return other === undefined ? [] : [{ grey: other[0], sheet: levelled(times(out.sheets[n + by], back)) }];
    });
    out.frames[n] = blobsIn(differs(now[0], others), now[0]).map((blob) => {
      const at = through(back, blob.x, blob.y);
      return { ...blob, frame: n, X: at.x, Y: at.y };
    });
  };

  return {
    add(grey: Grey, seconds: number): void {
      const n = out.times.length;
      const stack = stackOf(grey);
      const was = held.get(n - 1);
      if (was === undefined) out.sheets.push(still);
      else {
        const pairs = pairsBetween(was, stack, corners(was[0]));
        const step = sheetBetween(pairs, eye, turnBetween(eye, pairs).turn).sheet;
        out.sheets.push(levelled(times(step, out.sheets[n - 1])));
      }
      out.times.push(seconds);
      out.frames.push([]);
      held.set(n, stack);
      look(n - reach);
      held.delete(n - reach * 2 - 1);
    },
    end(): Watched {
      for (let n = Math.max(0, out.times.length - reach); n < out.times.length; n += 1) look(n);
      held.clear();
      return out;
    },
  };
}
