export const filmMagic = "HHF1";
export const mostFilmBytes = 6 * 1024 * 1024;
export const mostPictures = 90;
export const mostPictureSide = 4096;
export const mostFilmSeconds = 600;
export const filmHeadBytes = 12;
export const filmEntryBytes = 16;
export const leastPictureBytes = 4;

export type Film = { frames: number; width: number; height: number; bytes: number };

const isMark = (share: number): boolean => Number.isNaN(share) || (share >= 0 && share <= 1);

export function readFilm(bytes: Buffer): Film | null {
  if (bytes.length < filmHeadBytes || bytes.length > mostFilmBytes || bytes.toString("latin1", 0, 4) !== filmMagic) return null;
  const width = bytes.readUInt16LE(4);
  const height = bytes.readUInt16LE(6);
  const frames = bytes.readUInt16LE(8);
  if (width < 1 || width > mostPictureSide || height < 1 || height > mostPictureSide || frames < 1 || frames > mostPictures || bytes.readUInt16LE(10) !== 0) return null;
  let at = filmHeadBytes + frames * filmEntryBytes;
  if (at > bytes.length) return null;
  for (let n = 0; n < frames; n += 1) {
    const entry = filmHeadBytes + n * filmEntryBytes;
    const seconds = bytes.readFloatLE(entry);
    const length = bytes.readUInt32LE(entry + 12);
    if (!Number.isFinite(seconds) || Math.abs(seconds) > mostFilmSeconds || !isMark(bytes.readFloatLE(entry + 4)) || !isMark(bytes.readFloatLE(entry + 8))) return null;
    if (length < leastPictureBytes) return null;
    if (bytes[at] !== 0xff || bytes[at + 1] !== 0xd8 || bytes[at + 2] !== 0xff) return null;
    at += length;
  }
  return at === bytes.length ? { frames, width, height, bytes: bytes.length } : null;
}
