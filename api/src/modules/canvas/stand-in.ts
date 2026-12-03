import { crc32, deflateSync } from "node:zlib";
import { pngSignature } from "./png.js";

export function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export const madeUpDetails = {
  tEXt: pngChunk("tEXt", Buffer.from("Comment\u0000made-up words about a made-up place", "latin1")),
  iTXt: pngChunk("iTXt", Buffer.from("Author\u0000\u0000\u0000\u0000\u0000made-up author", "latin1")),
  zTXt: pngChunk("zTXt", Buffer.concat([Buffer.from("Software\u0000\u0000", "latin1"), deflateSync(Buffer.from("made-up drawing program", "latin1"))])),
  eXIf: pngChunk("eXIf", Buffer.from("MM\u0000*\u0000\u0000\u0000\u0008GPS 0.0000 0.0000 made-up phone", "latin1")),
  tIME: pngChunk("tIME", Buffer.from([0x07, 0xea, 12, 1, 20, 30, 0])),
  iCCP: pngChunk("iCCP", Buffer.concat([Buffer.from("made-up profile\u0000\u0000", "latin1"), deflateSync(Buffer.alloc(64, 7))])),
  pHYs: pngChunk("pHYs", Buffer.from([0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1])),
  gAMA: pngChunk("gAMA", Buffer.from([0, 0, 0xb1, 0x8f])),
};

export function madePng(options: { width?: number; height?: number; before?: Buffer[]; between?: Buffer[]; after?: Buffer[]; palette?: boolean; split?: boolean } = {}): Buffer {
  const width = options.width ?? 3;
  const height = options.height ?? 2;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = options.palette === true ? 3 : 2;
  const across = options.palette === true ? width : width * 3;
  const rows = Buffer.concat(Array.from({ length: height }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.alloc(across, options.palette === true ? y % 2 : 40 + y * 60)])));
  const packed = deflateSync(rows);
  const half = Math.floor(packed.length / 2);
  const pixels = options.split === true ? [pngChunk("IDAT", packed.subarray(0, half)), ...(options.between ?? []), pngChunk("IDAT", packed.subarray(half))] : [pngChunk("IDAT", packed)];
  const colours = options.palette === true ? [pngChunk("PLTE", Buffer.from([0, 0, 0, 255, 255, 255])), pngChunk("tRNS", Buffer.from([0, 255]))] : [];
  return Buffer.concat([pngSignature, pngChunk("IHDR", header), ...(options.before ?? []), ...colours, ...pixels, pngChunk("IEND", Buffer.alloc(0)), ...(options.after ?? [])]);
}
