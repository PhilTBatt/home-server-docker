import { setImmediate as nextTurn } from "node:timers/promises";
import { bedSide, loopOf, mostLayers, outlineOf, piecesOf, type Loop, type Outline, type RawLayer } from "./outline.js";

export type MeshPoints = { positions: Float32Array; indices: Uint32Array | null };
export const trianglesAtOnce = 100_000;
export const mostCuts = 6_000_000;
export const mostStlTriangles = 6_000_000;
export const cutsJoined = 1000;

function corner(mesh: MeshPoints, triangle: number, which: number): number {
  return (mesh.indices === null ? triangle * 3 + which : mesh.indices[triangle * 3 + which]) * 3;
}

export function joinedLoops(cuts: readonly number[]): Loop[] {
  const count = cuts.length / 4;
  const keyOf = (x: number, y: number) => Math.round(x * cutsJoined) * 67_108_864 + Math.round(y * cutsJoined);
  const ends = new Map<number, number[]>();
  for (let at = count - 1; at >= 0; at--)
    for (const side of [0, 2]) {
      const key = keyOf(cuts[at * 4 + side], cuts[at * 4 + side + 1]);
      const held = ends.get(key);
      if (held === undefined) ends.set(key, [at]);
      else held.push(at);
    }
  const used = new Uint8Array(count);
  const loops: Loop[] = [];
  for (let start = 0; start < count; start++) {
    if (used[start] === 1) continue;
    used[start] = 1;
    const points = [cuts[start * 4], cuts[start * 4 + 1]];
    const home = keyOf(points[0], points[1]);
    let x = cuts[start * 4 + 2];
    let y = cuts[start * 4 + 3];
    for (;;) {
      const key = keyOf(x, y);
      if (key === home) {
        const loop = loopOf(points);
        if (loop !== null) loops.push(loop);
        break;
      }
      points.push(x, y);
      const here = ends.get(key);
      let next = here?.pop();
      while (next !== undefined && used[next] === 1) next = here?.pop();
      if (next === undefined) break;
      used[next] = 1;
      const same = keyOf(cuts[next * 4], cuts[next * 4 + 1]) === key;
      x = cuts[next * 4 + (same ? 2 : 0)];
      y = cuts[next * 4 + (same ? 3 : 1)];
    }
  }
  return loops;
}

export async function outlineFromMesh(mesh: MeshPoints, pause: () => Promise<void> = async () => void (await nextTurn())): Promise<{ outline: Outline; pieces: number } | null> {
  const { positions } = mesh;
  const triangles = mesh.indices === null ? Math.floor(positions.length / 9) : Math.floor(mesh.indices.length / 3);
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let triangle = 0; triangle < triangles; triangle++) {
    if (triangle > 0 && triangle % trianglesAtOnce === 0) await pause();
    for (let which = 0; which < 3; which++) {
      const at = corner(mesh, triangle, which);
      for (let axis = 0; axis < 3; axis++) {
        const value = positions[at + axis];
        if (!Number.isFinite(value)) return null;
        if (value < low[axis]) low[axis] = value;
        if (value > high[axis]) high[axis] = value;
      }
    }
  }
  const tall = high[2] - low[2];
  if (triangles === 0 || !(tall > 0)) return null;
  const count = Math.min(mostLayers, Math.max(4, Math.ceil(tall / 0.2)));
  const step = tall / count;
  const heightOf = (layer: number) => low[2] + step * (layer + 0.5) + step * 0.000_137;
  const moveX = bedSide / 2 - (low[0] + high[0]) / 2;
  const moveY = bedSide / 2 - (low[1] + high[1]) / 2;
  const cuts: number[][] = Array.from({ length: count }, () => []);
  let kept = 0;
  for (let triangle = 0; triangle < triangles; triangle++) {
    if (triangle > 0 && triangle % trianglesAtOnce === 0) await pause();
    const at = [corner(mesh, triangle, 0), corner(mesh, triangle, 1), corner(mesh, triangle, 2)];
    const heights = at.map((one) => positions[one + 2]);
    const least = Math.min(...heights);
    const most = Math.max(...heights);
    if (least === most) continue;
    for (let layer = Math.max(0, Math.floor((least - low[2]) / step - 0.5)); layer < count; layer++) {
      const height = heightOf(layer);
      if (height > most) break;
      if (height <= least) continue;
      const ends: number[] = [];
      for (const [one, two] of [[0, 1], [1, 2], [2, 0]]) {
        if (heights[one] < height === heights[two] < height) continue;
        const [lower, upper] = heights[one] < heights[two] ? [at[one], at[two]] : [at[two], at[one]];
        const share = (height - positions[lower + 2]) / (positions[upper + 2] - positions[lower + 2]);
        ends.push(positions[lower] + (positions[upper] - positions[lower]) * share + moveX, positions[lower + 1] + (positions[upper + 1] - positions[lower + 1]) * share + moveY);
      }
      if (ends.length !== 4) continue;
      kept += 1;
      if (kept > mostCuts) return null;
      cuts[layer].push(ends[0], ends[1], ends[2], ends[3]);
    }
  }
  const layers: RawLayer[] = [];
  let pieces = 0;
  for (let layer = 0; layer < count; layer++) {
    const loops = joinedLoops(cuts[layer]);
    cuts[layer] = [];
    if (pieces === 0) pieces = piecesOf(loops);
    layers.push({ n: layer + 1, z: heightOf(layer) - low[2], loops });
    await pause();
  }
  const outline = outlineOf("mesh", layers, [high[0] - low[0], high[1] - low[1], tall]);
  return outline === null ? null : { outline, pieces };
}

export async function stlPoints(bytes: Buffer, pause: () => Promise<void> = async () => void (await nextTurn())): Promise<MeshPoints | null> {
  if (bytes.length >= 84 && 84 + bytes.readUInt32LE(80) * 50 === bytes.length) {
    const triangles = bytes.readUInt32LE(80);
    if (triangles > mostStlTriangles) return null;
    const positions = new Float32Array(triangles * 9);
    for (let triangle = 0; triangle < triangles; triangle++) {
      if (triangle > 0 && triangle % trianglesAtOnce === 0) await pause();
      for (let value = 0; value < 9; value++) positions[triangle * 9 + value] = bytes.readFloatLE(84 + triangle * 50 + 12 + value * 4);
    }
    return { positions, indices: null };
  }
  const found: number[] = [];
  let rest = "";
  for (let from = 0; from < bytes.length; from += 256 * 1024) {
    if (from > 0) await pause();
    const text = rest + bytes.toString("latin1", from, Math.min(bytes.length, from + 256 * 1024));
    const last = from + 256 * 1024 >= bytes.length ? text.length : text.lastIndexOf("\n") + 1;
    rest = text.slice(last).slice(-1024);
    for (const [, x, y, z] of text.slice(0, last).matchAll(/vertex[ \t]+(\S{1,40})[ \t]+(\S{1,40})[ \t]+(\S{1,40})/g)) found.push(Number(x), Number(y), Number(z));
    if (found.length > mostStlTriangles * 9) return null;
  }
  return found.length < 9 || found.length % 9 !== 0 || !found.every(Number.isFinite) ? null : { positions: Float32Array.from(found), indices: null };
}
