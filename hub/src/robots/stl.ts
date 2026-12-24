import { index, type Part, type Vec } from "./model.js";
import { pla } from "./parts.js";

export const stlSides = 48;
export type MeshFacts = { size: Vec; cubicMm: number; grams: number };

type Tri = [Vec, Vec, Vec];

function box(size: Vec): Tri[] {
  const [x, y, z] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const c: Vec[] = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
  const quads: [number, number, number, number][] = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]];
  return quads.flatMap(([a, b, d, e]) => [[c[a] as Vec, c[b] as Vec, c[d] as Vec], [c[a] as Vec, c[d] as Vec, c[e] as Vec]] as Tri[]);
}

function wheel(radius: number, width: number): Tri[] {
  const out: Tri[] = [];
  const h = width / 2;
  for (let at = 0; at < stlSides; at += 1) {
    const a = (at / stlSides) * 2 * Math.PI;
    const b = ((at + 1) / stlSides) * 2 * Math.PI;
    const p: Vec = [Math.cos(a) * radius, Math.sin(a) * radius, 0];
    const q: Vec = [Math.cos(b) * radius, Math.sin(b) * radius, 0];
    out.push([[p[0], p[1], -h], [q[0], q[1], h], [p[0], p[1], h]], [[p[0], p[1], -h], [q[0], q[1], -h], [q[0], q[1], h]], [[0, 0, h], [p[0], p[1], h], [q[0], q[1], h]], [[0, 0, -h], [q[0], q[1], -h], [p[0], p[1], -h]]);
  }
  return out;
}

export function trianglesOf(part: Part): Tri[] {
  if (part.kind === "wheel") return wheel((part.size[(index(part.axis) + 1) % 3] as number) / 2, part.size[index(part.axis)] as number);
  const flat = [...part.size].sort((a, b) => b - a) as Vec;
  return box([flat[0], flat[1], flat[2]]);
}

export function stlOf(part: Part): Uint8Array {
  const tris = trianglesOf(part);
  const bytes = new Uint8Array(84 + tris.length * 50);
  const view = new DataView(bytes.buffer);
  view.setUint32(80, tris.length, true);
  tris.forEach((tri, at) => {
    const o = 84 + at * 50;
    const [a, b, c] = tri;
    const u: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: Vec = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const long = Math.hypot(n[0], n[1], n[2]) || 1;
    [n[0] / long, n[1] / long, n[2] / long, ...a, ...b, ...c].forEach((value, i) => view.setFloat32(o + i * 4, value, true));
  });
  return bytes;
}

export function stlName(part: Part, robot: string): string {
  const safe = robot.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "robot";
  return `${safe}-${part.kind}-${part.size.map((value) => Math.round(value)).join("x")}.stl`;
}

function factsOf(count: number, corner: (tri: number, which: number) => Vec): MeshFacts | null {
  if (count < 4) return null;
  const low: Vec = [Infinity, Infinity, Infinity];
  const high: Vec = [-Infinity, -Infinity, -Infinity];
  let six = 0;
  for (let at = 0; at < count; at += 1) {
    const a = corner(at, 0);
    const b = corner(at, 1);
    const c = corner(at, 2);
    for (const p of [a, b, c]) {
      for (const k of [0, 1, 2] as const) {
        if (!Number.isFinite(p[k])) return null;
        low[k] = Math.min(low[k], p[k]);
        high[k] = Math.max(high[k], p[k]);
      }
    }
    six += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  const cubicMm = Math.abs(six) / 6;
  const size: Vec = [Math.round((high[0] - low[0]) * 10) / 10, Math.round((high[2] - low[2]) * 10) / 10, Math.round((high[1] - low[1]) * 10) / 10];
  if (cubicMm <= 0 || size.some((one) => one < 1)) return null;
  return { size, cubicMm, grams: Math.max(0.1, Math.round((cubicMm / 1000) * pla.density * pla.fill * 10) / 10) };
}

export function stlFacts(bytes: Uint8Array): MeshFacts | null {
  if (bytes.length < 84) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  if (84 + count * 50 !== bytes.length) return null;
  return factsOf(count, (tri, which) => [view.getFloat32(84 + tri * 50 + 12 + which * 12, true), view.getFloat32(84 + tri * 50 + 16 + which * 12, true), view.getFloat32(84 + tri * 50 + 20 + which * 12, true)]);
}

export function meshFacts(bytes: Uint8Array): MeshFacts | null {
  if (bytes.length < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = view.getUint32(4, true);
  if (length % 4 !== 0 || 8 + length > bytes.length) return null;
  let header: { vertices?: unknown; triangles?: unknown };
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length))) as { vertices?: unknown; triangles?: unknown };
  } catch {
    return null;
  }
  const vertices = header.vertices;
  const triangles = header.triangles;
  if (typeof vertices !== "number" || typeof triangles !== "number" || 8 + length + vertices * 12 + triangles * 12 !== bytes.length) return null;
  const at = 8 + length;
  const point = (i: number): Vec => (i >= vertices ? [NaN, NaN, NaN] : [view.getFloat32(at + i * 12, true), view.getFloat32(at + i * 12 + 4, true), view.getFloat32(at + i * 12 + 8, true)]);
  return factsOf(triangles, (tri, which) => point(view.getUint32(at + vertices * 12 + (tri * 3 + which) * 4, true)));
}
