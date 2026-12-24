import type { Vec } from "./view.js";

export type Hit = { at: Vec; far: number };
export type Marks = { from: Vec; to: Vec | null };

export const snapWithin = 16;
const tried = 8;

export function hitOf(positions: ArrayLike<number>, indices: ArrayLike<number>, eye: Vec, way: Vec): Hit | null {
  let far = Infinity;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ax = positions[a];
    const ay = positions[a + 1];
    const az = positions[a + 2];
    const ux = positions[b] - ax;
    const uy = positions[b + 1] - ay;
    const uz = positions[b + 2] - az;
    const vx = positions[c] - ax;
    const vy = positions[c + 1] - ay;
    const vz = positions[c + 2] - az;
    const px = way[1] * vz - way[2] * vy;
    const py = way[2] * vx - way[0] * vz;
    const pz = way[0] * vy - way[1] * vx;
    const det = ux * px + uy * py + uz * pz;
    if (det === 0) continue;
    const tx = eye[0] - ax;
    const ty = eye[1] - ay;
    const tz = eye[2] - az;
    const u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty * uz - tz * uy;
    const qy = tz * ux - tx * uz;
    const qz = tx * uy - ty * ux;
    const v = (way[0] * qx + way[1] * qy + way[2] * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) / det;
    if (t > 0 && t < far) far = t;
  }
  return far === Infinity ? null : { at: [eye[0] + way[0] * far, eye[1] + way[1] * far, eye[2] + way[2] * far], far };
}

export function pointAt(shape: { positions: ArrayLike<number>; indices: ArrayLike<number> }, ray: { eye: Vec; way: Vec }, screen: (x: number, y: number, z: number) => Vec, tap: { x: number; y: number }, half: { wide: number; tall: number }, reach: number): Vec | null {
  const { positions, indices } = shape;
  const hit = hitOf(positions, indices, ray.eye, ray.way);
  const near: { at: Vec; off: number }[] = [];
  let worst = snapWithin;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const [x, y] = screen(positions[i], positions[i + 1], positions[i + 2]);
    const off = Math.hypot((x - tap.x) * half.wide, (y - tap.y) * half.tall);
    if (off >= worst) continue;
    const at: Vec = [positions[i], positions[i + 1], positions[i + 2]];
    if (near.some((one) => one.at[0] === at[0] && one.at[1] === at[1] && one.at[2] === at[2])) continue;
    near.push({ at, off });
    near.sort((one, other) => one.off - other.off);
    if (near.length > tried) {
      near.pop();
      worst = near[near.length - 1].off;
    }
  }
  for (const { at } of near) {
    const by: Vec = [at[0] - ray.eye[0], at[1] - ray.eye[1], at[2] - ray.eye[2]];
    const far = Math.hypot(by[0], by[1], by[2]);
    const first = hitOf(positions, indices, ray.eye, [by[0] / far, by[1] / far, by[2] / far]);
    if (first === null || first.far >= far - reach * 0.004) return at;
  }
  return hit?.at ?? null;
}

export function marked(marks: Marks | null, at: Vec | null): Marks | null {
  if (at === null) return null;
  return marks === null || marks.to !== null ? { from: at, to: null } : { from: marks.from, to: at };
}

function figure(mm: number): string {
  return String(Math.round(mm * 10) / 10);
}

export function measureWords(marks: Marks | null): string {
  if (marks === null) return "";
  if (marks.to === null) return "Tap a second point to measure to it, or off the model to clear it.";
  const by = [0, 1, 2].map((axis) => Math.abs((marks.to as Vec)[axis] - marks.from[axis]));
  const parts = [[by[0], "across"], [by[1], "deep"], [by[2], "up"]].filter(([mm]) => (mm as number) >= 0.05).map(([mm, way]) => `${figure(mm as number)} ${way}`);
  const long = `${figure(Math.hypot(by[0], by[1], by[2]))} mm between them`;
  if (parts.length < 2) return `${long}.`;
  return `${long}: ${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}.`;
}
