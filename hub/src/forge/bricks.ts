import type { V3 } from "./pose.js";

export type Lattice = { n: V3; h: V3; origin: V3; stiff: Float32Array };
export type Brick = { whole: Float64Array; blocks: Float64Array; stress: Float64Array; inner: Float64Array; };
export type Mesh = { cells: Int32Array; joins: Int32Array; scale: Float64Array; nodes: number; nodeOf: Int32Array; cellOf: Int32Array };
export type Bent = { moves: Float64Array; steps: number; settled: boolean };
export type Bender = { bend(push: Float64Array, close?: number, most?: number): Bent; times(u: Float64Array, out: Float64Array): void; free: Uint8Array };
export type Fold = { at: number; settled: boolean; moves: Float64Array | null };

export const corners = 8;
const smooth = 3;
const denseMost = 450;
const foldSteps = 10;
const signs: readonly V3[] = Array.from({ length: corners }, (_none, at) => [at & 1 ? 1 : -1, at & 2 ? 1 : -1, at & 4 ? 1 : -1] as V3);

export function isotropic(young: number, poisson: number): Float64Array {
  const c = new Float64Array(36);
  const lame = (young * poisson) / ((1 + poisson) * (1 - 2 * poisson));
  const shear = young / (2 * (1 + poisson));
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) c[i * 6 + j] = lame + (i === j ? 2 * shear : 0);
    c[(i + 3) * 7] = shear;
  }
  return c;
}

function inverted(from: Float64Array, size: number): Float64Array {
  const a = Float64Array.from(from);
  const out = new Float64Array(size * size);
  for (let i = 0; i < size; i += 1) out[i * size + i] = 1;
  for (let col = 0; col < size; col += 1) {
    let best = col;
    for (let row = col + 1; row < size; row += 1) if (Math.abs(a[row * size + col] as number) > Math.abs(a[best * size + col] as number)) best = row;
    for (let k = 0; k < size; k += 1) {
      const held = a[col * size + k] as number;
      a[col * size + k] = a[best * size + k] as number;
      a[best * size + k] = held;
      const other = out[col * size + k] as number;
      out[col * size + k] = out[best * size + k] as number;
      out[best * size + k] = other;
    }
    const by = 1 / (a[col * size + col] as number);
    for (let k = 0; k < size; k += 1) {
      a[col * size + k] = (a[col * size + k] as number) * by;
      out[col * size + k] = (out[col * size + k] as number) * by;
    }
    for (let row = 0; row < size; row += 1) {
      if (row === col) continue;
      const take = a[row * size + col] as number;
      if (take === 0) continue;
      for (let k = 0; k < size; k += 1) {
        a[row * size + k] = (a[row * size + k] as number) - take * (a[col * size + k] as number);
        out[row * size + k] = (out[row * size + k] as number) - take * (out[col * size + k] as number);
      }
    }
  }
  return out;
}

function strainsAt(at: V3, h: V3): { b: Float64Array; g: Float64Array } {
  const b = new Float64Array(6 * 24);
  const g = new Float64Array(6 * 9);
  const row = (into: Float64Array, wide: number, col: number, d: V3) => {
    into[0 * wide + col] = d[0];
    into[3 * wide + col] = d[1];
    into[5 * wide + col] = d[2];
    into[1 * wide + col + 1] = d[1];
    into[3 * wide + col + 1] = d[0];
    into[4 * wide + col + 1] = d[2];
    into[2 * wide + col + 2] = d[2];
    into[4 * wide + col + 2] = d[1];
    into[5 * wide + col + 2] = d[0];
  };
  signs.forEach((s, node) => {
    const [x, y, z] = [1 + s[0] * at[0], 1 + s[1] * at[1], 1 + s[2] * at[2]];
    row(b, 24, node * 3, [(s[0] * y * z) / (4 * h[0]), (s[1] * x * z) / (4 * h[1]), (s[2] * x * y) / (4 * h[2])]);
  });
  for (let k = 0; k < 3; k += 1) {
    const d: V3 = [0, 0, 0];
    d[k] = (-4 * (at[k] as number)) / (h[k] as number);
    row(g, 9, k * 3, d);
  }
  return { b, g };
}

export function brickOf(h: V3, stiffness: Float64Array): Brick {
  const uu = new Float64Array(576);
  const ua = new Float64Array(24 * 9);
  const aa = new Float64Array(81);
  const point = 1 / Math.sqrt(3);
  const volume = (h[0] * h[1] * h[2]) / 8;
  const times = (left: Float64Array, wideLeft: number, right: Float64Array, wideRight: number, into: Float64Array) => {
    for (let i = 0; i < wideLeft; i += 1) {
      for (let j = 0; j < wideRight; j += 1) {
        let sum = 0;
        for (let p = 0; p < 6; p += 1) for (let q = 0; q < 6; q += 1) sum += (left[p * wideLeft + i] as number) * (stiffness[p * 6 + q] as number) * (right[q * wideRight + j] as number);
        into[i * wideRight + j] = (into[i * wideRight + j] as number) + sum * volume;
      }
    }
  };
  for (const s of signs) {
    const { b, g } = strainsAt([s[0] * point, s[1] * point, s[2] * point], h);
    times(b, 24, b, 24, uu);
    times(b, 24, g, 9, ua);
    times(g, 9, g, 9, aa);
  }
  const back = inverted(aa, 9);
  const inner = new Float64Array(9 * 24);
  for (let i = 0; i < 9; i += 1) for (let j = 0; j < 24; j += 1) for (let k = 0; k < 9; k += 1) inner[i * 24 + j] = (inner[i * 24 + j] as number) - (back[i * 9 + k] as number) * (ua[j * 9 + k] as number);
  const whole = Float64Array.from(uu);
  for (let i = 0; i < 24; i += 1) for (let j = 0; j < 24; j += 1) for (let k = 0; k < 9; k += 1) whole[i * 24 + j] = (whole[i * 24 + j] as number) + (ua[i * 9 + k] as number) * (inner[k * 24 + j] as number);
  const stress = new Float64Array(corners * 6 * 24);
  signs.forEach((s, corner) => {
    const { b, g } = strainsAt(s, h);
    for (let q = 0; q < 6; q += 1) for (let j = 0; j < 24; j += 1) for (let k = 0; k < 9; k += 1) b[q * 24 + j] = (b[q * 24 + j] as number) + (g[q * 9 + k] as number) * (inner[k * 24 + j] as number);
    for (let p = 0; p < 6; p += 1) for (let j = 0; j < 24; j += 1) for (let q = 0; q < 6; q += 1) stress[(corner * 6 + p) * 24 + j] = (stress[(corner * 6 + p) * 24 + j] as number) + (stiffness[p * 6 + q] as number) * (b[q * 24 + j] as number);
  });
  return { whole, blocks: blocksOf(whole), stress, inner };
}

const wave = (mode: number, node: number): number => {
  const both = mode & ~node & 7;
  return ((both & 1) + ((both >> 1) & 1) + ((both >> 2) & 1)) % 2 === 0 ? 1 : -1;
};

function blocksOf(whole: Float64Array): Float64Array {
  const blocks = new Float64Array(72);
  for (let family = 0; family < 8; family += 1) {
    for (let a = 0; a < 3; a += 1) {
      for (let b = 0; b < 3; b += 1) {
        let sum = 0;
        for (let i = 0; i < 8; i += 1) for (let j = 0; j < 8; j += 1) sum += wave(family ^ (1 << a), i) * wave(family ^ (1 << b), j) * (whole[(i * 3 + a) * 24 + j * 3 + b] as number);
        blocks[family * 9 + a * 3 + b] = sum / 64;
      }
    }
  }
  return blocks;
}

function dot(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let k = 0; k < a.length; k += 1) sum += (a[k] as number) * (b[k] as number);
  return sum;
}

export function cellIndex(n: V3, x: number, y: number, z: number): number {
  return x + n[0] * (y + n[1] * z);
}

export function meshOf(lattice: Lattice): Mesh {
  const [nx, ny, nz] = lattice.n;
  const cellOf = new Int32Array(nx * ny * nz).fill(-1);
  const nodeOf = new Int32Array((nx + 1) * (ny + 1) * (nz + 1)).fill(-1);
  let count = 0;
  for (const one of lattice.stiff) if (one > 0) count += 1;
  const cells = new Int32Array(count);
  const joins = new Int32Array(count * 8);
  const scale = new Float64Array(count);
  let nodes = 0;
  let at = 0;
  for (let z = 0; z < nz; z += 1) {
    for (let y = 0; y < ny; y += 1) {
      for (let x = 0; x < nx; x += 1) {
        const cell = x + nx * (y + ny * z);
        const stiff = lattice.stiff[cell] as number;
        if (stiff <= 0) continue;
        cells[at] = cell;
        cellOf[cell] = at;
        scale[at] = stiff;
        for (let corner = 0; corner < 8; corner += 1) {
          const node = x + (corner & 1) + (nx + 1) * (y + ((corner >> 1) & 1) + (ny + 1) * (z + (corner >> 2)));
          if ((nodeOf[node] as number) < 0) {
            nodeOf[node] = nodes;
            nodes += 1;
          }
          joins[at * 8 + corner] = nodeOf[node] as number;
        }
        at += 1;
      }
    }
  }
  return { cells, joins, scale, nodes, nodeOf, cellOf };
}

type Up = { nodes: Int32Array; share: Float64Array; inner: Float64Array };
type Level = { size: number; count: number; joins: Int32Array; scale: Float64Array | null; own: Float32Array | null; turn: Float64Array; least: number; most: number; up: Up | null; r: Float64Array; x: Float64Array; d: Float64Array; q: Float64Array };

function timesBricks(level: Level, blocks: Float64Array, u: Float64Array, out: Float64Array): void {
  out.fill(0);
  const { joins, scale, count } = level;
  const m = new Float64Array(24);
  const f = new Float64Array(24);
  for (let e = 0; e < count; e += 1) {
    const at = e * 8;
    for (let c = 0; c < 3; c += 1) {
      const u0 = u[(joins[at] as number) * 3 + c] as number;
      const u1 = u[(joins[at + 1] as number) * 3 + c] as number;
      const u2 = u[(joins[at + 2] as number) * 3 + c] as number;
      const u3 = u[(joins[at + 3] as number) * 3 + c] as number;
      const u4 = u[(joins[at + 4] as number) * 3 + c] as number;
      const u5 = u[(joins[at + 5] as number) * 3 + c] as number;
      const u6 = u[(joins[at + 6] as number) * 3 + c] as number;
      const u7 = u[(joins[at + 7] as number) * 3 + c] as number;
      const a0 = u1 + u0;
      const a1 = u1 - u0;
      const a2 = u3 + u2;
      const a3 = u3 - u2;
      const a4 = u5 + u4;
      const a5 = u5 - u4;
      const a6 = u7 + u6;
      const a7 = u7 - u6;
      const b0 = a2 + a0;
      const b1 = a3 + a1;
      const b2 = a2 - a0;
      const b3 = a3 - a1;
      const b4 = a6 + a4;
      const b5 = a7 + a5;
      const b6 = a6 - a4;
      const b7 = a7 - a5;
      m[c] = b4 + b0;
      m[3 + c] = b5 + b1;
      m[6 + c] = b6 + b2;
      m[9 + c] = b7 + b3;
      m[12 + c] = b4 - b0;
      m[15 + c] = b5 - b1;
      m[18 + c] = b6 - b2;
      m[21 + c] = b7 - b3;
    }
    const s = (scale as Float64Array)[e] as number;
    for (let family = 0; family < 8; family += 1) {
      const k = family * 9;
      const i0 = (family ^ 1) * 3;
      const i1 = (family ^ 2) * 3 + 1;
      const i2 = (family ^ 4) * 3 + 2;
      const m0 = m[i0] as number;
      const m1 = m[i1] as number;
      const m2 = m[i2] as number;
      f[i0] = s * ((blocks[k] as number) * m0 + (blocks[k + 1] as number) * m1 + (blocks[k + 2] as number) * m2);
      f[i1] = s * ((blocks[k + 3] as number) * m0 + (blocks[k + 4] as number) * m1 + (blocks[k + 5] as number) * m2);
      f[i2] = s * ((blocks[k + 6] as number) * m0 + (blocks[k + 7] as number) * m1 + (blocks[k + 8] as number) * m2);
    }
    for (let c = 0; c < 3; c += 1) {
      const f0 = f[c] as number;
      const f1 = f[3 + c] as number;
      const f2 = f[6 + c] as number;
      const f3 = f[9 + c] as number;
      const f4 = f[12 + c] as number;
      const f5 = f[15 + c] as number;
      const f6 = f[18 + c] as number;
      const f7 = f[21 + c] as number;
      const a0 = f0 - f1;
      const a1 = f0 + f1;
      const a2 = f2 - f3;
      const a3 = f2 + f3;
      const a4 = f4 - f5;
      const a5 = f4 + f5;
      const a6 = f6 - f7;
      const a7 = f6 + f7;
      const b0 = a0 - a2;
      const b1 = a1 - a3;
      const b2 = a0 + a2;
      const b3 = a1 + a3;
      const b4 = a4 - a6;
      const b5 = a5 - a7;
      const b6 = a4 + a6;
      const b7 = a5 + a7;
      const d0 = (joins[at] as number) * 3 + c;
      out[d0] = (out[d0] as number) + b0 - b4;
      const d1 = (joins[at + 1] as number) * 3 + c;
      out[d1] = (out[d1] as number) + b1 - b5;
      const d2 = (joins[at + 2] as number) * 3 + c;
      out[d2] = (out[d2] as number) + b2 - b6;
      const d3 = (joins[at + 3] as number) * 3 + c;
      out[d3] = (out[d3] as number) + b3 - b7;
      const d4 = (joins[at + 4] as number) * 3 + c;
      out[d4] = (out[d4] as number) + b0 + b4;
      const d5 = (joins[at + 5] as number) * 3 + c;
      out[d5] = (out[d5] as number) + b1 + b5;
      const d6 = (joins[at + 6] as number) * 3 + c;
      out[d6] = (out[d6] as number) + b2 + b6;
      const d7 = (joins[at + 7] as number) * 3 + c;
      out[d7] = (out[d7] as number) + b3 + b7;
    }
  }
}

function timesOwn(level: Level, u: Float64Array, out: Float64Array): void {
  out.fill(0);
  const { joins, count } = level;
  const own = level.own as Float32Array;
  const here = new Float64Array(24);
  for (let e = 0; e < count; e += 1) {
    for (let node = 0; node < 8; node += 1) {
      const from = (joins[e * 8 + node] as number) * 3;
      here[node * 3] = u[from] as number;
      here[node * 3 + 1] = u[from + 1] as number;
      here[node * 3 + 2] = u[from + 2] as number;
    }
    let k = e * 576;
    for (let node = 0; node < 8; node += 1) {
      const to = (joins[e * 8 + node] as number) * 3;
      for (let c = 0; c < 3; c += 1) {
        let sum = 0;
        for (let j = 0; j < 24; j += 4) sum += (own[k + j] as number) * (here[j] as number) + (own[k + j + 1] as number) * (here[j + 1] as number) + (own[k + j + 2] as number) * (here[j + 2] as number) + (own[k + j + 3] as number) * (here[j + 3] as number);
        k += 24;
        out[to + c] = (out[to + c] as number) + sum;
      }
    }
  }
}

const trio = Array.from({ length: 27 }, (_none, at) => [at % 3, Math.floor(at / 3) % 3, Math.floor(at / 9)] as V3);
const shares = Float64Array.from(trio.flatMap((spot) => signs.map((_none, parent) => [0, 1, 2].reduce((sum, k) => sum * ((parent >> k) & 1 ? (spot[k] as number) / 2 : 1 - (spot[k] as number) / 2), 1))));

function childOf(child: number, inner: Float64Array): Float64Array {
  const out = new Float64Array(576);
  for (let node = 0; node < 8; node += 1) {
    const spot = [0, 1, 2].map((k) => ((child >> k) & 1) + ((node >> k) & 1));
    const at = (spot[0] as number) + 3 * (spot[1] as number) + 9 * (spot[2] as number);
    for (let c = 0; c < 3; c += 1) {
      const row = (node * 3 + c) * 24;
      for (let parent = 0; parent < 8; parent += 1) out[row + parent * 3 + c] = shares[at * 8 + parent] as number;
      for (let axis = 0; axis < 3; axis += 1) if (spot[axis] === 1) for (let j = 0; j < 24; j += 1) out[row + j] = (out[row + j] as number) + (inner[(axis * 3 + c) * 24 + j] as number);
    }
  }
  return out;
}

function gathered(from: ArrayLike<number>, start: number, child: Float64Array, free: Uint8Array | null, into: Float64Array, by: number, room: Float64Array): void {
  room.fill(0);
  for (let i = 0; i < 24; i += 1) {
    if (free !== null && free[i] === 0) continue;
    for (let j = 0; j < 24; j += 1) {
      const value = (from[start + i * 24 + j] as number) * by;
      if (value === 0 || (free !== null && free[j] === 0)) continue;
      for (let k = 0; k < 24; k += 1) room[i * 24 + k] = (room[i * 24 + k] as number) + value * (child[j * 24 + k] as number);
    }
  }
  for (let i = 0; i < 24; i += 1) {
    for (let j = 0; j < 24; j += 1) {
      const weight = child[i * 24 + j] as number;
      if (weight === 0) continue;
      for (let k = 0; k < 24; k += 1) into[j * 24 + k] = (into[j * 24 + k] as number) + weight * (room[i * 24 + k] as number);
    }
  }
}

function lowered(up: Up, joins: Int32Array, fine: Float64Array, coarse: Float64Array): void {
  coarse.fill(0);
  const here = new Float64Array(24);
  const mid = new Float64Array(9);
  for (let e = 0; e < joins.length / 8; e += 1) {
    here.fill(0);
    mid.fill(0);
    for (let at = 0; at < 27; at += 1) {
      const node = up.nodes[e * 27 + at] as number;
      if (node < 0) continue;
      const share = up.share[node] as number;
      const [x, y, z] = trio[at] as V3;
      for (let c = 0; c < 3; c += 1) {
        const value = (fine[node * 3 + c] as number) * share;
        for (let parent = 0; parent < 8; parent += 1) here[parent * 3 + c] = (here[parent * 3 + c] as number) + (shares[at * 8 + parent] as number) * value;
        if (x === 1) mid[c] = (mid[c] as number) + value;
        if (y === 1) mid[3 + c] = (mid[3 + c] as number) + value;
        if (z === 1) mid[6 + c] = (mid[6 + c] as number) + value;
      }
    }
    for (let j = 0; j < 24; j += 1) {
      let sum = here[j] as number;
      for (let k = 0; k < 9; k += 1) sum += (up.inner[k * 24 + j] as number) * (mid[k] as number);
      const dof = (joins[e * 8 + ((j / 3) | 0)] as number) * 3 + (j % 3);
      coarse[dof] = (coarse[dof] as number) + sum;
    }
  }
}

function raised(up: Up, joins: Int32Array, coarse: Float64Array, fine: Float64Array, free: Uint8Array | null): void {
  const here = new Float64Array(24);
  const mid = new Float64Array(9);
  for (let e = 0; e < joins.length / 8; e += 1) {
    for (let j = 0; j < 24; j += 1) here[j] = coarse[(joins[e * 8 + ((j / 3) | 0)] as number) * 3 + (j % 3)] as number;
    for (let k = 0; k < 9; k += 1) {
      let sum = 0;
      for (let j = 0; j < 24; j += 1) sum += (up.inner[k * 24 + j] as number) * (here[j] as number);
      mid[k] = sum;
    }
    for (let at = 0; at < 27; at += 1) {
      const node = up.nodes[e * 27 + at] as number;
      if (node < 0) continue;
      const share = up.share[node] as number;
      const [x, y, z] = trio[at] as V3;
      for (let c = 0; c < 3; c += 1) {
        const dof = node * 3 + c;
        if (free !== null && free[dof] === 0) continue;
        let sum = 0;
        for (let parent = 0; parent < 8; parent += 1) sum += (shares[at * 8 + parent] as number) * (here[parent * 3 + c] as number);
        if (x === 1) sum += mid[c] as number;
        if (y === 1) sum += mid[3 + c] as number;
        if (z === 1) sum += mid[6 + c] as number;
        fine[dof] = (fine[dof] as number) + sum * share;
      }
    }
  }
}

function factored(level: Level): Float64Array {
  const size = level.size;
  const full = new Float64Array(size * size);
  const own = level.own as Float32Array;
  for (let e = 0; e < level.count; e += 1) for (let i = 0; i < 24; i += 1) for (let j = 0; j < 24; j += 1) {
    const row = (level.joins[e * 8 + ((i / 3) | 0)] as number) * 3 + (i % 3);
    const col = (level.joins[e * 8 + ((j / 3) | 0)] as number) * 3 + (j % 3);
    full[row * size + col] = (full[row * size + col] as number) + (own[e * 576 + i * 24 + j] as number);
  }
  let biggest = 0;
  for (let i = 0; i < size; i += 1) biggest = Math.max(biggest, full[i * size + i] as number);
  for (let i = 0; i < size; i += 1) full[i * size + i] = (full[i * size + i] as number) * (1 + 1e-6) + biggest * 1e-9;
  for (let j = 0; j < size; j += 1) {
    let pivot = full[j * size + j] as number;
    for (let k = 0; k < j; k += 1) pivot -= (full[j * size + k] as number) ** 2;
    const root = Math.sqrt(Math.max(pivot, biggest * 1e-9));
    full[j * size + j] = root;
    for (let i = j + 1; i < size; i += 1) {
      let sum = full[i * size + j] as number;
      for (let k = 0; k < j; k += 1) sum -= (full[i * size + k] as number) * (full[j * size + k] as number);
      full[i * size + j] = sum / root;
    }
  }
  return full;
}

function backed(full: Float64Array, size: number, b: Float64Array, x: Float64Array): void {
  for (let i = 0; i < size; i += 1) {
    let sum = b[i] as number;
    for (let k = 0; k < i; k += 1) sum -= (full[i * size + k] as number) * (x[k] as number);
    x[i] = sum / (full[i * size + i] as number);
  }
  for (let i = size - 1; i >= 0; i -= 1) {
    let sum = x[i] as number;
    for (let k = i + 1; k < size; k += 1) sum -= (full[k * size + i] as number) * (x[k] as number);
    x[i] = sum / (full[i * size + i] as number);
  }
}

export function benderOf(lattice: Lattice, mesh: Mesh, brick: Brick, held: Uint8Array): Bender {
  const levels: Level[] = [];
  const room = new Float64Array(576);
  const blank = (size: number, count: number, joins: Int32Array, scale: Float64Array | null, own: Float32Array | null): Level => ({ size, count, joins, scale, own, turn: new Float64Array(size), least: 0, most: 0, up: null, r: new Float64Array(size), x: new Float64Array(size), d: new Float64Array(size), q: new Float64Array(size) });
  const free = new Uint8Array(mesh.nodes * 3);
  for (let node = 0; node < mesh.nodes; node += 1) free.fill(held[node] === 1 ? 0 : 1, node * 3, node * 3 + 3);
  levels.push(blank(mesh.nodes * 3, mesh.cells.length, mesh.joins, mesh.scale, null));
  let n: V3 = lattice.n;
  let cells = mesh.cells;
  let nodeOf = mesh.nodeOf;
  const { inner } = brick;
  const children = signs.map((_none, child) => childOf(child, inner));
  const plain = children.map((child) => {
    const out = new Float64Array(576);
    gathered(brick.whole, 0, child, null, out, 1, room);
    return out;
  });
  while ((levels[levels.length - 1] as Level).size > denseMost || levels.length === 1) {
    const fine = levels[levels.length - 1] as Level;
    const small = n.map((one) => Math.ceil(one / 2)) as V3;
    const bigAt = (x: number, y: number, z: number) => (x >> 1) + small[0] * ((y >> 1) + small[1] * (z >> 1));
    const bigOf = new Int32Array(small[0] * small[1] * small[2]).fill(-1);
    const big: number[] = [];
    for (let e = 0; e < fine.count; e += 1) {
      const cell = cells[e] as number;
      const x = cell % n[0];
      const y = ((cell / n[0]) | 0) % n[1];
      const z = (cell / (n[0] * n[1])) | 0;
      const to = bigAt(x, y, z);
      if ((bigOf[to] as number) < 0) {
        bigOf[to] = big.length;
        big.push(to);
      }
    }
    const nextCells = Int32Array.from(big);
    const nextNodeOf = new Int32Array((small[0] + 1) * (small[1] + 1) * (small[2] + 1)).fill(-1);
    const joins = new Int32Array(big.length * 8);
    let nodes = 0;
    nextCells.forEach((cell, e) => {
      const x = cell % small[0];
      const y = ((cell / small[0]) | 0) % small[1];
      const z = (cell / (small[0] * small[1])) | 0;
      for (let corner = 0; corner < 8; corner += 1) {
        const node = x + (corner & 1) + (small[0] + 1) * (y + ((corner >> 1) & 1) + (small[1] + 1) * (z + (corner >> 2)));
        if ((nextNodeOf[node] as number) < 0) {
          nextNodeOf[node] = nodes;
          nodes += 1;
        }
        joins[e * 8 + corner] = nextNodeOf[node] as number;
      }
    });
    const own = new Float32Array(big.length * 576);
    const wide = new Float64Array(576);
    const mask = new Uint8Array(24);
    const owned: number[][] = Array.from({ length: big.length }, () => []);
    for (let e = 0; e < fine.count; e += 1) {
      const cell = cells[e] as number;
      const x = cell % n[0];
      const y = ((cell / n[0]) | 0) % n[1];
      const z = (cell / (n[0] * n[1])) | 0;
      (owned[bigOf[bigAt(x, y, z)] as number] as number[]).push(e * 8 + ((x & 1) | ((y & 1) << 1) | ((z & 1) << 2)));
    }
    owned.forEach((list, to) => {
      wide.fill(0);
      for (const packed of list) {
        const e = packed >> 3;
        const child = packed & 7;
        if (fine.own !== null) gathered(fine.own, e * 576, children[child] as Float64Array, null, wide, 1, room);
        else {
          let whole = true;
          for (let node = 0; node < 8; node += 1) for (let c = 0; c < 3; c += 1) {
            mask[node * 3 + c] = free[(fine.joins[e * 8 + node] as number) * 3 + c] as number;
            if (mask[node * 3 + c] === 0) whole = false;
          }
          const by = (fine.scale as Float64Array)[e] as number;
          if (whole) for (let k = 0; k < 576; k += 1) wide[k] = (wide[k] as number) + by * ((plain[child] as Float64Array)[k] as number);
          else gathered(brick.whole, 0, children[child] as Float64Array, mask, wide, by, room);
        }
      }
      own.set(wide, to * 576);
    });
    const spread = new Int32Array(big.length * 27).fill(-1);
    const share = new Float64Array(fine.size / 3);
    nextCells.forEach((cell, e) => {
      const x = (cell % small[0]) * 2;
      const y = (((cell / small[0]) | 0) % small[1]) * 2;
      const z = ((cell / (small[0] * small[1])) | 0) * 2;
      trio.forEach((spot, at) => {
        const [i, j, k] = [x + spot[0], y + spot[1], z + spot[2]];
        if (i > n[0] || j > n[1] || k > n[2]) return;
        const node = nodeOf[i + (n[0] + 1) * (j + (n[1] + 1) * k)] as number;
        if (node < 0) return;
        spread[e * 27 + at] = node;
        share[node] = (share[node] as number) + 1;
      });
    });
    for (let node = 0; node < share.length; node += 1) share[node] = 1 / (share[node] as number);
    fine.up = { nodes: spread, share, inner };
    levels.push(blank(nodes * 3, big.length, joins, null, own));
    n = small;
    cells = nextCells;
    nodeOf = nextNodeOf;
    if (small[0] <= 1 && small[1] <= 1 && small[2] <= 1) break;
  }
  const times = (at: number, u: Float64Array, out: Float64Array) => {
    const level = levels[at] as Level;
    if (at === 0) {
      timesBricks(level, brick.blocks, u, out);
      for (let k = 0; k < out.length; k += 1) if (free[k] === 0) out[k] = 0;
    } else timesOwn(level, u, out);
  };
  levels.forEach((level, at) => {
    if (at === levels.length - 1) return;
    for (let e = 0; e < level.count; e += 1) for (let i = 0; i < 24; i += 1) {
      const dof = (level.joins[e * 8 + ((i / 3) | 0)] as number) * 3 + (i % 3);
      level.turn[dof] = (level.turn[dof] as number) + (level.own === null ? ((level.scale as Float64Array)[e] as number) * (brick.whole[i * 25] as number) : (level.own[e * 576 + i * 25] as number));
    }
    for (let k = 0; k < level.size; k += 1) level.turn[k] = (level.turn[k] as number) > 0 && (at > 0 || free[k] === 1) ? 1 / (level.turn[k] as number) : 0;
    const v = level.x;
    for (let k = 0; k < v.length; k += 1) v[k] = (level.turn[k] as number) > 0 ? Math.sin(k * 12.9898 + 1) : 0;
    let grown = 1;
    for (let turn = 0; turn < 12; turn += 1) {
      times(at, v, level.q);
      let size = 0;
      for (let k = 0; k < v.length; k += 1) {
        v[k] = (level.q[k] as number) * (level.turn[k] as number);
        size += (v[k] as number) ** 2;
      }
      size = Math.sqrt(size);
      grown = size;
      if (size === 0) break;
      for (let k = 0; k < v.length; k += 1) v[k] = (v[k] as number) / size;
    }
    level.most = grown * 1.15;
    level.least = level.most / 12;
  });
  const last = levels[levels.length - 1] as Level;
  const dense = factored(last);
  const smoothed = (at: number, b: Float64Array, x: Float64Array, fromZero: boolean) => {
    const level = levels[at] as Level;
    const middle = (level.most + level.least) / 2;
    const half = (level.most - level.least) / 2;
    let rho = half / middle;
    const { d, q, turn } = level;
    if (fromZero) for (let k = 0; k < b.length; k += 1) d[k] = ((b[k] as number) * (turn[k] as number)) / middle;
    else {
      times(at, x, q);
      for (let k = 0; k < b.length; k += 1) d[k] = (((b[k] as number) - (q[k] as number)) * (turn[k] as number)) / middle;
    }
    if (fromZero) x.set(d);
    else for (let k = 0; k < b.length; k += 1) x[k] = (x[k] as number) + (d[k] as number);
    for (let turnOf = 1; turnOf < smooth; turnOf += 1) {
      const next = 1 / ((2 * middle) / half - rho);
      times(at, x, q);
      const keep = next * rho;
      const take = (2 * next) / half;
      for (let k = 0; k < b.length; k += 1) {
        d[k] = keep * (d[k] as number) + take * ((b[k] as number) - (q[k] as number)) * (turn[k] as number);
        x[k] = (x[k] as number) + (d[k] as number);
      }
      rho = next;
    }
  };
  const cycle = (at: number, b: Float64Array, x: Float64Array): void => {
    if (at === levels.length - 1) return backed(dense, last.size, b, x);
    const level = levels[at] as Level;
    const next = levels[at + 1] as Level;
    smoothed(at, b, x, true);
    times(at, x, level.q);
    const { q } = level;
    for (let k = 0; k < q.length; k += 1) q[k] = (b[k] as number) - (q[k] as number);
    const up = level.up as Up;
    lowered(up, next.joins, q, next.r);
    cycle(at + 1, next.r, next.x);
    raised(up, next.joins, next.x, x, at > 0 ? null : free);
    smoothed(at, b, x, false);
  };
  const size = mesh.nodes * 3;
  const bend = (push: Float64Array, close = 1e-6, most = 200): Bent => {
    const x = new Float64Array(size);
    const r = new Float64Array(size);
    for (let k = 0; k < size; k += 1) r[k] = free[k] === 1 ? (push[k] as number) : 0;
    const z = new Float64Array(size);
    const p = new Float64Array(size);
    const q = new Float64Array(size);
    const start = Math.sqrt(dot(r, r));
    if (start === 0) return { moves: x, steps: 0, settled: true };
    let rz = 0;
    for (let step = 1; step <= most; step += 1) {
      cycle(0, r, z);
      const next = dot(r, z);
      const by = step === 1 ? 0 : next / rz;
      rz = next;
      for (let k = 0; k < size; k += 1) p[k] = (z[k] as number) + by * (p[k] as number);
      times(0, p, q);
      const alpha = rz / dot(p, q);
      if (!Number.isFinite(alpha)) return { moves: x, steps: step, settled: false };
      for (let k = 0; k < size; k += 1) {
        x[k] = (x[k] as number) + alpha * (p[k] as number);
        r[k] = (r[k] as number) - alpha * (q[k] as number);
      }
      if (Math.sqrt(dot(r, r)) <= close * start) return { moves: x, steps: step, settled: true };
    }
    return { moves: x, steps: most, settled: false };
  };
  return { bend, times: (u, out) => times(0, u, out), free };
}

export function bend(lattice: Lattice, mesh: Mesh, brick: Brick, held: Uint8Array, push: Float64Array, close?: number, most?: number): Bent {
  return benderOf(lattice, mesh, brick, held).bend(push, close, most);
}

export function stressesOf(mesh: Mesh, brick: Brick, moves: Float64Array): Float32Array {
  const stress = new Float32Array(mesh.nodes * 6);
  const weight = new Float32Array(mesh.nodes);
  const here = new Float64Array(24);
  for (let e = 0; e < mesh.cells.length; e += 1) {
    for (let k = 0; k < 24; k += 1) here[k] = moves[(mesh.joins[e * 8 + ((k / 3) | 0)] as number) * 3 + (k % 3)] as number;
    const w = mesh.scale[e] as number;
    for (let corner = 0; corner < 8; corner += 1) {
      const node = mesh.joins[e * 8 + corner] as number;
      weight[node] = (weight[node] as number) + w;
      for (let q = 0; q < 6; q += 1) {
        const from = (corner * 6 + q) * 24;
        let sum = 0;
        for (let k = 0; k < 24; k += 1) sum += (brick.stress[from + k] as number) * (here[k] as number);
        stress[node * 6 + q] = (stress[node * 6 + q] as number) + w * sum;
      }
    }
  }
  for (let node = 0; node < mesh.nodes; node += 1) for (let q = 0; q < 6; q += 1) stress[node * 6 + q] = (stress[node * 6 + q] as number) / Math.max(1e-9, weight[node] as number);
  return stress;
}

function squeezeOf(mesh: Mesh, brick: Brick, h: V3, moves: Float64Array): Float32Array {
  const point = 1 / Math.sqrt(3);
  const volume = (h[0] * h[1] * h[2]) / 8;
  const slopes = new Float64Array(corners * 8 * 3);
  const pulls = new Float64Array(corners * 6 * 24);
  signs.forEach((s, spot) => {
    const at: V3 = [s[0] * point, s[1] * point, s[2] * point];
    const { b } = strainsAt(at, h);
    for (let node = 0; node < 8; node += 1) for (const [axis, row] of [[0, 0], [1, 3], [2, 5]] as const) slopes[(spot * 8 + node) * 3 + axis] = b[row * 24 + node * 3] as number;
    signs.forEach((corner, from) => {
      const share = ((1 + corner[0] * at[0]) * (1 + corner[1] * at[1]) * (1 + corner[2] * at[2])) / 8;
      for (let k = 0; k < 144; k += 1) pulls[spot * 144 + k] = (pulls[spot * 144 + k] as number) + share * (brick.stress[from * 144 + k] as number);
    });
  });
  const out = new Float32Array(mesh.cells.length * 64);
  const here = new Float64Array(24);
  const s = new Float64Array(6);
  const sum = new Float64Array(64);
  for (let e = 0; e < mesh.cells.length; e += 1) {
    for (let k = 0; k < 24; k += 1) here[k] = moves[(mesh.joins[e * 8 + ((k / 3) | 0)] as number) * 3 + (k % 3)] as number;
    const by = (mesh.scale[e] as number) * volume;
    sum.fill(0);
    for (let spot = 0; spot < corners; spot += 1) {
      for (let q = 0; q < 6; q += 1) {
        const from = (spot * 6 + q) * 24;
        let value = 0;
        for (let k = 0; k < 24; k += 1) value += (pulls[from + k] as number) * (here[k] as number);
        s[q] = value * by;
      }
      for (let a = 0; a < 8; a += 1) {
        const at = (spot * 8 + a) * 3;
        const [x, y, z] = [slopes[at] as number, slopes[at + 1] as number, slopes[at + 2] as number];
        const fx = (s[0] as number) * x + (s[3] as number) * y + (s[5] as number) * z;
        const fy = (s[3] as number) * x + (s[1] as number) * y + (s[4] as number) * z;
        const fz = (s[5] as number) * x + (s[4] as number) * y + (s[2] as number) * z;
        for (let b = 0; b < 8; b += 1) {
          const to = (spot * 8 + b) * 3;
          sum[a * 8 + b] = (sum[a * 8 + b] as number) - fx * (slopes[to] as number) - fy * (slopes[to + 1] as number) - fz * (slopes[to + 2] as number);
        }
      }
    }
    out.set(sum, e * 64);
  }
  return out;
}

function largest(from: readonly number[][]): { value: number; mix: number[] } {
  const size = from.length;
  const a = from.map((row) => Float64Array.from(row));
  const turned = from.map((_row, at) => Float64Array.from({ length: size }, (_none, k) => (k === at ? 1 : 0)));
  const spin = (left: Float64Array, right: Float64Array, c: number, s: number) => {
    for (let k = 0; k < size; k += 1) {
      const [one, two] = [left[k] as number, right[k] as number];
      left[k] = c * one - s * two;
      right[k] = s * one + c * two;
    }
  };
  for (let turn = 0; turn < 30; turn += 1) {
    let off = 0;
    for (let i = 0; i < size; i += 1) for (let j = i + 1; j < size; j += 1) {
      const [first, second] = [a[i] as Float64Array, a[j] as Float64Array];
      const value = first[j] as number;
      if (value === 0) continue;
      off = Math.max(off, Math.abs(value));
      const theta = ((second[j] as number) - (first[i] as number)) / (2 * value);
      const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta ** 2 + 1));
      const c = 1 / Math.sqrt(t ** 2 + 1);
      for (const row of a) {
        const [one, two] = [row[i] as number, row[j] as number];
        row[i] = c * one - t * c * two;
        row[j] = t * c * one + c * two;
      }
      spin(first, second, c, t * c);
      spin(turned[i] as Float64Array, turned[j] as Float64Array, c, t * c);
    }
    if (off < 1e-12) break;
  }
  let best = 0;
  for (let at = 1; at < size; at += 1) if ((a[at]?.[at] as number) > (a[best]?.[best] as number)) best = at;
  return { value: a[best]?.[best] as number, mix: Array.from(turned[best] as Float64Array) };
}

export function foldOf(lattice: Lattice, mesh: Mesh, brick: Brick, bender: Bender, moves: Float64Array, far: number): Fold {
  const squeeze = squeezeOf(mesh, brick, lattice.h, moves);
  const size = mesh.nodes * 3;
  const pressed = (u: Float64Array): Float64Array => {
    const out = new Float64Array(size);
    for (let e = 0; e < mesh.cells.length; e += 1) for (let a = 0; a < 8; a += 1) {
      let [x, y, z] = [0, 0, 0];
      for (let b = 0; b < 8; b += 1) {
        const by = squeeze[e * 64 + a * 8 + b] as number;
        const from = (mesh.joins[e * 8 + b] as number) * 3;
        x += by * (u[from] as number);
        y += by * (u[from + 1] as number);
        z += by * (u[from + 2] as number);
      }
      const to = (mesh.joins[e * 8 + a] as number) * 3;
      out[to] = (out[to] as number) + x;
      out[to + 1] = (out[to + 1] as number) + y;
      out[to + 2] = (out[to + 2] as number) + z;
    }
    for (let k = 0; k < size; k += 1) if (bender.free[k] === 0) out[k] = 0;
    return out;
  };
  const shapes: { u: Float64Array; stiff: Float64Array }[] = [];
  const table: number[][] = [];
  let next: Float64Array = Float64Array.from({ length: size }, (_none, k) => Math.sin(k * 12.9898 + 1));
  let was = 0;
  for (let step = 1; step <= foldSteps; step += 1) {
    const u = bender.bend(next, 0.3, 15).moves;
    for (let again = 0; again < 2; again += 1) for (const one of shapes) {
      const by = dot(u, one.stiff);
      for (let k = 0; k < size; k += 1) u[k] = (u[k] as number) - by * (one.u[k] as number);
    }
    const stiff = new Float64Array(size);
    bender.times(u, stiff);
    const long = Math.sqrt(dot(u, stiff));
    for (let k = 0; k < size; k += 1) {
      u[k] = (u[k] as number) / long;
      stiff[k] = (stiff[k] as number) / long;
    }
    next = pressed(u);
    table.forEach((row, at) => row.push(dot((shapes[at] as { u: Float64Array }).u, next)));
    shapes.push({ u, stiff });
    table.push(shapes.map((one) => dot(one.u, next)));
    const { value, mix } = largest(table);
    const at = value > 0 ? 1 / value : Infinity;
    if (value > 0 && at > far && value < was * 1.5) return { at, settled: true, moves: null };
    if (was > 0 && value - was <= 0.02 * value) {
      const bow = new Float64Array(size);
      shapes.forEach((one, k) => {
        for (let i = 0; i < size; i += 1) bow[i] = (bow[i] as number) + (mix[k] as number) * (one.u[i] as number);
      });
      return { at, settled: true, moves: bow };
    }
    was = Math.max(was, value || 0);
  }
  return { at: was > 0 ? 1 / was : Infinity, settled: false, moves: null };
}
