import { holePixels, type HoleSeen } from "./hole-state.js";
import { colourSettings, fullOf, hueIn, hueOf, looseBy, type Hue } from "./colours.js";
import { sheetScale, toPixel, type Sheet } from "./sheet.js";

export const changeSettings = { changed: 0.11, lit: 0.09, darker: 0.2, over: 0.75, halo: 0.55 } as const;

export const area = (count: number): number => count / (sheetScale * sheetScale);

export function wasLike(before: Sheet, at: number, r: number, g: number, b: number, most: number): boolean {
  const { tone, wide } = before;
  for (const step of [0, 1, -1, wide, -wide]) {
    const from = (at + step) * 3;
    if (from < 0 || from >= tone.length) continue;
    if (Math.abs(tone[from] - r) < most && Math.abs(tone[from + 1] - g) < most && Math.abs(tone[from + 2] - b) < most) return true;
  }
  return false;
}

function wasLit(before: Sheet, at: number, r: number, g: number, b: number): boolean {
  const { tone, wide } = before;
  for (const step of [0, 1, -1, wide, -wide]) {
    const from = (at + step) * 3;
    if (from < 0 || from >= tone.length) continue;
    const by = (r + g + b) / Math.max(0.05, tone[from] + tone[from + 1] + tone[from + 2]);
    if (by < 0.35 || by > 1.7) continue;
    const { lit } = changeSettings;
    if (Math.abs(r - tone[from] * by) < lit && Math.abs(g - tone[from + 1] * by) < lit && Math.abs(b - tone[from + 2] * by) < lit) return true;
  }
  return false;
}

export function newColour(before: Sheet, now: Sheet, band: Hue): Uint8Array {
  const { tone, wide, high } = now;
  const mask = new Uint8Array(wide * high);
  for (let at = 0; at < mask.length; at += 1) {
    const [r, g, b] = [tone[at * 3], tone[at * 3 + 1], tone[at * 3 + 2]];
    if (Math.max(r, g, b) < colourSettings.lit || fullOf(r, g, b) < colourSettings.full || !hueIn(hueOf(r, g, b), band, looseBy)) continue;
    if (!wasLike(before, at, r, g, b, changeSettings.changed) && !wasLit(before, at, r, g, b)) mask[at] = 1;
  }
  return trimmedTo(mask, now);
}

function trimmedTo(mask: Uint8Array, { tone }: Sheet): Uint8Array {
  const counts = new Uint32Array(101);
  let all = 0;
  const full = (at: number): number => fullOf(tone[at * 3], tone[at * 3 + 1], tone[at * 3 + 2]);
  for (let at = 0; at < mask.length; at += 1) if (mask[at] === 1) {
    counts[Math.floor(full(at) * 100)] += 1;
    all += 1;
  }
  let usual = 100;
  for (let left = all * 0.35; usual > 0 && left > 0; usual -= 1) left -= counts[usual];
  const least = (usual / 100) * changeSettings.halo;
  for (let at = 0; at < mask.length; at += 1) if (mask[at] === 1 && full(at) < least) mask[at] = 0;
  return mask;
}

const brightest = (tone: Float32Array, at: number): number => Math.max(tone[at * 3], tone[at * 3 + 1], tone[at * 3 + 2]);
const isDark = (tone: Float32Array, at: number): boolean => brightest(tone, at) < colourSettings.dark && fullOf(tone[at * 3], tone[at * 3 + 1], tone[at * 3 + 2]) < 0.6;

export function newDark(before: Sheet, now: Sheet, holes: readonly HoleSeen[]): Uint8Array {
  const { tone, wide, high } = now;
  const mask = new Uint8Array(wide * high);
  for (let at = 0; at < mask.length; at += 1) if (isDark(tone, at) && brightest(before.tone, at) - brightest(tone, at) > changeSettings.darker) mask[at] = 1;
  for (const hole of holes) if (hole.clear) for (const at of boxOf(hole, wide, holePixels)) mask[at] = 0;
  return mask;
}

function boxOf(hole: HoleSeen, wide: number, reach: number): number[] {
  const cx = Math.round(toPixel(hole.x));
  const cy = Math.round(toPixel(hole.y));
  const list: number[] = [];
  for (let j = -reach; j <= reach; j += 1) for (let i = -reach; i <= reach; i += 1) list.push((cy + j) * wide + cx + i);
  return list;
}

export function filledIn(mask: Uint8Array, now: Sheet, holes: readonly HoleSeen[]): Uint8Array {
  const { tone, wide } = now;
  const out = mask.slice();
  for (const hole of holes) {
    if (hole.clear) continue;
    const inside = boxOf(hole, wide, holePixels);
    const own = new Set(inside);
    const ring = boxOf(hole, wide, holePixels + 2).filter((at) => !own.has(at));
    if (ring.reduce((sum, at) => sum + mask[at], 0) > ring.length * changeSettings.over) for (const at of inside) if (isDark(tone, at)) out[at] = 1;
  }
  return out;
}

export function newMask(before: Sheet, now: Sheet): Uint8Array {
  const { tone, wide, high } = now;
  const mask = new Uint8Array(wide * high);
  for (let at = wide; at < mask.length - wide; at += 1) {
    const [r, g, b] = [tone[at * 3], tone[at * 3 + 1], tone[at * 3 + 2]];
    const [p, q, s] = [before.tone[at * 3], before.tone[at * 3 + 1], before.tone[at * 3 + 2]];
    const by = (r + g + b) / Math.max(0.05, p + q + s);
    if (by > 0.42 && by < 1.5 && Math.abs(r - p * by) < 0.12 && Math.abs(g - q * by) < 0.12 && Math.abs(b - s * by) < 0.12) continue;
    if (!wasLike(before, at, r, g, b, 0.16)) mask[at] = 1;
  }
  return mask;
}

export function newThings(before: Sheet, now: Sheet): number {
  let count = 0;
  for (const one of newMask(before, now)) count += one;
  return area(count);
}
