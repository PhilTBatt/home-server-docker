import { canDraw3d } from "./can-3d.js";
import { resistorBands } from "./geometry.js";
import { catalogue, columnsOf, holeAt, holesOf, picoPins, type Board, type Circuit, type Hole, type Part } from "./model.js";

export { canDraw3d };

export type Vec = readonly [number, number, number];
export type Shape = "box" | "cylinder" | "sphere" | "half" | "bulb" | "tube" | "flat" | "holes" | "decal";
export type Finish = "matte" | "gloss" | "metal";
export type Solid = {
  id: string;
  part: string | null;
  role: string;
  kind: Shape;
  at: Vec;
  size: Vec;
  colour: string;
  finish: Finish;
  axis?: Vec;
  turn?: number;
  path?: Vec[];
  spots?: Vec[];
  tip?: Vec;
  hole?: Hole;
  text?: string;
  index?: number;
};
export type Bounds = { min: Vec; max: Vec };
export type Orbit = { theta: number; phi: number; radius: number; x: number; z: number };
export type Lens = { fov: number; aspect: number };
export type TubeMesh = { positions: number[]; normals: number[]; indices: number[]; owner: number[] };

export const pitchMm = 2.54;
export const boardTop = 9.6;
export const boardDepth = 55;
export const homeOrbit: { theta: number; phi: number; others: readonly number[]; tall: readonly { theta: number; phi: number }[] } = { theta: -0.5, phi: 0.82, others: [-0.9, -1.25], tall: [{ theta: -1.45, phi: 0.8 }, { theta: -1.7, phi: 0.8 }] };
export const orbitLimits = { leastPhi: 0.08, mostPhi: 1.42, leastRadius: 28, mostZoomOut: 2.2 } as const;
export const pressTravel = 1.25;
export const wireGap = 1.6;
export const picoPinNames: readonly string[] = picoPins.map((pin) => pin.name);
export const imuPinNames: readonly string[] = catalogue.imu.legs.map((leg) => leg.toUpperCase());

export const wireHex: Readonly<Record<string, string>> = { red: "#d9382e", black: "#262a30", blue: "#2f6fe0", green: "#2f9e4f", yellow: "#e8c21f", orange: "#ef7f1a", white: "#eef1f4", purple: "#8f55c8" };
export const ledHex: Readonly<Record<string, string>> = { red: "#e23b30", yellow: "#f0c62d", green: "#35b04c", blue: "#3b7df0", white: "#eef2f5" };
const bandHex: Readonly<Record<string, string>> = { black: "#1b1b1b", brown: "#7a4a21", red: "#d8372d", orange: "#ef7d1a", yellow: "#f2d21c", green: "#3c9d4b", blue: "#2f63c9", violet: "#8b4fc0", grey: "#8c8c8c", white: "#f6f6f6", gold: "#c9a23c", silver: "#b9bec4" };
const steel = "#b4bac2";
const tin = "#c9ced6";
const gold = "#d1a941";
const ink = "#17181b";

export function boardWidth(board: Board): number {
  return board === "full" ? 165 : 83;
}

export function holeSpot(board: Board, hole: Hole): Vec {
  const at = holeAt(hole);
  return [(at.x - (columnsOf(board) + 1) / 2) * pitchMm, boardTop, (at.y - 8.5) * pitchMm];
}

function plus(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function minus(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function times(a: Vec, by: number): Vec {
  return [a[0] * by, a[1] * by, a[2] * by];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function lengthOf(a: Vec): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function unit(a: Vec, fallback: Vec = [1, 0, 0]): Vec {
  const length = lengthOf(a);
  return length < 1e-9 ? fallback : times(a, 1 / length);
}

function mean(points: readonly Vec[]): Vec {
  let sum: Vec = [0, 0, 0];
  for (const point of points) sum = plus(sum, point);
  return times(sum, 1 / Math.max(1, points.length));
}

function high(point: Vec, y: number): Vec {
  return [point[0], y, point[2]];
}

function yaw(along: Vec): number {
  return Math.atan2(-along[2], along[0]);
}

function sideOf(along: Vec): Vec {
  return [-along[2], 0, along[0]];
}

export function bent(points: readonly Vec[], radius: number): Vec[] {
  const out: Vec[] = [points[0] as Vec];
  for (let index = 1; index < points.length - 1; index += 1) {
    const before = points[index - 1] as Vec;
    const corner = points[index] as Vec;
    const after = points[index + 1] as Vec;
    const back = minus(before, corner);
    const on = minus(after, corner);
    const reach = Math.min(radius, lengthOf(back) / 2, lengthOf(on) / 2);
    if (reach < 1e-6) {
      out.push(corner);
      continue;
    }
    const from = plus(corner, times(unit(back), reach));
    const to = plus(corner, times(unit(on), reach));
    for (let step = 0; step <= 4; step += 1) {
      const t = step / 4;
      out.push(plus(plus(times(from, (1 - t) * (1 - t)), times(corner, 2 * t * (1 - t))), times(to, t * t)));
    }
  }
  out.push(points[points.length - 1] as Vec);
  return out;
}

export function arc(from: Vec, to: Vec, peak: number, squeeze = 0): Vec[] {
  const steps = Math.round(Math.min(30, Math.max(12, 10 + lengthOf(minus(to, from)) / 3)));
  const lift = (peak - 0.125 * (from[1] + to[1])) / 0.75;
  const one = high(plus(from, times(minus(to, from), squeeze)), lift);
  const two = high(plus(to, times(minus(from, to), squeeze)), lift);
  const out: Vec[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const s = 1 - t;
    out.push(step === 0 ? from : step === steps ? to : plus(plus(times(from, s * s * s), times(one, 3 * s * s * t)), plus(times(two, 3 * s * t * t), times(to, t * t * t))));
  }
  return out;
}

export function wireRise(length: number): number {
  return 5 + 34 * (1 - Math.exp(-length / 55));
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function segmentGap(p1: Vec, q1: Vec, p2: Vec, q2: Vec): number {
  const d1 = minus(q1, p1);
  const d2 = minus(q2, p2);
  const r = minus(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  let s = 0;
  let t = 0;
  if (a <= 1e-12 && e <= 1e-12) return lengthOf(r);
  if (a <= 1e-12) t = clamp01(f / e);
  else {
    const c = dot(d1, r);
    if (e <= 1e-12) s = clamp01(-c / a);
    else {
      const b = dot(d1, d2);
      const denominator = a * e - b * b;
      s = denominator > 1e-12 ? clamp01((b * f - c * e) / denominator) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }
  return lengthOf(minus(plus(p1, times(d1, s)), plus(p2, times(d2, t))));
}

type Boxed = { path: readonly Vec[]; min: Vec; max: Vec };

function boxed(path: readonly Vec[]): Boxed {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const point of path) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis] as number, point[axis] as number);
      max[axis] = Math.max(max[axis] as number, point[axis] as number);
    }
  }
  return { path, min: min as unknown as Vec, max: max as unknown as Vec };
}

function apart(a: { min: Vec; max: Vec }, b: { min: Vec; max: Vec }, margin: number): boolean {
  for (let axis = 0; axis < 3; axis += 1) if ((a.min[axis] as number) - margin > (b.max[axis] as number) || (b.min[axis] as number) - margin > (a.max[axis] as number)) return true;
  return false;
}

export function pathGap(a: readonly Vec[], b: readonly Vec[], enough = Infinity): number {
  const one = boxed(a);
  const two = boxed(b);
  let least = Infinity;
  if (apart(one, two, Math.min(enough, 1e6))) return least;
  for (let i = 0; i < a.length - 1; i += 1) {
    const p = a[i] as Vec;
    const q = a[i + 1] as Vec;
    const piece = { min: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])] as Vec, max: [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])] as Vec };
    if (apart(piece, two, Math.min(least, enough))) continue;
    for (let j = 0; j < b.length - 1; j += 1) {
      const gap = segmentGap(p, q, b[j] as Vec, b[j + 1] as Vec);
      if (gap < least) {
        least = gap;
        if (least < enough * 0.25 && Number.isFinite(enough)) return least;
      }
    }
  }
  return least;
}

export function leaned(path: readonly Vec[], lean: number): Vec[] {
  if (lean === 0 || path.length < 3) return [...path];
  const from = path[0] as Vec;
  const to = path[path.length - 1] as Vec;
  const axis = unit(minus(to, from));
  const cos = Math.cos(lean);
  const sin = Math.sin(lean);
  return path.map((point, index) => {
    if (index === 0) return from;
    if (index === path.length - 1) return to;
    const from0 = minus(point, from);
    return plus(from, plus(plus(times(from0, cos), times(cross(axis, from0), sin)), times(axis, dot(axis, from0) * (1 - cos))));
  });
}

const wireShapes: readonly { lift: number; lean: number; squeeze: number }[] = [0, 0.3, -0.25]
  .flatMap((squeeze) => [1, 1.2, 0.82, 1.4, 0.68, 1.65, 1.95, 2.3].flatMap((lift) => [0, 0.3, -0.3, 0.55, -0.55, 0.8, -0.8].map((lean) => ({ lift, lean, squeeze }))))
  .map((shape, order) => ({ ...shape, order, cost: 1.6 * Math.abs(Math.log(shape.lift)) + 1.2 * Math.abs(shape.lean) + 1.5 * Math.abs(shape.squeeze) }))
  .sort((left, right) => left.cost - right.cost || left.order - right.order)
  .map(({ lift, lean, squeeze }) => ({ lift, lean, squeeze }));

export function routeWires(ends: readonly (readonly [Vec, Vec])[], fixed: readonly (readonly Vec[])[]): Vec[][] {
  const paths: Vec[][] = [];
  for (const [from, to] of ends) paths.push(routeWire(from, to, [...fixed, ...paths]).path);
  for (let pass = 0; pass < 3; pass += 1) {
    let moved = false;
    ends.forEach(([from, to], index) => {
      const others = [...fixed, ...paths.filter((_, other) => other !== index)];
      const mine = paths[index] as Vec[];
      if (others.every((other) => pathGap(mine, other, wireGap) >= wireGap)) return;
      const next = routeWire(from, to, others);
      const before = Math.min(...others.map((other) => pathGap(mine, other, wireGap)));
      if (next.gap > before) {
        paths[index] = next.path;
        moved = true;
      }
    });
    if (!moved) break;
  }
  return paths;
}

export function routeWire(from: Vec, to: Vec, others: readonly (readonly Vec[])[]): { path: Vec[]; gap: number } {
  const rise = wireRise(lengthOf(minus(to, from)));
  let best: { path: Vec[]; gap: number } | null = null;
  const reach = boxed([from, to, high(mean([from, to]), boardTop + rise * 1.8)]);
  const near = others.filter((other) => !apart(boxed(other), reach, rise * 1.6 + wireGap));
  for (const shape of wireShapes) {
    const path = leaned(arc(from, to, boardTop + Math.max(3, rise * shape.lift), shape.squeeze), shape.lean);
    let gap = Infinity;
    for (const other of near) {
      gap = Math.min(gap, pathGap(path, other, wireGap));
      if (gap < wireGap) break;
    }
    if (gap >= wireGap) return { path, gap };
    if (best === null || gap > best.gap) best = { path, gap };
  }
  return best as { path: Vec[]; gap: number };
}

export function decalCorners(solid: Solid): Vec[] {
  const [origin, across, down] = (solid.spots ?? [solid.at, solid.at, solid.at]) as [Vec, Vec, Vec];
  return [origin, across, down, minus(plus(across, down), origin)];
}

export function boundsOf(solid: Solid): Bounds {
  if ((solid.kind === "tube" && solid.path) || (solid.kind === "holes" && solid.spots) || solid.kind === "decal") {
    const points = solid.kind === "decal" ? decalCorners(solid) : ((solid.kind === "tube" ? solid.path : solid.spots) as Vec[]);
    const half = solid.kind === "decal" ? 0 : solid.size[0] / 2;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const point of points) {
      for (let axis = 0; axis < 3; axis += 1) {
        const lift = solid.kind === "holes" && axis === 1 ? 0 : half;
        min[axis] = Math.min(min[axis] as number, (point[axis] as number) - lift);
        max[axis] = Math.max(max[axis] as number, (point[axis] as number) + lift);
      }
    }
    return { min: [min[0] as number, min[1] as number, min[2] as number], max: [max[0] as number, max[1] as number, max[2] as number] };
  }
  let half: Vec;
  if (solid.kind === "box" || solid.kind === "flat") {
    const cos = Math.abs(Math.cos(solid.turn ?? 0));
    const sin = Math.abs(Math.sin(solid.turn ?? 0));
    half = [(solid.size[0] * cos + solid.size[2] * sin) / 2, solid.size[1] / 2, (solid.size[0] * sin + solid.size[2] * cos) / 2];
  } else if (solid.kind === "sphere") {
    half = times(solid.size, 0.5);
  } else {
    const axis = solid.axis ?? [0, 1, 0];
    const radius = solid.size[0] / 2;
    const reach = (index: number) => (Math.abs(axis[index] as number) * solid.size[1]) / 2 + radius * Math.sqrt(Math.max(0, 1 - (axis[index] as number) ** 2));
    half = [reach(0), reach(1), reach(2)];
  }
  return { min: minus(solid.at, half), max: plus(solid.at, half) };
}

export function sceneBounds(solids: readonly Solid[]): Bounds {
  const min = [Infinity, 0, Infinity];
  const max = [-Infinity, 0, -Infinity];
  for (const solid of solids) {
    const box = boundsOf(solid);
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis] as number, box.min[axis] as number);
      max[axis] = Math.max(max[axis] as number, box.max[axis] as number);
    }
  }
  if (solids.length === 0) return { min: [-40, 0, -28], max: [40, 10, 28] };
  return { min: [min[0] as number, min[1] as number, min[2] as number], max: [max[0] as number, max[1] as number, max[2] as number] };
}

type Maker = {
  solids: Solid[];
  board: Board;
  add(part: string | null, role: string, kind: Shape, at: Vec, size: Vec, colour: string, finish: Finish, more?: Partial<Solid>): Solid;
  leg(part: Part, index: number, path: Vec[], more?: Partial<Solid>): void;
};

function maker(board: Board): Maker {
  const solids: Solid[] = [];
  const counts = new Map<string, number>();
  const add: Maker["add"] = (part, role, kind, at, size, colour, finish, more = {}) => {
    const stem = `${part ?? "board"}.${role}`;
    const count = (counts.get(stem) ?? 0) + 1;
    counts.set(stem, count);
    const solid: Solid = { id: `${stem}${count}`, part, role, kind, at, size, colour, finish, ...more };
    solids.push(solid);
    return solid;
  };
  const leg: Maker["leg"] = (part, index, path, more = {}) => {
    const hole = part.at[index] as Hole;
    const tip = holeSpot(board, hole);
    const whole = [...path.slice(0, -1), tip];
    add(part.id, "leg", "tube", mean([whole[0] as Vec, tip]), [0.56, 0, 0.56], steel, "metal", { path: whole, tip, hole, index, ...more });
  };
  return { solids, board, add, leg };
}

function splay(start: Vec, tip: Vec): Vec[] {
  if (Math.hypot(start[0] - tip[0], start[2] - tip[2]) < 0.05) return [start, tip];
  return bent([start, high(start, start[1] - 0.9), high(tip, boardTop + 1.6), tip], 0.8);
}

type Pair = { a: Vec; b: Vec; mid: Vec; along: Vec; side: Vec; span: number };

function pairOf(make: Maker, part: Part): Pair {
  const a = holeSpot(make.board, part.at[0] as Hole);
  const b = holeSpot(make.board, part.at[1] as Hole);
  const along = unit(minus(b, a));
  return { a, b, mid: mean([a, b]), along, side: sideOf(along), span: lengthOf(minus(b, a)) };
}

function axial(make: Maker, part: Part, length: number, width: number, colour: string, finish: Finish, bands: { at: number; colour: string }[], ends: boolean): void {
  const pair = pairOf(make, part);
  const flat = pair.span >= length + 3;
  const centre: Vec = flat ? high(pair.mid, boardTop + width / 2 + 0.6) : high(pair.a, boardTop + 1.2 + length / 2);
  const axis: Vec = flat ? pair.along : [0, 1, 0];
  const flip = flat ? 1 : -1;
  make.add(part.id, "body", "cylinder", centre, [width, length, width], colour, finish, { axis });
  if (ends) for (const end of [-1, 1]) make.add(part.id, "end", "sphere", plus(centre, times(axis, end * (length / 2 - width / 2 - 0.1))), [width + 0.5, width + 0.5, width + 0.5], colour, finish);
  for (const band of bands) make.add(part.id, "band", "cylinder", plus(centre, times(axis, flip * band.at * length)), [width + (ends && Math.abs(band.at) > 0.25 ? 0.62 : 0.14), length * 0.085, width], band.colour, "gloss", { axis });
  if (flat) {
    const y = centre[1];
    make.leg(part, 0, bent([plus(centre, times(axis, -length / 2)), high(pair.a, y), pair.a], 1));
    make.leg(part, 1, bent([plus(centre, times(axis, length / 2)), high(pair.b, y), pair.b], 1));
  } else {
    const over = boardTop + length + 3;
    make.leg(part, 0, [high(pair.a, boardTop + 1.2), pair.a]);
    make.leg(part, 1, bent([high(pair.a, boardTop + 1.2 + length), high(pair.a, over), high(pair.b, over), pair.b], 1.1));
  }
}

function resistor(make: Maker, part: Part): void {
  const names = resistorBands(part.value ?? 0);
  const spots = [-0.32, -0.14, 0.04, 0.32];
  axial(make, part, 6.3, 2.3, "#dcc391", "gloss", names.map((name, index) => ({ at: spots[index] as number, colour: bandHex[name] ?? "#f6f6f6" })), true);
}

function diode(make: Maker, part: Part): void {
  axial(make, part, 3.9, 1.9, "#e2792f", "gloss", [{ at: 0.3, colour: "#1a1a1a" }], false);
}

export const domeShape: readonly (readonly [number, number])[] = (() => {
  const tall = 8.6;
  const y = (mm: number): number => mm / tall - 0.5;
  const out: [number, number][] = [[0, -0.5], [0.5, -0.5], [0.5, y(1)], [2.5 / 5.8, y(1)], [2.5 / 5.8, y(6.1)]];
  for (let step = 1; step <= 8; step += 1) out.push([(2.5 / 5.8) * Math.cos((step / 8) * (Math.PI / 2)), y(6.1) + (2.5 / tall) * Math.sin((step / 8) * (Math.PI / 2))]);
  return out;
})();

function led(make: Maker, part: Part): void {
  const pair = pairOf(make, part);
  const base = boardTop + 3;
  const turn = yaw(pair.along);
  make.add(part.id, "dome", "bulb", high(pair.mid, base + 4.3), [5.8, 8.6, 5.8], ledHex[part.colour ?? "red"] ?? "#e23b30", "gloss");
  make.add(part.id, "post", "box", plus(high(pair.mid, base + 2.4), times(pair.along, -1.0)), [0.5, 3.6, 0.45], steel, "metal", { turn });
  make.add(part.id, "anvil", "box", plus(high(pair.mid, base + 2.2), times(pair.along, 0.75)), [1.7, 3.2, 0.5], steel, "metal", { turn });
  make.add(part.id, "cup", "cylinder", plus(high(pair.mid, base + 4.0), times(pair.along, 0.45)), [1.2, 0.5, 1.2], tin, "metal");
  make.leg(part, 0, splay(plus(high(pair.mid, base), times(pair.along, -1.27)), pair.a));
  make.leg(part, 1, splay(plus(high(pair.mid, base), times(pair.along, 1.27)), pair.b));
}

function capacitor(make: Maker, part: Part): void {
  const pair = pairOf(make, part);
  const farads = part.value ?? 0;
  if (farads >= 1e-6) {
    const width = farads >= 4.7e-4 ? 8 : farads >= 1e-4 ? 6.3 : 5;
    const tall = width >= 8 ? 11.5 : 11;
    const base = boardTop + 2.6;
    make.add(part.id, "body", "cylinder", high(pair.mid, base + tall / 2), [width, tall, width], "#1d2a4a", "gloss");
    make.add(part.id, "top", "cylinder", high(pair.mid, base + tall + 0.12), [width - 0.8, 0.24, width - 0.8], tin, "metal");
    make.add(part.id, "stripe", "box", plus(high(pair.mid, base + tall / 2), times(pair.along, width / 2 - 0.04)), [0.3, tall - 1.6, width * 0.5], "#d5dbe3", "matte", { turn: yaw(pair.along) });
    const reach = width >= 8 ? 1.75 : 1.25;
    make.leg(part, 0, splay(plus(high(pair.mid, base), times(pair.along, -reach)), pair.a));
    make.leg(part, 1, splay(plus(high(pair.mid, base), times(pair.along, reach)), pair.b));
    return;
  }
  const centre = high(pair.mid, boardTop + 3 + 2.75);
  make.add(part.id, "body", "cylinder", centre, [5.5, 2.4, 5.5], "#d08a3c", "gloss", { axis: pair.side });
  make.leg(part, 0, splay(plus(high(pair.mid, boardTop + 3.4), times(pair.along, -1.27)), pair.a));
  make.leg(part, 1, splay(plus(high(pair.mid, boardTop + 3.4), times(pair.along, 1.27)), pair.b));
}

function ldr(make: Maker, part: Part): void {
  const pair = pairOf(make, part);
  const head = boardTop + 6;
  make.add(part.id, "body", "cylinder", high(pair.mid, head + 1), [5.2, 2, 5.2], "#b8472e", "gloss");
  make.add(part.id, "face", "cylinder", high(pair.mid, head + 2.06), [4.5, 0.12, 4.5], "#e3d3ad", "matte");
  for (let stripe = -2; stripe <= 2; stripe += 1) make.add(part.id, "track", "box", plus(high(pair.mid, head + 2.14), times(pair.along, stripe * 0.8)), [0.34, 0.06, Math.abs(stripe) === 2 ? 2.2 : 3.5], "#b8472e", "matte", { turn: yaw(pair.along) });
  make.leg(part, 0, splay(plus(high(pair.mid, head), times(pair.along, -1.7)), pair.a));
  make.leg(part, 1, splay(plus(high(pair.mid, head), times(pair.along, 1.7)), pair.b));
}

function buzzer(make: Maker, part: Part): void {
  const pair = pairOf(make, part);
  const base = boardTop + 2.6;
  make.add(part.id, "body", "cylinder", high(pair.mid, base + 4.75), [12, 9.5, 12], "#1c1e22", "gloss");
  make.add(part.id, "top", "cylinder", high(pair.mid, base + 9.56), [10.4, 0.12, 10.4], "#33373e", "matte");
  make.add(part.id, "mouth", "cylinder", high(pair.mid, base + 9.64), [2.4, 0.1, 2.4], "#050506", "matte");
  const mark = plus(high(pair.mid, base + 9.66), times(pair.along, -3.4));
  make.add(part.id, "mark", "box", mark, [1.8, 0.08, 0.36], "#cfd5db", "matte", { turn: yaw(pair.along) });
  make.add(part.id, "mark", "box", mark, [0.36, 0.08, 1.8], "#cfd5db", "matte", { turn: yaw(pair.along) });
  make.leg(part, 0, splay(plus(high(pair.mid, base), times(pair.along, -3.8)), pair.a));
  make.leg(part, 1, splay(plus(high(pair.mid, base), times(pair.along, 3.8)), pair.b));
}

function button(make: Maker, part: Part): void {
  const spots = part.at.map((hole) => holeSpot(make.board, hole));
  const centre = mean(spots);
  const along = unit(minus(spots[1] as Vec, spots[0] as Vec));
  make.add(part.id, "body", "box", high(centre, boardTop + 0.5 + 1.7), [6, 3.4, 6], "#2a2e35", "gloss", { turn: yaw(along) });
  make.add(part.id, "plate", "box", high(centre, boardTop + 3.9 + 0.12), [6.2, 0.24, 6.2], "#b9c0c8", "metal", { turn: yaw(along) });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) make.add(part.id, "stud", "cylinder", plus(high(centre, boardTop + 4.2), [x * 2.4, 0, z * 2.4]), [0.9, 0.16, 0.9], "#6b737d", "metal");
  make.add(part.id, "cap", "cylinder", high(centre, boardTop + 4.14 + 0.8), [3.5, 1.6, 3.5], "#1b1e23", "gloss");
  spots.forEach((spot, index) => {
    const out = spot[2] > centre[2] ? 3 : -3;
    make.leg(part, index, bent([[spot[0], boardTop + 1.5, centre[2] + out], high(spot, boardTop + 1.5), spot], 0.7));
  });
}

type Row = { spots: Vec[]; centre: Vec; along: Vec; side: Vec };

function rowOf(make: Maker, part: Part): Row {
  const spots = part.at.map((hole) => holeSpot(make.board, hole));
  const along = unit(minus(spots[spots.length - 1] as Vec, spots[0] as Vec));
  return { spots, centre: mean(spots), along, side: sideOf(along) };
}

function slide(make: Maker, part: Part): void {
  const row = rowOf(make, part);
  make.add(part.id, "body", "box", high(row.centre, boardTop + 1 + 2), [8.6, 4, 4.4], "#b9c0c8", "metal", { turn: yaw(row.along) });
  make.add(part.id, "slot", "box", high(row.centre, boardTop + 5.03), [5.4, 0.06, 2], ink, "matte", { turn: yaw(row.along) });
  make.add(part.id, "nub", "box", plus(high(row.centre, boardTop + 5 + 1.1), times(row.along, (part.set ?? 0) >= 0.5 ? 1.5 : -1.5)), [2, 2.2, 1.8], ink, "gloss", { turn: yaw(row.along) });
  row.spots.forEach((spot, index) => make.leg(part, index, [high(spot, boardTop + 1), spot]));
}

function trimmer(make: Maker, part: Part): void {
  const row = rowOf(make, part);
  make.add(part.id, "body", "box", high(row.centre, boardTop + 1.2 + 2.4), [9.6, 4.8, 7], "#1f5fd0", "gloss", { turn: yaw(row.along) });
  make.add(part.id, "dial", "cylinder", high(row.centre, boardTop + 6 + 0.4), [5.8, 0.8, 5.8], "#e8e2d0", "gloss");
  make.add(part.id, "slot", "box", high(row.centre, boardTop + 6.84), [4.8, 0.1, 0.8], "#30343a", "matte", { turn: yaw(row.along) + (0.75 - 1.5 * (part.set ?? 0)) * Math.PI });
  row.spots.forEach((spot, index) => make.leg(part, index, [high(spot, boardTop + 1.2), spot]));
}

function smallTransistor(make: Maker, part: Part): void {
  const row = rowOf(make, part);
  const base = boardTop + 3.4;
  const back = plus(high(row.centre, base + 2.3), times(row.side, -1));
  make.add(part.id, "body", "half", back, [4.8, 4.6, 4.8], "#1b1b1d", "gloss", { turn: Math.atan2(-row.along[0], -row.along[2]) });
  make.add(part.id, "face", "box", back, [4.8, 4.6, 0.1], "#26262a", "gloss", { turn: yaw(row.along) });
  row.spots.forEach((spot, index) => make.leg(part, index, splay(plus(high(row.centre, base), times(row.along, (index - 1) * 1.27)), spot)));
}

function powerTransistor(make: Maker, part: Part): void {
  const row = rowOf(make, part);
  const base = boardTop + 4;
  const turn = yaw(row.along);
  make.add(part.id, "body", "box", high(row.centre, base + 4.5), [10, 9, 4.5], "#1b1b1d", "gloss", { turn });
  const behind = plus(row.centre, times(row.side, -2.86));
  make.add(part.id, "tab", "box", high(behind, base + 7.7), [10, 15.4, 1.3], "#b9c0c8", "metal", { turn });
  make.add(part.id, "bore", "cylinder", high(behind, base + 9 + 3.4), [3.6, 1.38, 3.6], "#0b0d10", "matte", { axis: row.side });
  row.spots.forEach((spot, index) => make.leg(part, index, [high(spot, base), spot], { size: [0.8, 0, 0.8] }));
}

function pins(make: Maker, part: Part, spots: Vec[], deck: number): void {
  spots.forEach((spot, index) => {
    const tip = spot;
    make.add(part.id, "leg", "box", high(spot, boardTop + 1.5), [0.64, 3, 0.64], gold, "metal", { tip, hole: part.at[index] as Hole, index });
    make.add(part.id, "pad", "cylinder", high(spot, deck + 0.08), [1.5, 0.16, 1.5], gold, "metal");
    make.add(part.id, "pin", "cylinder", high(spot, deck + 0.35), [0.7, 0.7, 0.7], tin, "metal");
  });
}

function pico(make: Maker, part: Part): void {
  const spots = part.at.map((hole) => holeSpot(make.board, hole));
  const centre = mean(spots);
  const along = unit(minus(spots[0] as Vec, spots[19] as Vec));
  const side = unit(minus(spots[39] as Vec, spots[0] as Vec), [0, 0, 1]);
  const turn = yaw(along);
  const under = boardTop + 2.6;
  const deck = under + 1;
  const spot = (forward: number, across: number, y: number): Vec => plus(plus(high(centre, y), times(along, forward)), times(side, across));
  const pinSide = dot(minus(spots[0] as Vec, centre), sideOf(along)) < 0 ? -1 : 1;
  make.add(part.id, "body", "box", high(centre, under + 0.5), [51, 1, 21], "#1e7a3c", "gloss", { turn });
  for (const row of [spots.slice(0, 20), spots.slice(20)]) make.add(part.id, "header", "box", high(mean(row), boardTop + 0.1 + 1.25), [50.8, 2.5, 2.5], ink, "matte", { turn });
  pins(make, part, spots, deck);
  make.add(part.id, "socket", "box", spot(25.5 - 2.8 + 1.3, 0, deck + 1.35), [5.6, 2.7, 7.6], "#c9ced6", "metal", { turn });
  make.add(part.id, "mouth", "box", spot(25.5 + 1.31, 0, deck + 1.35), [0.06, 1.5, 6.2], "#0b0d10", "matte", { turn });
  make.add(part.id, "chip", "box", spot(-3.5, 0, deck + 0.45), [7, 0.9, 7], "#141416", "gloss", { turn });
  make.add(part.id, "dot", "cylinder", spot(-0.9, -2.6, deck + 0.92), [0.7, 0.04, 0.7], "#5a5d63", "matte");
  make.add(part.id, "flash", "box", spot(7.5, 2.2, deck + 0.35), [4, 0.7, 3], "#141416", "gloss", { turn });
  make.add(part.id, "key", "box", spot(12.5, -1.9, deck + 0.6), [4.4, 1.2, 3.4], "#d9d6cc", "gloss", { turn });
  make.add(part.id, "key", "cylinder", spot(12.5, -1.9, deck + 1.35), [1.8, 0.3, 1.8], "#f4f2ea", "gloss");
  make.add(part.id, "lamp", "box", spot(20.3, -6.2, deck + 0.3), [1.4, 0.6, 0.9], "#35b04c", "gloss", { turn });
  make.add(part.id, "crystal", "box", spot(-11.5, 2.3, deck + 0.4), [3.2, 0.8, 2.5], "#c9ced6", "metal", { turn });
  for (const [forward, across] of [[2.5, -3], [3.8, 3], [-9.5, -3.1], [-13.5, -1], [15.5, 3], [17.2, 3]] as const) make.add(part.id, "bit", "box", spot(forward, across, deck + 0.25), [1, 0.5, 0.6], "#b08a5a", "matte", { turn });
  for (const across of [-2.54, 0, 2.54]) make.add(part.id, "pad", "cylinder", spot(-24.2, across, deck + 0.08), [1.5, 0.16, 1.5], gold, "metal");
  const print = deck + 0.04;
  const right = sideOf(along);
  const corner = (forward: number, across: number): Vec => plus(plus(high(centre, print), times(along, forward)), times(right, across));
  make.add(part.id, "print", "decal", high(centre, print), [51, 0, 21], "#ffffff", "matte", { text: pinSide < 0 ? "pico-a" : "pico-b", spots: [corner(-25.5, -10.5), corner(25.5, -10.5), corner(-25.5, 10.5)] });
}

function imu(make: Maker, part: Part): void {
  const row = rowOf(make, part);
  const inward: Vec = [0, 0, row.centre[2] < 0 ? 1 : -1];
  const turn = yaw(row.along);
  const under = boardTop + 2.6;
  const deck = under + 1.2;
  const middle = plus(row.centre, times(inward, 7.8 - 1.6));
  const spot = (forward: number, across: number, y: number): Vec => plus(plus(high(middle, y), times(row.along, forward)), times(inward, across));
  make.add(part.id, "body", "box", high(middle, under + 0.6), [21, 1.2, 15.6], "#1a4fb0", "gloss", { turn });
  make.add(part.id, "header", "box", high(row.centre, boardTop + 0.1 + 1.25), [20.4, 2.5, 2.5], ink, "matte", { turn });
  pins(make, part, row.spots, deck);
  make.add(part.id, "chip", "box", spot(0, 0.6, deck + 0.45), [4, 0.9, 4], "#141416", "gloss", { turn });
  make.add(part.id, "dot", "cylinder", spot(-1.4, -0.8, deck + 0.92), [0.5, 0.04, 0.5], "#5a5d63", "matte");
  make.add(part.id, "bit", "box", spot(-6, 3.6, deck + 0.4), [3, 0.8, 1.6], "#141416", "gloss", { turn });
  make.add(part.id, "lamp", "box", spot(6.4, -2.2, deck + 0.3), [1.2, 0.6, 0.8], "#35b04c", "gloss", { turn });
  for (const [forward, across] of [[5.5, 2.5], [5.5, 4.2], [-5.2, -1.6], [3.4, -2.6], [-3, 4.6]] as const) make.add(part.id, "bit", "box", spot(forward, across, deck + 0.25), [1, 0.5, 0.6], "#b08a5a", "matte", { turn });
  for (const forward of [-7.7, 7.7]) make.add(part.id, "bore", "cylinder", spot(forward, 5.3, under + 0.62), [3, 1.3, 3], "#0b0d10", "matte");
  const print = deck + 0.04;
  const right = sideOf(row.along);
  const corner = (forward: number, across: number): Vec => plus(plus(high(middle, print), times(row.along, forward)), times(right, across));
  make.add(part.id, "print", "decal", high(middle, print), [21, 0, 15.6], "#ffffff", "matte", { text: dot(minus(row.centre, middle), right) < 0 ? "imu-a" : "imu-b", spots: [corner(-10.5, -7.8), corner(10.5, -7.8), corner(-10.5, 7.8)] });
}

function breakout(make: Maker, part: Part): void {
  const row = rowOf(make, part);
  const inward: Vec = [0, 0, row.centre[2] < 0 ? 1 : -1];
  const turn = yaw(row.along);
  const under = boardTop + 2.6;
  const deck = under + 1.2;
  const long = (part.at.length - 1) * 2.54 + 2.8;
  const deep = 10.6;
  const middle = plus(row.centre, times(inward, deep / 2 - 1.6));
  const spot = (forward: number, across: number, y: number): Vec => plus(plus(high(middle, y), times(row.along, forward)), times(inward, across));
  make.add(part.id, "body", "box", high(middle, under + 0.6), [long, 1.2, deep], part.kind === "pir" ? "#1f6b46" : "#1d1f24", "gloss", { turn });
  make.add(part.id, "header", "box", high(row.centre, boardTop + 0.1 + 1.25), [long - 0.6, 2.5, 2.5], ink, "matte", { turn });
  pins(make, part, row.spots, deck);
  if (part.kind === "pir") {
    make.add(part.id, "can", "cylinder", spot(0, 1.4, deck + 1.6), [7.4, 3.2, 7.4], "#d9dee3", "metal");
    make.add(part.id, "dome", "sphere", spot(0, 1.4, deck + 3.2), [7.2, 7.2, 7.2], part.set === 1 ? "#ffe2b0" : "#f3f1ea", "gloss");
  } else {
    make.add(part.id, "chip", "box", spot(0, 1.6, deck + 0.3), part.kind === "sht" ? [1.5, 0.6, 1.5] : [3, 0.6, 1.6], part.kind === "sht" ? "#e9ecef" : "#e9e2cf", "gloss", { turn });
    for (const forward of [-3.4, 3.4]) make.add(part.id, "bit", "box", spot(forward, 2.6, deck + 0.25), [1, 0.5, 0.6], "#b08a5a", "matte", { turn });
  }
}

type Slot = { part: Part; width: number; depth: number; x: number; z: number; far: 1 | -1 };

function stripRows(board: Board, count: number): { each: number; rows: number } {
  const most = Math.max(4, Math.floor((boardWidth(board) - 4) / 6.94));
  const rows = Math.max(1, Math.ceil(count / most));
  return { each: Math.ceil(count / rows), rows };
}

function footprintOf(board: Board, part: Part): { width: number; depth: number } {
  if (part.kind === "battery") return (part.value ?? 9) >= 9 ? { width: 55.5, depth: 26.5 } : { width: 60, depth: Math.round((part.value ?? 3) / 1.5) * 15.2 + 2.4 };
  if (part.kind === "supply") return { width: 18, depth: 53 };
  if (part.kind === "motor") return { width: 44, depth: 22 };
  const kitSize = kitSizes[part.kind];
  if (kitSize !== undefined) return { width: kitSize.width, depth: kitSize.depth };
  if (part.kind === "reed") return { width: 46, depth: 14 };
  if (part.kind === "beam") return { width: 60, depth: 14 };
  const strip = stripRows(board, part.count ?? 1);
  const room = stripRoom(strip.rows);
  return { width: Math.min(part.count ?? 1, strip.each) * 6.94 + 3 + room.before + room.after, depth: strip.rows * 11.5 };
}

export function offBoardSlots(circuit: Circuit): Slot[] {
  const slots: Slot[] = [];
  const reach = boardWidth(circuit.board) / 2 + 30;
  for (const far of [-1, 1] as const) {
    const row: Slot[] = [];
    for (const part of circuit.parts) {
      if (catalogue[part.kind].footprint !== "lead") continue;
      const middle = mean(part.at.map((hole) => holeSpot(circuit.board, hole)));
      if ((middle[2] < 0 ? -1 : 1) !== far) continue;
      const size = footprintOf(circuit.board, part);
      row.push({ part, ...size, x: part.kind === "strip" ? middle[0] + size.width / 2 - 6 - stripRoom(stripRows(circuit.board, part.count ?? 1).rows).before : middle[0], z: far * (boardDepth / 2 + 9 + size.depth / 2), far });
    }
    row.sort((left, right) => left.x - right.x || (left.part.id < right.part.id ? -1 : 1));
    const gap = 7;
    const whole = row.reduce((sum, slot) => sum + slot.width + gap, -gap);
    if (whole > 2 * reach) {
      let x = -whole / 2;
      for (const slot of row) {
        slot.x = x + slot.width / 2;
        x += slot.width + gap;
      }
    } else {
      let edge = -reach;
      for (const slot of row) {
        slot.x = Math.max(slot.x, edge + slot.width / 2);
        edge = slot.x + slot.width / 2 + gap;
      }
      edge = reach;
      for (let index = row.length - 1; index >= 0; index -= 1) {
        const slot = row[index] as Slot;
        slot.x = Math.min(slot.x, edge - slot.width / 2);
        edge = slot.x - slot.width / 2 - gap;
      }
    }
    slots.push(...row);
  }
  return slots;
}

function lead(make: Maker, part: Part, index: number, start: Vec, colour: string): void {
  const tip = holeSpot(make.board, part.at[index] as Hole);
  const run = Math.hypot(start[0] - tip[0], start[2] - tip[2]);
  make.add(part.id, "lead", "tube", mean([start, tip]), [1.3, 0, 1.3], colour, "gloss", { path: arc(start, tip, boardTop + 7 + 0.16 * run + index * 1.6), tip, hole: part.at[index] as Hole, index });
}

function pp3(make: Maker, part: Part, x: number, z: number): void {
  const round = 1.8;
  const long = 46.5;
  const middle = x - 2.5;
  const end = middle + long / 2;
  const body = "#1b1c20";
  make.add(part.id, "body", "box", [middle, 8.75, z], [long, 17.5 - 2 * round, 26.5], body, "gloss");
  make.add(part.id, "body", "box", [middle, 8.75, z], [long, 17.5, 26.5 - 2 * round], body, "gloss");
  for (const y of [round, 17.5 - round]) for (const across of [-1, 1]) make.add(part.id, "edge", "cylinder", [middle, y, z + across * (13.25 - round)], [2 * round, long, 2 * round], body, "gloss", { axis: [1, 0, 0] });
  make.add(part.id, "crown", "box", [end + 0.6, 8.75, z], [1.2, 16.6, 25.6], tin, "metal");
  make.add(part.id, "crimp", "box", [end + 1.45, 8.75, z], [0.5, 15.4, 24.4], "#9aa1aa", "metal");
  make.add(part.id, "snap", "box", [end + 4.6, 9, z], [5.8, 11, 22], "#141518", "gloss");
  for (const across of [-1, 1]) make.add(part.id, "snap", "cylinder", [end + 4.6, 9, z + across * 11], [11, 5.8, 11], "#141518", "gloss", { axis: [1, 0, 0] });
  make.add(part.id, "stud", "cylinder", [end + 7.65, 9, z - 6.35], [6.4, 0.5, 6.4], tin, "metal", { axis: [1, 0, 0] });
  make.add(part.id, "stud", "cylinder", [end + 7.7, 9, z - 6.35], [3.2, 0.5, 3.2], "#7c838c", "metal", { axis: [1, 0, 0] });
  make.add(part.id, "stud", "cylinder", [end + 7.65, 9, z + 6.35], [8, 0.5, 8], tin, "metal", { axis: [1, 0, 0] });
  make.add(part.id, "stud", "cylinder", [end + 7.7, 9, z + 6.35], [4.6, 0.5, 4.6], "#7c838c", "metal", { axis: [1, 0, 0] });
  make.add(part.id, "boot", "cylinder", [end + 6.2, 14.6, z - 1.6], [2.6, 3, 2.6], "#141518", "gloss");
  make.add(part.id, "boot", "cylinder", [end + 6.2, 14.6, z + 1.6], [2.6, 3, 2.6], "#141518", "gloss");
  const inset = round + 0.5;
  const left = middle - long / 2 + 1.2;
  const right = end - 1.2;
  const lid = 17.5 + 0.03;
  make.add(part.id, "label", "decal", [middle, lid, z], [right - left, 0, 26.5 - 2 * inset], "#ffffff", "matte", { text: "pp3-top", spots: [[left, lid, z - 13.25 + inset], [right, lid, z - 13.25 + inset], [left, lid, z + 13.25 - inset]] });
  for (const across of [-1, 1]) {
    const face = z + across * (13.25 + 0.03);
    const from = across > 0 ? left : right;
    const to = across > 0 ? right : left;
    make.add(part.id, "label", "decal", [middle, 8.75, face], [right - left, 17.5 - 2 * inset, 0], "#ffffff", "matte", { text: "pp3-side", spots: [[from, 17.5 - inset, face], [to, 17.5 - inset, face], [from, inset, face]] });
  }
  lead(make, part, 0, [end + 6.2, 16, z - 1.6], wireHex.red as string);
  lead(make, part, 1, [end + 6.2, 16, z + 1.6], wireHex.black as string);
}

function battery(make: Maker, slot: Slot): void {
  const part = slot.part;
  const x = slot.x;
  const z = slot.z;
  if ((part.value ?? 9) >= 9) {
    pp3(make, part, x, z);
    return;
  }
  const cells = Math.round((part.value ?? 3) / 1.5);
  const depth = cells * 15.2 + 2.4;
  make.add(part.id, "body", "box", [x, 2.5, z], [57, 5, depth], "#1c1d21", "matte");
  for (const end of [-1, 1]) make.add(part.id, "wall", "box", [x + end * 29.25, 6.5, z], [1.5, 13, depth], "#1c1d21", "matte");
  for (let cell = 0; cell < cells; cell += 1) {
    const at = z + (cell - (cells - 1) / 2) * 15.2;
    const way = cell % 2 === 0 ? 1 : -1;
    make.add(part.id, "cell", "cylinder", [x - way * 0.8, 9.3, at], [14.2, 48, 14.2], "#c8892b", "gloss", { axis: [1, 0, 0] });
    make.add(part.id, "sleeve", "cylinder", [x - way * 8.4, 9.3, at], [14.5, 32, 14.5], "#1f2023", "gloss", { axis: [1, 0, 0] });
    make.add(part.id, "nub", "cylinder", [x + way * 24.4, 9.3, at], [5.2, 2.4, 5.2], tin, "metal", { axis: [1, 0, 0] });
    make.add(part.id, "spring", "cylinder", [x - way * 26.6, 9.3, at], [7, 3.6, 7], steel, "metal", { axis: [1, 0, 0] });
  }
  const near = z - slot.far * (depth / 2 - 4);
  lead(make, part, 0, [x + 30, 6, near], wireHex.red as string);
  lead(make, part, 1, [x - 30, 6, near], wireHex.black as string);
}

function supply(make: Maker, slot: Slot): void {
  const part = slot.part;
  const x = slot.x;
  const near = slot.z - slot.far * slot.depth / 2;
  const z = (out: number): number => near + slot.far * out;
  make.add(part.id, "joint", "box", [x, 3, z(4)], [6, 5, 8], ink, "matte");
  make.add(part.id, "cable", "tube", [x, 2.5, z(13)], [3.6, 0, 3.6], "#202226", "gloss", { path: bent([[x, 3, z(7)], [x + 3, 2.2, z(11)], [x - 3, 2.2, z(15)], [x, 4, z(19)], [x, 4, z(21)]], 2.5) });
  make.add(part.id, "body", "box", [x, 4, z(30)], [16, 8, 20], "#202226", "gloss");
  make.add(part.id, "plug", "box", [x, 4, z(46)], [12, 4.5, 12], "#c9ced6", "metal");
  make.add(part.id, "tongue", "box", [x, 3.2, z(49)], [10.6, 1.6, 6.2], "#f1f1ee", "matte");
  for (const across of [-2.8, 2.8]) make.add(part.id, "notch", "box", [x + across, 6.27, z(47.5)], [2.3, 0.06, 2.3], "#3a3d42", "matte");
  lead(make, part, 0, [x - 1.4, 4.6, z(0.4)], wireHex.red as string);
  lead(make, part, 1, [x + 1.4, 4.6, z(0.4)], wireHex.black as string);
}

function motor(make: Maker, slot: Slot): void {
  const part = slot.part;
  const x = slot.x;
  const z = slot.z;
  const axis: Vec = [1, 0, 0];
  make.add(part.id, "cradle", "box", [x - 3, 1.2, z], [18, 2.4, 15], "#23262b", "matte");
  make.add(part.id, "body", "cylinder", [x - 3, 11, z], [20, 25, 20], "#b9c0c8", "metal", { axis });
  make.add(part.id, "end", "cylinder", [x - 18, 11, z], [19.4, 5, 19.4], "#e8e2d0", "gloss", { axis });
  make.add(part.id, "boss", "cylinder", [x + 10.5, 11, z], [9, 2, 9], "#8f97a1", "metal", { axis });
  make.add(part.id, "shaft", "cylinder", [x + 15.5, 11, z], [2, 9, 2], tin, "metal", { axis });
  make.add(part.id, "hub", "cylinder", [x + 18.6, 11, z], [5, 2.6, 5], "#ffd166", "gloss", { axis });
  make.add(part.id, "spinner", "box", [x + 18.6, 11, z], [1.2, 18, 3.2], "#ffd166", "gloss", { axis });
  make.add(part.id, "terminal", "box", [x - 20.9, 11, z - 5], [1.6, 2.4, 0.5], "#c9a23c", "metal");
  make.add(part.id, "terminal", "box", [x - 20.9, 11, z + 5], [1.6, 2.4, 0.5], "#c9a23c", "metal");
  lead(make, part, 0, [x - 21.4, 11, z - 5], wireHex.red as string);
  lead(make, part, 1, [x - 21.4, 11, z + 5], wireHex.black as string);
}

const kitSizes: Readonly<Record<string, { width: number; depth: number; height: number; body: string; leads: readonly string[] }>> = {
  joystick: { width: 34, depth: 26, height: 12, body: "#1d1f24", leads: ["black", "red", "yellow", "green", "blue"] },
  keypad: { width: 69, depth: 77, height: 1.2, body: "#23262b", leads: ["white", "white", "white", "white", "yellow", "yellow", "yellow", "yellow"] },
  lcd: { width: 80, depth: 36, height: 9, body: "#1f6b46", leads: ["black", "red", "yellow", "green", "black", "blue", "white", "white", "white", "white", "orange", "orange", "orange", "orange", "red", "black"] },
  servo: { width: 23, depth: 12.5, height: 22, body: "#2f6fe0", leads: ["black", "red", "orange"] },
  sonar: { width: 45, depth: 20, height: 3, body: "#2456a6", leads: ["red", "yellow", "green", "black"] },
};

function kit(make: Maker, slot: Slot): void {
  const part = slot.part;
  const size = kitSizes[part.kind];
  if (size === undefined) return;
  const x = slot.x;
  const z = slot.z;
  const top = size.height;
  make.add(part.id, "body", "box", [x, top / 2, z], [size.width, top, size.depth], size.body, "gloss");
  if (part.kind === "joystick") {
    make.add(part.id, "dome", "sphere", [x + 3, top, z], [18, 10, 18], "#15171a", "matte");
    make.add(part.id, "cap", "cylinder", [x + 3 + ((part.set ?? 0.5) - 0.5) * 6, top + 9, z - ((part.value ?? 0.5) - 0.5) * 6], [16, 4, 16], "#30343a", "matte");
  } else if (part.kind === "keypad") {
    for (let key = 0; key < 16; key += 1) make.add(part.id, "key", "box", [x - 22.5 + (key & 3) * 15, top + 0.4, z - 24 + (key >> 2) * 15], [11, 0.8, 11], (key & 3) === 3 || key >= 12 ? "#b23a48" : "#3a6ea5", "matte");
  } else if (part.kind === "lcd") {
    make.add(part.id, "frame", "box", [x, top + 2, z], [71, 4, 24], "#15171a", "matte");
    make.add(part.id, "glass", "box", [x, top + 4.1, z], [64, 0.4, 14], "#9bd65a", "gloss");
  } else if (part.kind === "servo") {
    make.add(part.id, "ears", "box", [x, 16, z], [32, 2.5, 12], size.body, "gloss");
    make.add(part.id, "boss", "cylinder", [x - 5, top + 2, z], [11.5, 4, 11.5], size.body, "gloss");
    make.add(part.id, "horn", "box", [x - 5, top + 5, z], [22, 1.4, 4], "#eef1f4", "gloss");
  } else if (part.kind === "sonar") {
    for (const across of [-13, 13]) make.add(part.id, "eye", "cylinder", [x + across, top + 6, z], [16, 12, 16], "#aeb6bf", "metal");
  }
  size.leads.forEach((colour, index) => lead(make, part, index, [x + (size.leads.length === 1 ? 0 : (index / (size.leads.length - 1) - 0.5) * Math.min(size.width - 6, size.leads.length * 2.54)), Math.min(top, 4), z - slot.far * (size.depth / 2)], wireHex[colour] as string));
}

function reed(make: Maker, slot: Slot): void {
  const part = slot.part;
  const x = slot.x;
  const z = slot.z;
  const shut = part.set === 1;
  make.add(part.id, "body", "box", [x - 9, 4, z], [27, 8, 13], "#eef0f2", "gloss");
  make.add(part.id, "magnet", "box", [x + (shut ? 13 : 18), 4, z], [9, 8, 13], shut ? "#cfd4da" : "#8b939c", "gloss");
  lead(make, part, 0, [x - 22.5, 4, z - 3], wireHex.white as string);
  lead(make, part, 1, [x - 22.5, 4, z + 3], wireHex.white as string);
}

function beam(make: Maker, slot: Slot): void {
  const part = slot.part;
  const x = slot.x;
  const z = slot.z;
  make.add(part.id, "sender", "box", [x - 22, 5, z], [14, 10, 12], "#23262b", "gloss");
  make.add(part.id, "receiver", "box", [x + 22, 5, z], [14, 10, 12], "#23262b", "gloss");
  make.add(part.id, "lamp", "sphere", [x - 15, 5, z], [3, 3, 3], "#7a2030", "gloss");
  make.add(part.id, "eye", "sphere", [x + 15, 5, z], [3, 3, 3], "#15171a", "gloss");
  if (part.set !== 1) make.add(part.id, "block", "box", [x, 6, z], [5, 12, 12], "#8b939c", "matte");
  lead(make, part, 0, [x - 29, 5, z - 3], wireHex.red as string);
  lead(make, part, 1, [x - 29, 5, z + 3], wireHex.black as string);
  lead(make, part, 2, [x + 29, 5, z - 4], wireHex.red as string);
  lead(make, part, 3, [x + 29, 5, z], wireHex.white as string);
  lead(make, part, 4, [x + 29, 5, z + 4], wireHex.black as string);
}

export const pixelPitch = 6.94;
export const stripRowGap = 11.5;

function stripRoom(rows: number): { before: number; after: number } {
  return { before: rows > 2 ? 9 : 0, after: rows > 1 ? 9 : 0 };
}

function strip(make: Maker, slot: Slot): void {
  const part = slot.part;
  const count = part.count ?? 1;
  const { each, rows } = stripRows(make.board, count);
  const long = Math.min(count, each) * pixelPitch;
  const room = stripRoom(rows);
  const left = slot.x - slot.width / 2 + 1.5 + room.before;
  const near = slot.z - slot.far * (slot.depth / 2 - 5.75);
  const colours = [wireHex.red, wireHex.green, wireHex.black] as string[];
  const lane = (row: number, index: number): number => near + slot.far * row * stripRowGap + (index - 1) * 2.6 * (row % 2 === 0 ? 1 : -1);
  for (let row = 0; row < rows; row += 1) {
    const inRow = Math.min(each, count - row * each);
    const z = near + slot.far * row * stripRowGap;
    const way = row % 2 === 0 ? 1 : -1;
    const start = way > 0 ? left : left + long;
    make.add(part.id, "tape", "box", [start + (way * inRow * pixelPitch) / 2, 0.25, z], [inRow * pixelPitch, 0.5, 10], "#f3f3f1", "matte");
    for (let column = 0; column < inRow; column += 1) {
      const index = row * each + column;
      const x = start + way * (column + 0.5) * pixelPitch;
      make.add(part.id, "pad", "box", [x - way * 3.47, 0.52, z], [1.6, 0.06, 7.4], "#c58a4a", "metal");
      make.add(part.id, "case", "box", [x, 0.5 + 0.7, z], [5, 1.4, 5], "#fbfbf8", "gloss");
      make.add(part.id, "pixel", "cylinder", [x, 1.9 + 0.08, z], [3.9, 0.16, 3.9], "#cfcdbd", "gloss", { index });
      const mark: Vec = [x, 0.53, z + 3.75];
      make.add(part.id, "arrow", "decal", mark, [1.8, 0, 1.8], "#ffffff", "matte", { text: "arrow", spots: [[x - way * 0.9, 0.53, z + 3.75 - way * 0.9], [x + way * 0.9, 0.53, z + 3.75 - way * 0.9], [x - way * 0.9, 0.53, z + 3.75 + way * 0.9]] });
    }
    if (row === rows - 1) continue;
    const end = start + way * inRow * pixelPitch;
    for (let index = 0; index < 3; index += 1) {
      const from: Vec = [end, 0.9, lane(row, index)];
      const to: Vec = [end, 0.9, lane(row + 1, index)];
      const bulge = 1.6 + 0.4 * Math.abs(to[2] - from[2]);
      make.add(part.id, "link", "tube", mean([from, to]), [1.1, 0, 1.1], colours[index] as string, "gloss", { path: bent([from, [end + way * bulge, 0.9, from[2]], [end + way * bulge, 0.9, to[2]], to], Math.min(3, bulge * 0.6)) });
    }
  }
  for (let index = 0; index < 3; index += 1) lead(make, part, index, [left - 0.2, 0.9, lane(0, index)], colours[index] as string);
}

function boardSolids(make: Maker): void {
  const board = make.board;
  const width = boardWidth(board);
  const columns = columnsOf(board);
  make.add(null, "board", "box", [0, boardTop / 2, 0], [width, boardTop, boardDepth], "#ece6d6", "gloss");
  const z = (row: number): number => (row - 8.5) * pitchMm;
  const long = (columns - 1) * pitchMm + 3;
  make.add(null, "channel", "flat", [0, boardTop, 0], [width, 0, 2.8], "#bdb6a4", "matte");
  for (const [row, colour] of [[-0.62, "#d9382e"], [1.62, "#2f6fe0"], [15.38, "#d9382e"], [17.62, "#2f6fe0"]] as const) make.add(null, "rail", "flat", [0, boardTop, z(row)], [long, 0, 0.38], colour, "matte");
  make.add(null, "holes", "holes", [0, boardTop, 0], [1.16, 0, 1.16], "#16171a", "matte", { spots: holesOf(board).map((hole) => holeSpot(board, hole)) });
  const x = (column: number): number => (column - (columns + 1) / 2) * pitchMm;
  for (let column = 1; column <= columns; column += 1) {
    if (column !== 1 && column % 5 !== 0) continue;
    for (const row of [2.05, 14.95]) make.add(null, "mark", "flat", [x(column), boardTop, z(row)], [2.2, 0, 1.5], "#7d776a", "matte", { text: String(column) });
  }
  "abcdefghij".split("").forEach((letter, index) => {
    const row = index < 5 ? 3 + index : 5 + index;
    for (const column of [-0.05, columns + 1.05]) make.add(null, "mark", "flat", [x(column), boardTop, z(row)], [1.5, 0, 1.5], "#7d776a", "matte", { text: letter });
  });
}

const onBoard: Partial<Record<Part["kind"], (make: Maker, part: Part) => void>> = {
  resistor,
  diode,
  led,
  capacitor,
  ldr,
  buzzer,
  button,
  switch: slide,
  pot: trimmer,
  npn: smallTransistor,
  nmos: powerTransistor,
  pico,
  imu,
  sht: breakout,
  lux: breakout,
  pir: breakout,
  bme: breakout,
  veml: breakout,
  oled: breakout,
  dial: breakout,
};

const offBoard: Partial<Record<Part["kind"], (make: Maker, slot: Slot) => void>> = { battery, supply, motor, strip, joystick: kit, keypad: kit, lcd: kit, servo: kit, sonar: kit, reed, beam };

export function sceneOf(circuit: Circuit): Solid[] {
  const make = maker(circuit.board);
  boardSolids(make);
  for (const part of circuit.parts) onBoard[part.kind]?.(make, part);
  for (const slot of offBoardSlots(circuit)) offBoard[slot.part.kind]?.(make, slot);
  const leads: Vec[][] = make.solids.filter((solid) => solid.kind === "tube" && solid.role === "lead" && solid.path).map((solid) => solid.path as Vec[]);
  const paths = routeWires(circuit.wires.map((wire) => [holeSpot(circuit.board, wire.from), holeSpot(circuit.board, wire.to)] as const), leads);
  circuit.wires.forEach((wire, index) => {
    const path = paths[index] as Vec[];
    make.add(wire.id, "wire", "tube", mean([path[0] as Vec, path[path.length - 1] as Vec]), [1.3, 0, 1.3], wireHex[wire.colour] ?? "#2f6fe0", "gloss", { path, tip: path[path.length - 1] as Vec, hole: wire.to });
  });
  return make.solids;
}

export function tubeMesh(tubes: readonly Solid[], sides = 8): TubeMesh {
  const mesh: TubeMesh = { positions: [], normals: [], indices: [], owner: [] };
  tubes.forEach((tube, which) => {
    const path = tube.path ?? [];
    if (path.length < 2) return;
    const radius = tube.size[0] / 2;
    const first = mesh.positions.length / 3;
    let normal: Vec = [0, 0, 0];
    path.forEach((point, index) => {
      const tangent = unit(minus(path[Math.min(path.length - 1, index + 1)] as Vec, path[Math.max(0, index - 1)] as Vec), [0, 1, 0]);
      if (index === 0) normal = unit(cross(tangent, Math.abs(tangent[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      else normal = unit(minus(normal, times(tangent, dot(normal, tangent))), normal);
      const other = cross(tangent, normal);
      for (let side = 0; side < sides; side += 1) {
        const angle = (side / sides) * Math.PI * 2;
        const out = plus(times(normal, Math.cos(angle)), times(other, Math.sin(angle)));
        mesh.positions.push(point[0] + out[0] * radius, point[1] + out[1] * radius, point[2] + out[2] * radius);
        mesh.normals.push(out[0], out[1], out[2]);
        mesh.owner.push(which);
      }
    });
    for (let ring = 0; ring < path.length - 1; ring += 1) {
      for (let side = 0; side < sides; side += 1) {
        const a = first + ring * sides + side;
        const b = first + ring * sides + ((side + 1) % sides);
        const c = a + sides;
        const d = b + sides;
        mesh.indices.push(a, b, c, b, d, c);
      }
    }
  });
  return mesh;
}

export function eyeOf(orbit: Orbit): Vec {
  return [orbit.x + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta), boardTop + orbit.radius * Math.cos(orbit.phi), orbit.z + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta)];
}

export function cornersOf(solids: readonly Solid[]): Vec[] {
  const points: Vec[] = [];
  for (const solid of solids) {
    if (solid.kind === "flat" || solid.kind === "holes" || solid.kind === "decal") continue;
    const box = boundsOf(solid);
    for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) points.push([x, y, z]);
  }
  return points;
}

export function fitRadius(points: readonly Vec[], orbit: Orbit, lens: Lens, margin = 1.06): number {
  const target: Vec = [orbit.x, boardTop, orbit.z];
  const back = unit(minus(eyeOf({ ...orbit, radius: 1 }), target));
  const forward = times(back, -1);
  const right = unit(cross(forward, [0, 1, 0]));
  const upward = cross(right, forward);
  const tall = Math.tan((lens.fov * Math.PI) / 360) / margin;
  const wide = tall * lens.aspect;
  let radius: number = orbitLimits.leastRadius;
  for (const point of points) {
    const from = minus(point, target);
    radius = Math.max(radius, Math.max(Math.abs(dot(from, right)) / wide, Math.abs(dot(from, upward)) / tall) - dot(from, forward));
  }
  return radius;
}

function centred(points: readonly Vec[], orbit: Orbit): Orbit {
  const target: Vec = [orbit.x, boardTop, orbit.z];
  const eye = eyeOf(orbit);
  const forward = unit(minus(target, eye));
  const right = unit(cross(forward, [0, 1, 0]));
  const upward = cross(right, forward);
  const span = { left: Infinity, right: -Infinity, low: Infinity, high: -Infinity };
  for (const point of points) {
    const from = minus(point, eye);
    const depth = Math.max(1, dot(from, forward));
    const across = dot(from, right) / depth;
    const rise = dot(from, upward) / depth;
    span.left = Math.min(span.left, across);
    span.right = Math.max(span.right, across);
    span.low = Math.min(span.low, rise);
    span.high = Math.max(span.high, rise);
  }
  if (points.length === 0) return orbit;
  const toEye: Vec = [Math.sin(orbit.theta), 0, Math.cos(orbit.theta)];
  const slide = ((span.left + span.right) / 2) * orbit.radius;
  const pull = (((span.low + span.high) / 2) * orbit.radius) / Math.min(-0.2, dot(upward, toEye));
  return { ...orbit, x: orbit.x + right[0] * slide + toEye[0] * pull, z: orbit.z + right[2] * slide + toEye[2] * pull };
}

function settled(points: readonly Vec[], start: Orbit, lens: Lens): Orbit {
  let orbit = { ...start, radius: fitRadius(points, start, lens) };
  for (let pass = 0; pass < 4; pass += 1) {
    orbit = centred(points, orbit);
    orbit.radius = fitRadius(points, orbit, lens);
  }
  return orbit;
}

export function homeTries(aspect: number): { theta: number; phi: number }[] {
  const wide = [homeOrbit.theta, ...homeOrbit.others].map((theta) => ({ theta, phi: homeOrbit.phi }));
  return aspect >= 0.8 ? wide : [...wide, ...homeOrbit.tall];
}

export function homeView(points: readonly Vec[], bounds: Bounds, lens: Lens, only?: { theta: number; phi: number }): Orbit {
  const x = (bounds.min[0] + bounds.max[0]) / 2;
  const z = (bounds.min[2] + bounds.max[2]) / 2;
  let best: Orbit | null = null;
  for (const start of only ? [only] : homeTries(lens.aspect)) {
    const next = settled(points, { ...start, radius: 0, x, z }, lens);
    if (best === null || next.radius < best.radius * (lens.aspect < 0.8 ? 0.93 : 0.88)) best = next;
  }
  const chosen = best as Orbit;
  return clampOrbit(chosen, bounds, chosen.radius);
}

export function clampOrbit(orbit: Orbit, bounds: Bounds, widest: number): Orbit {
  const phi = Math.min(orbitLimits.mostPhi, Math.max(orbitLimits.leastPhi, orbit.phi));
  const x = Math.min(bounds.max[0], Math.max(bounds.min[0], orbit.x));
  const z = Math.min(bounds.max[2], Math.max(bounds.min[2], orbit.z));
  const radius = Math.min(Math.max(orbitLimits.leastRadius * 2, widest), Math.max(orbitLimits.leastRadius, orbit.radius));
  return { theta: orbit.theta, phi, radius, x, z };
}

export function turned(orbit: Orbit, dx: number, dy: number): Orbit {
  return { ...orbit, theta: orbit.theta - dx * 0.008, phi: orbit.phi - dy * 0.008 };
}

export function zoomed(orbit: Orbit, factor: number): Orbit {
  return { ...orbit, radius: orbit.radius * factor };
}

export function panned(orbit: Orbit, dx: number, dy: number, viewHeight: number, lens: Lens): Orbit {
  const each = (2 * orbit.radius * Math.tan((lens.fov * Math.PI) / 360)) / Math.max(1, viewHeight);
  const deep = each / Math.max(0.35, Math.cos(orbit.phi));
  return {
    ...orbit,
    x: orbit.x - Math.cos(orbit.theta) * dx * each - Math.sin(orbit.theta) * dy * deep,
    z: orbit.z + Math.sin(orbit.theta) * dx * each - Math.cos(orbit.theta) * dy * deep,
  };
}
