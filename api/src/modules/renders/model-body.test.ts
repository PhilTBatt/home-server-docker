import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { labStl } from "../lab/fixtures.js";
import { bambuParts, binaryStl, makeZip } from "../modellibrary/fixtures.js";
import { createModelLibrary } from "../modellibrary/library.js";
import { decodeMesh, stlTriangles } from "../modellibrary/mesh.js";
import { readStl } from "../bench/slices.js";
import { mostModelBytes, mostModelTriangles } from "./blender.js";
import { modelBody, stlFromText } from "./model-body.js";

const gathered = async (body: Awaited<ReturnType<typeof modelBody>>): Promise<Buffer> => {
  assert.ok("data" in body, JSON.stringify(body));
  const data = Buffer.isBuffer(body.data) ? body.data : Buffer.concat(await body.data.toArray());
  assert.equal(data.length, body.bytes);
  return data;
};

test("a binary STL goes as it is, one written in words goes as the binary the container reads, and a 3MF goes as the hub's own mesh", async () => {
  const library = createModelLibrary({ dir: await mkdtemp(join(tmpdir(), "render-body-")), pause: async () => undefined });
  const hook = await library.add(binaryStl(12), "hook.stl", { origin: "own" });
  assert.ok((await gathered(await modelBody(library, hook))).equals(binaryStl(12)));
  const block = await library.add(Buffer.from(labStl), "block.stl", { origin: "own" });
  const made = await gathered(await modelBody(library, block));
  assert.equal(stlTriangles(made.subarray(0, 84), made.length), 12);
  const [words, binary] = [readStl(Buffer.from(labStl), 100), readStl(made, 100)];
  assert.ok(words !== null && words !== "too big" && binary !== null && binary !== "too big");
  assert.deepEqual(binary.positions, words.positions);
  const clip = await library.add(makeZip(bambuParts()), "clip.3mf", { origin: "own" });
  assert.ok((decodeMesh(await gathered(await modelBody(library, clip)))?.header.triangles ?? 0) > 0);
});

test("a model that can't be drawn is refused before anything's sent: too many triangles, no shape at all, or a file that's gone", async () => {
  const library = createModelLibrary({ dir: await mkdtemp(join(tmpdir(), "render-body-")), pause: async () => undefined });
  const big = await library.add(Buffer.concat([Buffer.alloc(80), Buffer.from(Uint32Array.of(mostModelTriangles + 1).buffer), Buffer.alloc((mostModelTriangles + 1) * 50)]), "big.stl", { origin: "own" });
  assert.deepEqual(await modelBody(library, big), { failed: "too detailed" });
  const empty = await library.add(Buffer.from("solid nothing\nendsolid nothing\n"), "empty.stl", { origin: "own" });
  assert.deepEqual(await modelBody(library, empty), { failed: "bad model" });
  await library.files.remove(empty.files[0].name);
  assert.deepEqual(await modelBody(library, empty), { failed: "bad model" });
});

test("a file bigger than the container takes is refused before anything's sent, but one written in words counts by what it comes to", async () => {
  const library = createModelLibrary({ dir: await mkdtemp(join(tmpdir(), "render-body-")), pause: async () => undefined });
  const triangles = Math.floor((mostModelBytes - 84) / 50) + 1;
  const heavy = await library.add(Buffer.concat([Buffer.alloc(80), Buffer.from(Uint32Array.of(triangles).buffer), Buffer.alloc(triangles * 50)]), "heavy.stl", { origin: "own" });
  assert.deepEqual(await modelBody(library, heavy), { failed: "too big" });
  const wordy = await library.add(Buffer.from(labStl.replace("\n", `\n${`${" ".repeat(1023)}\n`.repeat(mostModelBytes / 1024)}`)), "wordy.stl", { origin: "own" });
  assert.equal((await gathered(await modelBody(library, wordy))).length, 84 + 12 * 50);
  const mesh = async () => ({ bytes: Buffer.alloc(mostModelBytes + 1) }) as never;
  assert.deepEqual(await modelBody({ files: library.files, mesh }, { ...heavy, files: [{ ...heavy.files[0], kind: "3mf" }] }), { failed: "too big" });
});

test("words split anywhere read the same, and odd numbers, half a triangle or too many are refused", async () => {
  const whole = await stlFromText([Buffer.from(labStl)] as unknown as AsyncIterable<Buffer>);
  for (const size of [1, 7, 64]) {
    const pieces: Buffer[] = [];
    for (let at = 0; at < labStl.length; at += size) pieces.push(Buffer.from(labStl.slice(at, at + size)));
    assert.deepEqual(await stlFromText(pieces as unknown as AsyncIterable<Buffer>), whole, String(size));
  }
  const words = (text: string, most?: number) => stlFromText([Buffer.from(text)] as unknown as AsyncIterable<Buffer>, most);
  assert.equal(await words("solid a\nvertex 1 2 x\nvertex 1 2 3\nvertex 1 2 3\n"), null);
  assert.equal(await words("solid a\nvertex 1 2 3\n"), null);
  assert.equal(await words("x".repeat(10_000)), null);
  assert.equal(await words(labStl, 11), "too detailed");
});
