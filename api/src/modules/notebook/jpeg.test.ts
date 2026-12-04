import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanJpeg, keptSegment, mostPhotoBytes, mostPhotoSide } from "./jpeg.js";
import { madeJpeg, segment } from "./stand-in.js";


test("a JPEG keeps its picture and loses its Exif (where GPS and the phone's details live) and comments", () => {
  const input = madeJpeg({ comment: true });
  const clean = cleanJpeg(input);
  assert.ok(clean !== null);
  assert.deepEqual([clean.width, clean.height, clean.dropped], [2, 3, 2]);
  const text = clean.bytes.toString("latin1");
  assert.doesNotMatch(text, /Exif|GPS|made-up phone|comment/);
  assert.match(text, /JFIF/, "the JFIF header stays");
  assert.deepEqual([...clean.bytes.subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual([...clean.bytes.subarray(-2)], [0xff, 0xd9]);
  assert.ok(clean.bytes.subarray(-9).equals(input.subarray(-9)), "the scan data is copied exactly, stuffed bytes and restart markers included");
});

test("a JPEG with nothing to drop comes back byte for byte", () => {
  const input = madeJpeg({ exif: false });
  const clean = cleanJpeg(input);
  assert.ok(clean !== null && clean.bytes.equals(input) && clean.dropped === 0);
});

const plainJfif = Buffer.from("\u0000\u0010JFIF\u0000\u0001\u0001\u0000\u0000\u0001\u0000\u0001\u0000\u0000", "latin1");

test("only what a picture needs is kept: the frame, its tables and a plain JFIF header; every other segment is dropped", () => {
  for (const marker of [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf, 0xc4, 0xcc, 0xdb, 0xdd]) assert.equal(keptSegment(marker, Buffer.alloc(8)), true, marker.toString(16));
  assert.equal(keptSegment(0xe0, plainJfif), true, "a plain JFIF header");
  const dropped = [0x02, 0x40, 0xbf, 0xc8, 0xdc, 0xde, 0xdf, 0xf0, 0xf7, 0xfd, 0xfe];
  for (let marker = 0xe1; marker <= 0xef; marker++) dropped.push(marker);
  for (const marker of dropped) assert.equal(keptSegment(marker, Buffer.alloc(8)), false, marker.toString(16));
});

test("APP0 is kept only as the 16-byte JFIF header with no thumbnail", () => {
  const withThumbnail = Buffer.from(plainJfif);
  withThumbnail[14] = 1;
  withThumbnail[15] = 1;
  const longer = Buffer.concat([plainJfif, Buffer.from("GPS 53.0000 -2.0000", "latin1")]);
  longer.writeUInt16BE(longer.length, 0);
  const jfxx = Buffer.from(plainJfif);
  jfxx.write("JFXX\u0000", 2, "latin1");
  for (const [label, body] of [["a thumbnail", withThumbnail], ["more after the header", longer], ["a JFXX extension", jfxx]] as const) assert.equal(keptSegment(0xe0, body), false, label);
});

test("anything that isn't a whole JPEG is refused", () => {
  const good = madeJpeg();
  const cases: [string, Buffer][] = [
    ["empty", Buffer.alloc(0)],
    ["a PNG", Buffer.from("\u0089PNG\r\n\u001a\n0000", "latin1")],
    ["no end", good.subarray(0, -2)],
    ["cut short in a segment", Buffer.concat([good.subarray(0, 30), Buffer.from([0xff, 0xd9])])],
    ["no frame before the scan", Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0xff, 0xd9])])],
    ["a length past the end", Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x7f, 0xff, 0xff, 0xd9])],
    ["a length under 2", Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x01, 0xff, 0xd9])],
    ["junk between segments", Buffer.concat([good.subarray(0, 2), Buffer.from([0x00]), good.subarray(2)])],
    ["a second start", Buffer.concat([good.subarray(0, 2), Buffer.from([0xff, 0xd8]), good.subarray(2)])],
    ["too wide", madeJpeg({ width: mostPhotoSide + 1 })],
    ["too tall", madeJpeg({ height: mostPhotoSide + 1 })],
    ["zero wide", madeJpeg({ width: 0 })],
    ["over 2 MB", Buffer.concat([madeJpeg().subarray(0, -2), Buffer.alloc(mostPhotoBytes), Buffer.from([0xff, 0xd9])])],
  ];
  for (const [label, bytes] of cases) assert.equal(cleanJpeg(bytes), null, label);
  assert.ok(cleanJpeg(madeJpeg({ width: mostPhotoSide, height: mostPhotoSide })) !== null, "4096 a side is allowed");
});

test("the picture ends at its first end-of-image: an Exif block, a second picture or any bytes after it are refused, not kept", () => {
  const good = madeJpeg({ exif: false });
  const exifAfter = Buffer.concat([good, segment(0xe1, Buffer.from("Exif\u0000\u0000GPS 53.0000 -2.0000 made-up phone", "latin1")), Buffer.from([0xff, 0xd9])]);
  const cases: [string, Buffer][] = [
    ["an Exif block after the end", exifAfter],
    ["a second picture after the end", Buffer.concat([good, madeJpeg()])],
    ["junk then an end after the end", Buffer.concat([good, Buffer.from("made-up phone", "latin1"), Buffer.from([0xff, 0xd9])])],
    ["a second end", Buffer.concat([good, Buffer.from([0xff, 0xd9])])],
  ];
  for (const [label, bytes] of cases) assert.equal(cleanJpeg(bytes), null, label);
  const clean = cleanJpeg(good);
  assert.ok(clean !== null && clean.bytes.equals(good), "one whole picture still comes back byte for byte");
});

test("metadata hidden in APP0, an odd segment or a TEM marker is dropped, and the picture still comes back whole", () => {
  const good = madeJpeg({ exif: false });
  const at = 2 + 18;
  const thumbnail = Buffer.concat([Buffer.from("JFXX\u0000\u0013", "latin1"), Buffer.from("Exif GPS 53.0000 -2.0000 made-up phone", "latin1")]);
  const input = Buffer.concat([good.subarray(0, at), segment(0xe0, thumbnail), segment(0x02, Buffer.from("GPS made-up phone", "latin1")), segment(0xfd, Buffer.from("made-up phone", "latin1")), Buffer.from([0xff, 0x01]), good.subarray(at)]);
  const clean = cleanJpeg(input);
  assert.ok(clean !== null);
  assert.equal(clean.dropped, 4);
  assert.doesNotMatch(clean.bytes.toString("latin1"), /Exif|GPS|made-up phone|JFXX/);
  assert.ok(clean.bytes.equals(good), "what's left is the plain picture, byte for byte");
});

test("between the scans of a progressive picture the tables are kept and any Exif or comment is dropped", () => {
  const frame = madeJpeg({ exif: false });
  const at = frame.length - 2;
  const input = Buffer.concat([frame.subarray(0, at), segment(0xe1, Buffer.from("Exif\u0000\u0000GPS made-up phone", "latin1")), segment(0xc4, Buffer.alloc(20, 2)), segment(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x78, 0xff, 0x00, 0x9a]), Buffer.from([0xff, 0xd9])]);
  const clean = cleanJpeg(input);
  assert.ok(clean !== null);
  assert.equal(clean.dropped, 1);
  assert.doesNotMatch(clean.bytes.toString("latin1"), /Exif|GPS|made-up phone/);
  assert.ok(clean.bytes.subarray(-6).equals(Buffer.from([0x78, 0xff, 0x00, 0x9a, 0xff, 0xd9])));
});
