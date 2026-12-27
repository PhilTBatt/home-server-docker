import type { Spot } from "./flat.js";

export type Grey = Uint8Array | Uint8ClampedArray;
export type Area = { x0: number; y0: number; x1: number; y1: number };
export type Sight = Area & { grey: Grey; width: number; height: number; wide: number; sums: Uint32Array };
export type Dot = { x: number; y: number; depth: number };

export const holeSettings = { inner: 0.2, near: 0.31, far: 0.6, side: 0.42, middle: 0.36, least: 4 } as const;

let shared = new Uint32Array(0);

export function sightOf(grey: Grey, width: number, height: number, area?: Area): Sight {
  const x0 = area === undefined ? 0 : Math.max(0, Math.floor(area.x0));
  const y0 = area === undefined ? 0 : Math.max(0, Math.floor(area.y0));
  const x1 = area === undefined ? width : Math.max(x0, Math.min(width, Math.ceil(area.x1)));
  const y1 = area === undefined ? height : Math.max(y0, Math.min(height, Math.ceil(area.y1)));
  const wide = x1 - x0 + 1;
  const size = wide * (y1 - y0 + 1);
  if (shared.length < size) shared = new Uint32Array(size);
  const sums = shared;
  sums.fill(0, 0, wide);
  for (let y = y0; y < y1; y += 1) {
    let row = 0;
    let from = y * width + x0;
    let at = (y - y0 + 1) * wide;
    sums[at] = 0;
    for (let x = x0; x < x1; x += 1) {
      row += grey[from];
      from += 1;
      at += 1;
      sums[at] = sums[at - wide] + row;
    }
  }
  return { grey, width, height, x0, y0, x1, y1, wide, sums };
}

export type Reach = { a: number; m: number; b: number; inside: number; ring: number; strip: number };

export function reachOf(pitch: number): Reach {
  const a = Math.max(1, Math.round(pitch * holeSettings.inner));
  const m = Math.max(a + 1, Math.round(pitch * holeSettings.near));
  const b = Math.max(m + 1, Math.round(pitch * holeSettings.far));
  return { a, m, b, inside: (2 * a + 1) ** 2, ring: (2 * b + 1) ** 2 - (2 * m + 1) ** 2, strip: (2 * a + 1) * (b - m) };
}

export function depthAt(sight: Sight, x: number, y: number, reach: Reach, light: boolean): number {
  const { sums, wide } = sight;
  const { a, m, b } = reach;
  const cx = x - sight.x0;
  const cy = y - sight.y0;
  if (cx - b < 0 || cy - b < 0 || cx + b + 1 >= wide || y + b + 1 > sight.y1) return -Infinity;
  const yTop = (cy - b) * wide + cx;
  const yHigh = (cy - m) * wide + cx;
  const yUp = (cy - a) * wide + cx;
  const yDown = (cy + a + 1) * wide + cx;
  const yLow = (cy + m + 1) * wide + cx;
  const yEnd = (cy + b + 1) * wide + cx;
  const middle = (sums[yDown + a + 1] - sums[yDown - a] - sums[yUp + a + 1] + sums[yUp - a]) / reach.inside;
  const outer = sums[yEnd + b + 1] - sums[yEnd - b] - sums[yTop + b + 1] + sums[yTop - b];
  const core = sums[yLow + m + 1] - sums[yLow - m] - sums[yHigh + m + 1] + sums[yHigh - m];
  const up = sums[yHigh + a + 1] - sums[yHigh - a] - sums[yTop + a + 1] + sums[yTop - a];
  const down = sums[yEnd + a + 1] - sums[yEnd - a] - sums[yLow + a + 1] + sums[yLow - a];
  const left = sums[yDown - m] - sums[yDown - b] - sums[yUp - m] + sums[yUp - b];
  const right = sums[yDown + b + 1] - sums[yDown + m + 1] - sums[yUp + b + 1] + sums[yUp + m + 1];
  const ring = (outer - core) / reach.ring;
  const whole = light ? ring - middle : middle - ring;
  const least = light ? Math.min(up, down, left, right) / reach.strip - middle : middle - Math.max(up, down, left, right) / reach.strip;
  return Math.min(whole, least / holeSettings.side);
}

export function deepest(sight: Sight, x: number, y: number, pitch: number, slack: number, light: boolean, reach = reachOf(pitch)): Dot | null {
  const step = Math.max(1, Math.round(pitch / 11));
  const count = Math.max(1, Math.round(slack / step));
  const mx = Math.round(x);
  const my = Math.round(y);
  let best = -Infinity;
  let bx = mx;
  let by = my;
  for (let j = -count; j <= count; j += 1) {
    for (let i = -count; i <= count; i += 1) {
      const depth = depthAt(sight, mx + i * step, my + j * step, reach, light);
      if (depth > best) {
        best = depth;
        bx = mx + i * step;
        by = my + j * step;
      }
    }
  }
  return best < holeSettings.least ? null : { x: bx, y: by, depth: best };
}

export function middled(sight: Sight, dot: Dot, pitch: number, light: boolean): Dot {
  const { grey, width, height } = sight;
  const far = Math.max(2, Math.round(pitch * holeSettings.middle));
  let cx = dot.x;
  let cy = dot.y;
  for (let round = 0; round < 2; round += 1) {
    const mx = Math.round(cx);
    const my = Math.round(cy);
    const x0 = Math.max(0, mx - far);
    const x1 = Math.min(width - 1, mx + far);
    const y0 = Math.max(0, my - far);
    const y1 = Math.min(height - 1, my + far);
    let edge = 0;
    let edges = 0;
    for (let x = x0; x <= x1; x += 1) {
      edge += grey[y0 * width + x] + grey[y1 * width + x];
      edges += 2;
    }
    for (let y = y0 + 1; y < y1; y += 1) {
      edge += grey[y * width + x0] + grey[y * width + x1];
      edges += 2;
    }
    const plain = edge / edges;
    const cut = dot.depth * 0.35;
    let sum = 0;
    let sx = 0;
    let sy = 0;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const v = grey[y * width + x];
        const by = (light ? plain - v : v - plain) - cut;
        if (by <= 0) continue;
        sum += by;
        sx += by * x;
        sy += by * y;
      }
    }
    if (sum <= 0) return dot;
    cx = sx / sum;
    cy = sy / sum;
  }
  return Math.hypot(cx - dot.x, cy - dot.y) > pitch * 0.3 ? dot : { x: cx, y: cy, depth: dot.depth };
}

export function dotsIn(sight: Sight, area: Area, pitchAt: (x: number, y: number) => number, light: boolean): Dot[] {
  const found: Dot[] = [];
  const tile = 48;
  const near: number[] = [];
  for (let ty = Math.max(sight.y0, Math.floor(area.y0)); ty < Math.min(sight.y1, area.y1); ty += tile) {
    for (let tx = Math.max(sight.x0, Math.floor(area.x0)); tx < Math.min(sight.x1, area.x1); tx += tile) {
      const pitch = pitchAt(tx + tile / 2, ty + tile / 2);
      if (!(pitch > 5)) continue;
      const reach = reachOf(pitch);
      const step = Math.max(1, Math.floor(pitch / 8));
      const span = Math.ceil(tile / step);
      const wide = span + 2;
      near.length = wide * wide;
      for (let j = -1; j <= span; j += 1) for (let i = -1; i <= span; i += 1) near[(j + 1) * wide + i + 1] = depthAt(sight, tx + i * step, ty + j * step, reach, light);
      for (let j = 0; j < span; j += 1) {
        for (let i = 0; i < span; i += 1) {
          const at = (j + 1) * wide + i + 1;
          const depth = near[at];
          if (depth < holeSettings.least) continue;
          if (depth < near[at - 1] || depth <= near[at + 1] || depth < near[at - wide] || depth <= near[at + wide] || depth < near[at - wide - 1] || depth < near[at - wide + 1] || depth <= near[at + wide - 1] || depth <= near[at + wide + 1]) continue;
          if (tx + i * step >= tx + tile || ty + j * step >= ty + tile) continue;
          found.push({ x: tx + i * step, y: ty + j * step, depth });
        }
      }
    }
  }
  return thinned(found, pitchAt);
}

export function thinned(dots: Dot[], pitchAt: (x: number, y: number) => number): Dot[] {
  dots.sort((left, right) => right.depth - left.depth);
  const cell = 16;
  const cells = new Map<number, Dot[]>();
  const kept: Dot[] = [];
  for (const dot of dots) {
    const apart = pitchAt(dot.x, dot.y) * 0.55;
    const cx = Math.floor(dot.x / cell);
    const cy = Math.floor(dot.y / cell);
    const around = Math.ceil(apart / cell);
    let clear = true;
    for (let j = -around; j <= around && clear; j += 1) for (let i = -around; i <= around && clear; i += 1) for (const other of cells.get((cy + j) * 4096 + cx + i) ?? []) if (Math.hypot(other.x - dot.x, other.y - dot.y) < apart) clear = false;
    if (!clear) continue;
    kept.push(dot);
    const key = cy * 4096 + cx;
    const list = cells.get(key);
    if (list === undefined) cells.set(key, [dot]);
    else list.push(dot);
  }
  return kept;
}

export function nearestOf(dots: readonly Dot[]): (at: Spot, within: number) => number {
  const cell = 24;
  const cells = new Map<number, number[]>();
  dots.forEach((dot, index) => {
    const key = Math.floor(dot.y / cell) * 4096 + Math.floor(dot.x / cell);
    const list = cells.get(key);
    if (list === undefined) cells.set(key, [index]);
    else list.push(index);
  });
  return (at, within) => {
    const around = Math.ceil(within / cell);
    const cx = Math.floor(at.x / cell);
    const cy = Math.floor(at.y / cell);
    let best = -1;
    let gap = within;
    for (let j = -around; j <= around; j += 1) for (let i = -around; i <= around; i += 1) for (const index of cells.get((cy + j) * 4096 + cx + i) ?? []) {
      const far = Math.hypot(dots[index].x - at.x, dots[index].y - at.y);
      if (far < gap) {
        gap = far;
        best = index;
      }
    }
    return best;
  };
}
