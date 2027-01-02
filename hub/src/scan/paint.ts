import type { Crop } from "./hull.js";
import type { Skin } from "./skin.js";
import { eyeOf, onPicture } from "./sums.js";

export type Part = { name: string; colour: string; first: number; count: number };
export const paintSettings = { colours: 10, views: 16, best: 4, rounds: 8 };

function spread(crops: readonly Crop[]): { crop: Crop; eye: number[] }[] {
  const all = crops.map((crop) => ({ crop, eye: eyeOf(crop.view.place) }));
  const out = all.slice(0, 1);
  while (out.length < Math.min(paintSettings.views, all.length)) {
    let best = all[0];
    let most = -1;
    for (const one of all) {
      const near = Math.min(...out.map((o) => Math.hypot(...[0, 1, 2].map((a) => o.eye[a] - one.eye[a]))));
      if (near > most) {
        most = near;
        best = one;
      }
    }
    out.push(best);
  }
  return out;
}

function facingOf(skin: Skin): Float32Array {
  const { positions: p, indices } = skin;
  const out = new Float32Array(p.length);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const at of [a, b, c]) for (let k = 0; k < 3; k += 1) out[at + k] += n[k];
  }
  for (let i = 0; i < out.length; i += 3) {
    const long = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    for (let k = 0; k < 3; k += 1) out[i + k] /= long;
  }
  return out;
}

export function colourOf(skin: Skin, crops: readonly Crop[], tick: (share: number) => void = () => undefined): Float32Array {
  const { positions } = skin;
  const n = positions.length / 3;
  const facing = facingOf(skin);
  const views = spread(crops);
  const { best } = paintSettings;
  const score = new Float32Array(n * best);
  const shade = new Float32Array(n * best * 3);
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const far = new Float32Array(n);
  views.forEach(({ crop, eye }, v) => {
    tick(v / views.length);
    const { width, height, data } = crop.picture;
    const w = Math.ceil(width / 2);
    const h = Math.ceil(height / 2);
    const nearest = new Float32Array(w * h).fill(Infinity);
    for (let i = 0; i < n; i += 1) {
      const x = positions[i * 3];
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2];
      const p = onPicture(crop.view.lens, crop.view.place, x, y, z);
      px[i] = p === null ? -1 : p.x;
      py[i] = p === null ? -1 : p.y;
      far[i] = Math.hypot(eye[0] - x, eye[1] - y, eye[2] - z);
      if (p === null || p.x < 0 || p.y < 0 || p.x >= width - 1 || p.y >= height - 1) {
        px[i] = -1;
        continue;
      }
      const a = Math.floor(p.x / 2);
      const b = Math.floor(p.y / 2);
      for (let q = Math.max(0, b - 1); q <= Math.min(h - 1, b + 1); q += 1) for (let r = Math.max(0, a - 1); r <= Math.min(w - 1, a + 1); r += 1) if (far[i] < nearest[q * w + r]) nearest[q * w + r] = far[i];
    }
    for (let i = 0; i < n; i += 1) {
      if (px[i] < 0) continue;
      const turn = (facing[i * 3] * (eye[0] - positions[i * 3]) + facing[i * 3 + 1] * (eye[1] - positions[i * 3 + 1]) + facing[i * 3 + 2] * (eye[2] - positions[i * 3 + 2])) / far[i];
      const hidden = far[i] > nearest[Math.floor(py[i] / 2) * w + Math.floor(px[i] / 2)] + 2.5;
      const own = Math.max(0.001, turn) * (hidden ? 0.02 : 1);
      let at = -1;
      for (let k = 0; k < best; k += 1) if (own > score[i * best + k] && (at < 0 || score[i * best + k] < score[i * best + at])) at = k;
      if (at < 0) continue;
      score[i * best + at] = own;
      const j = (Math.round(py[i]) * width + Math.round(px[i])) * 4;
      for (let c = 0; c < 3; c += 1) shade[(i * best + at) * 3 + c] = data[j + c];
    }
  });
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    let all = 0;
    for (let k = 0; k < best; k += 1) {
      const w = score[i * best + k] ** 2;
      all += w;
      for (let c = 0; c < 3; c += 1) out[i * 3 + c] += w * shade[(i * best + k) * 3 + c];
    }
    for (let c = 0; c < 3; c += 1) out[i * 3 + c] = all > 0 ? out[i * 3 + c] / all : 128;
  }
  return out;
}

export function painted(skin: Skin, colours: Float32Array): { indices: Uint32Array; parts: Part[] } {
  const { indices } = skin;
  const faces = indices.length / 3;
  const own = new Float32Array(faces * 3);
  for (let t = 0; t < faces; t += 1) for (let c = 0; c < 3; c += 1) own[t * 3 + c] = (colours[indices[t * 3] * 3 + c] + colours[indices[t * 3 + 1] * 3 + c] + colours[indices[t * 3 + 2] * 3 + c]) / 3;
  const every = Math.max(1, Math.floor(faces / 6000));
  const sample: number[][] = [];
  for (let t = 0; t < faces; t += every) sample.push([own[t * 3], own[t * 3 + 1], own[t * 3 + 2]]);
  const apart = (a: readonly number[], r: number, g: number, b: number): number => (a[0] - r) ** 2 + (a[1] - g) ** 2 + (a[2] - b) ** 2;
  const heads: number[][] = [[0, 1, 2].map((c) => sample.reduce((sum, s) => sum + s[c], 0) / Math.max(1, sample.length))];
  while (heads.length < Math.min(paintSettings.colours, sample.length)) {
    let far = -1;
    let most = 300;
    sample.forEach((s, i) => {
      const near = Math.min(...heads.map((h) => apart(h, s[0], s[1], s[2])));
      if (near > most) {
        most = near;
        far = i;
      }
    });
    if (far < 0) break;
    heads.push(sample[far].slice());
  }
  const pick = (r: number, g: number, b: number): number => {
    let best = 0;
    let least = Infinity;
    for (let k = 0; k < heads.length; k += 1) {
      const d = apart(heads[k], r, g, b);
      if (d < least) {
        least = d;
        best = k;
      }
    }
    return best;
  };
  for (let round = 0; round < paintSettings.rounds; round += 1) {
    const sums = heads.map(() => [0, 0, 0, 0]);
    for (const s of sample) {
      const k = pick(s[0], s[1], s[2]);
      for (let c = 0; c < 3; c += 1) sums[k][c] += s[c];
      sums[k][3] += 1;
    }
    sums.forEach((s, k) => {
      if (s[3] > 0) heads[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }
  const which = new Uint8Array(faces);
  const counts = new Uint32Array(heads.length);
  for (let t = 0; t < faces; t += 1) {
    which[t] = pick(own[t * 3], own[t * 3 + 1], own[t * 3 + 2]);
    counts[which[t]] += 1;
  }
  const order = heads.map((_, k) => k).filter((k) => counts[k] > 0).sort((a, b) => counts[b] - counts[a]);
  const out = new Uint32Array(indices.length);
  const parts: Part[] = [];
  const from = new Uint32Array(heads.length);
  let at = 0;
  const used = new Set<string>();
  for (const k of order) {
    from[k] = at;
    let colour = `#${heads[k].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
    while (used.has(colour)) colour = `#${((parseInt(colour.slice(1), 16) + 1) % 0x1000000).toString(16).padStart(6, "0")}`;
    used.add(colour);
    parts.push({ name: `Colour ${parts.length + 1}`, colour, first: at, count: counts[k] * 3 });
    at += counts[k] * 3;
  }
  for (let t = 0; t < faces; t += 1) {
    const k = which[t];
    for (let c = 0; c < 3; c += 1) out[from[k] + c] = indices[t * 3 + c];
    from[k] += 3;
  }
  return { indices: out, parts };
}
