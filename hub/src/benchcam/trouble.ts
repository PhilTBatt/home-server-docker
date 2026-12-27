import type { Found } from "./board-find.js";
import { flatColumns, flatTall } from "./flat.js";
import type { Grey } from "./holes.js";
import { mainRows, spotOf } from "./lattice.js";
import type { SeeTrouble } from "./types.js";

export type SeenNow = { grey: Grey; width: number; height: number; found: Found | null; last?: Found | null; hand?: boolean };

export const troubleSettings = { darkest: 62, dim: 110, faint: 10, burnt: 252, lost: 225, burntShare: 0.06, burntWhole: 0.3, soft: 1.05, softWhole: 0.24, farPitch: 11, moved: 0.35, outside: 0.4 } as const;

export function shiftBetween(one: Found, other: Found): number {
  const right = flatColumns[one.board] - 1;
  const gaps = [[0, 0], [right, 0], [right, flatTall], [0, flatTall]].map(([x, y]) => {
    const a = spotOf(one.lens, x, y);
    const b = spotOf(other.lens, x, y);
    return Math.hypot(a.x - b.x, a.y - b.y);
  });
  return Math.max(...gaps) / other.pitch;
}

export type Tones = { bright: number; burnt: number; soft: number };

export function tonesOf(grey: Grey, width: number, height: number): Tones {
  const tones = new Uint32Array(256);
  const near = new Uint32Array(256);
  const wide = new Uint32Array(256);
  let count = 0;
  for (let y = 6; y < height - 6; y += 7) {
    for (let x = 12; x < width - 12; x += 5) {
      const at = y * width + x;
      const v = grey[at];
      tones[v] += 1;
      near[Math.max(Math.abs(grey[at + 1] - grey[at - 1]), Math.abs(grey[at + width] - grey[at - width])) >> 1] += 1;
      wide[Math.max(Math.abs(grey[at + 8] - v), Math.abs(grey[at - 8] - v))] += 1;
      count += 1;
    }
  }
  const at = (list: Uint32Array, share: number): number => {
    let left = count * share;
    for (let value = 255; value > 0; value -= 1) {
      left -= list[value];
      if (left <= 0) return value;
    }
    return 0;
  };
  let burnt = 0;
  for (let value = troubleSettings.burnt; value < 256; value += 1) burnt += tones[value];
  return { bright: at(tones, 0.05), burnt: burnt / Math.max(1, count), soft: at(near, 0.004) / Math.max(1, at(wide, 0.004)) };
}

export function softness(grey: Grey, width: number, height: number, found: Found): number {
  const list: number[] = [];
  const reach = Math.max(2, Math.round(found.pitch * 0.36));
  for (const y of mainRows) {
    for (let x = 1; x < flatColumns[found.board]; x += 3) {
      const at = spotOf(found.lens, x, y);
      const mx = Math.round(at.x);
      const my = Math.round(at.y);
      if (mx - reach < 1 || my - reach < 1 || mx + reach >= width - 1 || my + reach >= height - 1) continue;
      let steep = 0;
      let low = 255;
      let high = 0;
      for (let i = -reach; i <= reach; i += 1) {
        const across = my * width + mx + i;
        const down = (my + i) * width + mx;
        steep = Math.max(steep, Math.abs(grey[across + 1] - grey[across - 1]), Math.abs(grey[down + width] - grey[down - width]));
        low = Math.min(low, grey[across], grey[down]);
        high = Math.max(high, grey[across], grey[down]);
      }
      if (high - low >= found.depth * 0.7) list.push(((steep / 2) * found.pitch * 0.44) / (high - low));
    }
  }
  list.sort((left, right) => left - right);
  return list.length < 12 ? Infinity : list[list.length >> 1];
}

function burntOn(grey: Grey, width: number, height: number, found: Found): number {
  let burnt = 0;
  let count = 0;
  for (const y of mainRows) {
    for (let x = 0; x < flatColumns[found.board]; x += 1) {
      const at = spotOf(found.lens, x, y);
      const mx = Math.round(at.x);
      const my = Math.round(at.y);
      if (mx < 0 || my < 0 || mx >= width || my >= height) continue;
      count += 1;
      if (grey[my * width + mx] >= troubleSettings.lost) burnt += 1;
    }
  }
  return burnt / Math.max(1, count);
}

export function troubleOf({ grey, width, height, found, last, hand }: SeenNow): SeeTrouble | null {
  if (hand === true) return "hand";
  const tones = tonesOf(grey, width, height);
  const { darkest, dim, faint, burntWhole, burntShare, soft, softWhole, farPitch, moved, outside } = troubleSettings;
  if (tones.bright < darkest) return "dark";
  if (found === null) return tones.soft < softWhole ? "blurred" : tones.burnt > burntWhole ? "glare" : "no-board";
  if (last !== undefined && last !== null && shiftBetween(last, found) > moved) return "moved";
  const right = flatColumns[found.board] - 1;
  const room = found.pitch * outside;
  if ([[0, 0], [right, 0], [right, flatTall], [0, flatTall]].some(([x, y]) => {
    const at = spotOf(found.lens, x, y);
    return at.x < room || at.y < room || at.x > width - room || at.y > height - room;
  })) return "near";
  if (found.pitch < farPitch) return "far";
  if (tones.soft < softWhole || softness(grey, width, height, found) < soft) return "blurred";
  if (burntOn(grey, width, height, found) > burntShare) return "glare";
  return found.depth < faint && tones.bright < dim ? "dark" : null;
}
