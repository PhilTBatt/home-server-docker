import { flatColumns, unitOf, type FlatBoard, type Spot } from "./flat.js";
import { markDots, markMm, markSpots, pitchMm } from "./marks.js";
import type { Grey } from "./holes.js";
import { planeFrom, through } from "./plane.js";

export type Marks = { board: FlatBoard; taps: Record<string, Spot>; at: Spot[] };
type SeenMarks = { board: FlatBoard; corners: [Spot, Spot, Spot, Spot] };

type Blob = { area: number; x: number; y: number; left: number; right: number; top: number; bottom: number };
type Dark = { mask: Uint8Array; width: number; height: number };
type Mark = { x: number; y: number; across: number };

const reaches: readonly number[] = [7, 14];
const leastDark = 9;
const darkShare = 0.1;
const mostMarks = 14;
const leastDot = 9;

function halved(grey: Grey, width: number, height: number): { grey: Uint8Array; width: number; height: number } {
  const wide = width >> 1;
  const tall = height >> 1;
  const out = new Uint8Array(wide * tall);
  for (let y = 0; y < tall; y += 1) {
    const up = 2 * y * width;
    const down = up + width;
    for (let x = 0; x < wide; x += 1) out[y * wide + x] = ((grey[up + 2 * x] as number) + (grey[up + 2 * x + 1] as number) + (grey[down + 2 * x] as number) + (grey[down + 2 * x + 1] as number) + 2) >> 2;
  }
  return { grey: out, width: wide, height: tall };
}

function spread(from: Uint8Array, to: Uint8Array, count: number, step: number, lines: number, apart: number, reach: number, most: boolean): void {
  const size = 2 * reach + 1;
  const long = count + 2 * reach;
  const ahead = new Uint8Array(long);
  const behind = new Uint8Array(long);
  const pad = most ? 0 : 255;
  for (let line = 0; line < lines; line += 1) {
    const start = line * apart;
    for (let at = 0; at < long; at += 1) {
      const place = at - reach;
      const value = place < 0 || place >= count ? pad : (from[start + place * step] as number);
      const last = at % size === 0 ? value : (ahead[at - 1] as number);
      ahead[at] = most === value > last ? value : last;
    }
    for (let at = long - 1; at >= 0; at -= 1) {
      const place = at - reach;
      const value = place < 0 || place >= count ? pad : (from[start + place * step] as number);
      const last = at === long - 1 || at % size === size - 1 ? value : (behind[at + 1] as number);
      behind[at] = most === value > last ? value : last;
    }
    for (let place = 0; place < count; place += 1) {
      const left = behind[place] as number;
      const right = ahead[place + 2 * reach] as number;
      to[start + place * step] = most === left > right ? left : right;
    }
  }
}

function darkOf(grey: Uint8Array, width: number, height: number, reach: number): Dark {
  const across = new Uint8Array(width * height);
  const closed = new Uint8Array(width * height);
  spread(grey, across, width, 1, height, width, reach, true);
  spread(across, closed, height, width, width, 1, reach, true);
  spread(closed, across, width, 1, height, width, reach, false);
  spread(across, closed, height, width, width, 1, reach, false);
  const mask = new Uint8Array(width * height);
  for (let at = 0; at < mask.length; at += 1) {
    const light = closed[at] as number;
    if (light - (grey[at] as number) > Math.max(leastDark, light * darkShare)) mask[at] = 1;
  }
  return { mask, width, height };
}

function blobsOf({ mask, width, height }: Dark): Blob[] {
  const parent: number[] = [];
  const runs: { left: number; right: number; y: number; id: number }[] = [];
  const root = (id: number): number => {
    let at = id;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at] as number] as number;
      at = parent[at] as number;
    }
    return at;
  };
  let before = 0;
  let here = 0;
  for (let y = 0; y < height; y += 1) {
    const start = runs.length;
    let at = before;
    let x = 0;
    while (x < width) {
      if (mask[y * width + x] === 0) {
        x += 1;
        continue;
      }
      const left = x;
      while (x < width && mask[y * width + x] === 1) x += 1;
      let id = -1;
      while (at < here && (runs[at] as { right: number }).right <= left) at += 1;
      for (let seen = at; seen < here && (runs[seen] as { left: number }).left < x; seen += 1) {
        const other = root((runs[seen] as { id: number }).id);
        if (id === -1) id = other;
        else if (other !== id) parent[other] = id;
      }
      if (id === -1) {
        id = parent.length;
        parent.push(id);
      }
      runs.push({ left, right: x, y, id });
    }
    before = start;
    here = runs.length;
  }
  const blobs = new Map<number, Blob>();
  for (const run of runs) {
    const id = root(run.id);
    const count = run.right - run.left;
    const middle = (run.left + run.right - 1) / 2;
    const blob = blobs.get(id);
    if (blob === undefined) blobs.set(id, { area: count, x: middle * count, y: run.y * count, left: run.left, right: run.right, top: run.y, bottom: run.y + 1 });
    else {
      blob.area += count;
      blob.x += middle * count;
      blob.y += run.y * count;
      blob.left = Math.min(blob.left, run.left);
      blob.right = Math.max(blob.right, run.right);
      blob.bottom = run.y + 1;
    }
  }
  return [...blobs.values()].filter((blob) => blob.area >= leastDot).map((blob) => ({ ...blob, x: blob.x / blob.area, y: blob.y / blob.area }));
}

const wideOf = (blob: Blob): number => blob.right - blob.left;
const tallOf = (blob: Blob): number => blob.bottom - blob.top;

function filled(blob: Blob, least: number, most: number): boolean {
  const share = blob.area / (wideOf(blob) * tallOf(blob));
  return share >= least && share <= most;
}

const want = markMm.ring / markMm.dot;
const isDotFor = (dot: Blob, across: number): boolean => {
  const ratio = across / Math.sqrt(wideOf(dot) * tallOf(dot));
  return ratio >= want * 0.62 && ratio <= want * 1.75;
};

function squarish(blobs: readonly Blob[], width: number): Blob[] {
  return blobs.filter((blob) => wideOf(blob) < width / 5 && wideOf(blob) < 2.2 * tallOf(blob) && tallOf(blob) < 2.2 * wideOf(blob));
}

const isDot = (blob: Blob): boolean => filled(blob, 0.6, 1);

function bullseyes(blobs: readonly Blob[]): Mark[] {
  const dots = blobs.filter(isDot).sort((left, right) => left.y - right.y);
  const rings = blobs.filter((blob) => wideOf(blob) >= 12 && filled(blob, 0.28, 0.68));
  const marks: Mark[] = [];
  for (const ring of rings) {
    const across = Math.sqrt(wideOf(ring) * tallOf(ring));
    let best: Blob | null = null;
    let gap = across * 0.13;
    for (const dot of dots) {
      if (dot.y < ring.top) continue;
      if (dot.y > ring.bottom) break;
      if (dot === ring || dot.left <= ring.left || dot.right >= ring.right || dot.top <= ring.top || dot.bottom >= ring.bottom) continue;
      const off = Math.hypot(dot.x - ring.x, dot.y - ring.y);
      if (off > gap || !isDotFor(dot, across)) continue;
      gap = off;
      best = dot;
    }
    if (best !== null) marks.push({ x: (2 * ring.x + best.x) / 3, y: (2 * ring.y + best.y) / 3, across });
  }
  return marks;
}

function darkAt({ mask, width, height }: Dark, spot: Spot, reach: number): number {
  let dark = 0;
  let all = 0;
  const round = Math.max(1, Math.round(reach));
  for (let y = Math.round(spot.y) - round; y <= Math.round(spot.y) + round; y += 1) {
    for (let x = Math.round(spot.x) - round; x <= Math.round(spot.x) + round; x += 1) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      all += 1;
      dark += mask[y * width + x] as number;
    }
  }
  return all === 0 ? 0 : dark / all;
}

const between = (from: Spot, to: Spot, share: number): Spot => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
const apart = (from: Spot, to: Spot): number => Math.hypot(to.x - from.x, to.y - from.y);

function shapeOf(board: FlatBoard): { long: number; short: number; near: number; far: number } {
  const [first, second, , last] = markSpots[board];
  const short = last.y - first.y;
  const dot = markDots[board][0] as Spot;
  return { long: second.x - first.x, short, near: (dot.y - first.y) / short, far: (last.y - dot.y) / short };
}

function read(dark: Dark, marks: readonly Mark[]): SeenMarks | null {
  const middle = { x: marks.reduce((sum, mark) => sum + mark.x, 0) / 4, y: marks.reduce((sum, mark) => sum + mark.y, 0) / 4 };
  const round = [...marks].sort((left, right) => Math.atan2(left.y - middle.y, left.x - middle.x) - Math.atan2(right.y - middle.y, right.x - middle.x));
  const across = marks.reduce((sum, mark) => sum + mark.across, 0) / 4;
  for (let index = 0; index < 4; index += 1) {
    const [a, b, c] = [round[index], round[(index + 1) % 4], round[(index + 2) % 4]] as [Mark, Mark, Mark];
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= across * across) return null;
  }
  for (let turn = 0; turn < 4; turn += 1) {
    const corners = [0, 1, 2, 3].map((index) => round[(turn + index) % 4] as Mark);
    const [first, second, third, last] = corners as [Mark, Mark, Mark, Mark];
    const long = (apart(first, second) + apart(last, third)) / 2;
    const short = (apart(first, last) + apart(second, third)) / 2;
    for (const board of ["half", "full"] as const) {
      const shape = shapeOf(board);
      const ratio = long / short / (shape.long / shape.short);
      const size = short / shape.short / (across / (markMm.ring / pitchMm));
      if (ratio < 0.72 || ratio > 1.4 || size < 0.6 || size > 1.6) continue;
      const reach = (across * markMm.dot) / markMm.ring / 2;
      const looks = [between(first, last, shape.near), between(first, last, shape.far), between(second, third, shape.near), between(second, third, shape.far)].map((spot) => darkAt(dark, spot, reach * 0.5));
      const wanted = [true, board === "full", false, false];
      if (looks.every((share, index) => (wanted[index] === true ? share > 0.7 : share < 0.3))) return { board, corners: corners.map((mark) => ({ x: mark.x, y: mark.y })) as SeenMarks["corners"] };
    }
  }
  return null;
}

function fours(marks: readonly Mark[]): Mark[][] {
  const sorted = [...marks].sort((left, right) => right.across - left.across).slice(0, mostMarks);
  const sets: Mark[][] = [];
  for (let a = 0; a < sorted.length; a += 1) {
    for (let b = a + 1; b < sorted.length; b += 1) {
      for (let c = b + 1; c < sorted.length; c += 1) {
        for (let d = c + 1; d < sorted.length; d += 1) {
          const set = [sorted[a], sorted[b], sorted[c], sorted[d]] as Mark[];
          if ((set[0] as Mark).across <= 1.7 * (set[3] as Mark).across) sets.push(set);
        }
      }
    }
  }
  return sets;
}

function mended(marks: readonly Mark[], dots: readonly Blob[]): Mark[][] {
  const sets: Mark[][] = [];
  const sorted = [...marks].sort((left, right) => right.across - left.across).slice(0, mostMarks);
  for (const corner of sorted) {
    for (const one of sorted) {
      for (const other of sorted) {
        if (one === corner || other === corner || sorted.indexOf(one) >= sorted.indexOf(other)) continue;
        const across = (corner.across + one.across + other.across) / 3;
        if (Math.max(corner.across, one.across, other.across) > 1.7 * Math.min(corner.across, one.across, other.across)) continue;
        const spot = { x: one.x + other.x - corner.x, y: one.y + other.y - corner.y };
        let best: Blob | null = null;
        let gap = across * 0.6;
        for (const dot of dots) {
          const off = apart(dot, spot);
          if (off >= gap || !isDotFor(dot, across)) continue;
          gap = off;
          best = dot;
        }
        if (best !== null) sets.push([corner, one, other, { x: best.x, y: best.y, across }]);
      }
    }
  }
  return sets;
}

function look(grey: Uint8Array, width: number, height: number): SeenMarks | null {
  for (const reach of reaches) {
    const dark = darkOf(grey, width, height, reach);
    const blobs = squarish(blobsOf(dark), width);
    const marks = bullseyes(blobs);
    if (marks.length < 3) continue;
    for (const set of [...fours(marks), ...mended(marks, blobs.filter(isDot))]) {
      const found = read(dark, set);
      if (found !== null) return found;
    }
  }
  return null;
}

function seeMarks(grey: Grey, width: number, height: number): SeenMarks | null {
  if (width < 64 || height < 64 || grey.length < width * height) return null;
  const whole = new Uint8Array(grey.buffer, grey.byteOffset, width * height);
  if (width < 1200) return look(whole, width, height);
  const small = halved(whole, width, height);
  const found = look(small.grey, small.width, small.height);
  return found === null ? null : { board: found.board, corners: found.corners.map((spot) => ({ x: 2 * spot.x + 0.5, y: 2 * spot.y + 0.5 })) as SeenMarks["corners"] };
}

export function findMarks(grey: Grey, width: number, height: number): Marks | null {
  const seen = seeMarks(grey, width, height);
  if (seen === null) return null;
  const { board, corners } = seen;
  const h = planeFrom(markSpots[board].map((from, index) => ({ from, to: corners[index] as Spot })));
  if (h === null) return null;
  const last = flatColumns[board];
  const taps: Record<string, Spot> = {};
  for (const hole of ["a1", `a${last}`, `j${last}`, "j1"]) {
    const unit = unitOf(hole) as Spot;
    taps[hole] = through(h, unit.x, unit.y);
  }
  return { board, taps, at: [...corners] };
}
