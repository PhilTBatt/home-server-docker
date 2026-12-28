import { add, cross, dot, scale, sub, unit } from "../forge/camera.js";
import { apply, direction, rigidInverse, type Mat } from "../forge/pose.js";
import type { V3 } from "./format.js";

export type Shell = { positions: Float32Array; indices: Uint32Array; min: V3; max: V3 };
export type Standing = { id: string; shell: Shell; pose: Mat; cut: { axis: 0 | 1 | 2; at: number; keep: 1 | -1 } | null };

export function firstHit(one: Standing, from: V3, way: V3): number | null {
  const back = rigidInverse(one.pose);
  const o = apply(back, from);
  const d = direction(back, way);
  const { min, max, positions, indices } = one.shell;
  let near = 0;
  let far = Infinity;
  for (const k of [0, 1, 2] as const) {
    if (Math.abs(d[k]) < 1e-12) {
      if (o[k] < min[k] || o[k] > max[k]) return null;
      continue;
    }
    const a = (min[k] - o[k]) / d[k];
    const b = (max[k] - o[k]) / d[k];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  if (near > far) return null;
  let start = 0;
  let end = Infinity;
  let plane = -1;
  if (one.cut !== null) {
    const { axis, at, keep } = one.cut;
    const side = (from[axis] - at) * keep;
    const t = Math.abs(way[axis]) < 1e-12 ? Infinity : (at - from[axis]) / way[axis];
    if (side < 0) {
      if (t <= 0 || t === Infinity) return null;
      start = t;
      plane = t;
    } else if (t > 0) end = t;
  }
  let best = Infinity;
  let entering = true;
  for (let f = 0; f < indices.length; f += 3) {
    const a = (indices[f] as number) * 3;
    const b = (indices[f + 1] as number) * 3;
    const c = (indices[f + 2] as number) * 3;
    const ax = positions[a] as number;
    const ay = positions[a + 1] as number;
    const az = positions[a + 2] as number;
    const e1: V3 = [(positions[b] as number) - ax, (positions[b + 1] as number) - ay, (positions[b + 2] as number) - az];
    const e2: V3 = [(positions[c] as number) - ax, (positions[c + 1] as number) - ay, (positions[c + 2] as number) - az];
    const p = cross(d, e2);
    const det = dot(e1, p);
    if (Math.abs(det) < 1e-12) continue;
    const s: V3 = [o[0] - ax, o[1] - ay, o[2] - az];
    const u = dot(s, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(s, e1);
    const v = dot(d, q) / det;
    if (v < 0 || u + v > 1) continue;
    const t = dot(e2, q) / det;
    if (t <= start || t >= end || t >= best) continue;
    best = t;
    entering = det > 0;
  }
  if (best === Infinity) return null;
  return !entering && plane > 0 ? plane : best;
}

const tries: readonly [number, number][] = [[0, 0], [0.28, 0], [-0.28, 0], [0, 0.28], [0, -0.28], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3], [0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55], [0.55, 0.4], [-0.55, 0.4], [0.55, -0.4], [-0.55, -0.4], [0.78, 0], [-0.78, 0], [0, 0.78], [0, -0.78]];

export function facingSpot(id: string, middle: V3, eye: V3, all: readonly Standing[], half: V3): V3 {
  const own = all.find((one) => one.id === id);
  if (own === undefined) return middle;
  const forward = unit(sub(middle, eye));
  const right = unit(cross(forward, Math.abs(forward[2]) > 0.98 ? [0, 1, 0] : [0, 0, 1]));
  const up = cross(right, forward);
  const reach = (way: V3) => Math.abs(way[0]) * half[0] + Math.abs(way[1]) * half[1] + Math.abs(way[2]) * half[2];
  const wide = reach(right);
  const tall = reach(up);
  let hidden: V3 | null = null;
  for (const [x, y] of tries) {
    const aim = add(middle, add(scale(right, x * wide), scale(up, y * tall)));
    const way = unit(sub(aim, eye));
    const t = firstHit(own, eye, way);
    if (t === null) continue;
    const spot = add(eye, scale(way, t));
    hidden ??= spot;
    if (all.every((other) => other === own || (firstHit(other, eye, way) ?? Infinity) > t - 1e-4)) return spot;
  }
  return hidden ?? middle;
}
