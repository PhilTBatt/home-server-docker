import { cross, dot, sub, type Ray } from "./camera.js";
import { apply, direction, rigidInverse, type Mat, type V3 } from "./pose.js";

export type Pickable = { id: string; positions: Float32Array; indices: Uint32Array; min: V3; max: V3; pose: Mat };
export type Hit = { id: string; t: number; point: V3; normal: V3 };

function hitsBox(from: V3, dir: V3, min: V3, max: V3): boolean {
  let near = -Infinity;
  let far = Infinity;
  for (let k = 0; k < 3; k += 1) {
    const d = dir[k] as number;
    const o = from[k] as number;
    if (Math.abs(d) < 1e-9) {
      if (o < (min[k] as number) - 1e-6 || o > (max[k] as number) + 1e-6) return false;
      continue;
    }
    const a = ((min[k] as number) - o) / d;
    const b = ((max[k] as number) - o) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return far >= Math.max(near, 0);
}

export function rayTriangle(from: V3, dir: V3, a: V3, b: V3, c: V3): number | null {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const p = cross(dir, ac);
  const det = dot(ab, p);
  if (Math.abs(det) < 1e-12) return null;
  const s = sub(from, a);
  const u = dot(s, p) / det;
  if (u < 0 || u > 1) return null;
  const q = cross(s, ab);
  const v = dot(dir, q) / det;
  if (v < 0 || u + v > 1) return null;
  const t = dot(ac, q) / det;
  return t > 1e-6 ? t : null;
}

export function pick(ray: Ray, parts: readonly Pickable[]): Hit | null {
  let best: Hit | null = null;
  for (const part of parts) {
    const inverse = rigidInverse(part.pose);
    const from = apply(inverse, ray.from);
    const dir = direction(inverse, ray.dir);
    if (!hitsBox(from, dir, part.min, part.max)) continue;
    const { positions, indices } = part;
    const at = (index: number): V3 => [positions[index * 3] as number, positions[index * 3 + 1] as number, positions[index * 3 + 2] as number];
    for (let tri = 0; tri < indices.length; tri += 3) {
      const a = at(indices[tri] as number);
      const b = at(indices[tri + 1] as number);
      const c = at(indices[tri + 2] as number);
      const t = rayTriangle(from, dir, a, b, c);
      if (t === null || (best !== null && t >= best.t)) continue;
      const across = cross(sub(b, a), sub(c, a));
      const size = Math.hypot(across[0], across[1], across[2]) || 1;
      best = { id: part.id, t, point: [ray.from[0] + ray.dir[0] * t, ray.from[1] + ray.dir[1] * t, ray.from[2] + ray.dir[2] * t], normal: direction(part.pose, [across[0] / size, across[1] / size, across[2] / size]) };
    }
  }
  return best;
}
