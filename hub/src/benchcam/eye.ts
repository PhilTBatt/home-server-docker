import type { Lens } from "./lattice.js";

export type Eye = { x: number; y: number; z: number };

export const eyeSettings = { usual: 1.1, least: 0.6, most: 3.2, steady: 0.02 } as const;

export function eyeOf(lens: Lens): Eye {
  const { h, x: cx, y: cy } = lens;
  const wide = 2 * cx;
  const column = (at: number): [number, number, number] => [(h[at] - cx * h[at + 6]) / wide, (h[at + 3] - cy * h[at + 6]) / wide, h[at + 6]];
  const a = column(0);
  const b = column(1);
  const c = column(2);
  const size = a[0] * a[0] + a[1] * a[1];
  const [p, q] = [a[0] * b[0] + a[1] * b[1], a[2] * b[2]];
  const [r, s] = [size - b[0] * b[0] - b[1] * b[1], a[2] * a[2] - b[2] * b[2]];
  const weight = (p * p + r * r) / (size * size);
  const seen = -(p * q + r * s) / Math.max(1e-18, p * p + r * r);
  const usual = 1 / eyeSettings.usual ** 2;
  const trust = weight / (weight + eyeSettings.steady ** 2);
  const mixed = usual * (1 - trust) + (Number.isFinite(seen) ? seen : usual) * trust;
  const f = Math.min(eyeSettings.most, Math.max(eyeSettings.least, 1 / Math.sqrt(Math.max(1 / eyeSettings.most ** 2, mixed))));
  const flat = (v: readonly number[]): number[] => [v[0] / f, v[1] / f, v[2]];
  const [u, v, t] = [flat(a), flat(b), flat(c)];
  const long = Math.sqrt(Math.hypot(...u) * Math.hypot(...v)) || 1;
  const dot = (one: readonly number[], other: readonly number[]): number => one[0] * other[0] + one[1] * other[1] + one[2] * other[2];
  const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const [uu, uv, vv, ut, vt] = [dot(u, u), dot(u, v), dot(v, v), dot(u, t), dot(v, t)];
  const by = uu * vv - uv * uv || 1;
  return { x: -(ut * vv - vt * uv) / by, y: -(vt * uu - ut * uv) / by, z: Math.abs(dot(w, t)) / (Math.hypot(...w) || 1) / long };
}

export function leanAt(eye: Eye, x: number, y: number): { x: number; y: number } {
  return { x: (x - eye.x) / eye.z, y: (y - eye.y) / eye.z };
}
