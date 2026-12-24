import type { TrailPoint } from "../location/location.js";
import { decideAccuracy } from "../location/places.js";
import { metresBetween } from "../location/fix.js";

export type LegKind = "walk" | "ride" | "gap";
export type DrawnPoint = { m: number; x: number; y: number; k: LegKind };
export type Leg = { kind: "walk" | "ride"; from: number; to: number; metres: number };

export const drawWidth = 1000;
export const drawHeight = 560;
export const drawPadding = 48;
export const leastSpanMetres = 400;
export const rideMetresPerSecond = 7;
export const stillMetresPerSecond = 0.5;
export const gapMs = 20 * 60_000;
export const leastStepUnits = 3;
export const mostDrawn = 800;
export const mergeGapMinutes = 10;
export const leastLegMinutes = 2;
export const rideEarlyMinutes = 10;
export const rideLateMinutes = 45;
export const rideChangeMinutes = 30;

export function minuteOf(at: number, midnight: number): number {
  return Math.round(((at - midnight) / 60_000) * 10) / 10;
}

export function usable(points: readonly TrailPoint[]): TrailPoint[] {
  return points.filter((point) => point.acc <= decideAccuracy);
}

function speedOf(from: TrailPoint, to: TrailPoint): number {
  if (to.vel !== null) return to.vel;
  const seconds = (to.at - from.at) / 1000;
  return seconds <= 0 ? 0 : metresBetween(from, to) / seconds;
}

export function kindOf(from: TrailPoint, to: TrailPoint): LegKind {
  if (to.at - from.at > gapMs) return "gap";
  return speedOf(from, to) >= rideMetresPerSecond ? "ride" : "walk";
}

export function drawTrail(points: readonly TrailPoint[], midnight: number): DrawnPoint[] {
  const good = usable(points);
  if (good.length === 0) return [];
  const lat0 = good.reduce((sum, point) => sum + point.lat, 0) / good.length;
  const across = Math.cos((lat0 * Math.PI) / 180) * 111_320;
  const down = 110_540;
  const xs = good.map((point) => point.lon * across);
  const ys = good.map((point) => -point.lat * down);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(leastSpanMetres, maxX - minX);
  const spanY = Math.max(leastSpanMetres, maxY - minY);
  const scale = Math.min((drawWidth - 2 * drawPadding) / spanX, (drawHeight - 2 * drawPadding) / spanY);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const drawn: DrawnPoint[] = [];
  good.forEach((point, index) => {
    const x = Math.round(drawWidth / 2 + (xs[index] - midX) * scale);
    const y = Math.round(drawHeight / 2 + (ys[index] - midY) * scale);
    const k: LegKind = index === 0 ? "walk" : kindOf(good[index - 1], point);
    const before = drawn.at(-1);
    if (before !== undefined && before.k === k && index !== good.length - 1 && Math.hypot(before.x - x, before.y - y) < leastStepUnits) return;
    drawn.push({ m: minuteOf(point.at, midnight), x, y, k });
  });
  if (drawn.length <= mostDrawn) return drawn;
  const step = drawn.length / mostDrawn;
  const kept = Array.from({ length: mostDrawn - 1 }, (_, index) => drawn[Math.floor(index * step)]);
  return [...kept, drawn[drawn.length - 1]];
}

export function legsOf(points: readonly TrailPoint[], midnight: number, inside: (minute: number) => boolean = () => false): Leg[] {
  const good = usable(points);
  const legs: Leg[] = [];
  for (let index = 1; index < good.length; index++) {
    const kind = kindOf(good[index - 1], good[index]);
    if (kind === "gap" || speedOf(good[index - 1], good[index]) < stillMetresPerSecond) continue;
    if (inside(minuteOf(good[index - 1].at, midnight)) && inside(minuteOf(good[index].at, midnight))) continue;
    const from = minuteOf(good[index - 1].at, midnight);
    const to = minuteOf(good[index].at, midnight);
    const metres = metresBetween(good[index - 1], good[index]);
    const last = legs.at(-1);
    if (last !== undefined && last.kind === kind && from - last.to <= mergeGapMinutes) {
      last.to = to;
      last.metres += metres;
    } else legs.push({ kind, from, to, metres });
  }
  return legs.filter((leg) => leg.to - leg.from >= leastLegMinutes).map((leg) => ({ ...leg, metres: Math.round(leg.metres) }));
}

export function rideAround(legs: readonly Leg[], minute: number): Leg | null {
  const rides = legs.filter((leg) => leg.kind === "ride" && leg.from >= minute - rideEarlyMinutes && leg.from <= minute + rideLateMinutes);
  const first = rides[0];
  if (first === undefined) return null;
  const whole = { ...first };
  for (const leg of rides.slice(1)) {
    if (leg.from - whole.to > rideChangeMinutes) break;
    whole.to = leg.to;
    whole.metres += leg.metres;
  }
  return whole;
}

export function pointAt(drawn: readonly DrawnPoint[], minute: number): { x: number; y: number } | null {
  if (drawn.length === 0) return null;
  const at = drawn.findIndex((point) => point.m >= minute);
  if (at === -1) return { x: drawn[drawn.length - 1].x, y: drawn[drawn.length - 1].y };
  return { x: drawn[at].x, y: drawn[at].y };
}
