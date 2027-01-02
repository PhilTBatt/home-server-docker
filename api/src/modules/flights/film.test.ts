import assert from "node:assert/strict";
import { test } from "node:test";
import { mostFilmBytes, mostFilmSeconds, mostPictures, mostPictureSide, readFilm } from "./film.js";
import { film, jpeg } from "./test-kit.js";

test("a whole film is read for its size and how many pictures it holds, with marks that weren't seen and times before the release", () => {
  const whole = film();
  assert.deepEqual(readFilm(whole), { frames: 2, width: 320, height: 180, bytes: whole.length });
  for (const good of [film({ pictures: Array.from({ length: mostPictures }, () => jpeg(4)) }), film({ width: mostPictureSide, height: 1 }), film({ seconds: -mostFilmSeconds, mark: [0, 1] }), film({ mark: [NaN, NaN] })]) assert.ok(readFilm(good) !== null);
});

test("the most a film may weigh is taken, and a byte more isn't", () => {
  const room = mostFilmBytes - film({ pictures: [jpeg(4)] }).length;
  assert.equal(readFilm(film({ pictures: [jpeg(4 + room)] }))?.bytes, mostFilmBytes);
  assert.equal(readFilm(film({ pictures: [jpeg(5 + room)] })), null);
});

test("anything that isn't a whole film is refused", () => {
  const whole = film();
  const cases: [string, Buffer][] = [
    ["empty", Buffer.alloc(0)],
    ["only part of its head", whole.subarray(0, 11)],
    ["a head that says one and ends there", film({ pictures: [], count: 1 })],
    ["another magic", film({ magic: "HHF2" })],
    ["no width", film({ width: 0 })],
    ["no height", film({ height: 0 })],
    ["too wide", film({ width: mostPictureSide + 1 })],
    ["too tall", film({ height: mostPictureSide + 1 })],
    ["no pictures", film({ pictures: [] })],
    ["too many pictures", film({ pictures: Array.from({ length: mostPictures + 1 }, () => jpeg(4)) })],
    ["a count of more than there are", film({ count: 3 })],
    ["a count past the end", film({ count: 90 })],
    ["a count of fewer than there are", film({ count: 1 })],
    ["something in the empty field", film({ zero: 1 })],
    ["a time that isn't a number", film({ seconds: NaN })],
    ["a time without end", film({ seconds: Infinity })],
    ["a time too far off", film({ seconds: mostFilmSeconds + 1 })],
    ["a mark off the side", film({ mark: [1.01, 0.5] })],
    ["a mark off the top", film({ mark: [0.5, -0.01] })],
    ["cut short", whole.subarray(0, -1)],
    ["more after the end", film({ after: Buffer.from([0]) })],
    ["a length past the end", film({ lengths: [20, 0xffffffff] })],
    ["a length too short to be a picture", film({ pictures: [Buffer.from([0xff, 0xd8, 0xff])] })],
    ["lengths that don't fall on the pictures", film({ lengths: [21, 30] })],
    ["a picture that isn't a JPEG", film({ pictures: [jpeg(), Buffer.from("<html>not a picture</html>")] })],
    ["a picture that only half starts like one", film({ pictures: [Buffer.from([0xff, 0xd8, 0x00, 0xe0])] })],
    ["a picture with another first byte", film({ pictures: [Buffer.from([0xfe, 0xd8, 0xff, 0xe0])] })],
    ["a picture with another second byte", film({ pictures: [Buffer.from([0xff, 0xd9, 0xff, 0xe0])] })],
  ];
  for (const [label, bytes] of cases) assert.equal(readFilm(bytes), null, label);
});
