import type { Where } from "./scan.js";

export type Ring = { name: "low" | "middle" | "high" | "above"; from: number; to: number; places: number };
export type Place = { ring: number; at: number };
export type Coverage = readonly (readonly boolean[])[];
export type Look = { where: Where | null; at: number };
export type Hint = "mat" | "inside" | "closer" | "back" | "up" | "still" | "round" | "half" | "lower" | "higher" | "above" | "done";

export const rings: readonly Ring[] = [
  { name: "low", from: 16, to: 32, places: 14 },
  { name: "middle", from: 32, to: 56, places: 14 },
  { name: "high", from: 56, to: 78, places: 10 },
  { name: "above", from: 78, to: 91, places: 2 },
];
export const enough = 16;
export const all = rings.reduce((sum, ring) => sum + ring.places, 0);
export const farthest = 500;
export const nearest = 130;
export const fastest = 24;
export const fewestToCompare = 3;
export const recentMost = 24;
export const sharpShare = 0.8;

export function placeOf({ round, up }: Pick<Where, "round" | "up">): Place | null {
  const ring = rings.findIndex((one) => up >= one.from && up < one.to);
  if (ring < 0) return null;
  const { places } = rings[ring];
  return { ring, at: Math.floor(((((round % 360) + 360) % 360) / 360) * places) % places };
}

export function covered(kept: readonly Pick<Where, "round" | "up">[]): Coverage {
  const out = rings.map((ring) => new Array<boolean>(ring.places).fill(false));
  for (const one of kept) {
    const place = placeOf(one);
    if (place !== null) out[place.ring][place.at] = true;
  }
  return out;
}

const hasRoom = (have: Coverage, place: Place): boolean => !have[place.ring][place.at];
const ringHasRoom = (have: Coverage, ring: number): boolean => have[ring].includes(false);

export function wanted(have: Coverage, where: Pick<Where, "round" | "up">): boolean {
  const place = placeOf(where);
  return place !== null && hasRoom(have, place);
}

export function wellPlaced(where: Where): boolean {
  return where.inside && where.far <= farthest && where.far >= nearest && placeOf(where) !== null;
}

export function turnBetween(a: Pick<Where, "round" | "up">, b: Pick<Where, "round" | "up">): number {
  const rad = Math.PI / 180;
  const cos = Math.sin(a.up * rad) * Math.sin(b.up * rad) + Math.cos(a.up * rad) * Math.cos(b.up * rad) * Math.cos((a.round - b.round) * rad);
  return Math.acos(Math.min(1, Math.max(-1, cos))) / rad;
}

export function steady(last: Look | null, now: Look): boolean {
  if (last === null || last.where === null || now.where === null) return false;
  const seconds = (now.at - last.at) / 1000;
  if (seconds <= 0 || seconds > 1.5) return false;
  const shift = (Math.abs(now.where.far - last.where.far) / Math.max(1, now.where.far)) * (180 / Math.PI);
  return Math.max(turnBetween(last.where, now.where), shift) / seconds <= fastest;
}

export function middling(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 0 : sorted[Math.floor((sorted.length - 1) / 2)];
}

export function sharpEnough(recent: readonly number[], sharp: number): boolean {
  return recent.length >= fewestToCompare && sharp >= middling(recent) * sharpShare;
}

const centreOf = ({ ring, at }: Place): number => ((at + 0.5) / rings[ring].places) * 360;
const roundApart = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

export function nextPlace(have: Coverage, where: Pick<Where, "round" | "up"> | null): Place | null {
  const here = where === null ? null : placeOf(where);
  const ring = here !== null && ringHasRoom(have, here.ring) ? here.ring : rings.findIndex((_one, index) => ringHasRoom(have, index));
  if (ring < 0) return null;
  const from = where === null ? 0 : where.round;
  let best: Place | null = null;
  for (let at = 0; at < rings[ring].places; at += 1) {
    const place = { ring, at };
    if (!hasRoom(have, place)) continue;
    if (best === null || roundApart(centreOf(place), from) < roundApart(centreOf(best), from)) best = place;
  }
  return best;
}

export function hintFor(have: Coverage, where: Where | null, good: boolean): Hint {
  const next = nextPlace(have, where);
  if (next === null) return "done";
  if (where === null) return "mat";
  if (where.far > farthest) return "closer";
  if (!where.inside) return where.far < 200 ? "back" : "inside";
  if (where.far < nearest) return "back";
  const here = placeOf(where);
  if (here === null) return "up";
  if (hasRoom(have, here)) return good ? "round" : "still";
  if (next.ring === here.ring) return rings[here.ring].name === "above" ? "half" : "round";
  if (rings[next.ring].name === "above") return "above";
  return next.ring > here.ring ? "higher" : "lower";
}

export function createCalm<T>(first: T, times: number): (now: T) => T {
  let shown = first;
  let waiting = first;
  let count = 0;
  return (now) => {
    if (now === shown) {
      count = 0;
      waiting = shown;
      return shown;
    }
    count = now === waiting ? count + 1 : 1;
    waiting = now;
    if (count >= times) {
      shown = now;
      count = 0;
    }
    return shown;
  };
}
