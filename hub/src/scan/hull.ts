import { addColours, blurOf, cutOut, lookApart, noColours, type Cut } from "./apart.js";
import { biggest, blockFor, boundsOf, carve, type Field } from "./carve.js";
import { mat } from "./mat.js";
import { onPicture } from "./sums.js";
import type { Picture, View } from "./types.js";

export const hullSettings = { small: 420, tall: 180, rough: 64, crop: 440 };

export function shrunk(picture: Picture, view: View, wide: number, whole = Math.round): { picture: Picture; view: View } {
  const by = Math.max(1, whole(picture.width / wide));
  if (by === 1) return { picture, view };
  const width = Math.floor(picture.width / by);
  const height = Math.floor(picture.height / by);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let c = 0; c < 4; c += 1) {
        let sum = 0;
        for (let b = 0; b < by; b += 1) for (let a = 0; a < by; a += 1) sum += picture.data[((y * by + b) * picture.width + x * by + a) * 4 + c];
        data[(y * width + x) * 4 + c] = sum / (by * by);
      }
    }
  }
  const { lens } = view;
  const shift = (by - 1) / 2;
  return { picture: { width, height, data }, view: { ...view, lens: { ...lens, f: lens.f / by, cx: (lens.cx - shift) / by, cy: (lens.cy - shift) / by } } };
}

function blurs(all: readonly { picture: Picture; view: View }[]): number[] {
  const out: number[] = [];
  for (const camera of new Set(all.map((one) => one.view.camera))) {
    const mine = all.filter((one) => one.view.camera === camera);
    const tried = [0.1, 0.5, 0.9].map((share) => mine[Math.floor((mine.length - 1) * share)]).map((one) => blurOf(one.picture, one.view));
    out[camera] = tried.sort((a, b) => a - b)[1];
  }
  return out;
}

export type Crop = { picture: Picture; view: View };

export function cropped(picture: Picture, view: View, low: readonly number[], high: readonly number[], room: number): Crop | null {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let under = -Infinity;
  for (let c = 0; c < 8; c += 1) {
    const p = onPicture(view.lens, view.place, c & 1 ? high[0] : low[0], c & 2 ? high[1] : low[1], c & 4 ? high[2] : 0);
    if (p === null) return null;
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    under = Math.max(under, p.y);
  }
  const pad = room * (right - left);
  left = Math.max(0, Math.floor(left - pad));
  top = Math.max(0, Math.floor(top - pad));
  right = Math.min(picture.width, Math.ceil(right + pad));
  under = Math.min(picture.height, Math.ceil(under + pad));
  const width = right - left;
  const height = under - top;
  if (width < 24 || height < 24) return null;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) data.set(picture.data.subarray(((top + y) * picture.width + left) * 4, ((top + y) * picture.width + right) * 4), y * width * 4);
  return shrunk({ width, height, data }, { ...view, lens: { ...view.lens, cx: view.lens.cx - left, cy: view.lens.cy - top } }, hullSettings.crop, Math.ceil);
}

export function roughHull(pictures: readonly Picture[], views: readonly View[], tick: (share: number) => void = () => undefined): Field | null {
  const small = pictures.map((picture, i) => shrunk(picture, views[i], hullSettings.small));
  const colours = noColours();
  const blur = blurs(small);
  const looks = small.map((one, i) => {
    const look = lookApart(one.picture, one.view, blur[one.view.camera]);
    addColours(colours, one.picture, look);
    tick((i + 1) / small.length);
    return look;
  });
  const cuts = small.map((one, i) => cutOut(one.picture, looks[i], colours));
  const w = mat.width / 2;
  const h = mat.height / 2;
  const first = biggest(carve(blockFor([-w, -h, 0], [w, h, hullSettings.tall], hullSettings.rough), cuts, small.map((one) => one.view)));
  const box = boundsOf(first);
  if (box === null) return null;
  const pad = first.step * 1.5;
  tick(1);
  return biggest(carve(blockFor(box.low.map((v) => v - pad), box.high.map((v) => v + pad), hullSettings.rough), cuts, small.map((one) => one.view)));
}

export type Fine = { crops: Crop[]; cuts: Cut[]; field: Field };

export function fineHull(pictures: readonly Picture[], views: readonly View[], rough: Field, most: number, tick: (share: number) => void = () => undefined): Fine | null {
  const box = boundsOf(rough);
  if (box === null) return null;
  const pad = rough.step * 1.2 + 1;
  const low = box.low.map((v) => v - pad);
  const high = box.high.map((v) => v + pad);
  const crops = pictures.map((picture, i) => cropped(picture, views[i], low, high, 0.14)).filter((one): one is Crop => one !== null);
  const colours = noColours();
  const blur = blurs(crops);
  const looks = crops.map((one, i) => {
    const look = lookApart(one.picture, one.view, blur[one.view.camera]);
    addColours(colours, one.picture, look);
    tick((i + 1) / crops.length);
    return look;
  });
  const cuts = crops.map((one, i) => cutOut(one.picture, looks[i], colours, hintFrom(rough, one)));
  const field = biggest(carve(blockFor(low, high, most), cuts, crops.map((one) => one.view)));
  return { crops, cuts, field };
}

export function hintFrom(field: Field, crop: Crop): Float32Array {
  const { width, height } = crop.picture;
  const near = new Uint8Array(width * height);
  const { lens, place } = crop.view;
  const { nx, ny, nz, step, value } = field;
  const reach = Math.ceil(((step * lens.f) / Math.max(1, place.move[2])) * 1.6);
  for (let k = 1; k < nz; k += 1) {
    for (let j = 0; j < ny; j += 1) {
      for (let i = 0; i < nx; i += 1) {
        if (value[(k * ny + j) * nx + i] <= -0.6) continue;
        const p = onPicture(lens, place, field.x + i * step, field.y + j * step, field.z + k * step);
        if (p === null) continue;
        const x0 = Math.max(0, Math.round(p.x) - reach);
        const x1 = Math.min(width - 1, Math.round(p.x) + reach);
        for (let y = Math.max(0, Math.round(p.y) - reach); y <= Math.min(height - 1, Math.round(p.y) + reach); y += 1) near.fill(1, y * width + x0, y * width + x1 + 1);
      }
    }
  }
  return Float32Array.from(near, (v) => (v === 1 ? 0.3 : -4));
}
