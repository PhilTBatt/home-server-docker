import type { Grey } from "./steady.js";

export type Blob = { x: number; y: number; size: number; left: number; top: number; right: number; bottom: number; strength: number; lean: number; long: number; slim: number; tail: number; nose: number };

export const looksAway = [-14, -10, -6, 6, 10, 14];
const least = 9;

export function differs(now: Grey, others: readonly { grey: Grey; sheet: readonly number[] }[]): Uint8Array {
  const { width, height, data } = now;
  const out = new Uint8Array(width * height);
  const count = others.length;
  const half = count >> 1;
  const held = new Uint8Array(count);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = y * width + x;
    let n = 0;
    for (let k = 0; k < count; k += 1) {
      const h = others[k].sheet;
      const w = h[6] * x + h[7] * y + h[8];
      const px = (h[0] * x + h[1] * y + h[2]) / w;
      const py = (h[3] * x + h[4] * y + h[5]) / w;
      if (!(px >= 0 && py >= 0 && px < width - 1 && py < height - 1)) continue;
      const X = px | 0;
      const Y = py | 0;
      const a = px - X;
      const b = py - Y;
      const d = others[k].grey.data;
      const p = Y * width + X;
      const value = (d[p] * (1 - a) + d[p + 1] * a) * (1 - b) + (d[p + width] * (1 - a) + d[p + width + 1] * a) * b;
      let slot = n;
      while (slot > 0 && held[slot - 1] > value) {
        held[slot] = held[slot - 1];
        slot -= 1;
      }
      held[slot] = value;
      n += 1;
    }
    if (n < Math.min(3, half)) continue;
    const low = held[(n - 1) >> 1];
    const high = held[n >> 1];
    const value = data[at];
    out[at] = value < low ? low - value : value > high ? value - high : 0;
  }
  return out;
}

function eased(from: Uint8Array, now: Grey): Float32Array {
  const { width, height, data } = now;
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
    const at = y * width + x;
    let sum = 0;
    let low = 255;
    let high = 0;
    for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
      const p = at + j * width + i;
      sum += from[p];
      if (data[p] < low) low = data[p];
      if (data[p] > high) high = data[p];
    }
    out[at] = Math.max(0, sum / 9 - (high - low) * 0.3);
  }
  return out;
}

export function blobsIn(off: Uint8Array, now: Grey): Blob[] {
  const { width, height } = now;
  const soft = eased(off, now);
  const firm = 11;
  const faint = 6;
  const seen = new Uint8Array(width * height);
  const out: Blob[] = [];
  const line: number[] = [];
  for (let start = 0; start < soft.length; start += 1) {
    if (soft[start] < firm || seen[start] === 1) continue;
    seen[start] = 1;
    line.length = 0;
    line.push(start);
    const blob: Blob = { x: 0, y: 0, size: 0, left: width, top: height, right: 0, bottom: 0, strength: 0, lean: 0, long: 0, slim: 0, tail: 0, nose: 0 };
    let xx = 0;
    let yy = 0;
    let xy = 0;
    for (let n = 0; n < line.length; n += 1) {
      const at = line[n];
      const x = at % width;
      const y = (at - x) / width;
      const weight = soft[at];
      blob.size += 1;
      blob.strength += weight;
      blob.x += x * weight;
      blob.y += y * weight;
      xx += x * x * weight;
      yy += y * y * weight;
      xy += x * y * weight;
      if (x < blob.left) blob.left = x;
      if (x > blob.right) blob.right = x;
      if (y < blob.top) blob.top = y;
      if (y > blob.bottom) blob.bottom = y;
      for (let j = -2; j <= 2; j += 1) for (let i = -2; i <= 2; i += 1) {
        const X = x + i;
        const Y = y + j;
        if (X < 0 || Y < 0 || X >= width || Y >= height) continue;
        const p = Y * width + X;
        if (seen[p] === 0 && soft[p] >= faint) {
          seen[p] = 1;
          line.push(p);
        }
      }
    }
    if (blob.size < least) continue;
    blob.x /= blob.strength;
    blob.y /= blob.strength;
    xx = xx / blob.strength - blob.x * blob.x;
    yy = yy / blob.strength - blob.y * blob.y;
    xy = xy / blob.strength - blob.x * blob.y;
    const apart = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy);
    blob.lean = Math.atan2(2 * xy, xx - yy) / 2;
    blob.long = Math.sqrt(Math.max(0, (xx + yy + apart) / 2));
    blob.slim = Math.sqrt(Math.max(0, (xx + yy - apart) / 2));
    const c = Math.cos(blob.lean);
    const d = Math.sin(blob.lean);
    const solid = blob.strength / blob.size / 2;
    for (const at of line) {
      if (soft[at] < solid) continue;
      const x = at % width;
      const along = (x - blob.x) * c + ((at - x) / width - blob.y) * d;
      if (along < blob.tail) blob.tail = along;
      if (along > blob.nose) blob.nose = along;
    }
    blob.strength /= blob.size;
    out.push(blob);
  }
  return out.sort((a, b) => b.size * b.strength - a.size * a.strength).slice(0, 14);
}
