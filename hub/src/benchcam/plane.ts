import type { Spot } from "./flat.js";

export type Pair = { from: Spot; to: Spot };

export function solved(rows: number[][]): number[] | null {
  const n = rows.length;
  for (let i = 0; i < n; i += 1) {
    let best = i;
    for (let r = i + 1; r < n; r += 1) if (Math.abs(rows[r][i]) > Math.abs(rows[best][i])) best = r;
    if (Math.abs(rows[best][i]) < 1e-12) return null;
    const swap = rows[i];
    rows[i] = rows[best];
    rows[best] = swap;
    for (let r = 0; r < n; r += 1) {
      if (r === i) continue;
      const f = rows[r][i] / rows[i][i];
      if (f !== 0) for (let c = i; c <= n; c += 1) rows[r][c] -= f * rows[i][c];
    }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

function settled(spots: Spot[]): { x: number; y: number; k: number } {
  let x = 0;
  let y = 0;
  for (const spot of spots) {
    x += spot.x;
    y += spot.y;
  }
  x /= spots.length;
  y /= spots.length;
  let far = 0;
  for (const spot of spots) far += Math.hypot(spot.x - x, spot.y - y);
  return { x, y, k: far === 0 ? 1 : (Math.SQRT2 * spots.length) / far };
}

export function times(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
  return out;
}

export function planeFrom(pairs: readonly Pair[]): number[] | null {
  if (pairs.length < 4) return null;
  const a = settled(pairs.map((pair) => pair.from));
  const b = settled(pairs.map((pair) => pair.to));
  const rows = Array.from({ length: 8 }, () => new Array<number>(9).fill(0));
  const add = (line: readonly number[], want: number): void => {
    for (let i = 0; i < 8; i += 1) {
      const by = line[i];
      if (by === 0) continue;
      rows[i][8] += by * want;
      for (let j = 0; j < 8; j += 1) rows[i][j] += by * line[j];
    }
  };
  for (const { from, to } of pairs) {
    const x = (from.x - a.x) * a.k;
    const y = (from.y - a.y) * a.k;
    const u = (to.x - b.x) * b.k;
    const v = (to.y - b.y) * b.k;
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const found = solved(rows);
  if (found === null || found.some((one) => !Number.isFinite(one))) return null;
  const whole = times([1 / b.k, 0, b.x, 0, 1 / b.k, b.y, 0, 0, 1], times([...found, 1], [a.k, 0, -a.k * a.x, 0, a.k, -a.k * a.y, 0, 0, 1]));
  return whole[8] === 0 ? null : whole.map((one) => one / whole[8]);
}

export function through(h: readonly number[], x: number, y: number): Spot {
  const w = h[6] * x + h[7] * y + h[8];
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
}

export function backwards(h: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, i, j] = h;
  const out = [e * j - f * i, c * i - b * j, b * f - c * e, f * g - d * j, a * j - c * g, c * d - a * f, d * i - e * g, b * g - a * i, a * e - b * d];
  return out.map((one) => one / out[8]);
}
