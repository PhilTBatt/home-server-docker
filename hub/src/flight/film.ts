import { through, times } from "../scan/sums.js";
import type { Spot } from "./measure.js";
import { undone } from "./watch.js";

export type Shown = { seconds: number; x: number; y: number; jpeg: Uint8Array };
export type Film = { width: number; height: number; frames: Shown[] };
export type Flat = { a: number; b: number; c: number; d: number; e: number; f: number };

export const mostFrames = 90;
export const mostFilm = 6 * 1024 * 1024;
const magic = [72, 72, 70, 49];

export function packed(film: Film): Uint8Array {
  const { frames } = film;
  const head = 12 + frames.length * 16;
  const out = new Uint8Array(head + frames.reduce((sum, frame) => sum + frame.jpeg.length, 0));
  const view = new DataView(out.buffer);
  out.set(magic);
  view.setUint16(4, film.width, true);
  view.setUint16(6, film.height, true);
  view.setUint16(8, frames.length, true);
  let at = head;
  frames.forEach((frame, n) => {
    const row = 12 + n * 16;
    view.setFloat32(row, frame.seconds, true);
    view.setFloat32(row + 4, frame.x, true);
    view.setFloat32(row + 8, frame.y, true);
    view.setUint32(row + 12, frame.jpeg.length, true);
    out.set(frame.jpeg, at);
    at += frame.jpeg.length;
  });
  return out;
}

export function unpacked(bytes: Uint8Array): Film | null {
  if (bytes.length < 12 || magic.some((one, n) => bytes[n] !== one)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(8, true);
  let at = 12 + count * 16;
  if (count === 0 || count > mostFrames || at > bytes.length) return null;
  const frames: Shown[] = [];
  for (let n = 0; n < count; n += 1) {
    const row = 12 + n * 16;
    const size = view.getUint32(row + 12, true);
    if (at + size > bytes.length) return null;
    frames.push({ seconds: view.getFloat32(row, true), x: view.getFloat32(row + 4, true), y: view.getFloat32(row + 8, true), jpeg: bytes.subarray(at, at + size) });
    at += size;
  }
  return at === bytes.length ? { width: view.getUint16(4, true), height: view.getUint16(6, true), frames } : null;
}

export function flatOf(h: readonly number[], x: number, y: number): Flat {
  const at = through(h, x, y);
  const w = h[6] * x + h[7] * y + h[8];
  const a = (h[0] - h[6] * at.x) / w;
  const b = (h[3] - h[6] * at.y) / w;
  const c = (h[1] - h[7] * at.x) / w;
  const d = (h[4] - h[7] * at.y) / w;
  return { a, b, c, d, e: at.x - a * x - c * y, f: at.y - b * x - d * y };
}

const by = (m: Flat, x: number, y: number): Spot => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });

export type Steadied = { width: number; height: number; frames: { frame: number; move: Flat; mark: Spot | null }[] };

export function steadied(size: { width: number; height: number }, sheets: readonly (readonly number[])[], frames: readonly number[], marks: ReadonlyMap<number, Spot>, longest: number): Steadied {
  const still = frames[frames.length >> 1];
  const moves = frames.map((frame) => {
    const centre = marks.get(frame) ?? { x: size.width / 2, y: size.height / 2 };
    return { frame, move: flatOf(times(sheets[still], undone(sheets[frame])), centre.x, centre.y) };
  });
  let left = 0;
  let top = 0;
  let right = size.width;
  let bottom = size.height;
  const edge = Math.max(size.width, size.height) * 0.08;
  for (const { frame, move } of moves) {
    const mark = marks.get(frame);
    if (mark === undefined) continue;
    const at = by(move, mark.x, mark.y);
    left = Math.min(left, at.x - edge);
    top = Math.min(top, at.y - edge);
    right = Math.max(right, at.x + edge);
    bottom = Math.max(bottom, at.y + edge);
  }
  const scale = longest / Math.max(right - left, bottom - top);
  const width = Math.round(((right - left) * scale) / 2) * 2;
  const height = Math.round(((bottom - top) * scale) / 2) * 2;
  return {
    width,
    height,
    frames: moves.map(({ frame, move }) => {
      const mark = marks.get(frame);
      const at = mark === undefined ? null : by(move, mark.x, mark.y);
      return {
        frame,
        move: { a: move.a * scale, b: move.b * scale, c: move.c * scale, d: move.d * scale, e: (move.e - left) * scale, f: (move.f - top) * scale },
        mark: at === null ? null : { x: ((at.x - left) * scale) / width, y: ((at.y - top) * scale) / height },
      };
    }),
  };
}
