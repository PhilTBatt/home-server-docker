import { greyOf } from "./find.js";
import { inkAt, mat, paper } from "./mat.js";
import { onPicture } from "./sums.js";
import type { Picture, View } from "./types.js";

export type Cut = { width: number; height: number; sure: Uint8Array };
export const unknown = 128;

const fine = 4;
const across = Math.round(paper.width * fine);
const down = Math.round(paper.height * fine);
let drawn: Uint8Array | null = null;

function drawing(): Uint8Array {
  if (drawn !== null) return drawn;
  drawn = new Uint8Array(across * down);
  for (let r = 0; r < down; r += 1) for (let c = 0; c < across; c += 1) drawn[r * across + c] = inkAt((c + 0.5) / fine - paper.width / 2, paper.height / 2 - 1 - (r + 0.5) / fine) ? 0 : 1;
  return drawn;
}

export function matThrough(view: View, width: number, height: number): { tone: Float32Array; known: Uint8Array; cell: number } {
  const art = drawing();
  const tone = new Float32Array(width * height);
  const known = new Uint8Array(width * height);
  const { lens, place } = view;
  const { turn: r, move: t } = place;
  const step = 1 / 3;
  const ux = new Float64Array((width + 1) * (height + 1));
  const uy = new Float64Array((width + 1) * (height + 1));
  const det = (a: number, b: number): [number, number] => {
    const p = r[0] - a * r[6];
    const q = r[1] - a * r[7];
    const s = r[3] - b * r[6];
    const v = r[4] - b * r[7];
    const e = a * t[2] - t[0];
    const f = b * t[2] - t[1];
    const d = p * v - q * s;
    const X = (e * v - q * f) / d;
    const Y = (p * f - e * s) / d;
    return r[6] * X + r[7] * Y + t[2] > 0 ? [X, Y] : [1e6, 1e6];
  };
  for (let y = 0; y <= height; y += 1) {
    for (let x = 0; x <= width; x += 1) {
      const u = (x - 0.5 - lens.cx) / lens.f;
      const v = (y - 0.5 - lens.cy) / lens.f;
      let a = u;
      let b = v;
      for (let i = 0; i < 4; i += 1) {
        const q = a * a + b * b;
        const bend = 1 + q * (lens.k1 + q * lens.k2);
        a = u / bend;
        b = v / bend;
      }
      const [X, Y] = det(a, b);
      ux[y * (width + 1) + x] = X;
      uy[y * (width + 1) + x] = Y;
    }
  }
  const halfW = paper.width / 2;
  const top = paper.height / 2 - 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * (width + 1) + x;
      const X0 = ux[i];
      const Y0 = uy[i];
      const ax = ux[i + 1] - X0;
      const ay = uy[i + 1] - Y0;
      const bx = ux[i + width + 1] - X0;
      const by = uy[i + width + 1] - Y0;
      const mx = X0 + (ax + bx) / 2;
      const my = Y0 + (ay + by) / 2;
      if (Math.abs(mx) > mat.width / 2 + 1 || Math.abs(my) > mat.height / 2 + 1) continue;
      let sum = 0;
      for (let p = 0; p < 3; p += 1) {
        for (let q = 0; q < 3; q += 1) {
          const s = (p + 0.5) * step;
          const v = (q + 0.5) * step;
          const c = Math.floor((X0 + ax * s + bx * v + halfW) * fine);
          const d = Math.floor((top - Y0 - ay * s - by * v) * fine);
          sum += c >= 0 && d >= 0 && c < across && d < down ? art[d * across + c] : 1;
        }
      }
      tone[y * width + x] = sum / 9;
      known[y * width + x] = 1;
    }
  }
  const a = onPicture(lens, place, -mat.inner.cell / 2, 0, 0);
  const b = onPicture(lens, place, mat.inner.cell / 2, 0, 0);
  const c = onPicture(lens, place, 0, -mat.inner.cell / 2, 0);
  const d = onPicture(lens, place, 0, mat.inner.cell / 2, 0);
  const cell = a && b && c && d ? (Math.hypot(a.x - b.x, a.y - b.y) + Math.hypot(c.x - d.x, c.y - d.y)) / 2 : 8;
  return { tone, known, cell };
}

export function softened(from: Float32Array, width: number, height: number, sigma: number): Float32Array {
  const half = Math.max(1, Math.ceil(sigma * 2.5));
  const k = Float64Array.from({ length: half * 2 + 1 }, (_, i) => Math.exp(-((i - half) ** 2) / (2 * sigma * sigma)));
  const whole = k.reduce((a, b) => a + b, 0);
  const mid = new Float32Array(from.length);
  const out = new Float32Array(from.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let i = -half; i <= half; i += 1) sum += k[i + half] * from[y * width + Math.max(0, Math.min(width - 1, x + i))];
      mid[y * width + x] = sum / whole;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let i = -half; i <= half; i += 1) {
      const row = Math.max(0, Math.min(height - 1, y + i)) * width;
      const by = k[i + half] / whole;
      for (let x = 0; x < width; x += 1) out[y * width + x] += by * mid[row + x];
    }
  }
  return out;
}

export function boxed(from: Float32Array | Float64Array, width: number, height: number, half: number): Float32Array {
  const mid = new Float64Array(from.length);
  const out = new Float32Array(from.length);
  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    const row = y * width;
    for (let x = 0; x < Math.min(width, half); x += 1) sum += from[row + x];
    for (let x = 0; x < width; x += 1) {
      if (x + half < width) sum += from[row + x + half];
      if (x - half - 1 >= 0) sum -= from[row + x - half - 1];
      mid[row + x] = sum;
    }
  }
  const sums = new Float64Array(width);
  for (let y = 0; y < Math.min(height, half); y += 1) for (let x = 0; x < width; x += 1) sums[x] += mid[y * width + x];
  for (let y = 0; y < height; y += 1) {
    const add = y + half < height ? (y + half) * width : -1;
    const drop = y - half - 1 >= 0 ? (y - half - 1) * width : -1;
    for (let x = 0; x < width; x += 1) {
      if (add >= 0) sums[x] += mid[add + x];
      if (drop >= 0) sums[x] -= mid[drop + x];
      out[y * width + x] = sums[x];
    }
  }
  return out;
}

const shades = 12;
export type Colours = { object: Float32Array; total: number };
export const noColours = (): Colours => ({ object: new Float32Array(shades ** 3), total: 0 });
const shadeOf = (r: number, g: number, b: number): number => {
  const k = shades / 256;
  return Math.floor(r * k) * shades * shades + Math.floor(g * k) * shades + Math.floor(b * k);
};

export type Look = { width: number; height: number; known: Uint8Array; apart: Float32Array; firm: Uint8Array; cell: number };

export function blurOf(picture: Picture, view: View): number {
  const { width, height } = picture;
  const { tone: sharp, known, cell } = matThrough(view, width, height);
  const grey = greyOf(picture);
  let blur = 1;
  let best = -1;
  for (const tried of [0.5, 0.8, 1.15, 1.6, 2.2, 3]) {
    const like = likeness(softened(sharp, width, height, tried), grey, known, width, height, Math.max(3, Math.round(cell * 1.4)));
    let sum = 0;
    for (let i = 0; i < like.length; i += 3) if (known[i] === 1 && like[i] > 0.6) sum += like[i] - 0.6;
    if (sum > best) {
      best = sum;
      blur = tried;
    }
  }
  return blur;
}

export function lookApart(picture: Picture, view: View, blur: number): Look {
  const { width, height, data } = picture;
  const n = width * height;
  const { tone: sharp, known, cell } = matThrough(view, width, height);
  const channel = [0, 1, 2].map((c) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 1) out[i] = data[i * 4 + c];
    return out;
  });
  const grey = greyOf(picture);
  const tone = softened(sharp, width, height, blur);
  const half = Math.max(2, Math.round(cell * 0.8));
  const wide = Math.max(3, Math.round(cell * 1.4));
  const near = likeness(tone, grey, known, width, height, half);
  const far = likeness(tone, grey, known, width, height, wide);
  const firm = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) if (known[i] === 1 && (near[i] > 0.93 || far[i] > 0.95)) firm[i] = 1;
  const weight = new Float32Array(n);
  for (let i = 0; i < n; i += 1) weight[i] = firm[i];
  const firmly = (of: (i: number) => number): Float32Array => {
    const from = new Float32Array(n);
    for (let i = 0; i < n; i += 1) if (firm[i] === 1) from[i] = of(i);
    return boxed(from, width, height, wide);
  };
  const s0 = boxed(weight, width, height, wide);
  const s1 = firmly((i) => tone[i]);
  const s2 = firmly((i) => tone[i] * tone[i]);
  const apart = new Float32Array(n);
  const count = new Float32Array(n);
  const light: Float32Array[] = [];
  const dark: Float32Array[] = [];
  for (let c = 0; c < 3; c += 1) {
    const t0 = firmly((i) => channel[c][i]);
    const t1 = firmly((i) => channel[c][i] * tone[i]);
    const white = new Float32Array(n);
    const black = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      count[i] = 0;
      if (s0[i] < wide * 2) continue;
      const d = s2[i] * s0[i] - s1[i] * s1[i];
      if (d < s0[i] * s0[i] * 0.02) continue;
      const slope = (t1[i] * s0[i] - t0[i] * s1[i]) / d;
      const base = (t0[i] - slope * s1[i]) / s0[i];
      if (slope < 10) continue;
      black[i] = base;
      white[i] = base + slope;
      count[i] = 1;
    }
    light.push(filled(white, count, width, height));
    dark.push(filled(black, count, width, height));
  }
  for (let i = 0; i < n; i += 1) {
    if (known[i] === 0) continue;
    const s = tone[i];
    let pp = 0;
    let pi = 0;
    let ii = 0;
    let gap = 0;
    for (let c = 0; c < 3; c += 1) {
      const p = dark[c][i] + s * (light[c][i] - dark[c][i]);
      const v = channel[c][i];
      pp += p * p;
      pi += p * v;
      ii += v * v;
      gap += (light[c][i] - dark[c][i]) / 3;
    }
    const gain = Math.max(0.72, Math.min(1.12, pi / Math.max(1, pp)));
    const left = Math.max(0, ii - 2 * gain * pi + gain * gain * pp) / 3;
    apart[i] = Math.sqrt(left) / Math.max(20, gap);
  }
  return { width, height, known, apart, firm: Uint8Array.from(far, (v, i) => (known[i] === 0 ? 0 : firm[i] === 1 ? 1 : v < 0.35 && near[i] < 0.5 ? 2 : 0)), cell };
}

const less = 4;

function filled(from: Float32Array, has: Float32Array, width: number, height: number): Float32Array {
  const w = Math.ceil(width / less);
  const h = Math.ceil(height / less);
  const sums = new Float32Array(w * h);
  const counts = new Float32Array(w * h);
  for (let y = 0; y < height; y += 1) {
    const row = Math.floor(y / less) * w;
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (has[i] === 0) continue;
      const k = row + ((x / less) | 0);
      sums[k] += from[i];
      counts[k] += 1;
    }
  }
  const small = new Float32Array(w * h);
  const got = new Uint8Array(w * h);
  for (let half = 1; half < Math.max(w, h) * 2; half *= 2) {
    const sum = boxed(sums, w, h, half);
    const count = boxed(counts, w, h, half);
    let missing = false;
    for (let k = 0; k < small.length; k += 1) {
      if (got[k] === 1) continue;
      if (count[k] > half * less) {
        small[k] = sum[k] / count[k];
        got[k] = 1;
      } else missing = true;
    }
    if (!missing) break;
  }
  const out = from.slice();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (has[i] === 1) continue;
      const u = Math.max(0, Math.min(w - 1.001, (x + 0.5) / less - 0.5));
      const v = Math.max(0, Math.min(h - 1.001, (y + 0.5) / less - 0.5));
      const a = u | 0;
      const b = v | 0;
      const s = u - a;
      const t = v - b;
      const k = b * w + a;
      out[i] = (small[k] * (1 - s) + small[k + 1] * s) * (1 - t) + (small[k + w] * (1 - s) + small[k + w + 1] * s) * t;
    }
  }
  return out;
}

function likeness(a: Float32Array, b: Float32Array, known: Uint8Array, width: number, height: number, half: number): Float32Array {
  const n = a.length;
  const w = Float32Array.from(known);
  const box = (of: (i: number) => number): Float32Array => {
    const from = new Float32Array(n);
    for (let i = 0; i < n; i += 1) if (known[i] === 1) from[i] = of(i);
    return boxed(from, width, height, half);
  };
  const c = boxed(w, width, height, half);
  const sa = box((i) => a[i]);
  const sb = box((i) => b[i]);
  const saa = box((i) => a[i] * a[i]);
  const sbb = box((i) => b[i] * b[i]);
  const sab = box((i) => a[i] * b[i]);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    if (c[i] < 4) continue;
    const va = saa[i] / c[i] - (sa[i] / c[i]) ** 2;
    const vb = sbb[i] / c[i] - (sb[i] / c[i]) ** 2;
    if (va < 0.004) {
      out[i] = 0.6;
      continue;
    }
    out[i] = (sab[i] / c[i] - (sa[i] * sb[i]) / (c[i] * c[i])) / Math.sqrt(va * (vb + 9));
  }
  return out;
}

export function addColours(colours: Colours, picture: Picture, look: Look): void {
  for (let i = 0; i < look.firm.length; i += 1) {
    if (look.firm[i] !== 2) continue;
    colours.object[shadeOf(picture.data[i * 4], picture.data[i * 4 + 1], picture.data[i * 4 + 2])] += 1;
    colours.total += 1;
  }
}

export const cutSettings = { noise: 0.085, rounds: 6, join: 2.2 };

export function cutOut(picture: Picture, look: Look, colours: Colours, hint?: Float32Array): Cut {
  const { width, height, known, apart, firm } = look;
  const n = width * height;
  const pull = new Float32Array(n);
  const even = 1 / shades ** 3;
  for (let i = 0; i < n; i += 1) {
    if (known[i] === 0) continue;
    const e = apart[i] / cutSettings.noise;
    const ground = Math.exp(-0.5 * Math.min(e * e, 24)) + 0.004;
    const own = (colours.object[shadeOf(picture.data[i * 4], picture.data[i * 4 + 1], picture.data[i * 4 + 2])] + even * 50) / (colours.total + 50);
    const thing = 0.05 + Math.min(1.2, own * 25);
    let odds = Math.log(thing / ground);
    if (firm[i] === 1) odds -= 2.5;
    if (firm[i] === 2) odds += 2.5;
    if (hint !== undefined) odds += hint[i];
    pull[i] = Math.max(-5, Math.min(5, odds));
  }
  const grey = new Float32Array(n);
  for (let i = 0; i < n; i += 1) grey[i] = 0.299 * picture.data[i * 4] + 0.587 * picture.data[i * 4 + 1] + 0.114 * picture.data[i * 4 + 2];
  let like = new Float32Array(n);
  for (let i = 0; i < n; i += 1) like[i] = Math.tanh(pull[i] / 2);
  const steps = [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1];
  for (let round = 0; round < cutSettings.rounds; round += 1) {
    const next = new Float32Array(n);
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const i = y * width + x;
        if (known[i] === 0) continue;
        let sum = 0;
        let all = 0;
        for (let k = 0; k < 8; k += 1) {
          const j = i + steps[k];
          if (known[j] === 0) continue;
          const d = (grey[i] - grey[j]) / 14;
          const w = (k < 4 ? 1 : 0.7) * (0.25 + Math.exp(-d * d));
          sum += w * like[j];
          all += w;
        }
        next[i] = Math.tanh((pull[i] + (cutSettings.join * 2 * sum) / Math.max(1, all)) / 2);
      }
    }
    like = next;
  }
  const sure = new Uint8Array(n).fill(unknown);
  for (let i = 0; i < n; i += 1) if (known[i] === 1) {
    const v = Math.round((like[i] + 1) * 127.5);
    sure[i] = v === unknown ? unknown + 1 : v;
  }
  return { width, height, sure };
}
