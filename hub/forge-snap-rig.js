// @ts-check
import assert from "node:assert/strict";
import { bundled, manifold, part } from "./forge-rig.js";

export const model = await bundled("./src/forge/model.ts");
const { createEngine } = await bundled("./src/forge/engine.ts");
export const bricks = await bundled("./src/forge/bricks.ts");
export const faces = await bundled("./src/forge/faces.ts");
export const breaking = await bundled("./src/forge/breaking.ts");
export const words = await bundled("./src/forge/breakwords.ts");
export const stronger = await bundled("./src/forge/stronger.ts");
export const screws = await bundled("./src/forge/screws.ts");
export const pose = await bundled("./src/forge/pose.ts");
export const panel = await bundled("./src/forge/ui/break-panel.tsx");
export const picture = await bundled("./src/forge/ui/layer-picture.tsx");
export const view3d = await bundled("./src/forge/view3d.ts");
export const client = await bundled("./src/forge/worker-client.ts");
export const wasm = await manifold();
export const engine = createEngine(wasm);
export const { Manifold, CrossSection } = wasm;

export const newton = 9.81;
export const young = 2680;
export const solid = 999;
export const hookShape = { kind: "extrude", outline: [[0, 0], [30, 0], [30, 14], [25, 14], [25, 5], [5, 5], [5, 45], [0, 45]], h: 15 };

/** @param {any} shape @param {any} [more] */
export function made(shape, more = {}) {
  const read = model.readDesign({ ...model.emptyDesign(), parts: [{ ...part("it", shape), ...more }] });
  assert.equal(read.problem, undefined);
  const built = engine.build(read.design);
  assert.deepEqual(built.problems, []);
  return { design: read.design, one: built.parts[0], free: () => built.free() };
}

/** @param {any} lump @param {any} [rest] */
export function madeOf(lump, rest = pose.identity) {
  const world = lump.transform(rest);
  const box = world.boundingBox();
  return { id: "it", key: "it", local: lump, world, rest, min: box.min, max: box.max, volume: lump.volume(), area: lump.surfaceArea(), triangles: lump.numTri() };
}

/** @param {any} one @param {any} asked @param {{ cells?: number, walls?: number }} [how] */
export function sum(one, asked, { cells = screws.snapLimits.cells, walls = solid } = {}) {
  /** @type {{ delete(): void }[]} */
  const bin = [];
  const marks = breaking.marksOf(one, { way: null, spot: false, ...asked });
  const got = breaking.sumOf(one.world, one.volume, cells, walls, marks, one.rest, bin);
  for (const thing of bin) thing.delete();
  return got;
}

/** @param {any} got */
export function pulls(got) {
  let most = 0;
  let least = 0;
  let tip = 0;
  for (let node = 0; node < got.counts.length; node += 1) {
    if (got.counts[node] === 0) continue;
    const [first, , third] = breaking.principal(got.stress, node * 6);
    if (first > most) {
      most = first;
      tip = node;
    }
    least = Math.min(least, third);
  }
  const grid = got.mesh.nodeOf.indexOf(tip);
  const { n, h, origin } = got.lattice;
  const at = [grid % (n[0] + 1), Math.floor(grid / (n[0] + 1)) % (n[1] + 1), Math.floor(grid / ((n[0] + 1) * (n[1] + 1)))].map((cell, k) => origin[k] + cell * h[k]);
  return { most, least, at };
}

/** @param {any} one @param {any} [ask] */
export function snap(one, ask = {}) {
  const marks = breaking.marksOf(one, { held: [], push: null, way: null, spot: false, ...ask });
  return breaking.snapOf(one, { part: "it", held: marks.held.map((/** @type {any} */ patch) => patch.pick), push: marks.push?.pick ?? null, way: marks.way, spot: marks.spot, walls: 2, quick: false, ...ask }, () => engine.draw(one));
}

/** @type {any} */
let hookSnapped = null;
/** @param {any} one */
export const snapHook = (one) => structuredClone((hookSnapped ??= snap(one)));

/** @param {number} got @param {number} want @param {number} within @param {string} what */
export const near = (got, want, within, what) => assert.ok(Math.abs(got / want - 1) <= within, `${what}: ${got.toFixed(3)} against ${want.toFixed(3)}, ${((got / want - 1) * 100).toFixed(1)}% out`);
