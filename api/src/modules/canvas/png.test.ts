import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { limits } from "./format.js";
import { cleanPng, keptChunks, pngSignature } from "./png.js";
import { madePng, madeUpDetails, pngChunk } from "./stand-in.js";

function chunksOf(png: Buffer): { type: string; data: Buffer }[] {
  const out: { type: string; data: Buffer }[] = [];
  let at = 8;
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    out.push({ type: png.toString("latin1", at + 4, at + 8), data: png.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return out;
}

function pixelsOf(png: Buffer): Buffer {
  return inflateSync(Buffer.concat(chunksOf(png).filter((one) => one.type === "IDAT").map((one) => one.data)));
}

const size = { width: 3, height: 2 };

test("a PNG keeps only IHDR, PLTE, tRNS, IDAT and IEND, byte for byte, and drops every other chunk, each metadata kind included", () => {
  assert.deepEqual(keptChunks, ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
  const details = Object.values(madeUpDetails);
  const input = madePng({ before: details, palette: true });
  const clean = cleanPng(input, size);
  assert.ok(clean !== null);
  assert.deepEqual([clean.width, clean.height, clean.dropped], [3, 2, details.length]);
  assert.deepEqual(chunksOf(clean.bytes).map((one) => one.type), ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
  assert.ok(clean.bytes.subarray(0, 8).equals(pngSignature));
  assert.ok(pixelsOf(clean.bytes).equals(pixelsOf(input)), "the picture itself is untouched");
  assert.doesNotMatch(clean.bytes.toString("latin1"), /made-up|GPS|Comment|Author|Software|profile/);
  for (const [name, chunk] of Object.entries(madeUpDetails)) {
    const one = cleanPng(madePng({ before: [chunk] }), size);
    assert.ok(one !== null && one.dropped === 1 && !chunksOf(one.bytes).some((kept) => kept.type === name), name);
    assert.ok(one.bytes.equals(madePng()), `${name}: what's left is the plain picture`);
  }
  const late = cleanPng(Buffer.concat([madePng().subarray(0, -12), madeUpDetails.tEXt, pngChunk("IEND", Buffer.alloc(0))]), size);
  assert.ok(late !== null && late.dropped === 1 && late.bytes.equals(madePng()), "a text chunk after the pixels goes too");
});

test("a PNG with nothing to drop comes back byte for byte, its IDAT chunks split or not", () => {
  for (const input of [madePng(), madePng({ split: true }), madePng({ palette: true })]) {
    const clean = cleanPng(input, size);
    assert.ok(clean !== null && clean.bytes.equals(input) && clean.dropped === 0);
  }
});

test("a broken CRC anywhere is refused, in a kept chunk or one that would be dropped", () => {
  const good = madePng({ before: [madeUpDetails.tEXt] });
  const chunks = chunksOf(good);
  let at = 8;
  for (const chunk of chunks) {
    const broken = Buffer.from(good);
    const crcAt = at + 8 + chunk.data.length;
    broken[crcAt] = (broken[crcAt] as number) ^ 0x01;
    assert.equal(cleanPng(broken, size), null, chunk.type);
    if (chunk.data.length > 0) {
      const changed = Buffer.from(good);
      changed[at + 8] = (changed[at + 8] as number) ^ 0x80;
      assert.equal(cleanPng(changed, size), null, `${chunk.type}'s data changed under its CRC`);
    }
    at += 12 + chunk.data.length;
  }
});

test("anything after IEND is refused, even a whole chunk, and so is a picture whose size isn't the one checked", () => {
  assert.equal(cleanPng(madePng({ after: [Buffer.from([0])] }), size), null, "one byte after the end");
  assert.equal(cleanPng(madePng({ after: [madeUpDetails.tEXt] }), size), null, "a whole chunk after the end");
  assert.equal(cleanPng(madePng({ after: [pngChunk("IEND", Buffer.alloc(0))] }), size), null, "a second end");
  assert.equal(cleanPng(madePng(), { width: 3, height: 3 }), null);
  assert.equal(cleanPng(madePng(), { width: 2, height: 2 }), null);
  assert.ok(cleanPng(madePng({ width: limits.imageSide, height: 1 }), { width: limits.imageSide, height: 1 }) !== null);
  assert.equal(cleanPng(madePng({ width: limits.imageSide + 1, height: 1 }), { width: limits.imageSide + 1, height: 1 }), null, "over the side limit even if that's what was checked");
});

test("anything that isn't a whole, plain PNG is refused", () => {
  const good = madePng();
  const header = chunksOf(good)[0]?.data ?? Buffer.alloc(13);
  const withHeader = (change: (copy: Buffer) => void) => {
    const copy = Buffer.from(header);
    change(copy);
    return Buffer.concat([pngSignature, pngChunk("IHDR", copy), good.subarray(33)]);
  };
  const idat = good.subarray(33, -12);
  const end = pngChunk("IEND", Buffer.alloc(0));
  const cases: [string, Buffer][] = [
    ["empty", Buffer.alloc(0)],
    ["the signature only", pngSignature],
    ["a wrong signature", Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x00]), good.subarray(8)])],
    ["cut short", good.subarray(0, -1)],
    ["cut short in a chunk", good.subarray(0, 40)],
    ["no IEND", good.subarray(0, -12)],
    ["no IDAT", Buffer.concat([good.subarray(0, 33), end])],
    ["a length past the end", Buffer.concat([good.subarray(0, 33), Buffer.from([0x7f, 0xff, 0xff, 0xff]), good.subarray(37)])],
    ["IHDR not first", Buffer.concat([pngSignature, madeUpDetails.tEXt, good.subarray(8)])],
    ["two IHDRs", Buffer.concat([good.subarray(0, 33), good.subarray(8, 33), good.subarray(33)])],
    ["an IHDR of the wrong length", Buffer.concat([pngSignature, pngChunk("IHDR", Buffer.concat([header, Buffer.from([0])])), good.subarray(33)])],
    ["a bit depth the colour type can't have", withHeader((copy) => void (copy[8] = 4))],
    ["an unknown colour type", withHeader((copy) => void (copy[9] = 5))],
    ["an unknown compression", withHeader((copy) => void (copy[10] = 1))],
    ["an unknown filter", withHeader((copy) => void (copy[11] = 1))],
    ["an unknown interlace", withHeader((copy) => void (copy[12] = 2))],
    ["a zero width", withHeader((copy) => copy.writeUInt32BE(0, 0))],
    ["an unknown critical chunk", Buffer.concat([good.subarray(0, 33), pngChunk("ABCD", Buffer.from([1])), good.subarray(33)])],
    ["a chunk name that isn't letters", Buffer.concat([good.subarray(0, 33), pngChunk("ab1d", Buffer.from([1])), good.subarray(33)])],
    ["IDAT split by another chunk", madePng({ split: true, between: [madeUpDetails.tEXt] })],
    ["a palette after the pixels", Buffer.concat([good.subarray(0, -12), pngChunk("PLTE", Buffer.from([0, 0, 0])), end])],
    ["a palette picture without its palette", withHeader((copy) => void (copy[9] = 3))],
    ["a palette in a grey picture", Buffer.concat([withHeader((copy) => void (copy[9] = 0)).subarray(0, 33), pngChunk("PLTE", Buffer.from([0, 0, 0])), idat, end])],
    ["two palettes", Buffer.concat([withHeader((copy) => void (copy[9] = 3)).subarray(0, 33), pngChunk("PLTE", Buffer.from([0, 0, 0])), pngChunk("PLTE", Buffer.from([0, 0, 0])), idat, end])],
    ["transparency with the wrong length", Buffer.concat([good.subarray(0, 33), pngChunk("tRNS", Buffer.from([0, 0])), idat, end])],
    ["transparency after the pixels", Buffer.concat([good.subarray(0, -12), pngChunk("tRNS", Buffer.from([0, 0, 0, 0, 0, 0])), end])],
    ["an IEND with data", Buffer.concat([good.subarray(0, -12), pngChunk("IEND", Buffer.from([0]))])],
    ["over 1,500,000 bytes", Buffer.concat([good.subarray(0, 33), pngChunk("tEXt", Buffer.alloc(limits.imageBytes)), good.subarray(33)])],
  ];
  for (const [name, input] of cases) assert.equal(cleanPng(input, size), null, name);
});
