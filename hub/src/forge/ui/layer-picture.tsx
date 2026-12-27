import { useEffect, useRef } from "preact/hooks";
import type { Plain } from "../breaking.js";
import { apply, type Mat, type V3 } from "../pose.js";

export const pictureSize = { width: 104, height: 84 } as const;
const yaw = (-58 * Math.PI) / 180;
const pitch = (24 * Math.PI) / 180;

export type Facet = { points: [number, number][]; shade: number; far: number; lines: [number, number][][] };

export function facetsOf(shape: Plain, pose: Mat): Facet[] {
  const points: V3[] = [];
  let low = Infinity;
  let long = 0;
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (let at = 0; at < shape.positions.length; at += 3) {
    const p = apply(pose, [shape.positions[at] as number, shape.positions[at + 1] as number, shape.positions[at + 2] as number]);
    points.push(p);
    for (let k = 0; k < 3; k += 1) {
      min[k] = Math.min(min[k] as number, p[k] as number);
      max[k] = Math.max(max[k] as number, p[k] as number);
    }
  }
  low = min[2];
  long = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const gap = long / 13;
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const eye: V3 = [cp * cy, cp * sy, sp];
  const flat = (p: V3): [number, number] => [-sy * p[0] + cy * p[1], -(-sp * cy * p[0] - sp * sy * p[1] + cp * p[2])];
  const deep = (p: V3): number => p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2];
  const out: Facet[] = [];
  for (let tri = 0; tri < shape.indices.length; tri += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => points[shape.indices[tri + k] as number]) as [V3, V3, V3];
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(n[0], n[1], n[2]);
    if (size < 1e-9 || n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] <= 0) continue;
    const lines: [number, number][][] = [];
    if (Math.abs(n[2]) / size < 0.98) {
      for (let z = low + gap * Math.ceil((Math.min(a[2], b[2], c[2]) - low) / gap); z <= Math.max(a[2], b[2], c[2]); z += gap) {
        const ends: V3[] = [];
        for (const [p, q] of [[a, b], [b, c], [c, a]] as const) if (p[2] > z !== q[2] > z) {
          const share = (z - p[2]) / (q[2] - p[2]);
          ends.push([p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share, z]);
        }
        if (ends.length === 2) lines.push(ends.map(flat));
      }
    }
    out.push({ points: [flat(a), flat(b), flat(c)], shade: 0.42 + 0.5 * Math.max(0, (n[0] * 0.25 - n[1] * 0.45 + n[2] * 0.86) / size), far: (deep(a) + deep(b) + deep(c)) / 3, lines });
  }
  return out.sort((a, b) => a.far - b.far);
}

export function LayerPicture({ shape, pose }: { shape: Plain; pose: Mat }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current;
    const pen = target?.getContext("2d") ?? null;
    if (target === null || pen === null) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    target.width = pictureSize.width * ratio;
    target.height = pictureSize.height * ratio;
    const facets = facetsOf(shape, pose);
    const xs = facets.flatMap((one) => one.points.map((p) => p[0]));
    const ys = facets.flatMap((one) => one.points.map((p) => p[1]));
    const [left, right, top, bottom] = [xs, ys].flatMap((list) => [list.reduce((a, b) => Math.min(a, b), Infinity), list.reduce((a, b) => Math.max(a, b), -Infinity)]) as [number, number, number, number];
    const by = Math.min((pictureSize.width - 10) / Math.max(1, right - left), (pictureSize.height - 10) / Math.max(1, bottom - top)) * ratio;
    pen.setTransform(by, 0, 0, by, target.width / 2 - ((left + right) / 2) * by, target.height - 5 * ratio - bottom * by);
    for (const one of facets) {
      const tone = Math.round(70 + 150 * one.shade);
      pen.beginPath();
      one.points.forEach((p, at) => (at === 0 ? pen.moveTo(p[0], p[1]) : pen.lineTo(p[0], p[1])));
      pen.closePath();
      pen.fillStyle = `rgb(${Math.round(tone * 0.62)}, ${Math.round(tone * 0.76)}, ${tone})`;
      pen.strokeStyle = pen.fillStyle;
      pen.lineWidth = (0.6 * ratio) / by;
      pen.fill();
      pen.stroke();
      pen.strokeStyle = "rgba(8, 12, 19, 0.75)";
      pen.lineWidth = (1 * ratio) / by;
      for (const line of one.lines) {
        const [from, to] = line as [[number, number], [number, number]];
        const over = (1.2 * ratio) / by / (Math.hypot(to[0] - from[0], to[1] - from[1]) || 1);
        pen.beginPath();
        pen.moveTo(from[0] - (to[0] - from[0]) * over, from[1] - (to[1] - from[1]) * over);
        pen.lineTo(to[0] + (to[0] - from[0]) * over, to[1] + (to[1] - from[1]) * over);
        pen.stroke();
      }
    }
  }, [shape, pose]);
  return <canvas ref={canvas} class="fg-way-picture" aria-hidden="true"></canvas>;
}
