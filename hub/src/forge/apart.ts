import type { V3 } from "./pose.js";

export type Boxed = { id: string; min: V3; max: V3 };

export const apartBy = 1.1;
export const apartLeast = 14;

export function centreOf(box: { min: V3; max: V3 }): V3 {
  return [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
}

export function boundsOf(boxes: readonly { min: V3; max: V3 }[]): { min: V3; max: V3 } | null {
  if (boxes.length === 0) return null;
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const box of boxes) {
    for (let k = 0; k < 3; k += 1) {
      min[k] = Math.min(min[k] as number, box.min[k] as number);
      max[k] = Math.max(max[k] as number, box.max[k] as number);
    }
  }
  return { min, max };
}

export function apartOffsets(boxes: readonly Boxed[], share: number): Record<string, V3> {
  const all = boundsOf(boxes);
  const out: Record<string, V3> = {};
  if (all === null) return out;
  const middle = centreOf(all);
  const span = Math.max(all.max[0] - all.min[0], all.max[1] - all.min[1], all.max[2] - all.min[2], 1);
  boxes.forEach((box, at) => {
    const from = centreOf(box);
    let away: V3 = [from[0] - middle[0], from[1] - middle[1], from[2] - middle[2]];
    const far = Math.hypot(away[0], away[1], away[2]);
    if (far < span * 0.04) {
      const angle = (at * 2.399963) % (Math.PI * 2);
      away = [Math.cos(angle) * span * 0.25, Math.sin(angle) * span * 0.25, span * 0.15 * ((at % 3) - 0.5)];
    }
    const length = Math.hypot(away[0], away[1], away[2]) || 1;
    const push = Math.max(apartLeast, length * apartBy);
    out[box.id] = [(away[0] / length) * push * share, (away[1] / length) * push * share, Math.max(0, (away[2] / length) * push + span * 0.12) * share];
  });
  return out;
}

export function movedBox(box: { min: V3; max: V3 }, by: V3): { min: V3; max: V3 } {
  return { min: [box.min[0] + by[0], box.min[1] + by[1], box.min[2] + by[2]], max: [box.max[0] + by[0], box.max[1] + by[1], box.max[2] + by[2]] };
}
