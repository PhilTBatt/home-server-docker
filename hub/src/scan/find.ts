import { differ, mat, tagCells, tagCorners, turned, type Tag } from "./mat.js";
import { flatFit, through } from "./sums.js";
import type { Corner, Picture, Spot } from "./types.js";

export const findSettings = { window: 0.02, darker: 0.9, leastSide: 9, off: 0.09, wrongBits: 0, agree: 0.35, leastTags: 4 };

export function greyOf(picture: Picture): Float32Array {
  const { width, height, data } = picture;
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 4) out[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  return out;
}

export function at(grey: Float32Array, width: number, height: number, x: number, y: number): number {
  const cx = Math.max(0, Math.min(width - 1.001, x));
  const cy = Math.max(0, Math.min(height - 1.001, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const a = cx - x0;
  const b = cy - y0;
  const i = y0 * width + x0;
  return (grey[i] * (1 - a) + grey[i + 1] * a) * (1 - b) + (grey[i + width] * (1 - a) + grey[i + width + 1] * a) * b;
}

function darkOnes(grey: Float32Array, width: number, height: number): Uint8Array {
  const sum = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let line = 0;
    for (let x = 0; x < width; x += 1) {
      line += grey[y * width + x];
      sum[(y + 1) * (width + 1) + x + 1] = sum[y * (width + 1) + x + 1] + line;
    }
  }
  const half = Math.max(7, Math.round(width * findSettings.window));
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - half);
    const end = Math.min(height, y + half + 1);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - half);
      const right = Math.min(width, x + half + 1);
      const mean = (sum[end * (width + 1) + right] - sum[top * (width + 1) + right] - sum[end * (width + 1) + left] + sum[top * (width + 1) + left]) / ((end - top) * (right - left));
      if (grey[y * width + x] < mean * findSettings.darker - 2) out[y * width + x] = 1;
    }
  }
  return out;
}

function around(points: Spot[]): Spot[] {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (from: Spot[]): Spot[] => {
    const out: Spot[] = [];
    for (const p of from) {
      while (out.length > 1) {
        const a = out[out.length - 2];
        const b = out[out.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(points), ...half([...points].reverse())];
}

function fourOf(hull: Spot[]): Spot[] | null {
  const ring = hull.slice();
  while (ring.length > 4) {
    let best = -1;
    let least = Infinity;
    let put: Spot | null = null;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[(i + ring.length - 1) % ring.length];
      const b = ring[i];
      const c = ring[(i + 1) % ring.length];
      const d = ring[(i + 2) % ring.length];
      const det = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
      if (Math.abs(det) < 1e-9) {
        if (Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) > 1e-9) continue;
        best = i;
        least = 0;
        put = null;
        break;
      }
      const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / det;
      if (t < 1) continue;
      const meet = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
      const area = Math.abs((meet.x - b.x) * (c.y - b.y) - (meet.y - b.y) * (c.x - b.x)) / 2;
      if (area < least) {
        least = area;
        best = i;
        put = meet;
      }
    }
    if (best < 0) return null;
    if (put === null) ring.splice((best + 1) % ring.length, 1);
    else {
      ring[best] = put;
      ring.splice((best + 1) % ring.length, 1);
    }
  }
  return ring.length === 4 ? ring : null;
}

const areaOf = (ring: readonly Spot[]): number => {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
};

function sharpened(grey: Float32Array, width: number, height: number, four: readonly Spot[]): Spot[] | null {
  const lines: { px: number; py: number; dx: number; dy: number }[] = [];
  const mid = { x: 0, y: 0 };
  for (const p of four) {
    mid.x += p.x / 4;
    mid.y += p.y / 4;
  }
  for (let s = 0; s < 4; s += 1) {
    const a = four[s];
    const b = four[(s + 1) % 4];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    let nx = (b.y - a.y) / long;
    let ny = -(b.x - a.x) / long;
    if ((mid.x - a.x) * nx + (mid.y - a.y) * ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const reach = Math.max(2, Math.min(4, long / 9));
    const found: Spot[] = [];
    const steps = Math.max(6, Math.min(24, Math.round(long)));
    for (let i = 0; i < steps; i += 1) {
      const t = 0.12 + (0.76 * i) / (steps - 1);
      const x = a.x + t * (b.x - a.x);
      const y = a.y + t * (b.y - a.y);
      let weight = 0;
      let where = 0;
      for (let d = -reach; d <= reach; d += 0.5) {
        const rise = at(grey, width, height, x + nx * (d + 0.5), y + ny * (d + 0.5)) - at(grey, width, height, x + nx * (d - 0.5), y + ny * (d - 0.5));
        if (rise > 3) {
          weight += rise * rise;
          where += rise * rise * d;
        }
      }
      if (weight > 0) found.push({ x: x + (nx * where) / weight, y: y + (ny * where) / weight });
    }
    if (found.length < 5) return null;
    let kept = found;
    let line = { px: 0, py: 0, dx: 1, dy: 0 };
    for (let round = 0; round < 3; round += 1) {
      let px = 0;
      let py = 0;
      for (const p of kept) {
        px += p.x / kept.length;
        py += p.y / kept.length;
      }
      let xx = 0;
      let xy = 0;
      let yy = 0;
      for (const p of kept) {
        xx += (p.x - px) ** 2;
        xy += (p.x - px) * (p.y - py);
        yy += (p.y - py) ** 2;
      }
      const angle = Math.atan2(2 * xy, xx - yy) / 2;
      line = { px, py, dx: Math.cos(angle), dy: Math.sin(angle) };
      const off = (p: Spot): number => Math.abs((p.x - px) * line.dy - (p.y - py) * line.dx);
      const middle = kept.map(off).sort((a, b) => a - b)[kept.length >> 1];
      const next = found.filter((p) => off(p) <= Math.max(0.25, middle * 2.5));
      if (next.length < 5) return null;
      kept = next;
    }
    lines.push(line);
  }
  const out: Spot[] = [];
  for (let s = 0; s < 4; s += 1) {
    const a = lines[(s + 3) % 4];
    const b = lines[s];
    const det = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(det) < 0.05) return null;
    const t = ((b.px - a.px) * b.dy - (b.py - a.py) * b.dx) / det;
    const spot = { x: a.px + t * a.dx, y: a.py + t * a.dy };
    if (Math.hypot(spot.x - four[s].x, spot.y - four[s].y) > 3.5) return null;
    out.push(spot);
  }
  return out;
}

const unit: readonly Spot[] = [
  { x: 0, y: 0 },
  { x: tagCells, y: 0 },
  { x: tagCells, y: tagCells },
  { x: 0, y: tagCells },
];

function readTag(grey: Float32Array, width: number, height: number, four: readonly Spot[]): { tag: Tag; way: number } | null {
  const h = flatFit(four.map((p, i) => ({ x: p.x, y: p.y, X: unit[i].x, Y: unit[i].y })));
  if (h === null) return null;
  const tone: number[] = [];
  let edge = 0;
  let edges = 0;
  for (let r = 0; r < tagCells; r += 1) {
    for (let c = 0; c < tagCells; c += 1) {
      let sum = 0;
      for (const [dx, dy] of [[0.5, 0.5], [0.32, 0.5], [0.68, 0.5], [0.5, 0.32], [0.5, 0.68]]) {
        const p = through(h, c + dx, r + dy);
        sum += at(grey, width, height, p.x, p.y) / 5;
      }
      tone.push(sum);
      if (r === 0 || c === 0 || r === tagCells - 1 || c === tagCells - 1) {
        edge = Math.max(edge, sum);
        edges += sum / 20;
      }
    }
  }
  let light = 0;
  for (let i = 0; i < 4; i += 1) {
    for (const t of [0.25, 0.5, 0.75]) {
      const a = unit[i];
      const b = unit[(i + 1) % 4];
      const out = [[0, -0.6], [0.6, 0], [0, 0.6], [-0.6, 0]][i];
      const p = through(h, a.x + (b.x - a.x) * t + out[0], a.y + (b.y - a.y) * t + out[1]);
      light += at(grey, width, height, p.x, p.y) / 12;
    }
  }
  if (light - edges < 18) return null;
  const middle = (light + edges) / 2;
  if (edge > middle + (light - edges) * 0.1) return null;
  let bits = 0;
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) if (tone[(r + 1) * tagCells + c + 1] > middle) bits |= 1 << (r * 4 + c);
  let way = bits;
  for (let t = 0; t < 4; t += 1) {
    for (const tag of mat.tags) if (differ(tag.bits, way) <= findSettings.wrongBits) return { tag, way: t };
    way = turned(way);
  }
  return null;
}

export function findMat(grey: Float32Array, width: number, height: number): { corners: Corner[]; tags: number } | null {
  const dark = darkOnes(grey, width, height);
  const label = new Int32Array(width * height);
  const stack = new Int32Array(width * height);
  const found = new Map<number, { spots: Spot[]; size: number }>();
  const most = width * height * 0.05;
  let next = 0;
  for (let start = 0; start < dark.length; start += 1) {
    if (dark[start] === 0 || label[start] !== 0) continue;
    next += 1;
    let n = 0;
    stack[n++] = start;
    label[start] = next;
    let size = 0;
    let least = width;
    let far = 0;
    let top = height;
    let low = 0;
    const edge: Spot[] = [];
    while (n > 0) {
      const i = stack[--n];
      const x = i % width;
      const y = (i - x) / width;
      size += 1;
      if (x < least) least = x;
      if (x > far) far = x;
      if (y < top) top = y;
      if (y > low) low = y;
      let out = false;
      for (let k = 0; k < 4; k += 1) {
        const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0);
        const ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = ny * width + nx;
        if (dark[j] === 0) out = true;
        else if (label[j] === 0) {
          label[j] = next;
          stack[n++] = j;
        }
      }
      if (out && edge.length < 20000) edge.push({ x, y });
    }
    const wide = far - least + 1;
    const high = low - top + 1;
    if (Math.max(wide, high) < findSettings.leastSide || Math.min(wide, high) < 5 || size > most || size < 30) continue;
    if (least === 0 || top === 0 || far === width - 1 || low === height - 1) continue;
    const hull = around(edge);
    if (hull.length < 4) continue;
    const four = fourOf(hull);
    if (four === null) continue;
    const whole = Math.abs(areaOf(four));
    if (whole < 40 || Math.abs(areaOf(hull)) < whole * 0.82 || size < whole * 0.35) continue;
    const ring = areaOf(four) > 0 ? four : [...four].reverse();
    const mid = { x: 0, y: 0 };
    for (const p of ring) {
      mid.x += p.x / 4;
      mid.y += p.y / 4;
    }
    const grown = ring.map((p) => {
      const far2 = Math.hypot(p.x - mid.x, p.y - mid.y);
      return { x: p.x + ((p.x - mid.x) / far2) * 0.6, y: p.y + ((p.y - mid.y) / far2) * 0.6 };
    });
    const fine = sharpened(grey, width, height, grown);
    if (fine === null) continue;
    const read = readTag(grey, width, height, fine);
    if (read === null) continue;
    const spots = [0, 1, 2, 3].map((i) => fine[(i + 4 - read.way) % 4]);
    const before = found.get(read.tag.id);
    if (before !== undefined && before.size >= size) continue;
    found.set(read.tag.id, { spots, size });
  }
  const all: Corner[][] = [];
  for (const [id, { spots }] of found) all.push(tagCorners(mat.tags[id]).map((c, i) => ({ x: spots[i].x, y: spots[i].y, X: c.x, Y: c.y })));
  if (all.length < findSettings.leastTags) return null;
  return agreed(all, width);
}

function agreed(all: Corner[][], width: number): { corners: Corner[]; tags: number } | null {
  let best: Corner[][] = [];
  const near = Math.max(2, width * 0.006);
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const h = flatFit([...all[i], ...all[j]]);
      if (h === null) continue;
      const fits = all.filter((four) => four.every((c) => {
        const p = through(h, c.X, c.Y);
        return Math.hypot(p.x - c.x, p.y - c.y) < near * 1.5;
      }));
      if (fits.length > best.length) best = fits;
    }
    if (best.length === all.length) break;
  }
  if (best.length < findSettings.leastTags) return null;
  const h = flatFit(best.flat());
  if (h === null) return null;
  const kept = all.filter((four) => four.every((c) => {
    const p = through(h, c.X, c.Y);
    return Math.hypot(p.x - c.x, p.y - c.y) < near;
  }));
  return kept.length < findSettings.leastTags ? null : { corners: kept.flat(), tags: kept.length };
}
