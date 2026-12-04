export const mostPhotoBytes = 2 * 1024 * 1024;
export const mostPhotoSide = 4096;

export type CleanPhoto = { bytes: Buffer; width: number; height: number; dropped: number };

const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

const tables = new Set([0xc4, 0xcc, 0xdb, 0xdd]);
const jfif = Buffer.from("JFIF\u0000", "latin1");

export function keptSegment(marker: number, body: Buffer): boolean {
  if (startOfFrame.has(marker) || tables.has(marker)) return true;
  return marker === 0xe0 && body.length === 16 && body.subarray(2, 7).equals(jfif) && body[14] === 0 && body[15] === 0;
}

function scanEnd(input: Buffer, from: number): number {
  let at = from;
  while (at + 1 < input.length) {
    const next = input[at + 1] as number;
    if (input[at] === 0xff && next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) return at;
    at++;
  }
  return input.length;
}

export function cleanJpeg(input: Buffer): CleanPhoto | null {
  if (input.length < 4 || input.length > mostPhotoBytes || input[0] !== 0xff || input[1] !== 0xd8) return null;
  if (input[input.length - 2] !== 0xff || input[input.length - 1] !== 0xd9) return null;
  const kept: Buffer[] = [input.subarray(0, 2)];
  let at = 2;
  let width = 0;
  let height = 0;
  let dropped = 0;
  let scanned = false;
  while (at < input.length) {
    if (input[at] !== 0xff) return null;
    let next = at;
    while (next < input.length && input[next] === 0xff) next++;
    if (next >= input.length) return null;
    const marker = input[next] as number;
    if (marker === 0xd9) {
      if (!scanned || next + 1 !== input.length) return null;
      kept.push(Buffer.from([0xff, 0xd9]));
      return { bytes: Buffer.concat(kept), width, height, dropped };
    }
    if (marker === 0x00 || marker === 0xd8) return null;
    if (marker === 0x01) {
      dropped++;
      at = next + 1;
      continue;
    }
    if (marker >= 0xd0 && marker <= 0xd7) {
      kept.push(Buffer.from([0xff, marker]));
      at = next + 1;
      continue;
    }
    if (next + 3 > input.length) return null;
    const length = input.readUInt16BE(next + 1);
    if (length < 2 || next + 1 + length > input.length) return null;
    const end = next + 1 + length;
    if (startOfFrame.has(marker)) {
      if (length < 7) return null;
      height = input.readUInt16BE(next + 4);
      width = input.readUInt16BE(next + 6);
    }
    if (marker === 0xda) {
      if (width === 0 || height === 0) return null;
      if (width > mostPhotoSide || height > mostPhotoSide) return null;
      const close = scanEnd(input, end);
      if (close >= input.length) return null;
      kept.push(Buffer.from([0xff, marker]), input.subarray(next + 1, close));
      scanned = true;
      at = close;
      continue;
    }
    if (keptSegment(marker, input.subarray(next + 1, end))) kept.push(Buffer.from([0xff, marker]), input.subarray(next + 1, end));
    else dropped++;
    at = end;
  }
  return null;
}
