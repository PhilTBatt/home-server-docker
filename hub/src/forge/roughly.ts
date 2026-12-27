import { envOf, evalNum, type Design, type Num, type Shape, type Vec } from "./model.js";
import { camOutline, pitchRadius, rackOutline, textSquares } from "./outlines.js";
import { boxOf, placed, rotation, translation, type Mat, type V3 } from "./pose.js";
import type { Box3 } from "./snap.js";

function around(points: readonly (readonly number[])[]): Box3 {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let k = 0; k < 3; k += 1) {
      min[k] = Math.min(min[k] as number, point[k] ?? 0);
      max[k] = Math.max(max[k] as number, point[k] ?? 0);
    }
  }
  return { min, max };
}

const moved = (box: Box3, by: Mat): Box3 => boxOf(by, box.min, box.max);
const together = (boxes: readonly Box3[]): Box3 => around(boxes.flatMap((box) => [box.min, box.max]));

function shapeBox(shape: Shape, n: (value: Num) => number): Box3 {
  const vec = (value: Vec | undefined): V3 => (value === undefined ? [0, 0, 0] : [n(value[0]), n(value[1]), n(value[2])]);
  const block = (x: number, y: number, z: number): Box3 => ({ min: [-x / 2, -y / 2, 0], max: [x / 2, y / 2, z] });
  const round = (r: number, h: number): Box3 => block(r * 2, r * 2, h);
  const flat = (points: readonly (readonly number[])[], h: number): Box3 => around(points.flatMap(([x, y]) => [[x as number, y as number, 0], [x as number, y as number, h]]));
  const made = (): Box3 => {
    switch (shape.kind) {
      case "box":
      case "wedge":
        return block(...vec(shape.size));
      case "cylinder":
        return round(n(shape.r), n(shape.h));
      case "sphere":
        return round(n(shape.r), n(shape.r) * 2);
      case "cone":
        return round(Math.max(n(shape.r), n(shape.top)), n(shape.h));
      case "extrude":
        return flat(shape.outline.map(([x, y]) => [n(x), n(y)]), n(shape.h));
      case "text":
        return flat([[0, 0], ...textSquares(shape.text, n(shape.size)).flatMap((one) => [[one.x - one.side * 0.02, one.y - one.side * 0.02], [one.x + one.side * 1.02, one.y + one.side * 1.02]])], n(shape.h));
      case "gear": {
        const m = n(shape.module);
        const rim = shape.rim === undefined ? 2.5 * m + 2 : Math.max(0.6, n(shape.rim));
        return round(pitchRadius(shape.teeth, m) + (shape.inside === true ? 1.25 * m + rim : m), n(shape.h));
      }
      case "rack":
        return flat(rackOutline(shape.teeth, n(shape.module), n(shape.back)), n(shape.h));
      case "ratchet":
        return round(n(shape.r), n(shape.h));
      case "cam":
        return flat(camOutline(n(shape.r), n(shape.lift)), n(shape.h));
      case "join":
        return together(shape.of.map((one) => shapeBox(one, n)));
      case "cut":
      case "meet":
        return shapeBox(shape.of[0] as Shape, n);
      case "repeat": {
        const [x, y, z] = vec(shape.step);
        const last = shape.count - 1;
        const one = shapeBox(shape.of, n);
        return together([one, moved(one, translation([x * last, y * last, z * last]))]);
      }
      default: {
        const { count, around: axis } = shape;
        const sweep = shape.sweep === undefined ? 360 : n(shape.sweep);
        const step = Math.abs(Math.abs(sweep) - 360) < 1e-9 ? sweep / count : sweep / Math.max(1, count - 1);
        const one = shapeBox(shape.of, n);
        return together(Array.from({ length: count }, (_, k) => moved(one, rotation(axis, step * k))));
      }
    }
  };
  return shape.at === undefined && shape.turn === undefined ? made() : moved(made(), placed(vec(shape.at), vec(shape.turn)));
}

export function roughBoxes(design: Design): Box3[] {
  const env = envOf(design);
  const n = (value: Num) => evalNum(value, env) ?? 0;
  return design.parts.map((part) => moved(shapeBox(part.shape, n), placed([n(part.at[0]), n(part.at[1]), n(part.at[2])], [n(part.turn[0]), n(part.turn[1]), n(part.turn[2])])));
}

export function takenBoxes(design: Design, boxes: Readonly<Record<string, Box3>>): Box3[] {
  return [...Object.values(boxes), ...roughBoxes(design)];
}
