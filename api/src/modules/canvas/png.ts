import { crc32 } from "node:zlib";
import { limits } from "./format.js";

export type CleanPicture = { bytes: Buffer; width: number; height: number; dropped: number };

export const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const keptChunks = ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"] as const;

const depths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

export function cleanPng(input: Buffer, checked: { width: number; height: number }): CleanPicture | null {
  if (input.length < 57 || input.length > limits.imageBytes || !input.subarray(0, 8).equals(pngSignature)) return null;
  const kept: Buffer[] = [pngSignature];
  let at = 8;
  let width = 0;
  let height = 0;
  let colour = -1;
  let dropped = 0;
  let palette = 0;
  let transparency = false;
  let pixels: "before" | "in" | "after" = "before";
  while (at < input.length) {
    if (at + 12 > input.length) return null;
    const length = input.readUInt32BE(at);
    if (length > 0x7fffffff || at + 12 + length > input.length) return null;
    const type = input.toString("latin1", at + 4, at + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) return null;
    const end = at + 12 + length;
    if (crc32(input.subarray(at + 4, at + 8 + length)) !== input.readUInt32BE(at + 8 + length)) return null;
    const data = input.subarray(at + 8, at + 8 + length);
    if ((kept.length === 1) !== (type === "IHDR")) return null;
    if (type === "IHDR") {
      if (length !== 13) return null;
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colour = data[9] as number;
      if (width < 1 || height < 1 || width > limits.imageSide || height > limits.imageSide || width !== checked.width || height !== checked.height) return null;
      if (!(depths[colour] ?? []).includes(data[8] as number) || data[10] !== 0 || data[11] !== 0 || ((data[12] as number) > 1)) return null;
    } else if (type === "PLTE") {
      if (palette > 0 || pixels !== "before" || colour === 0 || colour === 4 || length === 0 || length % 3 !== 0 || length > 768) return null;
      palette = length / 3;
    } else if (type === "tRNS") {
      if (transparency || pixels !== "before" || colour === 4 || colour === 6) return null;
      if ((colour === 0 && length !== 2) || (colour === 2 && length !== 6) || (colour === 3 && (palette === 0 || length > palette))) return null;
      transparency = true;
    } else if (type === "IDAT") {
      if (pixels === "after" || (colour === 3 && palette === 0)) return null;
      pixels = "in";
    } else if (type === "IEND") {
      if (length !== 0 || pixels === "before" || end !== input.length) return null;
      kept.push(input.subarray(at, end));
      return { bytes: Buffer.concat(kept), width, height, dropped };
    } else {
      if (type.charCodeAt(0) < 0x61) return null;
      dropped++;
      if (pixels === "in") pixels = "after";
      at = end;
      continue;
    }
    if (type !== "IDAT" && pixels === "in") pixels = "after";
    kept.push(input.subarray(at, end));
    at = end;
  }
  return null;
}
