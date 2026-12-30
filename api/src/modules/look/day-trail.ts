import type { DayMapView } from "../daymap/daymap.js";
import type { DrawnPoint } from "../daymap/draw.js";
import { cut } from "./parts.js";

export type TrailPiece = { k: "walk" | "ride" | "gap"; from: number; to: number; p: [number, number][] };
export type TrailPlace = { name: string; home: boolean; x: number; y: number };
export type Trail = { pieces: TrailPiece[]; places: TrailPlace[] };

export const trailMost = 240;
export const trailPlacesMost = 6;
export const trailPiecesMost = 60;
export const placeNameMost = 18;

function offLine(point: DrawnPoint, a: DrawnPoint, b: DrawnPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const along = Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (length * length)));
  return Math.hypot(point.x - a.x - along * dx, point.y - a.y - along * dy);
}

export function simpler(points: readonly DrawnPoint[], slack: number): DrawnPoint[] {
  if (points.length < 3) return [...points];
  const keep = new Set<number>([0, points.length - 1]);
  const spans: [number, number][] = [[0, points.length - 1]];
  while (spans.length > 0) {
    const [from, to] = spans.pop() as [number, number];
    let worst = -1;
    let far = slack;
    for (let index = from + 1; index < to; index++) {
      const off = offLine(points[index], points[from], points[to]);
      if (off > far) {
        far = off;
        worst = index;
      }
    }
    if (worst === -1) continue;
    keep.add(worst);
    spans.push([from, worst], [worst, to]);
  }
  return points.filter((_point, index) => keep.has(index));
}

export function piecesOf(drawing: readonly DrawnPoint[]): TrailPiece[] {
  const runs: DrawnPoint[][] = [];
  drawing.forEach((point, index) => {
    const last = runs.at(-1);
    if (last === undefined) runs.push([point]);
    else if (index === 1 || last.length === 1 || point.k === last[last.length - 1].k) last.push(point);
    else runs.push([last[last.length - 1], point]);
  });
  const whole = runs.filter((run) => run.length > 1);
  let slack = 2;
  let made = whole.map((run) => simpler(run, slack));
  while (made.reduce((sum, run) => sum + run.length, 0) > trailMost && slack < 40) {
    slack *= 1.5;
    made = whole.map((run) => simpler(run, slack));
  }
  return made
    .map((run) => ({ k: run[1].k, from: run[0].m, to: run[run.length - 1].m, p: run.map((point): [number, number] => [point.x, point.y]) }))
    .filter((piece) => piece.p.some(([x, y]) => Math.hypot(x - piece.p[0][0], y - piece.p[0][1]) >= 6))
    .slice(-trailPiecesMost);
}

export function trailOf(view: DayMapView, wanted: readonly string[]): Trail {
  const stays = new Map<string, { home: boolean; x: number; y: number; minutes: number }>();
  for (const stop of view.stops) {
    if (stop.x === null || stop.y === null) continue;
    const minutes = (stop.to ?? view.now ?? stop.from) - stop.from;
    const had = stays.get(stop.name);
    if (had === undefined) stays.set(stop.name, { home: stop.home, x: stop.x, y: stop.y, minutes });
    else had.minutes += minutes;
  }
  const places = [...stays].sort(([a, one], [b, two]) => Number(wanted.includes(b)) - Number(wanted.includes(a)) || Number(two.home) - Number(one.home) || two.minutes - one.minutes).slice(0, trailPlacesMost).map(([name, one]) => ({ name: cut(name, placeNameMost), home: one.home, x: one.x, y: one.y }));
  return { pieces: piecesOf(view.drawing), places };
}
