import type { OutlinePiece, Spot } from "./paint.js";

export type Boxed = { id: string; min: Spot; max: Spot };
export const touching = 0.05;

export function lowOf(piece: Pick<OutlinePiece, "layers">): number {
  const first = piece.layers[0]?.z ?? 0;
  const next = piece.layers.find((layer) => layer.z > first)?.z;
  return next === undefined ? 0 : Math.max(0, first - (next - first));
}

export type Slice = { z: number; foot: number; loops: number[][]; last: boolean };

export function slicesOf(piece: Pick<OutlinePiece, "layers">, quick = false): Slice[] {
  const last = piece.layers.length - 1;
  let foot = lowOf(piece);
  let level = foot;
  return piece.layers.flatMap(({ z, loops }, at) => {
    if (quick && at % 3 !== 0 && at !== last) return [];
    if (z > level) [foot, level] = [level, z];
    return [{ z, foot, loops, last: at === last }];
  });
}

export function nearer(a: Boxed, b: Boxed, view: Spot): number {
  for (const axis of [2, 0, 1] as const) {
    if (Math.abs(view[axis]) < 0.02) continue;
    if (a.min[axis] >= b.max[axis] - touching) return Math.sign(view[axis]);
    if (b.min[axis] >= a.max[axis] - touching) return -Math.sign(view[axis]);
  }
  return 0;
}

function apartAtAll(a: Boxed, b: Boxed): boolean {
  return [0, 1, 2].some((axis) => (a.min[axis] as number) >= (b.max[axis] as number) - touching || (b.min[axis] as number) >= (a.max[axis] as number) - touching);
}

function around(some: readonly Boxed[]): Boxed {
  const pick = (choose: (...values: number[]) => number, side: "min" | "max") => [0, 1, 2].map((axis) => choose(...some.map((one) => one[side][axis] as number))) as Spot;
  return { id: some[0]?.id ?? "", min: pick(Math.min, "min"), max: pick(Math.max, "max") };
}

export function furthestFirst(pieces: readonly Boxed[], view: Spot): string[][] {
  let groups = pieces.map((one) => [one]);
  for (let joined = true; joined; ) {
    joined = false;
    for (let i = 0; i < groups.length && !joined; i += 1) for (let j = i + 1; j < groups.length && !joined; j += 1) {
      if (apartAtAll(around(groups[i] as Boxed[]), around(groups[j] as Boxed[]))) continue;
      groups = [...groups.filter((_, at) => at !== i && at !== j), [...(groups[i] as Boxed[]), ...(groups[j] as Boxed[])]];
      joined = true;
    }
  }
  const depth = (one: Boxed) => [0, 1, 2].reduce((sum, axis) => sum + (((one.min[axis] as number) + (one.max[axis] as number)) / 2) * (view[axis] as number), 0);
  const left = groups.map((some) => ({ some, box: around(some) })).sort((a, b) => depth(a.box) - depth(b.box));
  const out: string[][] = [];
  while (left.length > 0) {
    const at = Math.max(0, left.findIndex((one) => left.every((other) => other === one || nearer(one.box, other.box, view) <= 0)));
    out.push((left.splice(at, 1)[0] as { some: Boxed[] }).some.map((one) => one.id));
  }
  return out;
}
