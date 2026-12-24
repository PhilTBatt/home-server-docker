import type { V3 } from "./pose.js";

export type Box3 = { min: V3; max: V3 };
export type Guide = { axis: 0 | 1 | 2; at: number; kind: "face" | "centre" | "bed" };
export type Snapped = { shift: V3; guides: Guide[] };

export const grid = 1;

function spots(box: Box3, axis: number): [number, number, number] {
  const min = box.min[axis] as number;
  const max = box.max[axis] as number;
  return [min, (min + max) / 2, max];
}

export const alignWithin = 60;

function near(a: Box3, b: Box3, axis: number): boolean {
  for (let k = 0; k < 3; k += 1) {
    if (k === axis) continue;
    if ((a.min[k] as number) > (b.max[k] as number) + alignWithin || (a.max[k] as number) < (b.min[k] as number) - alignWithin) return false;
  }
  return true;
}

export function snapMove(moving: Box3, others: readonly Box3[], reach: number, axes: readonly (0 | 1 | 2)[]): Snapped {
  const shift: V3 = [0, 0, 0];
  const guides: Guide[] = [];
  for (const axis of axes) {
    const mine = spots(moving, axis);
    let best: { delta: number; guide: Guide; rank: number } | null = null;
    const offer = (delta: number, guide: Guide, rank: number) => {
      if (Math.abs(delta) > reach) return;
      if (best === null || rank < best.rank || (rank === best.rank && Math.abs(delta) < Math.abs(best.delta))) best = { delta, guide, rank };
    };
    for (const other of others) {
      if (!near(moving, other, axis)) continue;
      const theirs = spots(other, axis);
      offer(theirs[2] - mine[0], { axis, at: theirs[2], kind: "face" }, 0);
      offer(theirs[0] - mine[2], { axis, at: theirs[0], kind: "face" }, 0);
      offer(theirs[1] - mine[1], { axis, at: theirs[1], kind: "centre" }, 1);
      offer(theirs[0] - mine[0], { axis, at: theirs[0], kind: "face" }, 2);
      offer(theirs[2] - mine[2], { axis, at: theirs[2], kind: "face" }, 2);
    }
    if (axis === 2) offer(0 - mine[0], { axis, at: 0, kind: "bed" }, 0);
    else offer(0 - mine[1], { axis, at: 0, kind: "bed" }, 3);
    const found = best as { delta: number; guide: Guide; rank: number } | null;
    if (found !== null) {
      shift[axis] = found.delta;
      guides.push(found.guide);
    } else {
      const corner = mine[0];
      shift[axis] = Math.round(corner / grid) * grid - corner;
    }
  }
  return { shift, guides };
}

export function topUnder(moving: Box3, others: readonly Box3[]): number {
  let top = 0;
  for (const other of others) {
    const overlaps = (moving.min[0] as number) < (other.max[0] as number) - 0.01 && (moving.max[0] as number) > (other.min[0] as number) + 0.01 && (moving.min[1] as number) < (other.max[1] as number) - 0.01 && (moving.max[1] as number) > (other.min[1] as number) + 0.01;
    if (overlaps) top = Math.max(top, other.max[2] as number);
  }
  return top;
}

export function freeSpot(size: V3, others: readonly Box3[]): V3 {
  for (let step = 0; step < 40; step += 1) {
    const ring = Math.ceil(step / 2);
    const x = step === 0 ? 0 : (step % 2 === 1 ? 1 : -1) * ring * (size[0] + 8);
    const box: Box3 = { min: [x - size[0] / 2, -size[1] / 2, 0], max: [x + size[0] / 2, size[1] / 2, size[2]] };
    const clash = others.some((other) => (box.min[0] as number) < (other.max[0] as number) + 2 && (box.max[0] as number) > (other.min[0] as number) - 2 && (box.min[1] as number) < (other.max[1] as number) + 2 && (box.max[1] as number) > (other.min[1] as number) - 2);
    if (!clash) return [x, 0, 0];
  }
  return [0, 0, 0];
}
