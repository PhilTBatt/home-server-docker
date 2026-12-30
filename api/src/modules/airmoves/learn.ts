export type Reading = readonly [number, number, number];
export type Felt = readonly Reading[];
export type Taught = { id: string; takes: readonly Felt[] };
export type Guess = { is: string | null; near: string | null; far: number; next: number };
export type Learnt = { guess(felt: Felt): Guess; alike: [string, string][] };

export const points = 32;
export const quietEdge = 7;
export const stillUnder = 0.08;
export const warpMost = 5;
export const clearlyNearer = 0.72;
export const farthest = 0.65;
const oneG = 50;
const holdKept = 0.4;
const sizeEvened = 0.7;
const sizeLeast = 0.15;

type Shape = Float64Array;

export function trimmed(felt: Felt): Felt {
  const quiet = (one: Reading, edge: Reading): boolean => Math.hypot(one[0] - edge[0], one[1] - edge[1], one[2] - edge[2]) <= quietEdge;
  const first = felt[0], last = felt.at(-1);
  if (first === undefined || last === undefined) return felt;
  let from = 0, to = felt.length;
  while (from < to && quiet(felt[from] as Reading, first)) from += 1;
  while (to > from && quiet(felt[to - 1] as Reading, last)) to -= 1;
  return felt.slice(Math.max(0, from - 2), Math.min(felt.length, to + 2));
}

export function evenly(felt: Felt, many: number): number[][] {
  const last = felt.length - 1;
  return Array.from({ length: many }, (_, at) => {
    const where = (at * last) / (many - 1);
    const low = Math.floor(where), share = where - low;
    const a = felt[low] as Reading, b = felt[Math.min(last, low + 1)] as Reading;
    return a.map((one, axis) => one * (1 - share) + (b[axis] as number) * share);
  });
}

function measured(felt: Felt): { shape: Shape; size: number } {
  const even = evenly(trimmed(felt), points).map((one) => one.map((value) => value / oneG));
  const rest = [0, 1, 2].map((axis) => even.reduce((sum, one) => sum + (one[axis] as number), 0) / points);
  const size = Math.sqrt(even.reduce((sum, one) => sum + one.reduce((all, value, axis) => all + (value - (rest[axis] as number)) ** 2, 0), 0) / points);
  const by = (size + sizeLeast) ** -sizeEvened;
  return { size, shape: Float64Array.from(even.flatMap((one) => one.map((value, axis) => (value - (rest[axis] as number)) * by + holdKept * (rest[axis] as number)))) };
}

export const shapeOf = (felt: Felt): Shape => measured(felt).shape;
export const isStill = (felt: Felt): boolean => felt.length < 2 || measured(felt).size < stillUnder;

export function apart(a: Shape, b: Shape): number {
  let row = new Float64Array(points + 1).fill(Infinity);
  row[0] = 0;
  for (let i = 1; i <= points; i += 1) {
    const next = new Float64Array(points + 1).fill(Infinity);
    for (let j = Math.max(1, i - warpMost); j <= Math.min(points, i + warpMost); j += 1) {
      const x = (a[i * 3 - 3] as number) - (b[j * 3 - 3] as number), y = (a[i * 3 - 2] as number) - (b[j * 3 - 2] as number), z = (a[i * 3 - 1] as number) - (b[j * 3 - 1] as number);
      next[j] = Math.sqrt(x * x + y * y + z * z) + Math.min(row[j] as number, row[j - 1] as number, next[j - 1] as number);
    }
    row = next;
  }
  return (row[points] as number) / points;
}

export function learn(taught: readonly Taught[]): Learnt {
  const known = taught.map(({ id, takes }) => ({ id, shapes: takes.map(shapeOf) })).filter(({ shapes }) => shapes.length > 0);
  const nearest = (shape: Shape, shapes: readonly Shape[]): number => shapes.reduce((least, one) => (one === shape ? least : Math.min(least, apart(shape, one))), Infinity);
  const mixes = (one: readonly Shape[], other: readonly Shape[]): boolean => one.length > 1 && one.filter((shape) => nearest(shape, one) >= clearlyNearer * nearest(shape, other)).length * 2 >= one.length;
  const alike = known.flatMap((one, at) => known.slice(at + 1).filter((other) => mixes(one.shapes, other.shapes) || mixes(other.shapes, one.shapes)).map((other): [string, string] => [one.id, other.id]));
  return {
    alike,
    guess(felt) {
      if (isStill(felt)) return { is: null, near: null, far: Infinity, next: Infinity };
      const shape = shapeOf(felt);
      const ranked = known.map(({ id, shapes }) => ({ id, far: nearest(shape, shapes) })).sort((a, b) => a.far - b.far);
      const best = ranked[0];
      if (best === undefined) return { is: null, near: null, far: Infinity, next: Infinity };
      const next = ranked[1]?.far ?? Infinity;
      return { is: best.far <= farthest && best.far < clearlyNearer * next ? best.id : null, near: best.id, far: best.far, next };
    },
  };
}
