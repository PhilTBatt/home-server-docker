import { boxed, unknown, type Cut } from "./apart.js";
import type { Field } from "./carve.js";
import { greyOf } from "./find.js";
import type { Crop } from "./hull.js";
import { eyeOf, onPicture } from "./sums.js";

export type Frame = { at: number[]; u: number[]; v: number[]; w: number[]; nu: number; nv: number; nw: number; step: number };
export type Heights = { frame: Frame; level: Float32Array; sure: Float32Array };

export const topSettings = { window: 3, group: 6, groups: 10, small: 0.05, jump: 0.55, plain: 5, lean: 0.3, keep: 0.05, over: 4, odd: 1.6, tone: 30, proof: 0.14, same: 1.5 };

export const frameOf = ({ x, y, z, nx, ny, nz, step }: Field): Frame => ({ at: [x, y, z], u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1], nu: nx, nv: ny, nw: nz, step });

export function inField(field: Field, frame: Frame): (a: number, b: number, c: number) => number {
  const { nx, ny, nz } = field;
  const { u, v, w } = frame;
  const start = (w[0] < 0 ? nx - 1 : 0) + (w[1] < 0 ? ny - 1 : 0) * nx + (w[2] < 0 ? nz - 1 : 0) * nx * ny;
  const s = (d: readonly number[]): number => d[0] + d[1] * nx + d[2] * nx * ny;
  const su = s(u);
  const sv = s(v);
  const sw = s(w);
  return (a, b, c) => start + a * su + b * sv + c * sw;
}

type Group = { views: number[] };

function grouped(crops: readonly Crop[], frame: Frame, middle: readonly number[]): Group[] {
  const facing = crops.map((crop, i) => {
    const eye = eyeOf(crop.view.place);
    const d = [0, 1, 2].map((a) => eye[a] - middle[a]);
    const far = Math.hypot(d[0], d[1], d[2]);
    const dot = (a: readonly number[]): number => (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / far;
    return { i, u: dot(frame.u), v: dot(frame.v), w: dot(frame.w) };
  }).filter((one) => one.w > topSettings.lean);
  if (facing.length < 3) return [];
  const out: Group[] = [];
  const used = new Set<string>();
  const heads: typeof facing = [];
  while (heads.length < Math.min(topSettings.groups, facing.length)) {
    let best = facing[0];
    let most = -1;
    for (const one of facing) {
      const near = heads.length === 0 ? one.w : Math.min(...heads.map((h) => Math.hypot(h.u - one.u, h.v - one.v, h.w - one.w)));
      if (near > most) {
        most = near;
        best = one;
      }
    }
    heads.push(best);
  }
  for (const head of heads) {
    const views = facing.map((one) => ({ i: one.i, far: Math.hypot(head.u - one.u, head.v - one.v, head.w - one.w) })).sort((a, b) => a.far - b.far).slice(0, topSettings.group).filter((one) => one.far < 0.9).map((one) => one.i);
    if (views.length < 3) continue;
    const name = [...views].sort((a, b) => a - b).join();
    if (used.has(name)) continue;
    used.add(name);
    out.push({ views });
  }
  return out;
}

export function heightsOf(field: Field, crops: readonly Crop[], cuts: readonly Cut[], frame: Frame, tick: (share: number) => void = () => undefined): Heights | null {
  const { nu, nv, nw, step } = frame;
  const cells = nu * nv;
  const index = inField(field, frame);
  const middle = [field.x + (field.nx * field.step) / 2, field.y + (field.ny * field.step) / 2, (field.nz * field.step) / 3];
  const groups = grouped(crops, frame, middle);
  if (groups.length === 0) return null;
  const mine = [...new Set(groups.flatMap((g) => g.views))];
  const greys = new Map(mine.map((i) => [i, alone(greyOf(crops[i].picture), cuts[i])]));
  const ceiling = new Int16Array(cells).fill(-1);
  const floor = new Int16Array(cells).fill(-1);
  for (let b = 0; b < nv; b += 1) {
    for (let a = 0; a < nu; a += 1) {
      for (let c = nw - 1; c >= 0; c -= 1) {
        if (field.value[index(a, b, c)] <= 0) continue;
        if (ceiling[b * nu + a] < 0) ceiling[b * nu + a] = c;
        floor[b * nu + a] = c;
      }
    }
  }
  const cost = new Float32Array(cells * nw).fill(2);
  const half = topSettings.window;
  const sample = new Map(mine.map((i) => [i, new Float32Array(cells)]));
  const even = new Map(mine.map((i) => [i, new Float32Array(cells)]));
  const whole = (2 * half + 1) ** 2;
  const share = new Float32Array(cells);
  for (let b = 0; b < nv; b += 1) for (let a = 0; a < nu; a += 1) share[b * nu + a] = 1;
  const inside = boxed(share, nu, nv, half);
  for (let c = 0; c < nw; c += 1) {
    tick(c / nw);
    for (const i of mine) {
      const { lens, place } = crops[i].view;
      const { width, height } = crops[i].picture;
      const grey = greys.get(i) as Float32Array;
      const out = sample.get(i) as Float32Array;
      const { turn: r, move: t } = place;
      const p0 = [0, 1, 2].map((k) => frame.at[k] + frame.w[k] * c * step);
      const q0 = [0, 1, 2].map((k) => r[k * 3] * p0[0] + r[k * 3 + 1] * p0[1] + r[k * 3 + 2] * p0[2] + t[k]);
      const qu = [0, 1, 2].map((k) => (r[k * 3] * frame.u[0] + r[k * 3 + 1] * frame.u[1] + r[k * 3 + 2] * frame.u[2]) * step);
      const qv = [0, 1, 2].map((k) => (r[k * 3] * frame.v[0] + r[k * 3 + 1] * frame.v[1] + r[k * 3 + 2] * frame.v[2]) * step);
      for (let b = 0; b < nv; b += 1) {
        for (let a = 0; a < nu; a += 1) {
          const z = q0[2] + a * qu[2] + b * qv[2];
          const x = (q0[0] + a * qu[0] + b * qv[0]) / z;
          const y = (q0[1] + a * qu[1] + b * qv[1]) / z;
          const q = x * x + y * y;
          const bend = lens.f * (1 + q * (lens.k1 + q * lens.k2));
          let px = x * bend + lens.cx;
          let py = y * bend + lens.cy;
          px = px < 0 ? 0 : px > width - 1.01 ? width - 1.01 : px;
          py = py < 0 ? 0 : py > height - 1.01 ? height - 1.01 : py;
          const x0 = px | 0;
          const y0 = py | 0;
          const s = px - x0;
          const u = py - y0;
          const j = y0 * width + x0;
          out[b * nu + a] = (grey[j] * (1 - s) + grey[j + 1] * s) * (1 - u) + (grey[j + width] * (1 - s) + grey[j + width + 1] * s) * u;
        }
      }
      const mean = boxed(out, nu, nv, half);
      const square = boxed(out.map((v) => v * v), nu, nv, half);
      const flat = even.get(i) as Float32Array;
      for (let k = 0; k < cells; k += 1) {
        const m = mean[k] / inside[k];
        const spread = square[k] / inside[k] - m * m;
        flat[k] = (out[k] - m) / Math.sqrt(Math.max(0, spread) + topSettings.plain ** 2);
      }
    }
    const scores: Float32Array[] = [];
    for (const group of groups) {
      const sum = new Float32Array(cells);
      const own = new Float32Array(cells);
      const tone = new Float32Array(cells);
      const tone2 = new Float32Array(cells);
      const m = group.views.length;
      for (const i of group.views) {
        const flat = even.get(i) as Float32Array;
        const out = sample.get(i) as Float32Array;
        for (let k = 0; k < cells; k += 1) {
          sum[k] += flat[k];
          own[k] += flat[k] * flat[k];
          tone[k] += out[k];
          tone2[k] += out[k] * out[k];
        }
      }
      const both = new Float32Array(cells);
      const spread = new Float32Array(cells);
      for (let k = 0; k < cells; k += 1) {
        both[k] = (sum[k] * sum[k] - own[k]) / (m * (m - 1));
        const t = tone[k] / m;
        spread[k] = Math.min(1, Math.sqrt(Math.max(0, tone2[k] / m - t * t)) / topSettings.tone);
      }
      const like = boxed(both, nu, nv, half);
      const odd = boxed(spread, nu, nv, Math.max(1, half - 1));
      const few = (2 * Math.max(1, half - 1) + 1) ** 2;
      for (let k = 0; k < cells; k += 1) like[k] = like[k] / whole - topSettings.odd * (odd[k] / few);
      scores.push(like);
    }
    const list = new Float32Array(scores.length);
    const take = Math.max(1, Math.min(3, Math.ceil(scores.length * 0.3)));
    for (let k = 0; k < cells; k += 1) {
      if (c > ceiling[k] + 1) continue;
      for (let g = 0; g < scores.length; g += 1) list[g] = scores[g][k];
      let sum = 0;
      for (let n = 0; n < take; n += 1) {
        let best = n;
        for (let g = n + 1; g < list.length; g += 1) if (list[g] > list[best]) best = g;
        const v = list[best];
        list[best] = list[n];
        list[n] = v;
        sum += v;
      }
      cost[k * nw + c] = 1 - sum / take + topSettings.keep * (1 - Math.exp(-Math.max(0, ceiling[k] - c) / topSettings.over));
    }
  }
  const level = new Float32Array(cells).fill(-1);
  const sure = new Float32Array(cells);
  const total = smoothed(cost, nu, nv, nw, ceiling);
  for (let k = 0; k < cells; k += 1) {
    const top = Math.min(nw - 1, ceiling[k] + 1);
    if (ceiling[k] < 0) continue;
    let best = 0;
    for (let c = 1; c <= top; c += 1) if (total[k * nw + c] < total[k * nw + best]) best = c;
    let at = best;
    if (best > 0 && best < top) {
      const a = total[k * nw + best - 1];
      const b = total[k * nw + best];
      const c = total[k * nw + best + 1];
      const d = a - 2 * b + c;
      if (d > 1e-6) at += Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d)));
    }
    level[k] = at;
    sure[k] = 1 - cost[k * nw + best];
  }
  doubted(level, cost, ceiling, nu, nv, nw);
  return { frame, level, sure };
}

function doubted(level: Float32Array, cost: Float32Array, ceiling: Int16Array, nu: number, nv: number, nw: number): void {
  const seen = new Uint8Array(level.length);
  for (let first = 0; first < level.length; first += 1) {
    if (seen[first] === 1 || level[first] < 0) continue;
    const part = [first];
    seen[first] = 1;
    let gain = 0;
    for (let n = 0; n < part.length; n += 1) {
      const k = part[n];
      const a = k % nu;
      gain += cost[k * nw + Math.min(nw - 1, ceiling[k])] - cost[k * nw + Math.min(nw - 1, Math.round(level[k]))];
      for (const [da, step] of [[1, 1], [-1, -1], [0, nu], [0, -nu]]) {
        const j = k + step;
        if (a + da < 0 || a + da >= nu || j < 0 || j >= nu * nv || seen[j] === 1 || level[j] < 0 || Math.abs(level[j] - level[k]) > topSettings.same) continue;
        seen[j] = 1;
        part.push(j);
      }
    }
    if (gain / part.length < topSettings.proof) for (const k of part) level[k] = -1;
  }
}

function alone(grey: Float32Array, cut: Cut): Float32Array {
  let sum = 0;
  let count = 1e-6;
  for (let i = 0; i < grey.length; i += 1) {
    if (cut.sure[i] === unknown || cut.sure[i] < 200) continue;
    sum += grey[i];
    count += 1;
  }
  const middle = sum / count;
  return grey.map((v, i) => (cut.sure[i] === unknown ? v : middle + (v - middle) * Math.max(0, Math.min(1, (cut.sure[i] - 64) / 128))));
}

function smoothed(cost: Float32Array, nu: number, nv: number, nw: number, ceiling: Int16Array): Float32Array {
  const total = new Float32Array(cost.length);
  const { small, jump } = topSettings;
  const line = new Float32Array(nw);
  const before = new Float32Array(nw);
  const walk = (a0: number, b0: number, da: number, db: number): void => {
    let a = a0;
    let b = b0;
    let first = true;
    let least = 0;
    while (a >= 0 && b >= 0 && a < nu && b < nv) {
      const k = (b * nu + a) * nw;
      if (ceiling[b * nu + a] < 0) {
        first = true;
        a += da;
        b += db;
        continue;
      }
      let now = Infinity;
      for (let c = 0; c < nw; c += 1) {
        let add = 0;
        if (!first) {
          let m = before[c];
          if (c > 0 && before[c - 1] + small < m) m = before[c - 1] + small;
          if (c < nw - 1 && before[c + 1] + small < m) m = before[c + 1] + small;
          if (least + jump < m) m = least + jump;
          add = m - least;
        }
        line[c] = cost[k + c] + add;
        total[k + c] += line[c];
        if (line[c] < now) now = line[c];
      }
      before.set(line);
      least = now;
      first = false;
      a += da;
      b += db;
    }
  };
  for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    for (let b = 0; b < nv; b += 1) {
      for (let a = 0; a < nu; a += 1) {
        const pa = a - da;
        const pb = b - db;
        if (pa >= 0 && pb >= 0 && pa < nu && pb < nv) continue;
        walk(a, b, da, db);
      }
    }
  }
  return total;
}

export const threadSettings = { near: 34, apart: 26, share: 0.65, least: 30, thick: 3.6, fat: 0.25 };

export function threads(field: Field, crops: readonly Crop[], heights: Heights): Uint8Array {
  const { frame, level } = heights;
  const { nu, nv, nw, step } = frame;
  const index = inField(field, frame);
  const found = new Uint8Array(field.value.length);
  const above = crops.filter((crop) => {
    const eye = eyeOf(crop.view.place);
    return eye[2] / Math.hypot(eye[0], eye[1], eye[2]) > 0.5;
  });
  if (above.length < 6) return found;
  const seen = new Float32Array(above.length * 3);
  const colourAt = (x: number, y: number, z: number): number => {
    let n = 0;
    for (const { picture, view } of above) {
      const p = onPicture(view.lens, view.place, x, y, z);
      if (p === null || p.x < 0 || p.y < 0 || p.x >= picture.width - 1 || p.y >= picture.height - 1) continue;
      const x0 = Math.floor(p.x);
      const y0 = Math.floor(p.y);
      const s = p.x - x0;
      const t = p.y - y0;
      const i = (y0 * picture.width + x0) * 4;
      const w = picture.width * 4;
      const own = [0, 1, 2].map((c) => (picture.data[i + c] * (1 - s) + picture.data[i + 4 + c] * s) * (1 - t) + (picture.data[i + w + c] * (1 - s) + picture.data[i + w + 4 + c] * s) * t);
      const all = own[0] + own[1] + own[2] + 60;
      for (let c = 0; c < 3; c += 1) seen[n * 3 + c] = (own[c] / all) * 300;
      n += 1;
    }
    return n;
  };
  const middle = (n: number): number[] => [0, 1, 2].map((c) => {
    const list: number[] = [];
    for (let i = 0; i < n; i += 1) list.push(seen[i * 3 + c]);
    return list.sort((a, b) => a - b)[n >> 1];
  });
  for (let b = 1; b < nv - 1; b += 1) {
    for (let a = 1; a < nu - 1; a += 1) {
      const h = level[b * nu + a];
      if (h < 0) continue;
      const x = field.x + a * step;
      const y = field.y + b * step;
      let under: number[] | null = null;
      for (let c = Math.ceil(h + 2); c < nw; c += 1) {
        const i = index(a, b, c);
        if (field.value[i] <= 0) continue;
        if (under === null) under = middle(colourAt(x, y, field.z + h * step));
        const n = colourAt(x, y, field.z + c * step);
        if (n < 6) continue;
        const own = middle(n);
        if (Math.hypot(own[0] - under[0], own[1] - under[1], own[2] - under[2]) < threadSettings.apart) continue;
        let close = 0;
        for (let v = 0; v < n; v += 1) if (Math.hypot(seen[v * 3] - own[0], seen[v * 3 + 1] - own[1], seen[v * 3 + 2] - own[2]) < threadSettings.near) close += 1;
        if (close >= n * threadSettings.share) found[i] = 1;
      }
    }
  }
  return long(found, field);
}

function long(found: Uint8Array, field: Field): Uint8Array {
  const { nx, ny } = field;
  const out = new Uint8Array(found.length);
  const seen = new Uint8Array(found.length);
  const steps: number[] = [];
  for (let z = -1; z <= 1; z += 1) for (let y = -1; y <= 1; y += 1) for (let x = -1; x <= 1; x += 1) if (x !== 0 || y !== 0 || z !== 0) steps.push(z * nx * ny + y * nx + x);
  for (let first = 0; first < found.length; first += 1) {
    if (found[first] === 0 || seen[first] === 1) continue;
    const part = [first];
    seen[first] = 1;
    for (let n = 0; n < part.length; n += 1) {
      for (const s of steps) {
        const j = part[n] + s;
        if (j < 0 || j >= found.length || found[j] === 0 || seen[j] === 1) continue;
        seen[j] = 1;
        part.push(j);
      }
    }
    if (part.length < threadSettings.least) continue;
    const r = Math.max(2, Math.round(threadSettings.thick / field.step));
    let fat = 0;
    for (const i of part) if (i - r * nx >= 0 && found[i - r] + found[i + r] + found[i - r * nx] + found[i + r * nx] === 4) fat += 1;
    if (fat <= part.length * threadSettings.fat) for (const i of part) out[i] = 1;
  }
  return out;
}

export function lowered(field: Field, heights: Heights, keep?: Uint8Array): Field {
  const { frame, level } = heights;
  const index = inField(field, frame);
  const value = field.value.slice();
  for (let b = 0; b < frame.nv; b += 1) {
    for (let a = 0; a < frame.nu; a += 1) {
      const h = level[b * frame.nu + a];
      if (h < 0) continue;
      for (let c = Math.max(0, Math.floor(h - 1)); c < frame.nw; c += 1) {
        const i = index(a, b, c);
        if (keep !== undefined && keep[i] === 1) continue;
        const v = Math.max(-1, Math.min(1, h + 0.02 - c));
        if (v < value[i]) value[i] = v;
      }
    }
  }
  return { ...field, value };
}
