import type { Spot } from "../benchcam/flat.js";
import type { Picture } from "./types.js";

export type Seen = Spot & { wide: number; bright: number };

export const spotSettings = { cell: 4, least: 12, overNoise: 6, half: 0.5, rival: 0.6, mostShare: 0.12 } as const;

function middle(numbers: Float32Array): number {
  const sorted = Float32Array.from(numbers).sort();
  return sorted[sorted.length >> 1] as number;
}

export function newLight(before: Picture, after: Picture): Seen | null {
  const { width, height } = after;
  if (before.width !== width || before.height !== height) return null;
  const { cell, least, overNoise, half, rival, mostShare } = spotSettings;
  const across = Math.floor(width / cell);
  const down = Math.floor(height / cell);
  if (across < 3 || down < 3) return null;
  const cells = new Float32Array(across * down);
  for (let row = 0; row < down; row += 1) {
    for (let column = 0; column < across; column += 1) {
      let sum = 0;
      for (let y = row * cell; y < (row + 1) * cell; y += 1) {
        for (let x = column * cell, at = y * width + x; x < (column + 1) * cell; x += 1, at += 1) sum += (after.grey[at] as number) - (before.grey[at] as number);
      }
      cells[row * across + column] = sum / (cell * cell);
    }
  }
  const drift = middle(cells);
  const noise = middle(cells.map((one) => Math.abs(one - drift)));
  let top = 0;
  for (let at = 1; at < cells.length; at += 1) if ((cells[at] as number) > (cells[top] as number)) top = at;
  const bright = (cells[top] as number) - drift;
  if (bright < Math.max(least, noise * overNoise)) return null;
  const line = drift + bright * half;
  const taken = new Uint8Array(cells.length);
  const flood = (from: number): { cells: number[]; weight: number } => {
    const list = [from];
    let weight = 0;
    taken[from] = 1;
    for (let index = 0; index < list.length; index += 1) {
      const at = list[index] as number;
      weight += (cells[at] as number) - drift;
      const column = at % across;
      const row = (at - column) / across;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const next = (row + dy) * across + column + dx;
          if (row + dy < 0 || row + dy >= down || column + dx < 0 || column + dx >= across || taken[next] === 1 || (cells[next] as number) < line) continue;
          taken[next] = 1;
          list.push(next);
        }
      }
    }
    return { cells: list, weight };
  };
  const best = flood(top);
  if (best.cells.length > cells.length * mostShare) return null;
  for (let at = 0; at < cells.length; at += 1) {
    if (taken[at] === 1 || (cells[at] as number) < line) continue;
    if (flood(at).weight > best.weight * rival) return null;
  }
  let x0 = across;
  let x1 = 0;
  let y0 = down;
  let y1 = 0;
  for (const at of best.cells) {
    const column = at % across;
    const row = (at - column) / across;
    x0 = Math.min(x0, column);
    x1 = Math.max(x1, column);
    y0 = Math.min(y0, row);
    y1 = Math.max(y1, row);
  }
  if (x0 === 0 || y0 === 0 || x1 === across - 1 || y1 === down - 1) return null;
  let sum = 0;
  let sumX = 0;
  let sumY = 0;
  const floor = drift + bright * 0.25;
  for (let y = (y0 - 1) * cell; y < (y1 + 2) * cell; y += 1) {
    for (let x = (x0 - 1) * cell; x < (x1 + 2) * cell; x += 1) {
      const by = (after.grey[y * width + x] as number) - (before.grey[y * width + x] as number) - floor;
      if (by <= 0) continue;
      sum += by;
      sumX += by * x;
      sumY += by * y;
    }
  }
  return sum === 0 ? null : { x: sumX / sum, y: sumY / sum, wide: (x1 - x0 + 1) * cell, bright };
}
