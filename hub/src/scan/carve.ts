import { unknown, type Cut } from "./apart.js";
import type { View } from "./types.js";

export type Block = { x: number; y: number; z: number; step: number; nx: number; ny: number; nz: number };
export type Field = Block & { value: Float32Array };

export function blockFor(low: readonly number[], high: readonly number[], most: number, least = 0.4): Block {
  const wide = Math.max(high[0] - low[0], high[1] - low[1], high[2] - Math.max(0, low[2]));
  const step = Math.max(least, wide / most);
  const nx = Math.ceil((high[0] - low[0]) / step) + 4;
  const ny = Math.ceil((high[1] - low[1]) / step) + 4;
  const nz = Math.ceil(high[2] / step) + 4;
  return { x: (low[0] + high[0]) / 2 - (nx / 2) * step + step / 2, y: (low[1] + high[1]) / 2 - (ny / 2) * step + step / 2, z: -step * 0.5, step, nx, ny, nz };
}

export const carveSettings = { lowest: 5, skip: 2, leastSeen: 5, plenty: 12 };

export function carve(block: Block, cuts: readonly Cut[], views: readonly View[], lowest = carveSettings.lowest): Field {
  const { nx, ny, nz, step } = block;
  const value = new Float32Array(nx * ny * nz).fill(-1);
  const keep = new Float32Array(lowest);
  const count = views.length;
  const skip = Math.min(lowest - 1, carveSettings.skip);
  const flat = new Float64Array(count * 18);
  views.forEach((view, v) => {
    flat.set(view.place.turn, v * 18);
    flat.set(view.place.move, v * 18 + 9);
    flat.set([view.lens.f, view.lens.cx, view.lens.cy, view.lens.k1, view.lens.k2], v * 18 + 12);
  });
  for (let k = 1; k < nz; k += 1) {
    const Z = block.z + k * step;
    for (let j = 0; j < ny; j += 1) {
      const Y = block.y + j * step;
      for (let i = 0; i < nx; i += 1) {
        const X = block.x + i * step;
        keep.fill(1);
        let seen = 0;
        for (let v = 0; v < count; v += 1) {
          const o = v * 18;
          const z = flat[o + 6] * X + flat[o + 7] * Y + flat[o + 8] * Z + flat[o + 11];
          if (z < 1) continue;
          const x = (flat[o] * X + flat[o + 1] * Y + flat[o + 2] * Z + flat[o + 9]) / z;
          const y = (flat[o + 3] * X + flat[o + 4] * Y + flat[o + 5] * Z + flat[o + 10]) / z;
          const q = x * x + y * y;
          const bend = flat[o + 12] * (1 + q * (flat[o + 15] + q * flat[o + 16]));
          const px = x * bend + flat[o + 13];
          const py = y * bend + flat[o + 14];
          const { width, height, sure } = cuts[v];
          const x0 = Math.floor(px);
          const y0 = Math.floor(py);
          if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) continue;
          const at = y0 * width + x0;
          const a = sure[at];
          const b = sure[at + 1];
          const c = sure[at + width];
          const d = sure[at + width + 1];
          if (a === unknown || b === unknown || c === unknown || d === unknown) continue;
          seen += 1;
          const s = px - x0;
          const t = py - y0;
          const p = ((a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t) / 127.5 - 1;
          if (p < keep[lowest - 1]) {
            let w = lowest - 1;
            while (w > 0 && keep[w - 1] > p) {
              keep[w] = keep[w - 1];
              w -= 1;
            }
            keep[w] = p;
            if (keep[lowest - 1] < -0.9) break;
          }
        }
        if (seen < carveSettings.leastSeen) continue;
        const from = seen < carveSettings.plenty ? 0 : skip;
        const upTo = Math.min(seen, from + lowest - skip);
        let sum = 0;
        for (let w = from; w < upTo; w += 1) sum += keep[w];
        value[(k * ny + j) * nx + i] = sum / (upTo - from);
      }
    }
  }
  return { ...block, value };
}

export function biggest(field: Field): Field {
  const { nx, ny, nz } = field;
  const value = field.value.slice();
  const label = new Int32Array(value.length);
  const stack = new Int32Array(value.length);
  const steps = [1, -1, nx, -nx, nx * ny, -nx * ny];
  const sizes: number[] = [0];
  for (let start = 0; start < value.length; start += 1) {
    if (value[start] <= 0 || label[start] !== 0) continue;
    const id = sizes.length;
    let n = 1;
    stack[0] = start;
    label[start] = id;
    let size = 0;
    while (n > 0) {
      const i = stack[--n];
      size += 1;
      for (const s of steps) {
        const j = i + s;
        if (j < 0 || j >= value.length || value[j] <= 0 || label[j] !== 0) continue;
        label[j] = id;
        stack[n++] = j;
      }
    }
    sizes.push(size);
  }
  const most = Math.max(...sizes);
  for (let i = 0; i < value.length; i += 1) if (label[i] !== 0 && sizes[label[i]] < most * 0.02) value[i] = -0.5;
  for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) value[j * nx + i] = -value[(ny + j) * nx + i] - 1e-4;
  for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) if (value[(ny + j) * nx + i] <= 0) value[j * nx + i] = -1;
  return { ...field, value };
}

export function boundsOf(field: Field): { low: number[]; high: number[] } | null {
  const { nx, ny, nz, value, step } = field;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let k = 1; k < nz; k += 1) {
    for (let j = 0; j < ny; j += 1) {
      for (let i = 0; i < nx; i += 1) {
        if (value[(k * ny + j) * nx + i] <= 0) continue;
        [field.x + i * step, field.y + j * step, field.z + k * step].forEach((p, a) => {
          low[a] = Math.min(low[a], p);
          high[a] = Math.max(high[a], p);
        });
      }
    }
  }
  return low[0] === Infinity ? null : { low, high };
}
