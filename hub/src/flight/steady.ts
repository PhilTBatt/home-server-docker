import { flatFit, solve, through, times, turnBy } from "../scan/sums.js";

export type Grey = { width: number; height: number; data: Uint8Array };
export type Eye = { f: number; cx: number; cy: number };
export type Pair = { x: number; y: number; X: number; Y: number };

const reach = 4;
const levels = 4;
const still = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export const eyeFor = (width: number, height: number, share = 0.74): Eye => ({ f: Math.max(width, height) * share, cx: (width - 1) / 2, cy: (height - 1) / 2 });
export const backOf = (r: readonly number[]): number[] => [r[0], r[3], r[6], r[1], r[4], r[7], r[2], r[5], r[8]];

export function seenAfter(eye: Eye, r: readonly number[], x: number, y: number): { x: number; y: number } {
  const u = (x - eye.cx) / eye.f;
  const v = (y - eye.cy) / eye.f;
  const w = r[6] * u + r[7] * v + r[8];
  return { x: eye.cx + (eye.f * (r[0] * u + r[1] * v + r[2])) / w, y: eye.cy + (eye.f * (r[3] * u + r[4] * v + r[5])) / w };
}

export function halved(from: Grey): Grey {
  const width = from.width >> 1;
  const height = from.height >> 1;
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = y * 2 * from.width + x * 2;
    data[y * width + x] = (from.data[at] + from.data[at + 1] + from.data[at + from.width] + from.data[at + from.width + 1] + 2) >> 2;
  }
  return { width, height, data };
}

export function stackOf(from: Grey): Grey[] {
  const out = [from];
  while (out.length < levels && Math.min(out[out.length - 1].width, out[out.length - 1].height) >= 48) out.push(halved(out[out.length - 1]));
  return out;
}

export function corners(from: Grey, cell = 22): { x: number; y: number }[] {
  const { width, height, data } = from;
  const out: { x: number; y: number }[] = [];
  const edge = 6;
  for (let top = edge; top + cell <= height - edge; top += cell) for (let left = edge; left + cell <= width - edge; left += cell) {
    let best = 60;
    let at = { x: -1, y: -1 };
    for (let y = top; y < top + cell; y += 2) for (let x = left; x < left + cell; x += 2) {
      let xx = 0;
      let yy = 0;
      let xy = 0;
      for (let j = -2; j <= 2; j += 1) for (let i = -2; i <= 2; i += 1) {
        const p = (y + j) * width + x + i;
        const gx = data[p + 1] - data[p - 1];
        const gy = data[p + width] - data[p - width];
        xx += gx * gx;
        yy += gy * gy;
        xy += gx * gy;
      }
      const least = (xx + yy - Math.sqrt((xx - yy) ** 2 + 4 * xy * xy)) / 50;
      if (least > best) {
        best = least;
        at = { x, y };
      }
    }
    if (at.x >= 0) out.push(at);
  }
  return out;
}

function between(from: Grey, x: number, y: number): number {
  const X = Math.floor(x);
  const Y = Math.floor(y);
  const a = x - X;
  const b = y - Y;
  const p = Y * from.width + X;
  const d = from.data;
  return (d[p] * (1 - a) + d[p + 1] * a) * (1 - b) + (d[p + from.width] * (1 - a) + d[p + from.width + 1] * a) * b;
}

const inside = (from: Grey, x: number, y: number, by: number): boolean => x >= by && y >= by && x < from.width - by - 1 && y < from.height - by - 1;

export function followed(was: Grey[], now: Grey[], x: number, y: number): { x: number; y: number } | null {
  let dx = 0;
  let dy = 0;
  for (let level = was.length - 1; level >= 0; level -= 1) {
    const scale = 1 / 2 ** level;
    const a = was[level];
    const b = now[level];
    const px = (x + 0.5) * scale - 0.5;
    const py = (y + 0.5) * scale - 0.5;
    dx *= 2;
    dy *= 2;
    if (!inside(a, px, py, reach + 1)) continue;
    let xx = 0;
    let yy = 0;
    let xy = 0;
    const side = reach * 2 + 1;
    const gx = new Float32Array(side * side);
    const gy = new Float32Array(side * side);
    const old = new Float32Array(side * side);
    for (let j = -reach, n = 0; j <= reach; j += 1) for (let i = -reach; i <= reach; i += 1, n += 1) {
      old[n] = between(a, px + i, py + j);
      gx[n] = (between(a, px + i + 1, py + j) - between(a, px + i - 1, py + j)) / 2;
      gy[n] = (between(a, px + i, py + j + 1) - between(a, px + i, py + j - 1)) / 2;
      xx += gx[n] * gx[n];
      yy += gy[n] * gy[n];
      xy += gx[n] * gy[n];
    }
    const det = xx * yy - xy * xy;
    if (det < 1e-3 * (xx + yy + 1) ** 2 && level === 0) return null;
    if (det < 1) continue;
    for (let turn = 0; turn < 8; turn += 1) {
      if (!inside(b, px + dx, py + dy, reach + 1)) return null;
      let ex = 0;
      let ey = 0;
      for (let j = -reach, n = 0; j <= reach; j += 1) for (let i = -reach; i <= reach; i += 1, n += 1) {
        const off = old[n] - between(b, px + dx + i, py + dy + j);
        ex += off * gx[n];
        ey += off * gy[n];
      }
      const sx = (yy * ex - xy * ey) / det;
      const sy = (xx * ey - xy * ex) / det;
      dx += sx;
      dy += sy;
      if (Math.abs(sx) + Math.abs(sy) < 0.02) break;
    }
    if (level === 0) {
      if (!inside(b, px + dx, py + dy, reach + 1)) return null;
      let off = 0;
      for (let j = -reach, n = 0; j <= reach; j += 1) for (let i = -reach; i <= reach; i += 1, n += 1) off += Math.abs(old[n] - between(b, px + dx + i, py + dy + j));
      if (off / (side * side) > 14) return null;
    }
  }
  return { x: x + dx, y: y + dy };
}

function middle(list: number[]): number {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length === 0 ? 0 : sorted[sorted.length >> 1];
}

export function turnBetween(eye: Eye, pairs: readonly Pair[], start: readonly number[] = still): { turn: number[]; off: number; agree: number } {
  let r = [...start];
  let off = 99;
  let agree = 0;
  for (let round = 0; round < 14; round += 1) {
    const misses = pairs.map((p) => {
      const at = seenAfter(eye, r, p.x, p.y);
      return Math.hypot(at.x - p.X, at.y - p.Y);
    });
    off = middle(misses);
    const wide = Math.max(1, off * 3);
    const a = new Float64Array(9);
    const b = new Float64Array(3);
    agree = 0;
    pairs.forEach((p, n) => {
      if (misses[n] > wide) return;
      agree += 1;
      const weight = (1 - (misses[n] / wide) ** 2) ** 2;
      const at = seenAfter(eye, r, p.x, p.y);
      const u = (at.x - eye.cx) / eye.f;
      const v = (at.y - eye.cy) / eye.f;
      const rows = [[-u * v, 1 + u * u, -v, (p.X - at.x) / eye.f], [-(1 + v * v), u * v, u, (p.Y - at.y) / eye.f]];
      for (const row of rows) for (let i = 0; i < 3; i += 1) {
        b[i] += weight * row[i] * row[3];
        for (let j = 0; j < 3; j += 1) a[i * 3 + j] += weight * row[i] * row[j];
      }
    });
    for (let i = 0; i < 3; i += 1) a[i * 4] += 1e-9;
    if (agree < 6 || !solve(a, b, 3)) return { turn: [...start], off: 99, agree: 0 };
    r = times(turnBy([b[0], b[1], b[2]]), r);
    if (Math.hypot(b[0], b[1], b[2]) < 1e-6) break;
  }
  return { turn: r, off, agree };
}

export function pairsBetween(was: Grey[], now: Grey[], spots: readonly { x: number; y: number }[]): Pair[] {
  const out: Pair[] = [];
  for (const spot of spots) {
    const at = followed(was, now, spot.x, spot.y);
    if (at !== null) out.push({ x: spot.x, y: spot.y, X: at.x, Y: at.y });
  }
  return out;
}

export function sheetBetween(pairs: readonly Pair[], eye: Eye, start: readonly number[]): { sheet: number[]; off: number } {
  const first = sheetOf(eye, start);
  let sheet = first;
  let off = 99;
  for (let round = 0; round < 6; round += 1) {
    const misses = pairs.map((p) => {
      const at = through(sheet, p.x, p.y);
      return Math.hypot(at.x - p.X, at.y - p.Y);
    });
    off = middle(misses);
    const wide = Math.max(0.6, off * 2.5);
    const kept = pairs.filter((_, n) => misses[n] < wide);
    if (kept.length < 20) return { sheet: first, off };
    const next = flatFit(kept.map((p) => ({ x: p.X, y: p.Y, X: p.x, Y: p.y })));
    if (next === null) return { sheet: first, off };
    sheet = next;
  }
  return { sheet, off };
}

export function sheetOf(eye: Eye, r: readonly number[]): number[] {
  const { f, cx, cy } = eye;
  return times(times([f, 0, cx, 0, f, cy, 0, 0, 1], r), [1 / f, 0, -cx / f, 0, 1 / f, -cy / f, 0, 0, 1]);
}
