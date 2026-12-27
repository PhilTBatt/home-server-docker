import { holesOn, sheetScale, toPixel, type HoleAt, type Sheet } from "./sheet.js";

export type HoleSeen = HoleAt & { empty: boolean; clear: boolean; filled: boolean; same: number; plain: boolean };

export const holeStateSettings = { reach: 6, empty: 0.72, clear: 0.14, clearBlack: 0.2, sureClear: 0.05, usualClear: 3.5, sureFilled: 0.075, usualFilled: 5, contrast: [0.55, 1.7], even: 0.5, core: 0.1, shaded: 0.13, flat: 0.4 } as const;

const side = holeStateSettings.reach * 2 + 1;

function patchOf(sheet: Sheet, cx: number, cy: number, into: Float32Array): number {
  const { tone, wide, high } = sheet;
  let sum = 0;
  let count = 0;
  for (let j = -holeStateSettings.reach; j <= holeStateSettings.reach; j += 1) {
    for (let i = -holeStateSettings.reach; i <= holeStateSettings.reach; i += 1) {
      const x = Math.min(wide - 1, Math.max(0, cx + i));
      const y = Math.min(high - 1, Math.max(0, cy + j));
      const at = (y * wide + x) * 3;
      const v = (tone[at] + 2 * tone[at + 1] + tone[at + 2]) / 4;
      into[count] = v;
      sum += v;
      count += 1;
    }
  }
  const mean = sum / count;
  let size = 0;
  for (let k = 0; k < count; k += 1) {
    into[k] -= mean;
    size += into[k] * into[k];
  }
  const long = Math.sqrt(size);
  for (let k = 0; k < count; k += 1) into[k] /= long || 1;
  return long / Math.max(0.05, mean);
}

const alike = (a: Float32Array, b: Float32Array): number => {
  let sum = 0;
  for (let k = 0; k < a.length; k += 1) sum += a[k] * b[k];
  return sum;
};

type Bare = { core: number; least: number; most: number };

function bareOf(sheet: Sheet, cx: number, cy: number): Bare {
  const { tone, wide, high } = sheet;
  const mean = (x0: number, y0: number, x1: number, y1: number): number => {
    let sum = 0;
    let count = 0;
    for (let y = Math.max(0, cy + y0); y <= Math.min(high - 1, cy + y1); y += 1) for (let x = Math.max(0, cx + x0); x <= Math.min(wide - 1, cx + x1); x += 1) {
      const at = (y * wide + x) * 3;
      sum += tone[at] + 2 * tone[at + 1] + tone[at + 2];
      count += 4;
    }
    return sum / Math.max(1, count);
  };
  const sides = [mean(-3, -8, 3, -7), mean(-3, 7, 3, 8), mean(-8, -3, -7, 3), mean(7, -3, 8, 3)];
  return { core: mean(-2, -2, 2, 2), least: Math.min(...sides), most: Math.max(...sides) };
}

function looksEmpty(was: Bare, is: Bare): boolean {
  const { even, core } = holeStateSettings;
  return is.least >= is.most * even && was.core / was.least < 0.6 && is.core / is.least <= was.core / was.least + core && is.core <= was.core * 1.25 + 0.03;
}

export type Look = { holes: HoleAt[]; patches: Float32Array[]; strengths: number[]; empty: boolean[]; bares: Bare[]; usual: Float32Array; middle: number };

export function holeLook(sheet: Sheet): Look {
  const holes = holesOn(sheet);
  const patches = holes.map(() => new Float32Array(side * side));
  const strengths = holes.map((hole, index) => patchOf(sheet, Math.round(toPixel(hole.x)), Math.round(toPixel(hole.y)), patches[index]));
  const usual = new Float32Array(side * side);
  for (let round = 0; round < 3; round += 1) {
    const last = usual.slice();
    usual.fill(0);
    patches.forEach((patch, index) => {
      if (strengths[index] < 0.4 || (round > 0 && alike(patch, last) < 0.6)) return;
      for (let k = 0; k < usual.length; k += 1) usual[k] += patch[k];
    });
    let size = 0;
    for (const one of usual) size += one * one;
    size = Math.sqrt(size) || 1;
    for (let k = 0; k < usual.length; k += 1) usual[k] /= size;
  }
  const middle = [...strengths].sort((a, b) => a - b)[strengths.length >> 1];
  return { holes, patches, strengths, usual, middle, bares: holes.map((hole) => bareOf(sheet, Math.round(toPixel(hole.x)), Math.round(toPixel(hole.y)))), empty: patches.map((patch, index) => alike(patch, usual) >= holeStateSettings.empty && strengths[index] > middle * 0.4) };
}

export function likeEmpty(look: Look, now: Sheet, hole: HoleAt): number {
  const patch = new Float32Array(side * side);
  let most = -1;
  for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
    patchOf(now, Math.round(toPixel(hole.x)) + i, Math.round(toPixel(hole.y)) + j, patch);
    most = Math.max(most, alike(patch, look.usual));
  }
  return most;
}

export function holesNow(before: Look, now: Sheet): HoleSeen[] {
  const patch = new Float32Array(side * side);
  const { clear, clearBlack, sureClear, usualClear, sureFilled, usualFilled, contrast, shaded } = holeStateSettings;
  const seen = before.holes.map((hole, index) => {
    const cx = Math.round(toPixel(hole.x));
    const cy = Math.round(toPixel(hole.y));
    let same = -1;
    let strength = 0;
    for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
      const strong = patchOf(now, cx + i, cy + j, patch);
      const one = alike(patch, before.patches[index]);
      if (one <= same) continue;
      same = one;
      strength = strong;
    }
    return { same, plain: strength < before.middle * holeStateSettings.flat, by: strength / Math.max(1e-6, before.strengths[index]) };
  });
  const offs = seen.filter((_, index) => before.empty[index]).map((one) => 1 - one.same).sort((a, b) => a - b);
  const usual = offs[offs.length >> 1] ?? 1;
  const mostClear = Math.min(now.black ? clearBlack : clear, Math.max(sureClear, usual * usualClear));
  const leastFilled = Math.max(sureFilled, usual * usualFilled);
  return before.holes.map((hole, index) => {
    const { same, by, plain } = seen[index];
    const steady = by >= contrast[0] && by <= contrast[1];
    const clear = (1 - same <= mostClear && steady) || (!now.black && 1 - same <= shaded && looksEmpty(before.bares[index], bareOf(now, Math.round(toPixel(hole.x)), Math.round(toPixel(hole.y)))));
    return { ...hole, empty: before.empty[index], same, plain, clear, filled: !clear && (1 - same >= leastFilled || !steady) };
  });
}

export const holePixels = Math.round(sheetScale * 0.27);
