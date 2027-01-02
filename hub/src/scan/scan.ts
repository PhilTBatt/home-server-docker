import { biggest, boundsOf } from "./carve.js";
import { findMat, greyOf } from "./find.js";
import { fineHull, roughHull } from "./hull.js";
import { mat, paper } from "./mat.js";
import { colourOf, painted, type Part } from "./paint.js";
import { placeAll, placeFrom, startingLens } from "./place.js";
import { blurred, evened, skinOf } from "./skin.js";
import { eyeOf, onPicture } from "./sums.js";
import { frameOf, heightsOf, lowered, threads } from "./top.js";
import type { Lens, Picture, Seen, View } from "./types.js";

export type Shot = { camera: number; picture: Picture };
export type Where = { tags: number; round: number; up: number; far: number; sharp: number; inside: boolean };
export type Step = "places" | "outline" | "shape" | "tops" | "skin";
export type Why = "few" | "mat" | "nothing" | "big" | "tall";
export type From = { shift: number[]; by: number; lenses: { camera: number; width: number; height: number; lens: Lens }[] };
export type Made = { positions: Float32Array; indices: Uint32Array; parts: Part[]; size: { wide: number; deep: number; high: number }; used: number; of: number; from: From };

export const scanSettings = { least: 12, cells: 140, off: 1.5, loose: 3, tallest: 75, flat: 0.9, usual: 0.85 };

function sharpness(grey: Float32Array, width: number, height: number, view: { lens: Lens; place: View["place"] }): number {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => onPicture(view.lens, view.place, (x * mat.inner.width) / 2, (y * mat.inner.height) / 2, 0));
  const xs = corners.map((c) => c?.x ?? 0);
  const ys = corners.map((c) => c?.y ?? 0);
  const left = Math.max(1, Math.floor(Math.min(...xs)));
  const right = Math.min(width - 2, Math.ceil(Math.max(...xs)));
  const top = Math.max(1, Math.floor(Math.min(...ys)));
  const low = Math.min(height - 2, Math.ceil(Math.max(...ys)));
  let sum = 0;
  let all = 0;
  let count = 0;
  for (let y = top; y <= low; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const i = y * width + x;
      sum += (4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - width] - grey[i + width]) ** 2;
      all += (grey[i + 1] - grey[i - 1]) ** 2 + (grey[i + width] - grey[i - width]) ** 2;
      count += 1;
    }
  }
  return count === 0 || all === 0 ? 0 : sum / all;
}

export function lookAt(picture: Picture): Where | null {
  const { width, height } = picture;
  const grey = greyOf(picture);
  const found = findMat(grey, width, height);
  if (found === null) return null;
  const seen: Seen = { camera: 0, width, height, ...found };
  let lens = startingLens([seen], 0);
  let place = lens === null ? null : placeFrom(found.corners, lens);
  if (lens !== null && place !== null && place.turn[8] < -scanSettings.flat) {
    lens = { ...lens, f: Math.max(width, height) * scanSettings.usual };
    place = placeFrom(found.corners, lens);
  }
  if (lens === null || place === null) return null;
  const eye = eyeOf(place);
  const inside = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([x, y]) => {
    const p = onPicture(lens, place, x * 50, y * 40, 0);
    return p !== null && p.x > 0 && p.y > 0 && p.x < width - 1 && p.y < height - 1;
  });
  const far = Math.hypot(eye[0], eye[1], eye[2]);
  return {
    tags: found.tags,
    round: ((Math.atan2(eye[1], eye[0]) * 180) / Math.PI + 360) % 360,
    up: Math.max(0, Math.min(90, (Math.asin(Math.min(1, eye[2] / far)) * 180) / Math.PI)),
    far,
    sharp: sharpness(grey, width, height, { lens, place }),
    inside,
  };
}

export function placesOf(shots: readonly Shot[], tick: (share: number) => void = () => undefined): { kept: number[]; views: View[] } {
  const seen: Seen[] = [];
  const from: number[] = [];
  shots.forEach(({ camera, picture }, i) => {
    const found = findMat(greyOf(picture), picture.width, picture.height);
    tick((i + 1) / shots.length);
    if (found === null) return;
    seen.push({ camera, width: picture.width, height: picture.height, ...found });
    from.push(i);
  });
  if (seen.length === 0) return { kept: [], views: [] };
  const numbers = [...new Set(seen.map((one) => one.camera))];
  for (const one of seen) one.camera = numbers.indexOf(one.camera);
  const { views } = placeAll(seen);
  const middle = views.map((view) => view?.error ?? Infinity).sort((a, b) => a - b)[views.length >> 1];
  if (middle > scanSettings.loose) return { kept: [], views: [] };
  const kept: number[] = [];
  const good: View[] = [];
  views.forEach((view, k) => {
    if (view === null || view.error > Math.max(scanSettings.off, middle * 3)) return;
    kept.push(from[k]);
    good.push(view);
  });
  return { kept, views: good };
}

export function makeScan(shots: readonly Shot[], line: number, tell: (step: Step, share: number) => void = () => undefined): Made | { why: Why } {
  if (shots.length < scanSettings.least) return { why: "few" };
  tell("places", 0);
  const { kept, views } = placesOf(shots, (share) => tell("places", share));
  if (kept.length < scanSettings.least) return { why: "mat" };
  const pictures = kept.map((i) => shots[i].picture);
  tell("outline", 0);
  const rough = roughHull(pictures, views, (share) => tell("outline", share));
  const box = rough === null ? null : boundsOf(rough);
  if (rough === null || box === null) return { why: "nothing" };
  if (box.high[0] - box.low[0] > mat.width * 0.92 || box.high[1] - box.low[1] > mat.height * 0.92) return { why: "big" };
  if (Math.max(box.high[0] - box.low[0], box.high[1] - box.low[1]) < 4) return { why: "nothing" };
  tell("shape", 0);
  const fine = fineHull(pictures, views, rough, scanSettings.cells, (share) => tell("shape", share));
  if (fine === null || boundsOf(fine.field) === null) return { why: "nothing" };
  tell("tops", 0);
  const heights = heightsOf(fine.field, fine.crops, fine.cuts, frameOf(fine.field), (share) => tell("tops", share));
  const field = heights === null ? fine.field : biggest(lowered(fine.field, heights, threads(fine.field, fine.crops, heights)));
  tell("skin", 0);
  const skin = evened(skinOf(blurred(field)), 2);
  if (skin.indices.length === 0) return { why: "nothing" };
  const { indices, parts } = painted(skin, colourOf(skin, fine.crops, (share) => tell("skin", share)));
  const by = line / paper.line;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < skin.positions.length; i += 1) {
    const v = skin.positions[i];
    low[i % 3] = Math.min(low[i % 3], v);
    high[i % 3] = Math.max(high[i % 3], v);
  }
  if (high[2] - low[2] > scanSettings.tallest) return { why: "tall" };
  const shift = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]];
  const positions = skin.positions.map((v, i) => (v - shift[i % 3]) * by);
  tell("skin", 1);
  const lenses: From["lenses"] = [];
  kept.forEach((i, k) => {
    const { camera, picture } = shots[i];
    if (!lenses.some((one) => one.camera === camera)) lenses.push({ camera, width: picture.width, height: picture.height, lens: views[k].lens });
  });
  return { positions, indices, parts, size: { wide: (high[0] - low[0]) * by, deep: (high[1] - low[1]) * by, high: (high[2] - low[2]) * by }, used: kept.length, of: shots.length, from: { shift, by, lenses } };
}
