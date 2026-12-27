import type { Spot } from "./flat.js";
import { sheetScale, toUnit } from "./sheet.js";

export type Blob = { cells: Int32Array; size: number };
export type End = { tip: Spot; way: Spot; width: number };
export type Strand = Blob & { line: Spot[]; long: number; width: number; simple: boolean; widths: number[]; spreads: Float32Array; ends: [End, End]; places: Uint16Array };

export const traceSettings = { bin: 0.25, thinnest: 0.24, thickest: 1.1, wider: 1.75, stray: 0.75, shortest: 0.7, endBins: 9, plugWide: 1.3, plugFolded: 2.7, bends: 4, bendWide: 2.4, bendStray: 1.15 } as const;

let seen = new Uint8Array(0);
let far = new Int32Array(0);

function room(count: number): void {
  if (seen.length === count) return;
  seen = new Uint8Array(count);
  far = new Int32Array(count);
}

export function closed(mask: Uint8Array, wide: number, high: number, by: number): Uint8Array {
  const run = (from: Uint8Array, want: number): Uint8Array => {
    const across = new Uint8Array(from.length);
    const out = new Uint8Array(from.length);
    for (let y = 0; y < high; y += 1) {
      let last = -1e9;
      for (let x = 0; x < wide + by; x += 1) {
        if (x < wide && from[y * wide + x] === want) last = x;
        if (x >= by && x - by < wide && last >= x - 2 * by) across[y * wide + x - by] = 1;
      }
    }
    for (let x = 0; x < wide; x += 1) {
      let last = -1e9;
      for (let y = 0; y < high + by; y += 1) {
        if (y < high && across[y * wide + x] === 1) last = y;
        if (y >= by && y - by < high && last >= y - 2 * by) out[(y - by) * wide + x] = 1;
      }
    }
    return out;
  };
  const grown = run(mask, 1);
  const shrunk = run(grown, 0);
  for (let at = 0; at < shrunk.length; at += 1) shrunk[at] = 1 - shrunk[at];
  return shrunk;
}

export function blobsOf(mask: Uint8Array, wide: number, high: number, least: number): Blob[] {
  room(mask.length);
  seen.fill(0);
  const blobs: Blob[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] === 0 || seen[start] === 1) continue;
    const cells: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const at = stack.pop() as number;
      cells.push(at);
      const x = at % wide;
      const y = (at - x) / wide;
      for (let j = y > 0 ? -1 : 0; j <= (y < high - 1 ? 1 : 0); j += 1) for (let i = x > 0 ? -1 : 0; i <= (x < wide - 1 ? 1 : 0); i += 1) {
        const next = at + j * wide + i;
        if (mask[next] === 1 && seen[next] === 0) {
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    const size = cells.length / (sheetScale * sheetScale);
    if (size >= least) blobs.push({ cells: Int32Array.from(cells), size });
  }
  return blobs.sort((left, right) => right.size - left.size);
}

export function cored(mask: Uint8Array, wide: number, high: number, radius: number): { core: Uint8Array; far: Int32Array } {
  const far = new Int32Array(mask.length);
  const most = 1e6;
  for (let y = 0; y < high; y += 1) for (let x = 0; x < wide; x += 1) {
    const at = y * wide + x;
    if (mask[at] === 0) continue;
    const up = y > 0 ? far[at - wide] : 0;
    const left = x > 0 ? far[at - 1] : 0;
    far[at] = Math.min(most, up + 5, left + 5, (y > 0 && x > 0 ? far[at - wide - 1] : 0) + 7, (y > 0 && x < wide - 1 ? far[at - wide + 1] : 0) + 7);
  }
  const least = radius * sheetScale * 5;
  const out = new Uint8Array(mask.length);
  for (let y = high - 1; y >= 0; y -= 1) for (let x = wide - 1; x >= 0; x -= 1) {
    const at = y * wide + x;
    if (mask[at] === 0) continue;
    const down = y < high - 1 ? far[at + wide] : 0;
    const right = x < wide - 1 ? far[at + 1] : 0;
    far[at] = Math.min(far[at], down + 5, right + 5, (y < high - 1 && x < wide - 1 ? far[at + wide + 1] : 0) + 7, (y < high - 1 && x > 0 ? far[at + wide - 1] : 0) + 7);
    if (far[at] >= least) out[at] = 1;
  }
  return { core: out, far };
}

function walked(cells: Int32Array, start: number, wide: number): number {
  for (const at of cells) far[at] = 1e9;
  const rings: number[][] = Array.from({ length: 8 }, () => []);
  far[start] = 0;
  rings[0].push(start);
  let left = 1;
  let furthest = start;
  for (let step = 0; left > 0; step += 1) {
    const ring = rings[step & 7];
    for (let index = 0; index < ring.length; index += 1) {
      const at = ring[index];
      left -= 1;
      if (far[at] !== step) continue;
      furthest = at;
      const x = at % wide;
      for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
        if ((i === 0 && j === 0) || x + i < 0 || x + i >= wide) continue;
        const next = at + j * wide + i;
        if (next < 0 || next >= seen.length || seen[next] !== 2) continue;
        const cost = step + (i === 0 || j === 0 ? 5 : 7);
        if (cost < far[next]) {
          far[next] = cost;
          rings[cost & 7].push(next);
          left += 1;
        }
      }
    }
    ring.length = 0;
  }
  return furthest;
}

export const spotAt = (at: number, wide: number): Spot => ({ x: toUnit(at % wide), y: toUnit(Math.floor(at / wide)) });

function endOf(cells: Int32Array, places: Uint16Array, line: readonly Spot[], widths: readonly number[], wide: number, last: boolean): End {
  const count = line.length;
  const binOf = (index: number): number => (last ? count - 1 - index : index);
  const inner = line[binOf(Math.min(count - 1, 4))];
  const outer = line[binOf(0)];
  const long = Math.hypot(outer.x - inner.x, outer.y - inner.y) || 1;
  const way = { x: (outer.x - inner.x) / long, y: (outer.y - inner.y) / long };
  const ahead: number[] = [];
  const beside: number[] = [];
  cells.forEach((at, index) => {
    const bin = binOf(places[index]);
    if (bin > 2) return;
    const spot = spotAt(at, wide);
    ahead.push((spot.x - outer.x) * way.x + (spot.y - outer.y) * way.y);
    beside.push(-(spot.x - outer.x) * way.y + (spot.y - outer.y) * way.x);
  });
  const most = [...ahead].sort((a, b) => b - a)[Math.min(ahead.length - 1, 3)] ?? 0;
  let off = 0;
  let near = 0;
  ahead.forEach((one, index) => {
    if (one < most - 0.3) return;
    off += beside[index];
    near += 1;
  });
  off /= Math.max(1, near);
  const width = Math.max(widths[binOf(Math.min(count - 1, 1))], widths[binOf(Math.min(count - 1, 2))]);
  return { tip: { x: outer.x + way.x * most - way.y * off, y: outer.y + way.y * most + way.x * off }, way, width };
}

export function strandOf(blob: Blob, wide: number, high: number, black = false): Strand {
  room(wide * high);
  const { cells } = blob;
  for (const at of cells) seen[at] = 2;
  const start = walked(cells, walked(cells, cells[0], wide), wide);
  walked(cells, start, wide);
  const each = traceSettings.bin * sheetScale * 5;
  const places = new Uint16Array(cells.length);
  let count = 0;
  cells.forEach((at, index) => {
    places[index] = Math.floor(far[at] / each);
    count = Math.max(count, places[index] + 1);
    seen[at] = 0;
  });
  const sums = Array.from({ length: count }, () => ({ x: 0, y: 0, n: 0 }));
  cells.forEach((at, index) => {
    const spot = spotAt(at, wide);
    const sum = sums[places[index]];
    sum.x += spot.x;
    sum.y += spot.y;
    sum.n += 1;
  });
  const line = sums.map((sum) => ({ x: sum.x / Math.max(1, sum.n), y: sum.y / Math.max(1, sum.n) }));
  const widths = sums.map((sum) => sum.n / (traceSettings.bin * sheetScale * sheetScale));
  const spreads = new Float32Array(count);
  cells.forEach((at, index) => {
    const spot = spotAt(at, wide);
    const middle = line[places[index]];
    spreads[places[index]] = Math.max(spreads[places[index]], Math.hypot(spot.x - middle.x, spot.y - middle.y));
  });
  const inside = widths.slice(1, Math.max(2, count - 1));
  const width = [...inside].sort((a, b) => a - b)[inside.length >> 1] ?? widths[0];
  const { thinnest, thickest, wider, stray, shortest, endBins, plugWide, plugFolded } = traceSettings;
  const long = count * traceSettings.bin;
  const { bends, bendWide, bendStray } = traceSettings;
  let bent = 0;
  const simple = long >= shortest && width >= thinnest && width <= thickest && inside.every((one, index) => {
    const atEnd = Math.min(index, inside.length - 1 - index) < endBins;
    if (one <= Math.max(width * wider, width + 0.3, atEnd ? (black ? plugFolded : plugWide) : 0) && spreads[index + 1] <= stray + width * 0.4 + (atEnd ? (black ? 0.8 : 0.2) : 0)) return true;
    bent += 1;
    return bent <= bends && one <= width * bendWide && spreads[index + 1] <= bendStray;
  });
  return { ...blob, line, long, width, simple, places, widths, spreads, ends: [endOf(cells, places, line, widths, wide, false), endOf(cells, places, line, widths, wide, true)] };
}

export function drawn(mask: Uint8Array, wide: number, high: number, from: Spot, to: Spot, thick: number): void {
  const x0 = (from.x + 2) * sheetScale - 0.5;
  const y0 = (from.y + 2) * sheetScale - 0.5;
  const x1 = (to.x + 2) * sheetScale - 0.5;
  const y1 = (to.y + 2) * sheetScale - 0.5;
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
  for (let step = 0; step <= steps; step += 1) {
    const x = Math.round(x0 + ((x1 - x0) * step) / steps);
    const y = Math.round(y0 + ((y1 - y0) * step) / steps);
    for (let j = -thick; j <= thick; j += 1) for (let i = -thick; i <= thick; i += 1) if (x + i >= 0 && y + j >= 0 && x + i < wide && y + j < high) mask[(y + j) * wide + x + i] = 1;
  }
}
