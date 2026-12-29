import assert from "node:assert/strict";
import { test } from "node:test";
import { checkStl, flatSays, littleSays, noSupportsSays, overhangSays } from "./stl-check.js";

type Point = [number, number, number];

function stlOf(faces: readonly (readonly Point[])[]): Buffer {
  const triangles = faces.flatMap((face) => face.slice(2).map((point, at) => [face[0], face[at + 1], point]));
  const out = Buffer.alloc(84 + triangles.length * 50);
  out.writeUInt32LE(triangles.length, 80);
  triangles.forEach((triangle, index) => triangle.flat().forEach((value, each) => out.writeFloatLE(value, 96 + index * 50 + each * 4)));
  return out;
}

function solid(bottom: readonly [number, number, number, number], top: readonly [number, number, number, number], low: number, high: number): Point[][] {
  const ring = ([x0, y0, x1, y1]: readonly [number, number, number, number], z: number): Point[] => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
  const [under, over] = [ring(bottom, low), ring(top, high)];
  return [[...under].reverse(), over, ...[0, 1, 2, 3].map((at) => [under[at], under[(at + 1) % 4], over[(at + 1) % 4], over[at]])];
}

const box = (x: number, y: number, z: number, at: Point = [0, 0, 0]) => solid([at[0], at[1], at[0] + x, at[1] + y], [at[0], at[1], at[0] + x, at[1] + y], at[2], at[2] + z);

test("a plain block's size is measured, it sits flat and needs no supports", () => {
  const check = checkStl(stlOf(box(40, 20, 8, [5, -3, 2])));
  assert.deepEqual(check?.lines, ["40 by 20 by 8 mm", flatSays, noSupportsSays]);
  assert.deepEqual([check?.fit, check?.touching, check?.overhang], ["fits", 800, 0]);
});

test("a shelf in the air is an overhang, a slope of 45 degrees isn't, and a flatter one is", () => {
  assert.deepEqual(checkStl(stlOf([...box(10, 10, 20), ...box(30, 10, 4, [10, 0, 16])]))?.lines, ["40 by 10 by 20 mm", flatSays, overhangSays]);
  const flared = (out: number) => checkStl(stlOf(solid([0, 0, 40, 40], [-out, -out, 40 + out, 40 + out], 0, 10)))?.lines.at(-1);
  assert.deepEqual([flared(8), flared(10), flared(14)], [noSupportsSays, noSupportsSays, overhangSays]);
});

test("a part that hardly touches the bed is said, and so is one the printer can't take", () => {
  assert.deepEqual(checkStl(stlOf(solid([19, 19, 21, 21], [0, 0, 40, 40], 0, 60)))?.lines.slice(1), [littleSays, noSupportsSays]);
  assert.deepEqual(checkStl(stlOf(box(300, 300, 10)))?.lines.slice(0, 2), ["300 by 300 by 10 mm", "Won’t fit the printer"]);
  assert.equal(checkStl(stlOf(box(300, 20, 10)))?.lines[1], "Fits corner to corner only");
  assert.equal(checkStl(stlOf(box(300, 300, 10)))?.fit, "no");
  assert.deepEqual(checkStl(stlOf(box(40, 20, 300)))?.lines, ["40 by 20 by 300 mm", "Won’t fit unless on its side"], "nothing is claimed about a side it can't be printed on");
});

test("what isn't a whole binary model gets no claims at all", () => {
  const bad = stlOf(box(4, 4, 4));
  bad.writeFloatLE(Number.NaN, 96);
  for (const bytes of [Buffer.alloc(10), Buffer.alloc(84), Buffer.from("solid lab\nendsolid lab\n".padEnd(200)), stlOf(box(4, 4, 4)).subarray(0, 200), bad]) assert.equal(checkStl(bytes), null);
});

test("two hundred thousand triangles are measured quickly", () => {
  const many = stlOf(Array.from({ length: 16_700 }, (_, at) => box(1, 1, 1, [at % 200, Math.floor(at / 200), 0])).flat());
  assert.ok(many.readUInt32LE(80) > 200_000);
  checkStl(many);
  const from = performance.now();
  assert.deepEqual(checkStl(many)?.lines[0], "200 by 84 by 1 mm");
  const took = performance.now() - from;
  assert.ok(took < 1000, `${took} ms`);
});
