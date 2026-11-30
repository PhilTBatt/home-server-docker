import assert from "node:assert/strict";
import { test } from "node:test";
import { alignmentAt, byteCapacity, codewords, dataCodewords, formatBits, interleaved, masked, mostVersion, penalty, qrOf, qrWithMask, rowsOf, rsRemainder, totalCodewords, versionBits, versionFor } from "./qr.js";

const bytes = (text: string) => new TextEncoder().encode(text);

test("Reed-Solomon gives the published error correction for HELLO WORLD at version 1-M", () => {
  assert.deepEqual(rsRemainder([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test("the format bits for level M are the standard's table, mask 0 to 7", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => formatBits(mask).toString(2).padStart(15, "0")),
    ["101010000010010", "101000100100101", "101111001111100", "101101101001011", "100010111111001", "100000011001110", "100111110010111", "100101010100000"],
  );
});

test("the version bits for versions 7 to 10 are the standard's table", () => {
  assert.deepEqual([7, 8, 9, 10].map((version) => versionBits(version).toString(2).padStart(18, "0")), ["000111110010010100", "001000010110111100", "001001101010011001", "001010010011010011"]);
});

test("byte mode at level M holds the standard's counts, and nothing past version 10", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(byteCapacity), [14, 26, 42, 62, 84, 106, 122, 152, 180, 213]);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(dataCodewords), [16, 28, 44, 64, 86, 108, 124, 154, 182, 216]);
  assert.equal(versionFor(14), 1);
  assert.equal(versionFor(15), 2);
  assert.equal(versionFor(213), 10);
  assert.equal(versionFor(214), null);
  assert.equal(qrOf(new Uint8Array(214)), null);
  assert.equal(qrWithMask(bytes("a"), 8), null);
  assert.equal(mostVersion, 10);
});

test("the data codewords are byte mode, the count, the bytes, a terminator and the two pad bytes in turn", () => {
  assert.deepEqual(codewords(bytes("hello"), 1), [64, 86, 134, 86, 198, 198, 240, 236, 17, 236, 17, 236, 17, 236, 17, 236]);
  const long = codewords(new Uint8Array(200).fill(65), 10);
  assert.deepEqual(long.slice(0, 4), [64, 12, 132, 20], "version 10 counts in 16 bits");
  assert.equal(long.length, 216);
});

test("blocks are interleaved, short ones first, to every version's full count of codewords", () => {
  for (let version = 1; version <= 10; version++) assert.equal(interleaved(codewords(new Uint8Array(byteCapacity(version)).fill(7), version), version).length, totalCodewords[version - 1], String(version));
  const data = Array.from({ length: 86 }, (_, index) => index);
  const all = interleaved(data, 5);
  assert.deepEqual(all.slice(0, 4), [0, 43, 1, 44], "version 5-M has two blocks of 43");
});

test("every version has its finders, timing lines, dark module and alignment patterns where they belong", () => {
  for (let version = 1; version <= 10; version++) {
    const text = "x".repeat(byteCapacity(version));
    const qr = qrOf(bytes(text));
    assert.ok(qr !== null);
    assert.equal(qr.version, version);
    assert.equal(qr.size, version * 4 + 17);
    const at = (x: number, y: number) => qr.modules[y][x];
    for (const [cx, cy] of [[3, 3], [qr.size - 4, 3], [3, qr.size - 4]]) {
      assert.equal(at(cx, cy), true);
      assert.equal(at(cx - 2, cy), false);
      assert.equal(at(cx - 3, cy - 3), true);
    }
    for (let index = 8; index < qr.size - 8; index++) {
      assert.equal(at(6, index), index % 2 === 0);
      assert.equal(at(index, 6), index % 2 === 0);
    }
    assert.equal(at(8, qr.size - 8), true);
    const spots = alignmentAt[version - 1];
    if (spots.length > 0) {
      const last = spots[spots.length - 1];
      assert.equal(at(last, last), true);
      assert.equal(at(last - 1, last), false);
      assert.equal(at(last - 2, last), true);
    }
  }
});

test("the mask chosen is the one with the lowest penalty", () => {
  const data = bytes("WIFI:T:WPA;S:Hub;P:guest pass;;");
  const scores = [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => penalty((qrWithMask(data, mask) as NonNullable<ReturnType<typeof qrWithMask>>).modules));
  assert.equal(qrOf(data)?.mask, scores.indexOf(Math.min(...scores)));
  assert.equal(masked(0, 1, 1), true);
  assert.equal(masked(1, 3, 2), true);
  assert.equal(masked(2, 3, 5), true);
});

test("a Wi-Fi code is the same matrix every time, checked with OpenCV's QR decoder when it was written", () => {
  const qr = qrOf(bytes("WIFI:T:WPA;S:Hub;P:guest pass;;"));
  assert.ok(qr !== null);
  assert.deepEqual([qr.version, qr.mask], [3, 2]);
  assert.deepEqual(rowsOf(qr), ["11111110011010011001101111111", "10000010000000000110101000001", "10111010110100101000101011101", "10111010101000001100001011101", "10111010101011110001101011101", "10000010111111111000101000001", "11111110101010101010101111111", "00000000101001010010100000000", "10111110000000110110101111100", "01011000100110011011101010110", "00010110101010000010111101000", "11000101110000101011111010011", "01100010000010001100000111100", "11001000011111110001110110110", "00100011000111111010011100100", "10100101000101010011010001000", "00100011111010110101100101011", "10011101101110011011001011010", "10100111011110000010000110000", "10110100001000101000000010001", "10111011010110000100111111100", "00000000110001110001100010100", "11111110001011111110101010100", "10000010100011000001100011001", "10111010110100101100111111001", "10111010111100000001100011000", "10111010100111011110111111110", "10000010011000100001110011010", "11111110110001001110011011000"]);
});
