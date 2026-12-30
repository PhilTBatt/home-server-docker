import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ModelRefused } from "../modellibrary/threemf.js";
import { createPrintFiles } from "../printer/prints.js";
import { gcodeOf, sliceInfoOf, slicedOf } from "../printer/test-files.js";
import { arcPoints, commentsChecked, outlineFromGcode } from "./gcode.js";
import { joinedLoops, outlineFromMesh, stlPoints } from "./mesh.js";
import { areaOf, isOutline, mostLayers, mostLoops, mostPoints, sampled, simplified, type Outline } from "./outline.js";
import { createShapes, isShapeKey, modelShapeKey, mostShapes, printShapeKey } from "./shapes.js";

type Made = { layers?: number; comments?: boolean; relative?: boolean; walls?: number; hole?: boolean; start?: boolean; lobes?: number; at?: [number, number] };
const quiet = async () => undefined;
const tenMinutes = 10 * 60_000;

function ring(x: number, y: number, round: number, lobes: number, points = 160): [number, number][] {
  return Array.from({ length: points + 1 }, (_, at) => {
    const turn = (at / points) * Math.PI * 2;
    const far = round * (1 + (lobes === 0 ? 0 : 0.08 * Math.cos(turn * lobes)));
    return [x + far * Math.cos(turn), y + far * Math.sin(turn)];
  });
}

function vaseOf(made: Made = {}): string {
  const { layers = 120, comments = true, relative = true, walls = 3, hole = false, start = true, lobes = 7, at: [cx, cy] = [128, 128] } = made;
  const out = ["; HEADER_BLOCK_START", "G90", relative ? "M83" : "M82", "G28"];
  let e = 0;
  const push = (x: number, y: number, more: number) => {
    e += more;
    out.push(`G1 X${x.toFixed(3)} Y${y.toFixed(3)} E${(relative ? more : e).toFixed(5)}`);
  };
  if (start) {
    out.push("G1 Z0.8 F1200", "G1 X20 Y5 F9000");
    push(200, 5, 9);
  }
  for (let layer = 1; layer <= layers; layer++) {
    const z = layer * 0.2;
    if (comments) out.push("; CHANGE_LAYER", `; Z_HEIGHT: ${z.toFixed(1)}`, "; LAYER_HEIGHT: 0.2");
    out.push(`G1 Z${(z + 0.4).toFixed(2)} F1200`);
    const loops: [string, [number, number][]][] = [];
    for (let wall = walls - 1; wall >= 0; wall--) loops.push([wall === 0 ? "Outer wall" : "Inner wall", ring(cx, cy, 30 - wall * 0.42, lobes)]);
    if (hole) for (let wall = 0; wall < walls; wall++) loops.push([wall === 0 ? "Outer wall" : "Inner wall", ring(cx, cy, 10 + wall * 0.42, 0)]);
    for (const [feature, points] of loops) {
      out.push(`G1 X${points[0][0].toFixed(3)} Y${points[0][1].toFixed(3)} F9000`, `G1 Z${z.toFixed(2)}`);
      if (comments) out.push(`; FEATURE: ${feature}`, "; LINE_WIDTH: 0.42");
      for (const [x, y] of points.slice(1)) push(x, y, 0.03);
      if (relative) out.push("G1 E-.8 F1800");
      else out.push(`G1 E${(e -= 0.8).toFixed(5)}`);
    }
    if (comments) out.push("; FEATURE: Sparse infill");
    out.push(`G1 X${cx - 15} Y${cy} F9000`);
    push(cx + 15, cy, 1);
  }
  out.push("M104 S0", "G1 X0 Y250 F9000", "");
  return out.join("\n");
}

function cubeOf(side: number, high: number, at = 0): number[] {
  const corner = (x: number, y: number, z: number) => [at + x * side, at + y * side, z * high];
  const faces = [[[0, 0, 0], [1, 1, 0], [1, 0, 0]], [[0, 0, 0], [0, 1, 0], [1, 1, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1]], [[0, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [1, 0, 0], [1, 0, 1]], [[0, 0, 0], [1, 0, 1], [0, 0, 1]], [[1, 0, 0], [1, 1, 0], [1, 1, 1]], [[1, 0, 0], [1, 1, 1], [1, 0, 1]], [[1, 1, 0], [0, 1, 0], [0, 1, 1]], [[1, 1, 0], [0, 1, 1], [1, 1, 1]], [[0, 1, 0], [0, 0, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [0, 1, 1]]];
  return faces.flatMap((face) => face.flatMap(([x, y, z]) => corner(x, y, z)));
}

function stlOf(points: readonly number[]): Buffer {
  const out = Buffer.alloc(84 + (points.length / 9) * 50);
  out.writeUInt32LE(points.length / 9, 80);
  for (let triangle = 0; triangle < points.length / 9; triangle++) for (let value = 0; value < 9; value++) out.writeFloatLE(points[triangle * 9 + value], 84 + triangle * 50 + 12 + value * 4);
  return out;
}

function bounds(outline: Outline): { x: [number, number]; y: [number, number] } {
  const all = outline.layers.flatMap((layer) => layer.loops.flat());
  const xs = all.filter((_, at) => at % 2 === 0);
  const ys = all.filter((_, at) => at % 2 === 1);
  return { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] };
}

test("a print's outer walls come out of its own instructions, with the comments or without them, absolute or relative", async () => {
  assert.equal(commentsChecked, false);
  for (const comments of [true, false])
    for (const relative of [true, false]) {
      const made = await outlineFromGcode(Buffer.from(vaseOf({ comments, relative })), quiet);
      const name = `comments ${comments}, relative ${relative}`;
      assert.ok(made !== null && isOutline(made.outline), name);
      const { outline } = made;
      assert.equal(outline.layers.length, mostLayers, name);
      assert.equal(outline.from, "gcode");
      assert.ok(outline.layers.every((layer) => layer.loops.length === 1), `${name}: one outer wall a layer, no inner wall and no infill`);
      assert.deepEqual([outline.layers[0].z, outline.layers.at(-1)?.z], [2, 240], name);
      if (comments) assert.deepEqual([outline.layers[0].n, outline.layers.at(-1)?.n], [1, 120]);
      assert.ok(Math.abs(outline.size[0] - 630) < 16 && outline.size[2] === 240, `${name}: ${outline.size.join()}`);
      const { x, y } = bounds(outline);
      assert.ok(Math.abs((x[0] + x[1]) / 2 - 1280) < 14 && Math.abs((y[0] + y[1]) / 2 - 1280) < 14, `${name}: where it is on the bed`);
      assert.equal(made.pieces, 1, name);
      assert.ok(JSON.stringify(outline).length < 60_000);
    }
});

test("a hole's own wall is kept, and the walls between aren't", async () => {
  for (const comments of [true, false]) {
    const made = await outlineFromGcode(Buffer.from(vaseOf({ comments, hole: true, layers: 10 })), quiet);
    assert.ok(made !== null);
    for (const layer of made.outline.layers) {
      assert.equal(layer.loops.length, 2, `comments ${comments}`);
      const rounds = layer.loops.map((loop) => Math.sqrt(Math.abs(areaOf(loop)) / Math.PI) / 10).sort((a, b) => a - b);
      assert.ok(Math.abs(rounds[0] - 10) < 0.3 && Math.abs(rounds[1] - 30) < 0.4, rounds.join());
    }
    assert.equal(made.pieces, 1, "a hole isn't another piece");
  }
});

test("arcs are followed round, both ways, and a whole circle in one move is a circle", async () => {
  const quarter = arcPoints(10, 0, 0, 10, -10, 0, 1);
  assert.deepEqual(quarter.slice(-2), [0, 10]);
  for (let at = 0; at < quarter.length; at += 2) assert.ok(Math.abs(Math.hypot(quarter[at], quarter[at + 1]) - 10) < 1e-6 && quarter[at] > -1e-6);
  const back = arcPoints(10, 0, 0, 10, -10, 0, -1);
  assert.ok(back.some((value) => value < -9), "the other way goes the long way round");
  for (const code of ["G2", "G3"]) {
    const text = ["M83", "G90", "G1 Z0.2", "G1 X60 Y50", `${code} X60 Y50 I-10 J0 E2`, "G1 X60 Y80", "G1 Z0.4", "G1 X60 Y50", `${code} X40 Y50 I-10 J0 E1`, `${code} X60 Y50 I10 J0 E1`, "G1 X0 Y0", ""].join("\n");
    const made = await outlineFromGcode(Buffer.from(text), quiet);
    assert.ok(made !== null, code);
    assert.equal(made.outline.layers.length, 2);
    for (const layer of made.outline.layers) assert.ok(Math.abs(Math.abs(areaOf(layer.loops[0])) / 100 - Math.PI * 100) < 5, `${code}: ${areaOf(layer.loops[0])}`);
  }
});

test("moves written relative to the last one land in the same place, and two things on the plate are two pieces", async () => {
  const square = ["G91", "G1 X20 E1", "G1 Y20 E1", "G1 X-20 E1", "G1 Y-20 E1", "G90"];
  const text = ["M83", "G90", ...[0.2, 0.4, 0.6].flatMap((z) => ["; CHANGE_LAYER", `; Z_HEIGHT: ${z}`, `G1 Z${z}`, "; FEATURE: Outer wall", "G1 X30 Y30", ...square, "G1 X100 Y30", ...square]), "G1 X0 Y0", ""].join("\n");
  const made = await outlineFromGcode(Buffer.from(text), quiet);
  assert.ok(made !== null);
  assert.equal(made.pieces, 2);
  assert.deepEqual(bounds(made.outline), { x: [300, 1200], y: [300, 500] });
  assert.deepEqual(made.outline.size, [900, 200, 6]);
});

test("instructions with nothing to draw give nothing, never a made-up shape", async () => {
  for (const text of ["", "; only words\n", "G28\nG1 X10 Y10 Z0.2 F3000\nM104 S0\n", "M83\nG1 Z0.2\nG1 X0 Y0\nG1 X50 Y0 E3\n", "G1 X\nG1 Xnope Y-\nG2\nG3 I J\n", "\u0000".repeat(500)]) assert.equal(await outlineFromGcode(Buffer.from(text), quiet), null, JSON.stringify(text.slice(0, 20)));
  assert.equal(await outlineFromGcode(Buffer.from(gcodeOf(1)), quiet), null);
});

test("a big file is read a piece at a time, giving way in between", async () => {
  let turns = 0;
  const made = await outlineFromGcode(Buffer.from(vaseOf({ layers: 200 })), async () => void (turns += 1));
  assert.ok(made !== null && turns > 10, String(turns));
});

test("a mesh is cut into loops, centred on the bed, from an STL or a 3MF's points", async () => {
  const cube = cubeOf(20, 30, 500);
  const read = await stlPoints(stlOf([...cube, ...cubeOf(5, 30, 560)]), quiet);
  assert.ok(read !== null);
  const made = await outlineFromMesh(read, quiet);
  assert.ok(made !== null && isOutline(made.outline));
  assert.deepEqual([made.outline.from, made.outline.size, made.pieces, made.outline.layers.length], ["mesh", [650, 650, 300], 2, mostLayers]);
  const { x } = bounds(made.outline);
  assert.deepEqual(x, [1280 - 325, 1280 + 325]);
  assert.deepEqual(made.outline.layers.map((layer) => layer.loops.map((loop) => Math.round(Math.abs(areaOf(loop)) / 100))), Array.from({ length: mostLayers }, () => [400, 25]));
  const text = `solid thing\n${Array.from({ length: cube.length / 9 }, (_, at) => `facet normal 0 0 0\n outer loop\n${[0, 1, 2].map((which) => `  vertex ${cube.slice(at * 9 + which * 3, at * 9 + which * 3 + 3).join(" ")}`).join("\n")}\n endloop\nendfacet`).join("\n")}\nendsolid\n`;
  const words = await stlPoints(Buffer.from(text), quiet);
  assert.deepEqual([...(words?.positions ?? [])], cube);
  assert.equal(await stlPoints(Buffer.from("solid nothing\nendsolid\n"), quiet), null);
  assert.equal(await outlineFromMesh({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: null }, quiet), null, "a flat thing has no height to cut");
  assert.equal(await outlineFromMesh({ positions: new Float32Array([NaN, 0, 0, 1, 0, 0, 0, 1, 5]), indices: null }, quiet), null);
});

test("a badly made layer where a great many cuts meet at one point is joined quickly, so it never holds the hub up", () => {
  const cuts = Array.from({ length: 160_000 }, (_, at) => [50 * Math.cos(at), 50 * Math.sin(at), 0, 0]).flat();
  cuts.push(100, 100, 120, 100, 120, 100, 120, 120, 120, 120, 100, 120, 100, 120, 100, 100);
  const from = performance.now();
  const loops = joinedLoops(cuts);
  assert.ok(performance.now() - from < 5_000);
  assert.deepEqual(loops.map((loop) => Math.abs(loop.area)), [400]);
});

test("a shape stays small whatever goes in, and only an exact one is read back", () => {
  const rough = ring(0, 0, 100, 40, 4000).slice(0, -1).flat();
  const small = simplified(rough);
  assert.ok(small.length / 2 <= mostPoints && small.length / 2 > 60, String(small.length));
  assert.deepEqual(sampled(5), [0, 1, 2, 3, 4]);
  assert.deepEqual([sampled(1000).length, sampled(1000)[0], sampled(1000).at(-1)], [mostLayers, 0, 999]);
  const good: Outline = { v: 1, from: "gcode", size: [100, 100, 10], layers: [{ n: 1, z: 2, loops: [[0, 0, 100, 0, 100, 100]] }] };
  assert.equal(isOutline(good), true);
  const layer = good.layers[0];
  for (const bad of [null, [], { ...good, v: 2 }, { ...good, more: 1 }, { ...good, from: "guess" }, { ...good, size: [1, 2] }, { ...good, layers: [] }, { ...good, layers: [layer, layer] }, { ...good, layers: [{ ...layer, loops: [[0, 0, 1]] }] }, { ...good, layers: [{ ...layer, loops: [[0, 0, 1, 1, 2, 0.5]] }] }, { ...good, layers: [{ ...layer, loops: Array.from({ length: mostLoops + 1 }, () => layer.loops[0]) }] }, { ...good, layers: Array.from({ length: mostLayers + 1 }, (_, at) => ({ ...layer, n: at + 1 })) }]) assert.equal(isOutline(bad), false, JSON.stringify(bad)?.slice(0, 80));
});

test("shapes are made in the background, one at a time, kept beside the file, and gone when it goes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "shapes-"));
  const files = createPrintFiles({ dir });
  const settings = { name: "Metadata/project_settings.config", data: JSON.stringify({ curr_bed_type: "Textured PEI Plate" }) };
  const taken = await files.receive(slicedOf([{ plate: 1, gcode: vaseOf({ layers: 60 }) }, { plate: 2 }], [settings]), "Wavy vase.gcode.3mf");
  assert.ok(taken.ok);
  const key = printShapeKey(taken.file.id, 1);
  let sending = true;
  let read = 0;
  const counted = { path: files.path, get: (id: string) => ((read += 1), files.get(id)) };
  const shapes = createShapes({ dir, files: counted, busy: () => sending, waitMs: 5, pause: quiet });
  assert.equal(await shapes.get(key), null, "a read never makes one");
  shapes.want(key);
  shapes.want(key);
  shapes.want(printShapeKey(taken.file.id, 2));
  shapes.want("../../etc/passwd");
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual([shapes.state(key), read], ["coming", 0], "never while a print is being sent");
  sending = false;
  await shapes.settled();
  assert.deepEqual([shapes.state(key), shapes.state(printShapeKey(taken.file.id, 2)), shapes.state("nope")], ["ready", "none", "none"]);
  const shape = await shapes.get(key);
  assert.deepEqual([shape?.pieces, shape?.bed, shape?.outline.layers.length], [1, "Textured PEI Plate", mostLayers]);
  assert.deepEqual(await readdir(join(dir, "shapes")), [`${key}.json`]);
  const table = await files.receive(slicedOf([{ plate: 1, gcode: ["M83", "G90", ...[0.2, 0.4].flatMap((z) => ["; CHANGE_LAYER", `G1 Z${z}`, "; FEATURE: Outer wall", ...[20, 90].flatMap((x) => [`G1 X${x} Y20`, `G1 X${x + 10} Y20 E1`, `G1 X${x + 10} Y30 E1`, `G1 X${x} Y30 E1`, `G1 X${x} Y20 E1`])]), "G1 X0 Y0", ""].join("\n") }], [], sliceInfoOf([{ plate: 1 }]).replace(/ *<object[^>]*>\n/g, "")), "Table");
  assert.ok(table.ok);
  shapes.want(printShapeKey(table.file.id, 1));
  await shapes.settled();
  assert.deepEqual([(await shapes.get(printShapeKey(table.file.id, 1)))?.pieces, (await shapes.get(printShapeKey(table.file.id, 1)))?.outline.layers[0].loops.length], [null, 2], "two feet on the plate aren't said to be two parts");
  await files.remove(table.file.id);
  const again = createShapes({ dir, files, pause: quiet });
  assert.deepEqual((await again.get(key))?.outline, shape?.outline, "kept through a restart");
  await files.remove(taken.file.id);
  await shapes.tidy();
  assert.deepEqual([shapes.state(key), await readdir(join(dir, "shapes"))], ["coming", []]);
});

test("a shape cleared away to make room for newer ones is made again when it's next wanted, not left as there with nothing to draw", async () => {
  const dir = await mkdtemp(join(tmpdir(), "shapes-"));
  const files = createPrintFiles({ dir });
  const taken = await files.receive(slicedOf([{ plate: 1, gcode: vaseOf({ layers: 8 }) }]), "Wavy vase.gcode.3mf");
  assert.ok(taken.ok);
  const key = printShapeKey(taken.file.id, 1);
  const shapes = createShapes({ dir, files, pause: quiet });
  shapes.want(key);
  await shapes.settled();
  await new Promise((resolve) => setTimeout(resolve, 5));
  for (let at = 0; at < mostShapes; at++) await shapes.store.put(`${modelShapeKey(at.toString(16).padStart(8, "0"))}.json`, Buffer.from("{}"));
  assert.equal(await shapes.store.has(`${key}.json`), false, "the oldest went");
  assert.deepEqual([await shapes.get(key), shapes.state(key)], [null, "coming"]);
  shapes.want(key);
  await shapes.settled();
  assert.deepEqual([shapes.state(key), (await shapes.get(key))?.outline.layers.length], ["ready", 8]);
});

test("a shape that couldn't be made because of a passing fault is tried again after a while, and a file that gave nothing isn't", async () => {
  const dir = await mkdtemp(join(tmpdir(), "shapes-"));
  const files = createPrintFiles({ dir });
  const taken = await files.receive(slicedOf([{ plate: 1, gcode: vaseOf({ layers: 8 }) }, { plate: 2 }]), "Wavy vase.gcode.3mf");
  assert.ok(taken.ok);
  let clock = 1000;
  let faulty = true;
  let asked = 0;
  const id = taken.file.id;
  const reading = { path: files.path, get: async (one: string) => (faulty ? Promise.reject(new Error("no space left")) : files.get(one)) };
  const library = { path: async () => ((asked += 1), Promise.reject(new ModelRefused("too big", "It's bigger than the hub draws"))), get: async () => null, mesh: async () => null, files: files.store };
  const shapes = createShapes({ dir, files: reading, library, now: () => clock, pause: quiet });
  const [key, empty, big] = [printShapeKey(id, 1), printShapeKey(id, 2), modelShapeKey("0123abcd")];
  const all = async () => {
    for (const one of [key, empty, big]) shapes.want(one);
    await shapes.settled();
    return [key, empty, big].map((one) => shapes.state(one));
  };
  assert.deepEqual(await all(), ["none", "none", "none"]);
  faulty = false;
  clock += tenMinutes - 1;
  assert.deepEqual(await all(), ["none", "none", "none"], "not on every read of a page");
  clock += 1;
  assert.deepEqual(await all(), ["ready", "none", "none"]);
  assert.equal((await shapes.get(key))?.outline.layers.length, 8);
  clock += tenMinutes * 100;
  assert.deepEqual([await all(), asked], [["ready", "none", "none"], 1]);
});

test("a shape still being made when they're forgotten isn't kept", async () => {
  const dir = await mkdtemp(join(tmpdir(), "shapes-"));
  const files = createPrintFiles({ dir });
  const taken = await files.receive(slicedOf([{ plate: 1, gcode: vaseOf({ layers: 200 }) }]), "Wavy vase.gcode.3mf");
  assert.ok(taken.ok);
  const key = printShapeKey(taken.file.id, 1);
  let reached = () => {};
  let go = () => {};
  const making = new Promise<void>((done) => (reached = done));
  const gate = new Promise<void>((done) => (go = done));
  const shapes = createShapes({ dir, files, pause: () => (reached(), gate) });
  shapes.want(key);
  await making;
  await shapes.forget();
  go();
  await shapes.settled();
  assert.deepEqual([(await shapes.kept()).items, shapes.state(key)], [0, "coming"]);
  shapes.want(key);
  await shapes.settled();
  assert.deepEqual([(await shapes.kept()).items, shapes.state(key)], [1, "ready"], "and it's made again when it's next wanted");
});

test("a key is a file or a model of the hub's own and nothing else", () => {
  assert.deepEqual([printShapeKey("0123abcd", 11), modelShapeKey("0123abcd"), modelShapeKey("0123abcd", 17)], ["p0123abcd0b", "m0123abcd000", "m0123abcd011"]);
  for (const key of ["p0123abcd0b", "m0123abcd000"]) assert.equal(isShapeKey(key), true);
  for (const key of ["", "p0123abcd", "m0123abcd00", "../p0123abcd0b", "p0123ABCD0b", randomBytes(8).toString("hex"), 5, null]) assert.equal(isShapeKey(key), false);
});
