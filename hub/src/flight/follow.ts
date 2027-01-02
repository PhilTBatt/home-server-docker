import type { Blob } from "./moving.js";

export type Seen = Blob & { frame: number; X: number; Y: number };
export type Track = { spots: Seen[]; start: number; landed: number };

const gapMost = 3;
const fewest = 7;
const waysKept = 8;

type Step = { from: Seen; to: Seen; score: number; before: Step | null };

const sizeOf = (blob: Blob): number => Math.sqrt(blob.size);
const across = (a: Seen, b: Seen): number => Math.hypot(b.X - a.X, b.Y - a.Y);

function worth(to: Seen, moved: number): number {
  return Math.min(1, moved / 1.5) * Math.min(1, to.strength / 24) - (moved < 0.5 ? 0.25 : 0);
}

function best(frames: readonly Seen[][], first: number, end: number, tall: number): Step | null {
  const fast = tall * 0.16;
  const kept = new Map<Seen, Step[]>();
  let top: Step | null = null;
  for (let n = first; n < end; n += 1) for (const to of frames[n]) {
    const mine: Step[] = [];
    for (let gap = 1; gap <= gapMost && n - gap >= first; gap += 1) for (const from of frames[n - gap]) {
      const moved = across(from, to) / gap;
      if (moved > fast) continue;
      const grown = Math.abs(Math.log(sizeOf(to) / sizeOf(from)));
      if (grown > 0.9) continue;
      const alone = worth(to, moved) - grown * 0.8 - (gap - 1) * 0.5;
      let score = alone - 0.5;
      let before: Step | null = null;
      for (const was of kept.get(from) ?? []) {
        const wide = was.to.frame - was.from.frame;
        const jerk = Math.hypot((to.X - from.X) / gap - (from.X - was.from.X) / wide, (to.Y - from.Y) / gap - (from.Y - was.from.Y) / wide);
        const cost = jerk / (2 + moved * 0.45);
        if (cost > 2.4) continue;
        const all = was.score + alone - cost * 0.7;
        if (all > score) {
          score = all;
          before = was;
        }
      }
      if (mine.length === waysKept && score <= mine[waysKept - 1].score) continue;
      const step: Step = { from, to, score, before };
      mine.push(step);
      mine.sort((a, b) => b.score - a.score);
      if (mine.length > waysKept) mine.pop();
      if (top === null || score > top.score) top = step;
    }
    kept.set(to, mine);
  }
  return top;
}

function walked(last: Step): Seen[] {
  const out = [last.to];
  for (let step: Step | null = last; step !== null; step = step.before) out.push(step.from);
  return out.reverse();
}

function speedOver(spots: readonly Seen[], a: number, b: number): number {
  const from = spots[Math.max(0, a)];
  const to = spots[Math.min(spots.length - 1, b)];
  return to.frame === from.frame ? 0 : across(from, to) / (to.frame - from.frame);
}

export function touchdown(spots: readonly Seen[]): number {
  const last = spots.length - 1;
  const lowest = Math.max(...spots.map((spot) => spot.Y));
  const fall = Math.max(8, lowest - Math.min(...spots.map((spot) => spot.Y)));
  const down = (a: number, b: number): number => (spots[b].Y - spots[a].Y) / Math.max(1, spots[b].frame - spots[a].frame);
  const speeds = spots.slice(1).map((_, n) => speedOver(spots, n, n + 1)).sort((a, b) => a - b);
  const usual = speeds[speeds.length >> 1];
  for (let n = Math.max(3, Math.floor(last * 0.3)); n <= last - 2; n += 1) {
    const before = down(n - 3, n);
    const after = down(n, Math.min(last, n + 3));
    if (before > usual * 0.35 && before > 1 && after < before * 0.3 && spots[n].Y >= lowest - fall * 0.15) return n;
  }
  for (let n = last; n > 3; n -= 1) if (speedOver(spots, n - 2, n) > Math.max(0.8, usual * 0.3)) return n;
  return last;
}

const atEdge = (spot: Seen, wide: number, tall: number): boolean => spot.left <= 1 || spot.top <= 1 || spot.right >= wide - 2 || spot.bottom >= tall - 2;

export function flightsIn(frames: readonly Seen[][], wide: number, high: number, most = 12): Track[] {
  const tall = Math.max(wide, high);
  const left = frames.map((spots) => [...spots]);
  const out: Track[] = [];
  const stretch = (first: number, end: number) => ({ first, end, top: best(left, first, end, tall) });
  let stretches = [stretch(0, left.length)];
  for (let turn = 0; turn < most * 3 && out.length < most; turn += 1) {
    const here = stretches.reduce((most_, one) => ((one.top?.score ?? 0) > (most_.top?.score ?? 0) ? one : most_));
    const { top } = here;
    if (top === null || top.score < 3) break;
    const spots = walked(top);
    const taken = new Set(spots);
    left.forEach((list, n) => (left[n] = list.filter((spot) => !taken.has(spot))));
    const others = stretches.filter((one) => one !== here);
    const far = Math.max(...spots.map((spot) => across(spots[0], spot)));
    const landed = touchdown(spots);
    if (spots.length < fewest || far < tall * 0.12 || landed < fewest - 2 || spots.filter((spot) => atEdge(spot, wide, high)).length > spots.length * 0.6) {
      stretches = [...others, stretch(here.first, here.end)];
      continue;
    }
    const from = Math.max(here.first, spots[0].frame - 2);
    const to = Math.min(here.end, spots[spots.length - 1].frame + 3);
    for (let n = from; n < to; n += 1) left[n] = [];
    stretches = [...others, stretch(here.first, from), stretch(to, here.end)];
    out.push({ spots, start: 0, landed });
  }
  return out.sort((a, b) => a.spots[0].frame - b.spots[0].frame);
}
