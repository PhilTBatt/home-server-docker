import { flatColumns, flatHeights, flatMargin, flatRows, flatTall, type FlatBoard, type Rails, type Spot } from "./flat.js";
import type { Flat } from "./flatten.js";
import type { Eye } from "./eye.js";

export type Sheet = {
  board: FlatBoard;
  wide: number;
  high: number;
  tone: Float32Array;
  lit: Float32Array;
  black: boolean;
  plain: number;
  rails: Rails;
  missing: ReadonlySet<string>;
  eye: Eye;
  pitch: number;
  sure: boolean;
};

export const sheetScale = 18;
export const sheetSettings = { block: 3, blackLevel: 75, blackTone: 0.157, plainest: 0.72 } as const;

export function sheetSize(board: FlatBoard): { wide: number; high: number } {
  return { wide: Math.round((flatColumns[board] - 1 + 2 * flatMargin) * sheetScale), high: Math.round((flatTall + 2 * flatMargin) * sheetScale) };
}

export const toPixel = (unit: number): number => (unit + flatMargin) * sheetScale - 0.5;
export const toUnit = (pixel: number): number => (pixel + 0.5) / sheetScale - flatMargin;

function shrunk(flat: Flat, wide: number, high: number): Float32Array {
  const { data, width, height, scale } = flat;
  const by = scale / sheetScale;
  const out = new Float32Array(wide * high * 3);
  for (let y = 0; y < high; y += 1) {
    const y0 = Math.min(height - 1, Math.floor(y * by));
    const y1 = Math.min(height, Math.max(y0 + 1, Math.round((y + 1) * by)));
    for (let x = 0; x < wide; x += 1) {
      const x0 = Math.min(width - 1, Math.floor(x * by));
      const x1 = Math.min(width, Math.max(x0 + 1, Math.round((x + 1) * by)));
      let r = 0;
      let g = 0;
      let b = 0;
      for (let v = y0; v < y1; v += 1) {
        for (let u = x0; u < x1; u += 1) {
          const at = (v * width + u) * 4;
          r += data[at];
          g += data[at + 1];
          b += data[at + 2];
        }
      }
      const count = (y1 - y0) * (x1 - x0);
      const at = (y * wide + x) * 3;
      out[at] = r / count;
      out[at + 1] = g / count;
      out[at + 2] = b / count;
    }
  }
  return out;
}

type Bare = { r: number; g: number; b: number; level: number; x: number; y: number };

function bareSpots(raw: Float32Array, wide: number, board: FlatBoard): Bare[] {
  const spots: Bare[] = [];
  for (let row = 0; row < flatTall; row += 1) {
    for (let column = -1; column < flatColumns[board]; column += 1) {
      const px = Math.round(toPixel(column + 0.5));
      const py = Math.round(toPixel(row + 0.5));
      let r = 0;
      let g = 0;
      let b = 0;
      for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
        const at = ((py + j) * wide + px + i) * 3;
        r += raw[at];
        g += raw[at + 1];
        b += raw[at + 2];
      }
      spots.push({ r: r / 9, g: g / 9, b: b / 9, level: (r + 2 * g + b) / 36, x: column + 0.5, y: row + 0.5 });
    }
  }
  return spots;
}

const middle = (list: number[]): number => list.sort((left, right) => left - right)[list.length >> 1] ?? 0;

function usualOf(spots: readonly Bare[]): Bare {
  const levels = spots.map((spot) => spot.level).sort((left, right) => left - right);
  let best = 0;
  let from = 0;
  for (let low = 0, high = 0; high < levels.length; high += 1) {
    while (levels[high] > levels[low] * 1.35 + 2) low += 1;
    if (high - low > best) {
      best = high - low;
      from = levels[low];
    }
  }
  const near = spots.filter((spot) => spot.level >= from && spot.level <= from * 1.35 + 2);
  return { r: middle(near.map((spot) => spot.r)), g: middle(near.map((spot) => spot.g)), b: middle(near.map((spot) => spot.b)), level: middle(near.map((spot) => spot.level)), x: 0, y: 0 };
}

export function sheetOf(flat: Flat, wasBlack?: boolean): Sheet {
  const { board } = flat;
  const { wide, high } = sheetSize(board);
  const tone = shrunk(flat, wide, high);
  const spots = bareSpots(tone, wide, board);
  const usual = usualOf(spots);
  const black = wasBlack ?? usual.level < sheetSettings.blackLevel;
  const alike = (spot: Bare): boolean => {
    const by = spot.level / usual.level;
    const slack = 0.09 + (black ? 6 / usual.level : 0);
    return by > 0.3 && by < 1.7 && Math.abs(spot.r / usual.r / by - 1) < slack && Math.abs(spot.b / usual.b / by - 1) < slack + 0.05;
  };
  const plastic = spots.filter(alike);
  const { block } = sheetSettings;
  const across = Math.ceil((flatColumns[board] + 1) / block) + 1;
  const down = Math.ceil((flatTall + 1) / block) + 1;
  const grid = new Float32Array(across * down * 3);
  for (let j = 0; j < down; j += 1) {
    for (let i = 0; i < across; i += 1) {
      const x = i * block - 1;
      const y = j * block;
      let list = plastic.filter((spot) => Math.abs(spot.x - x) <= block * 0.85 && Math.abs(spot.y - y) <= block * 0.85);
      if (list.length < 4) list = plastic.filter((spot) => Math.abs(spot.x - x) <= block * 2.4 && Math.abs(spot.y - y) <= block * 2.4);
      if (list.length < 4) list = plastic.length > 0 ? plastic : [usual];
      list = [...list].sort((left, right) => left.level - right.level);
      list = list.slice(Math.floor(list.length * 0.4), Math.max(1, Math.ceil(list.length * 0.9)));
      const at = (j * across + i) * 3;
      const by = black ? 1 / sheetSettings.blackTone : 1;
      grid[at] = middle(list.map((spot) => spot.r)) * by;
      grid[at + 1] = middle(list.map((spot) => spot.g)) * by;
      grid[at + 2] = middle(list.map((spot) => spot.b)) * by;
    }
  }
  const lit = new Float32Array(tone.length);
  for (let y = 0; y < high; y += 1) {
    const v = Math.min(down - 1.001, Math.max(0, toUnit(y) / block));
    const j = Math.floor(v);
    const fy = v - j;
    for (let x = 0; x < wide; x += 1) {
      const u = Math.min(across - 1.001, Math.max(0, (toUnit(x) + 1) / block));
      const i = Math.floor(u);
      const fx = u - i;
      const at = (y * wide + x) * 3;
      const from = (j * across + i) * 3;
      const below = from + across * 3;
      for (let c = 0; c < 3; c += 1) {
        lit[at + c] = Math.max(8, (grid[from + c] * (1 - fx) + grid[from + 3 + c] * fx) * (1 - fy) + (grid[below + c] * (1 - fx) + grid[below + 3 + c] * fx) * fy);
        tone[at + c] /= lit[at + c];
      }
    }
  }
  return { board, wide, high, tone, lit, black, plain: plastic.length / spots.length, rails: flat.rails, missing: new Set(flat.missing), eye: flat.eye, pitch: flat.pitch, sure: flat.sure };
}

export type HoleAt = Spot & { hole: string; row: string };

export function holesOn(sheet: Sheet): HoleAt[] {
  return flatRows.flatMap((row, index) => {
    const off = row === "bn" || row === "bp" ? sheet.rails.top : row === "tn" || row === "tp" ? sheet.rails.bottom : { x: 0, y: 0 };
    return Array.from({ length: flatColumns[sheet.board] }, (_, column) => ({ hole: `${row}${column + 1}`, row, x: column + off.x, y: flatHeights[index] + off.y })).filter((one) => !sheet.missing.has(one.hole));
  });
}
