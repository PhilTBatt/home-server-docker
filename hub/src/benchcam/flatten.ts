import type { Found, Grey } from "./board-find.js";
import { eyeOf, type Eye } from "./eye.js";
import { flatMargin, flatSize, type FlatBoard, type Rails } from "./flat.js";

export type Flat = {
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
  board: FlatBoard;
  scale: number;
  rails: Rails;
  missing: string[];
  eye: Eye;
  pitch: number;
  light: boolean;
  sure: boolean;
};

const run = 16;
const pair = 0xff00ff;

export function flatten(rgba: Grey, width: number, height: number, found: Found, board: FlatBoard, scale: number, into?: Uint8ClampedArray<ArrayBuffer>): Flat {
  const size = flatSize(board, scale);
  const length = size.width * size.height * 4;
  const data = into !== undefined && into.length === length && into.byteOffset % 4 === 0 ? into : new Uint8ClampedArray(length);
  const plain = rgba.byteOffset % 4 === 0 ? rgba : rgba.slice();
  const from = new Uint32Array(plain.buffer, plain.byteOffset, width * height);
  const to = new Uint32Array(data.buffer, data.byteOffset, size.width * size.height);
  const { h, k, x: cx, y: cy } = found.lens;
  const bend = k / (cx * cx + cy * cy);
  const mostX = (width - 1.01) * 256;
  const mostY = (height - 1.01) * 256;
  const place = (column: number, row: number): number => {
    const ux = column / scale - flatMargin;
    const uy = row / scale - flatMargin;
    const by = 1 / (h[6] * ux + h[7] * uy + h[8]);
    const dx = (h[0] * ux + h[1] * uy + h[2]) * by - cx;
    const dy = (h[3] * ux + h[4] * uy + h[5]) * by - cy;
    const out = 1 + bend * (dx * dx + dy * dy);
    placedX = cx + dx * out;
    placedY = cy + dy * out;
    return by;
  };
  let placedX = 0;
  let placedY = 0;
  let at = 0;
  for (let row = 0; row < size.height; row += 1) {
    const back = place(0, row) > 0;
    let x = placedX * 256;
    let y = placedY * 256;
    for (let column = 0; column < size.width; column += run) {
      place(column + run, row);
      const stepX = (placedX * 256 - x) / run;
      const stepY = (placedY * 256 - y) / run;
      const end = Math.min(run, size.width - column);
      for (let index = 0; index < end; index += 1) {
        const px = x + stepX * index;
        const py = y + stepY * index;
        if (!(back && px >= 0 && py >= 0 && px < mostX && py < mostY)) {
          to[at] = 0xff000000;
          at += 1;
          continue;
        }
        const ix = px | 0;
        const iy = py | 0;
        const fx = ix & 255;
        const fy = iy & 255;
        const spot = (iy >> 8) * width + (ix >> 8);
        const a = from[spot];
        const b = from[spot + 1];
        const c = from[spot + width];
        const d = from[spot + width + 1];
        const top = (((a & pair) * (256 - fx) + (b & pair) * fx) >>> 8) & pair;
        const low = (((c & pair) * (256 - fx) + (d & pair) * fx) >>> 8) & pair;
        const topG = ((((a >>> 8) & 255) * (256 - fx) + ((b >>> 8) & 255) * fx) >>> 8);
        const lowG = ((((c >>> 8) & 255) * (256 - fx) + ((d >>> 8) & 255) * fx) >>> 8);
        to[at] = 0xff000000 | (((top * (256 - fy) + low * fy) >>> 8) & pair) | (((topG * (256 - fy) + lowG * fy) >>> 8) << 8);
        at += 1;
      }
      x = placedX * 256;
      y = placedY * 256;
    }
  }
  return { data, width: size.width, height: size.height, board, scale, rails: found.rails, missing: found.missing, eye: eyeOf(found.lens), pitch: found.pitch, light: found.light, sure: found.sure };
}
