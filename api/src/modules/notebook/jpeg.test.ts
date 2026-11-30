import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanJpeg, droppedMarker, mostPhotoBytes, mostPhotoSide } from "./jpeg.js";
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

test("every APP1 to APP15 segment and COM is dropped, and APP0 and the tables are kept", () => {
  assert.equal(droppedMarker(0xe0), false);
  for (let marker = 0xe1; marker <= 0xef; marker++) assert.equal(droppedMarker(marker), true, marker.toString(16));
  assert.equal(droppedMarker(0xfe), true);
  for (const marker of [0xdb, 0xc4, 0xc0, 0xc2, 0xdd, 0xda]) assert.equal(droppedMarker(marker), false, marker.toString(16));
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
