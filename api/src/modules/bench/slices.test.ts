import assert from "node:assert/strict";
import { test } from "node:test";
import { areaOf, lumps, pointsMost, readStl, slices, type Mesh } from "./slices.js";
import { boxMesh, stlOf, type Corner } from "./test-shapes.js";

function soup(...boxes: number[][]): Mesh {
  const positions = Float32Array.from(boxes.flat());
  return { positions, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) };
}

test("a box is cut into layers, each its own true outline the right way round, lowest first", () => {
  const mesh = soup(boxMesh([10, 20, 0], [40, 30, 8]));
  const layers = slices(mesh, 0, mesh.indices.length, 4, 40);
  assert.deepEqual(layers.map((layer) => layer.z), [2, 4, 6, 8]);
  for (const layer of layers) {
    assert.equal(layer.loops.length, 1);
    assert.equal(areaOf(layer.loops[0] as number[]), 1200, "an outside runs one way round");
    assert.equal((layer.loops[0] as number[]).length, 8, "four corners, no more");
  }
});

test("a hole runs the other way round, so it can be told from an outside, and a curve is thinned but keeps its shape", () => {
  const walls: number[] = [];
  const sides = 720;
  const ring = (radius: number, flip: boolean) => {
    for (let i = 0; i < sides; i += 1) {
      const [a, b] = [i, i + 1].map((one) => (one / sides) * 2 * Math.PI) as [number, number];
      const p: Corner = [radius * Math.cos(a), radius * Math.sin(a), 0];
      const q: Corner = [radius * Math.cos(b), radius * Math.sin(b), 0];
      const up = (one: Corner): Corner => [one[0], one[1], 5];
      const [m, n] = flip ? [q, p] : [p, q];
      walls.push(...m, ...n, ...up(n), ...m, ...up(n), ...up(m));
    }
  };
  ring(20, false);
  ring(10, true);
  const mesh = soup(walls);
  const [layer] = slices(mesh, 0, mesh.indices.length, 1, 40);
  const [outside, hole] = (layer?.loops ?? []) as [number[], number[]];
  assert.ok(areaOf(outside) > 0 && areaOf(hole) < 0);
  assert.ok(Math.abs(areaOf(outside) - Math.PI * 400) < 12, String(areaOf(outside)));
  assert.ok(outside.length / 2 <= pointsMost && outside.length / 2 >= 16);
});

test("two lumps that don't touch are two pieces, the bigger first, and one that shares a corner is one", () => {
  const apart = lumps(soup(boxMesh([0, 0, 0], [10, 10, 10]), boxMesh([20, 0, 0], [5, 5, 5])), 0.001);
  assert.deepEqual([apart.first, apart.count], [[0, 36], [36, 36]]);
  assert.equal(lumps(soup(boxMesh([0, 0, 0], [10, 10, 10]), boxMesh([10, 10, 10], [5, 5, 5])), 0.001).first.length, 1);
});

test("an STL is read in either of its two forms, and anything else, a broken number or too many triangles isn't guessed at", () => {
  const points = boxMesh([0, 0, 0], [10, 10, 10]);
  const binary = readStl(stlOf(points), 100);
  assert.ok(binary !== null && binary !== "too big");
  assert.deepEqual([binary.positions.length, [...binary.positions.subarray(0, 9)]], [108, points.slice(0, 9)]);
  const lines = Array.from({ length: 12 }, (_, i) => `facet normal 0 0 0\nouter loop\n${[0, 1, 2].map((c) => `vertex ${points.slice(i * 9 + c * 3, i * 9 + c * 3 + 3).join(" ")}`).join("\n")}\nendloop\nendfacet`);
  const text = readStl(Buffer.from(`solid example\n${lines.join("\n")}\nendsolid example\n`), 100);
  assert.ok(text !== null && text !== "too big");
  assert.deepEqual([...text.positions], [...binary.positions]);
  assert.equal(readStl(stlOf(points), 11), "too big");
  assert.equal(readStl(Buffer.from("PK\u0003\u0004nothing like one"), 100), null);
  const broken = stlOf(points);
  broken.writeFloatLE(Number.NaN, 96);
  assert.equal(readStl(broken, 100), null);
});
