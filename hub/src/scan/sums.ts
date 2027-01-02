import type { Corner, Lens, Place, Spot } from "./types.js";

export function solve(a: Float64Array, b: Float64Array, n: number): boolean {
  for (let i = 0; i < n; i += 1) {
    let sum = a[i * n + i];
    for (let k = 0; k < i; k += 1) sum -= a[i * n + k] * a[i * n + k];
    if (!(sum > 1e-14)) return false;
    const root = Math.sqrt(sum);
    a[i * n + i] = root;
    for (let r = i + 1; r < n; r += 1) {
      let s = a[r * n + i];
      for (let k = 0; k < i; k += 1) s -= a[r * n + k] * a[i * n + k];
      a[r * n + i] = s / root;
    }
  }
  for (let i = 0; i < n; i += 1) {
    let s = b[i];
    for (let k = 0; k < i; k += 1) s -= a[i * n + k] * b[k];
    b[i] = s / a[i * n + i];
  }
  for (let i = n - 1; i >= 0; i -= 1) {
    let s = b[i];
    for (let k = i + 1; k < n; k += 1) s -= a[k * n + i] * b[k];
    b[i] = s / a[i * n + i];
  }
  return true;
}

export function turnBy(w: readonly number[]): number[] {
  const angle = Math.hypot(w[0], w[1], w[2]);
  if (angle < 1e-12) return [1, -w[2], w[1], w[2], 1, -w[0], -w[1], w[0], 1];
  const x = w[0] / angle;
  const y = w[1] / angle;
  const z = w[2] / angle;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const v = 1 - c;
  return [c + x * x * v, x * y * v - z * s, x * z * v + y * s, y * x * v + z * s, c + y * y * v, y * z * v - x * s, z * x * v - y * s, z * y * v + x * s, c + z * z * v];
}

export function times(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(9);
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
  return out;
}

export function flatFit(pairs: readonly Corner[]): number[] | null {
  if (pairs.length < 4) return null;
  const a = new Float64Array(64);
  const b = new Float64Array(8);
  let mx = 0;
  let my = 0;
  let mX = 0;
  let mY = 0;
  for (const p of pairs) {
    mx += p.x / pairs.length;
    my += p.y / pairs.length;
    mX += p.X / pairs.length;
    mY += p.Y / pairs.length;
  }
  let s = 0;
  let S = 0;
  for (const p of pairs) {
    s += Math.hypot(p.x - mx, p.y - my) / pairs.length;
    S += Math.hypot(p.X - mX, p.Y - mY) / pairs.length;
  }
  if (s < 1e-9 || S < 1e-9) return null;
  const row = new Float64Array(8);
  const add = (want: number): void => {
    for (let i = 0; i < 8; i += 1) {
      if (row[i] === 0) continue;
      b[i] += row[i] * want;
      for (let j = 0; j < 8; j += 1) a[i * 8 + j] += row[i] * row[j];
    }
  };
  for (const p of pairs) {
    const X = (p.X - mX) / S;
    const Y = (p.Y - mY) / S;
    const x = (p.x - mx) / s;
    const y = (p.y - my) / s;
    row.set([X, Y, 1, 0, 0, 0, -x * X, -x * Y]);
    add(x);
    row.set([0, 0, 0, X, Y, 1, -y * X, -y * Y]);
    add(y);
  }
  if (!solve(a, b, 8)) return null;
  const back = [s, 0, mx, 0, s, my, 0, 0, 1];
  const into = [1 / S, 0, -mX / S, 0, 1 / S, -mY / S, 0, 0, 1];
  return times(times(back, [...b, 1]), into);
}

export function through(h: readonly number[], X: number, Y: number): Spot {
  const w = h[6] * X + h[7] * Y + h[8];
  return { x: (h[0] * X + h[1] * Y + h[2]) / w, y: (h[3] * X + h[4] * Y + h[5]) / w };
}

export function onPicture(lens: Lens, place: Place, X: number, Y: number, Z: number): Spot | null {
  const { turn: r, move: t } = place;
  const z = r[6] * X + r[7] * Y + r[8] * Z + t[2];
  if (z <= 1e-6) return null;
  const x = (r[0] * X + r[1] * Y + r[2] * Z + t[0]) / z;
  const y = (r[3] * X + r[4] * Y + r[5] * Z + t[1]) / z;
  const q = x * x + y * y;
  const bend = 1 + q * (lens.k1 + q * lens.k2);
  return { x: lens.f * x * bend + lens.cx, y: lens.f * y * bend + lens.cy };
}

export function straight(lens: Lens, x: number, y: number): Spot {
  const u = (x - lens.cx) / lens.f;
  const v = (y - lens.cy) / lens.f;
  let a = u;
  let b = v;
  for (let i = 0; i < 8; i += 1) {
    const q = a * a + b * b;
    const bend = 1 + q * (lens.k1 + q * lens.k2);
    a = u / bend;
    b = v / bend;
  }
  return { x: a, y: b };
}

export function eyeOf(place: Place): number[] {
  const { turn: r, move: t } = place;
  return [-(r[0] * t[0] + r[3] * t[1] + r[6] * t[2]), -(r[1] * t[0] + r[4] * t[1] + r[7] * t[2]), -(r[2] * t[0] + r[5] * t[1] + r[8] * t[2])];
}
