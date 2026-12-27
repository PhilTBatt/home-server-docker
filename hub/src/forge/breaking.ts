import { benderOf, brickOf, cellIndex, foldOf, isotropic, meshOf, stressesOf, type Bender, type Brick, type Fold, type Lattice, type Mesh } from "./bricks.js";
import { cross, dot, length, sub, unit } from "./camera.js";
import type { Flat, Made, Solid3 } from "./engine.js";
import { cornerOf, faceAt, facesOf, faceWords, guessOf, nearestOn, type Face, type Faces, type Pick, type Skin } from "./faces.js";
import { rayTriangle } from "./pick.js";
import { apply, direction, multiply, placed, rigidInverse, rotation, turned as turnedBy, type Mat, type V3 } from "./pose.js";
import { foldsSoon, plastic, snapLimits } from "./screws.js";
import type { Box3 } from "./snap.js";

export type Holding = { held: Pick[]; push: Pick | null; way: V3 | null; spot: boolean };
export type SnapAsk = Holding & { part: string; walls: number; quick: boolean; stout?: boolean };
export type Patch = { words: string; tris: Float32Array; pick: Pick };
export type Marks = { part: string; held: Patch[]; push: Patch | null; way: V3 | null; spot: boolean; guessed: boolean };
export type WayUp = { id: "now" | "side" | "over"; low: number; high: number; turn: V3 | null; at: V3 | null; pose: Mat; hangs: number };
export type Look = { positions: Float32Array; normals: Float32Array; indices: Uint32Array; moves: Float32Array; near: Float32Array };
export type Plain = { positions: Float32Array; indices: Uint32Array };
export type Snapped = { part: string; low: number; high: number; by: "layers" | "plastic" | "fold"; folds: number; bends: boolean; at: V3; box: Box3; where: string; droop: number; long: number; stress: number; ways: WayUp[]; look: Look | null; plain: Plain | null; rough: number; used: number; loops: number; cells: number; brick: number; spread: number; walls: number };
export type Untold = { cant: string };

export const gravity = 9.81;

type Bin = { delete(): void }[];

export function skinOf(solid: Solid3): { positions: Float32Array; indices: Uint32Array } {
  const mesh = solid.getMesh();
  const count = mesh.vertProperties.length / mesh.numProp;
  const positions = new Float32Array(count * 3);
  for (let at = 0; at < count; at += 1) for (let k = 0; k < 3; k += 1) positions[at * 3 + k] = mesh.vertProperties[at * mesh.numProp + k] as number;
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}

function patchOf(all: Faces, id: number, pick: Pick, rest: Mat): Patch {
  const face = all.faces[id] as Face;
  const tris = new Float32Array(face.tris.length * 9);
  face.tris.forEach((tri, at) => {
    for (let k = 0; k < 3; k += 1) for (let axis = 0; axis < 3; axis += 1) tris[at * 9 + k * 3 + axis] = all.skin.positions[(all.skin.indices[tri * 3 + k] as number) * 3 + axis] as number;
  });
  return { words: faceWords(all, id, direction(rest, face.normal)), tris, pick };
}

export function marksOf(made: Made, ask: Holding, all: Faces = facesOf(skinOf(made.local))): Marks {
  const guess = ask.held.length === 0 && ask.push === null ? guessOf(all) : null;
  const from: Holding = guess === null ? ask : { held: guess.held, push: guess.push, way: null, spot: guess.spot };
  const held: Patch[] = [];
  const seen = new Set<number>();
  for (const pick of from.held) {
    const id = faceAt(all, pick);
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    held.push(patchOf(all, id, pick, made.rest));
  }
  const pushed = from.push === null ? null : faceAt(all, from.push);
  const push = from.push === null || pushed === null ? null : patchOf(all, pushed, from.push, made.rest);
  const way = push === null ? null : (from.way ?? ([0 - push.pick.facing[0], 0 - push.pick.facing[1], 0 - push.pick.facing[2]] as V3));
  return { part: made.id, held, push, way, spot: from.spot, guessed: guess !== null };
}

function filled(polygons: [number, number][][], origin: V3, h: V3, nx: number, ny: number, into: Float32Array, at: number): void {
  const lines = 3;
  const crossings: number[] = [];
  for (let y = 0; y < ny; y += 1) {
    for (let line = 0; line < lines; line += 1) {
      const height = origin[1] + (y + (line + 0.5) / lines) * h[1];
      crossings.length = 0;
      for (const polygon of polygons) {
        for (let k = 0; k < polygon.length; k += 1) {
          const a = polygon[k] as [number, number];
          const b = polygon[(k + 1) % polygon.length] as [number, number];
          if (a[1] > height === b[1] > height) continue;
          crossings.push((a[0] + ((height - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) - origin[0]) / h[0]);
        }
      }
      crossings.sort((a, b) => a - b);
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const from = Math.max(0, crossings[k] as number);
        const to = Math.min(nx, crossings[k + 1] as number);
        for (let x = Math.floor(from); x < to; x += 1) into[at + y * nx + x] = (into[at + y * nx + x] as number) + (Math.min(to, x + 1) - Math.max(from, x)) / lines;
      }
    }
  }
}

function countsFor(size: V3, planes: Map<number, number>[], brick: number): V3 {
  return size.map((span, axis) => {
    const middle = Math.max(1, span / brick);
    let best = { count: Math.max(1, Math.round(middle)), cost: Infinity };
    let total = 0;
    for (const area of (planes[axis] as Map<number, number>).values()) total += area;
    for (let count = Math.max(1, Math.floor(middle * 0.8)); count <= Math.ceil(middle * 1.3); count += 1) {
      let cost = 0.02 * Math.abs(Math.log(count / middle));
      for (const [at, area] of planes[axis] as Map<number, number>) {
        const spot = (at / span) * count;
        cost += (area / Math.max(1e-9, total)) * (spot - Math.round(spot)) ** 2;
      }
      if (cost < best.cost - 1e-9) best = { count, cost };
    }
    return best.count;
  }) as V3;
}

export function latticeOf(solid: Solid3, volume: number, cells: number, walls: number, bin: Bin): { lattice: Lattice; full: Float32Array } | Untold {
  const box = solid.boundingBox();
  const size: V3 = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
  const planes = [new Map<number, number>(), new Map<number, number>(), new Map<number, number>()];
  const mesh = solid.getMesh();
  const at = (index: number): V3 => [mesh.vertProperties[index * mesh.numProp] as number, mesh.vertProperties[index * mesh.numProp + 1] as number, mesh.vertProperties[index * mesh.numProp + 2] as number];
  for (let tri = 0; tri < mesh.triVerts.length; tri += 3) {
    const a = at(mesh.triVerts[tri] as number);
    const across = cross(sub(at(mesh.triVerts[tri + 1] as number), a), sub(at(mesh.triVerts[tri + 2] as number), a));
    const area = length(across);
    for (let axis = 0; axis < 3; axis += 1) if (Math.abs(across[axis] as number) > area * 0.9998 && area > 1e-6) {
      const key = Math.round(((a[axis] as number) - (box.min[axis] as number)) * 1000) / 1000;
      planes[axis]?.set(key, (planes[axis]?.get(key) ?? 0) + area / 2);
    }
  }
  const sheet = size.findIndex((one) => one <= plastic.skin * 2 + 0.1);
  const n = countsFor(size, planes, Math.max(snapLimits.brick, Math.cbrt(volume / (sheet < 0 ? cells : cells / 3))));
  if (sheet >= 0) n[sheet] = 1;
  if (n[0] * n[1] * n[2] > snapLimits.grid) return { cant: "It's a thin shape spread over a lot of space, so it'd take more little bricks than a phone should be asked to hold." };
  const h: V3 = [size[0] / n[0], size[1] / n[1], size[2] / n[2]];
  const origin: V3 = [...box.min];
  const layer = n[0] * n[1];
  const deep = 2;
  const rows = n[2] * deep;
  const outer = new Float32Array(layer * rows);
  const inner = new Float32Array(layer * rows);
  const thick = walls * plastic.line;
  for (let row = 0; row < rows; row += 1) {
    const slice: Flat = solid.slice(origin[2] + ((row + 0.5) / deep) * h[2]);
    bin.push(slice);
    if (slice.isEmpty()) continue;
    filled(slice.toPolygons(), origin, h, n[0], n[1], outer, row * layer);
    const shrunk = slice.offset(-thick, "Miter", 2);
    bin.push(shrunk);
    if (!shrunk.isEmpty()) filled(shrunk.toPolygons(), origin, h, n[0], n[1], inner, row * layer);
  }
  const reach = plastic.skin / (h[2] / deep);
  const near = Math.floor(reach);
  const between = reach - near;
  const covered = (cell: number, row: number, way: number): number => {
    const first = row + way * near;
    const second = first + way;
    const a = first < 0 || first >= rows ? 0 : (outer[first * layer + cell] as number);
    const b = second < 0 || second >= rows ? 0 : (outer[second * layer + cell] as number);
    return Math.min(a, a * (1 - between) + b * between);
  };
  const stiff = new Float32Array(layer * n[2]);
  const full = new Float32Array(layer * n[2]);
  for (let z = 0; z < n[2]; z += 1) {
    for (let cell = 0; cell < layer; cell += 1) {
      let whole = 0;
      let hollow = 0;
      for (let part = 0; part < deep; part += 1) {
        const row = z * deep + part;
        const here = Math.min(1, outer[row * layer + cell] as number);
        whole += here / deep;
        hollow += Math.min(here, inner[row * layer + cell] as number, covered(cell, row, 1), covered(cell, row, -1)) / deep;
      }
      full[z * layer + cell] = whole;
      stiff[z * layer + cell] = whole < snapLimits.sliver ? 0 : Math.max(0, whole - hollow) + hollow * plastic.infill;
    }
  }
  return { lattice: { n, h, origin, stiff }, full };
}

function samples(tris: Float32Array, rest: Mat, step: number, visit: (at: V3, area: number, facing: V3) => void): void {
  for (let tri = 0; tri < tris.length; tri += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => apply(rest, [tris[tri + k] as number, tris[tri + k + 1] as number, tris[tri + k + 2] as number])) as [V3, V3, V3];
    const across = cross(sub(b, a), sub(c, a));
    const area = length(across) / 2;
    const facing = unit(across);
    const parts = Math.min(160, Math.max(1, Math.ceil(Math.max(length(sub(b, a)), length(sub(c, a)), length(sub(c, b))) / step)));
    for (let i = 0; i < parts; i += 1) for (let j = 0; j < parts - i; j += 1) for (let half = 0; half < (i + j < parts - 1 ? 2 : 1); half += 1) {
      const u = (i + (half === 0 ? 1 / 3 : 2 / 3)) / parts;
      const v = (j + (half === 0 ? 1 / 3 : 2 / 3)) / parts;
      visit([a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v, a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v], area / (parts * parts), facing);
    }
  }
}

function insideAt(lattice: Lattice, mesh: Mesh, at: V3, facing: V3): { cell: number; weights: number[] } | null {
  const { n, h, origin } = lattice;
  for (const deep of [0.25, 0.75, 1.25]) {
    const p = [0, 1, 2].map((k) => ((at[k] as number) - (facing[k] as number) * deep * (h[k] as number) - (origin[k] as number)) / (h[k] as number));
    const x = Math.floor(p[0] as number);
    const y = Math.floor(p[1] as number);
    const z = Math.floor(p[2] as number);
    if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue;
    const cell = mesh.cellOf[cellIndex(n, x, y, z)] as number;
    if (cell < 0) continue;
    const spot = [0, 1, 2].map((k) => Math.max(0, Math.min(1, ((at[k] as number) - (origin[k] as number)) / (h[k] as number) - ([x, y, z][k] as number))));
    return { cell, weights: Array.from({ length: 8 }, (_none, corner) => [0, 1, 2].reduce((sum, k) => sum * ((corner >> k) & 1 ? (spot[k] as number) : 1 - (spot[k] as number)), 1)) };
  }
  return null;
}

function joinedTo(lattice: Lattice, mesh: Mesh, seeds: readonly number[]): Uint8Array {
  const { n } = lattice;
  const seen = new Uint8Array(mesh.cells.length);
  const stack: number[] = [];
  for (const seed of seeds) if (seen[seed] === 0) {
    seen[seed] = 1;
    stack.push(seed);
  }
  const strides = [1, n[0], n[0] * n[1]] as const;
  while (stack.length > 0) {
    const cell = mesh.cells[stack.pop() as number] as number;
    const spot = [cell % n[0], ((cell / n[0]) | 0) % n[1], (cell / (n[0] * n[1])) | 0] as const;
    for (let axis = 0; axis < 3; axis += 1) for (const way of [-1, 1]) {
      const next = (spot[axis] as number) + way;
      if (next < 0 || next >= (n[axis] as number)) continue;
      const other = mesh.cellOf[cell + way * (strides[axis] as number)] as number;
      if (other >= 0 && seen[other] === 0) {
        seen[other] = 1;
        stack.push(other);
      }
    }
  }
  return seen;
}

export function principal(s: ArrayLike<number>, at: number): [number, number, number] {
  const [xx, yy, zz, xy, yz, zx] = [0, 1, 2, 3, 4, 5].map((k) => s[at + k] as number) as [number, number, number, number, number, number];
  const middle = (xx + yy + zz) / 3;
  const [a, b, c] = [xx - middle, yy - middle, zz - middle];
  const p = Math.sqrt((a * a + b * b + c * c + 2 * (xy * xy + yz * yz + zx * zx)) / 6);
  if (p < 1e-12) return [middle, middle, middle];
  const det = (a * (b * c - yz * yz) - xy * (xy * c - yz * zx) + zx * (xy * yz - b * zx)) / (2 * p * p * p);
  const angle = Math.acos(Math.max(-1, Math.min(1, det))) / 3;
  const first = middle + 2 * p * Math.cos(angle);
  const third = middle + 2 * p * Math.cos(angle + (2 * Math.PI) / 3);
  return [first, 3 * middle - first - third, third];
}

export function pullOf(s: ArrayLike<number>, at: number): number {
  const [first, second, third] = principal(s, at);
  return Math.max(first, Math.sqrt(((first - second) ** 2 + (second - third) ** 2 + (third - first) ** 2) / 2));
}

export function acrossLayers(s: ArrayLike<number>, at: number, axis: 0 | 1 | 2): number {
  const shears = [[3, 5], [3, 4], [4, 5]][axis] as [number, number];
  return Math.sqrt(Math.max(0, s[at + axis] as number) ** 2 + 3 * ((s[at + shears[0]] as number) ** 2 + (s[at + shears[1]] as number) ** 2));
}

export type Felt = { counts: Uint8Array; stress: Float32Array; eased: Float32Array };
type Sum = Felt & { lattice: Lattice; full: Float32Array; mesh: Mesh; brick: Brick; bender: Bender; moves: Float64Array; droop: number };
type Close = { low: number; high: number; tip: number; by: "layers" | "plastic" };

export function outermost(lattice: Lattice, full: ArrayLike<number>, cell: number): boolean {
  const { n } = lattice;
  if ((full[cell] as number) < snapLimits.half) return false;
  const spot = [cell % n[0], ((cell / n[0]) | 0) % n[1], (cell / (n[0] * n[1])) | 0] as const;
  const strides = [1, n[0], n[0] * n[1]] as const;
  return spot.some((at, axis) => at === 0 || at === (n[axis] as number) - 1 || (full[cell - (strides[axis] as number)] as number) < snapLimits.half || (full[cell + (strides[axis] as number)] as number) < snapLimits.half);
}

export function sumOf(solid: Solid3, volume: number, cells: number, walls: number, marks: Marks, rest: Mat, bin: Bin): Sum | Untold {
  const cut = latticeOf(solid, volume, cells, walls, bin);
  if ("cant" in cut) return cut;
  const { lattice, full } = cut;
  let mesh = meshOf(lattice);
  const step = Math.min(...lattice.h) / 2;
  const grip = (): { held: Uint8Array; seeds: number[] } => {
    const held = new Uint8Array(mesh.nodes);
    const seeds: number[] = [];
    for (const patch of marks.held) samples(patch.tris, rest, step, (at, _area, facing) => {
      const found = insideAt(lattice, mesh, at, facing);
      if (found === null) return;
      seeds.push(found.cell);
      found.weights.forEach((weight, corner) => {
        if (weight > 0.12) held[mesh.joins[found.cell * 8 + corner] as number] = 1;
      });
    });
    return { held, seeds };
  };
  let gripped = grip();
  if (gripped.seeds.length === 0) return { cant: "Where it's held is too thin or too small for this sum to see." };
  const joined = joinedTo(lattice, mesh, gripped.seeds);
  if (joined.includes(0)) {
    joined.forEach((on, cell) => {
      if (on === 0) lattice.stiff[mesh.cells[cell] as number] = 0;
    });
    mesh = meshOf(lattice);
    gripped = grip();
  }
  let seen = 0;
  for (const cell of mesh.cells) seen += full[cell] as number;
  const patch = marks.push as Patch;
  const middle = apply(rest, patch.pick.at);
  const reach = Math.max(snapLimits.strap / 2, step * 2.2);
  const hits: { cell: number; weights: number[]; area: number }[] = [];
  let missed = 0;
  let total = 0;
  samples(patch.tris, rest, step, (at, area, facing) => {
    if (marks.spot && length(sub(at, middle)) > reach) return;
    const found = insideAt(lattice, mesh, at, facing);
    if (found === null) missed += area;
    else {
      total += area;
      hits.push({ ...found, area });
    }
  });
  if (total <= missed) return { cant: "What's pushed isn't joined to where it's held, or it's joined by something too thin for this sum to see." };
  if (seen * lattice.h[0] * lattice.h[1] * lattice.h[2] < volume * snapLimits.kept) return { cant: "Part of it is too thin for this sum to see, or isn't joined to where it's held." };
  const way = direction(rest, marks.way as V3);
  const push = new Float64Array(mesh.nodes * 3);
  const near = new Uint8Array(mesh.nodes);
  for (const hit of hits) hit.weights.forEach((weight, corner) => {
    const node = mesh.joins[hit.cell * 8 + corner] as number;
    if (weight > 0.05) near[node] = 1;
    for (let k = 0; k < 3; k += 1) push[node * 3 + k] = (push[node * 3 + k] as number) + (gravity * (way[k] as number) * weight * hit.area) / total;
  });
  if (!near.some((one, node) => one === 1 && gripped.held[node] === 0)) return { cant: "It's pushed right where it's held, so nothing bends. Pick two different places." };
  const brick = brickOf(lattice.h, isotropic(plastic.young, plastic.poisson));
  const bender = benderOf(lattice, mesh, brick, gripped.held);
  const bent = bender.bend(push, 1e-4, snapLimits.steps);
  if (!bent.settled) return { cant: "The sum didn't settle for this shape." };
  let droop = 0;
  for (let node = 0; node < mesh.nodes; node += 1) if (near[node] === 1) droop = Math.max(droop, Math.hypot(bent.moves[node * 3] as number, bent.moves[node * 3 + 1] as number, bent.moves[node * 3 + 2] as number));
  const counts = new Uint8Array(mesh.nodes);
  mesh.cells.forEach((cell, at) => {
    if (!outermost(lattice, full, cell)) return;
    for (let corner = 0; corner < 8; corner += 1) {
      const node = mesh.joins[at * 8 + corner] as number;
      if (gripped.held[node] === 0) counts[node] = 1;
    }
  });
  if (!counts.includes(1)) return { cant: "There's nothing between where it's held and where it's pushed that this sum can see." };
  const stress = stressesOf(mesh, brick, bent.moves);
  return { lattice, full, mesh, brick, bender, moves: bent.moves, stress, eased: easedOf(lattice, full, mesh, stress), counts, droop };
}

export function easedOf(lattice: Lattice, full: Float32Array, mesh: Mesh, stress: Float32Array): Float32Array {
  const { n, h } = lattice;
  const out = new Float32Array(stress.length);
  const wide = n[0] + 1;
  const deep = wide * (n[1] + 1);
  const reach = h.map((one) => snapLimits.ease / one) as V3;
  const sum = new Float64Array(6);
  mesh.nodeOf.forEach((node, grid) => {
    if (node < 0) return;
    const spot = [grid % wide, Math.floor(grid / wide) % (n[1] + 1), Math.floor(grid / deep)] as V3;
    for (let q = 0; q < 6; q += 1) sum[q] = stress[node * 6 + q] as number;
    let count = 1;
    for (let corner = 0; corner < 8; corner += 1) {
      const p = [0, 1, 2].map((k) => (spot[k] as number) + ((corner >> k) & 1 ? 1 : -1) * (reach[k] as number)) as V3;
      const base = p.map(Math.floor) as V3;
      if (base.some((one, k) => one < 0 || one >= (n[k] as number))) continue;
      const cell = cellIndex(n, base[0], base[1], base[2]);
      const here = mesh.cellOf[cell] as number;
      if (here < 0 || (full[cell] as number) < snapLimits.half) continue;
      count += 1;
      for (let at = 0; at < 8; at += 1) {
        const weight = (at & 1 ? p[0] - base[0] : 1 - p[0] + base[0]) * (at & 2 ? p[1] - base[1] : 1 - p[1] + base[1]) * (at & 4 ? p[2] - base[2] : 1 - p[2] + base[2]);
        const from = (mesh.joins[here * 8 + at] as number) * 6;
        for (let q = 0; q < 6; q += 1) sum[q] = (sum[q] as number) + weight * (stress[from + q] as number);
      }
    }
    for (let q = 0; q < 6; q += 1) out[node * 6 + q] = (sum[q] as number) / count;
  });
  return out;
}

export function nearOf(sum: Felt, node: number, axis: 0 | 1 | 2): { along: number; split: number } {
  const at = node * 6;
  const [along, across] = [plastic.along.pull * plastic.home, plastic.across.pull * plastic.home];
  return { along: Math.max(pullOf(sum.eased, at) / along, pullOf(sum.stress, at) / (along * plastic.bendOver)), split: Math.max(acrossLayers(sum.eased, at, axis) / across, acrossLayers(sum.stress, at, axis) / (across * plastic.bendOver)) };
}

export function bendsOf(sum: Felt): boolean {
  let pull = 0;
  let squash = 0;
  for (let node = 0; node < sum.counts.length; node += 1) {
    if (sum.counts[node] === 0) continue;
    const [first, , third] = principal(sum.stress, node * 6);
    pull = Math.max(pull, first);
    squash = Math.max(squash, -third);
  }
  return squash > pull * 0.5;
}

export function closest(sum: Felt, axis: 0 | 1 | 2, bends: boolean): Close {
  const along = bends ? plastic.along.bend * plastic.barEase : plastic.along.most;
  const across = bends ? plastic.across.bend * plastic.barEase : plastic.across.most;
  let least = 0;
  let most = 0;
  let tip = 0;
  let by: "layers" | "plastic" = "plastic";
  for (let node = 0; node < sum.counts.length; node += 1) {
    if (sum.counts[node] === 0) continue;
    const near = nearOf(sum, node, axis);
    if (Math.max(near.along, near.split) > least) {
      least = Math.max(near.along, near.split);
      tip = node;
      by = near.split > near.along ? "layers" : "plastic";
    }
    most = Math.max(most, pullOf(sum.eased, node * 6) / along, acrossLayers(sum.eased, node * 6, axis) / across, pullOf(sum.stress, node * 6) / (plastic.along.bend * plastic.sharp), acrossLayers(sum.stress, node * 6, axis) / (plastic.across.bend * plastic.sharp));
  }
  return { low: 1 / Math.max(1e-9, least), high: 1 / Math.max(1e-9, most), tip, by };
}

function spotOf(sum: Sum, node: number): { at: V3; cell: V3 } {
  const { n, h, origin } = sum.lattice;
  const grid = sum.mesh.nodeOf.indexOf(node);
  const cell: V3 = [grid % (n[0] + 1), Math.floor(grid / (n[0] + 1)) % (n[1] + 1), Math.floor(grid / ((n[0] + 1) * (n[1] + 1)))];
  return { cell, at: [origin[0] + cell[0] * h[0], origin[1] + cell[1] * h[1], origin[2] + cell[2] * h[2]] };
}

function besideOf(sum: Sum, cell: V3): { cell: V3; full: number }[] {
  const { n } = sum.lattice;
  const out: { cell: V3; full: number }[] = [];
  for (let corner = 0; corner < 8; corner += 1) {
    const at: V3 = [cell[0] - (corner & 1), cell[1] - ((corner >> 1) & 1), cell[2] - (corner >> 2)];
    const inside = at.every((one, k) => one >= 0 && one < (n[k] as number));
    out.push({ cell: at, full: inside ? (sum.full[cellIndex(n, at[0], at[1], at[2])] as number) : 0 });
  }
  return out;
}

export function tooThin(sum: Sum, skin: Skin, rest: Mat, node: number): number | null {
  const back = rigidInverse(rest);
  const local = apply(back, spotOf(sum, node).at);
  let best: { at: V3; into: V3; far: number } | null = null;
  const corners = (tri: number) => [0, 1, 2].map((k) => cornerOf(skin, tri + k)) as [V3, V3, V3];
  for (let tri = 0; tri < skin.indices.length; tri += 3) {
    const [a, b, c] = corners(tri);
    const at = nearestOn(local, a, b, c);
    const far = length(sub(at, local));
    if (best !== null && far >= best.far) continue;
    const facing = unit(cross(sub(b, a), sub(c, a)));
    best = { at, into: [-facing[0], -facing[1], -facing[2]], far };
  }
  if (best === null) return null;
  const from: V3 = [0, 1, 2].map((k) => ((best as { at: V3 }).at[k] as number) + ((best as { into: V3 }).into[k] as number) * 0.01) as V3;
  let thick = Infinity;
  for (let tri = 0; tri < skin.indices.length; tri += 3) {
    const [a, b, c] = corners(tri);
    const hit = rayTriangle(from, best.into, a, b, c);
    if (hit !== null) thick = Math.min(thick, hit + 0.01);
  }
  const world = direction(rest, best.into);
  const axis = [0, 1, 2].find((k) => Math.abs(world[k] as number) > 0.999);
  const across = axis === undefined ? Math.max(...sum.lattice.h) : (sum.lattice.h[axis] as number);
  const least = axis === undefined ? snapLimits.sloping : Math.abs(thick / across - Math.round(thick / across)) < 0.05 ? 0.9 : snapLimits.thin;
  return thick < across * least ? thick : null;
}

function hotNodes(sum: Sum, most: number): number[] {
  const hot: number[] = [];
  for (let node = 0; node < sum.counts.length; node += 1) {
    if (sum.counts[node] === 0) continue;
    const near = nearOf(sum, node, 2);
    if (Math.max(near.along, near.split) > most * snapLimits.hot) hot.push(node);
  }
  const every = Math.max(1, Math.floor(hot.length / snapLimits.looks));
  return hot.filter((_node, at) => at % every === 0);
}

function turnsIn(sum: Sum, cell: V3): boolean {
  const beside = besideOf(sum, cell);
  return [0, 1, 2].some((axis) => {
    const posts = [0, 1, 2, 3].map((one) => Math.max(...beside.filter((_cell, at) => ((at >> ((axis + 1) % 3)) & 1) + 2 * ((at >> ((axis + 2) % 3)) & 1) === one).map((found) => found.full)));
    return posts.filter((full) => full > 0.9).length === 3 && posts.some((full) => full < 0.1);
  });
}

function farFrom(tris: Float32Array, rest: Mat, at: V3): number {
  let far = Infinity;
  for (let from = 0; from < tris.length; from += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => apply(rest, [tris[from + k] as number, tris[from + k + 1] as number, tris[from + k + 2] as number])) as [V3, V3, V3];
    far = Math.min(far, length(sub(at, nearestOn(at, a, b, c))));
  }
  return far;
}

function whereOf(sum: Sum, node: number, marks: Marks, all: Faces, made: Made): { at: V3; words: string } {
  const { at, cell } = spotOf(sum, node);
  const brick = Math.max(...sum.lattice.h);
  const inner = besideOf(sum, cell).every((one) => one.full > 0.6);
  let corner = false;
  for (let z = -2; z <= 2; z += 1) for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2 && !corner; x += 1) corner = turnsIn(sum, [cell[0] + x, cell[1] + y, cell[2] + z]);
  const local = apply(rigidInverse(made.rest), at);
  let best: { face: number; far: number } = { face: 0, far: Infinity };
  let hole: { across: number; far: number } | null = null;
  all.faces.forEach((face, id) => {
    let far = Infinity;
    for (const tri of face.tris) {
      const [a, b, c] = [0, 1, 2].map((k) => cornerOf(all.skin, tri * 3 + k)) as [V3, V3, V3];
      far = Math.min(far, length(sub(local, nearestOn(local, a, b, c))));
    }
    if (far < best.far) best = { face: id, far };
    if (face.kind === "hole" && far < Math.max(brick * 2.2, 2.2) && (hole === null || far < hole.far)) hole = { across: face.across, far };
  });
  const from = Math.min(...marks.held.map((patch) => farFrom(patch.tris, made.rest, at)));
  const gap = from <= brick * 1.6 ? "right by where it's held" : `${Math.round(from)} mm from where it's held`;
  const near = hole as { across: number } | null;
  const face = all.faces[best.face] as Face;
  const curved = all.faces.some((one) => one.kind === "round" && one.inward && one.tris.some((tri) => length(sub(local, nearestOn(local, cornerOf(all.skin, tri * 3), cornerOf(all.skin, tri * 3 + 1), cornerOf(all.skin, tri * 3 + 2)))) < brick * 1.6));
  const place = near !== null ? `at the edge of the ${Number(near.across.toFixed(1))} mm hole` : corner || curved ? "in the inside corner" : inner ? "inside it" : `on ${faceWords(all, best.face, direction(made.rest, face.normal)).replace(/,.*$/, "")}`;
  return { at, words: `${place}, ${gap}` };
}

export function turnsOf(m: Mat): V3 {
  const deg = (value: number) => Math.round(((value * 180) / Math.PI) * 100) / 100 + 0;
  const down = Math.max(-1, Math.min(1, -(m[2] as number)));
  const y = Math.asin(down);
  if (Math.abs(down) > 0.999999) return [deg(Math.atan2(-(m[9] as number), m[5] as number)), deg(y), 0];
  return [deg(Math.atan2(m[6] as number, m[10] as number)), deg(y), deg(Math.atan2(m[1] as number, m[0] as number))];
}

function standing(skin: Skin, pose: Mat): { low: number; middle: [number, number]; sits: number; hangs: number } {
  const points: V3[] = [];
  let low = Infinity;
  const min = [Infinity, Infinity];
  const max = [-Infinity, -Infinity];
  for (let at = 0; at < skin.positions.length; at += 3) {
    const p = apply(pose, [skin.positions[at] as number, skin.positions[at + 1] as number, skin.positions[at + 2] as number]);
    points.push(p);
    low = Math.min(low, p[2]);
    for (let k = 0; k < 2; k += 1) {
      min[k] = Math.min(min[k] as number, p[k] as number);
      max[k] = Math.max(max[k] as number, p[k] as number);
    }
  }
  let sits = 0;
  let hangs = 0;
  for (let tri = 0; tri < skin.indices.length; tri += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => points[skin.indices[tri + k] as number]) as [V3, V3, V3];
    const facing = cross(sub(b, a), sub(c, a));
    const area = length(facing);
    if (area < 1e-9 || facing[2] / area > -0.7072) continue;
    if (Math.max(a[2], b[2], c[2]) < low + 0.05) sits += area / 2;
    else if (Math.min(a[2], b[2], c[2]) > low + 0.8) hangs += area / 2;
  }
  return { low, middle: [((min[0] as number) + (max[0] as number)) / 2, ((min[1] as number) + (max[1] as number)) / 2], sits, hangs };
}

function waysOf(sum: Sum, made: Made, skin: Skin, bends: boolean, spread: number): WayUp[] {
  const now = standing(skin, made.rest);
  const out: WayUp[] = [];
  for (const [id, axis, about] of [["now", 2, "z"], ["side", 0, "y"], ["over", 1, "x"]] as const) {
    const close = closest(sum, axis, bends);
    const range = { low: close.low / spread, high: close.high * spread };
    if (id === "now") {
      out.push({ id, ...range, turn: null, at: null, pose: made.rest, hangs: now.hangs });
      continue;
    }
    const tried = [90, -90].map((degrees) => {
      const turned = multiply(rotation(about, degrees), made.rest);
      return { turned, stood: standing(skin, turned) };
    });
    const best = tried.sort((a, b) => a.stood.hangs - a.stood.sits - (b.stood.hangs - b.stood.sits))[0] as (typeof tried)[number];
    const turn = turnsOf(best.turned);
    const fresh = standing(skin, turnedBy(turn));
    const at: V3 = [now.middle[0] - fresh.middle[0], now.middle[1] - fresh.middle[1], -fresh.low].map((one) => Math.round(one * 100) / 100) as V3;
    out.push({ id, ...range, turn, at, pose: placed(at, turn), hangs: best.stood.hangs });
  }
  return out;
}

export function finer(from: { positions: ArrayLike<number>; normals: ArrayLike<number>; indices: ArrayLike<number> }, edge: number, most: number): { positions: number[]; normals: number[]; indices: number[] } {
  const positions = Array.from(from.positions);
  const normals = Array.from(from.normals);
  let indices = Array.from(from.indices);
  for (let turn = 0; turn < 8 && indices.length / 3 < most / 2; turn += 1) {
    const halves = new Map<number, number>();
    const next: number[] = [];
    const count = positions.length / 3;
    let split = false;
    const middle = (a: number, b: number): number | null => {
      const far = Math.hypot((positions[a * 3] as number) - (positions[b * 3] as number), (positions[a * 3 + 1] as number) - (positions[b * 3 + 1] as number), (positions[a * 3 + 2] as number) - (positions[b * 3 + 2] as number));
      if (far <= edge) return null;
      const key = Math.min(a, b) * count + Math.max(a, b);
      const held = halves.get(key);
      if (held !== undefined) return held;
      const made = positions.length / 3;
      for (let k = 0; k < 3; k += 1) {
        positions.push(((positions[a * 3 + k] as number) + (positions[b * 3 + k] as number)) / 2);
        normals.push(((normals[a * 3 + k] as number) + (normals[b * 3 + k] as number)) / 2);
      }
      halves.set(key, made);
      split = true;
      return made;
    };
    for (let tri = 0; tri < indices.length; tri += 3) {
      const [a, b, c] = [indices[tri], indices[tri + 1], indices[tri + 2]] as [number, number, number];
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      const cuts = [ab, bc, ca].filter((one) => one !== null).length;
      if (cuts === 0) next.push(a, b, c);
      else if (cuts === 3) next.push(a, ab as number, ca as number, b, bc as number, ab as number, c, ca as number, bc as number, ab as number, bc as number, ca as number);
      else {
        const [p, q, r, pq, qr] = ab !== null && (bc !== null || cuts === 1) ? [a, b, c, ab, bc] : bc !== null ? [b, c, a, bc, ca] : [c, a, b, ca as number, ab];
        if (qr === null) next.push(p, pq as number, r, pq as number, q, r);
        else next.push(pq as number, q, qr, p, pq as number, qr, p, qr, r);
      }
    }
    indices = next;
    if (!split) break;
  }
  return { positions, normals, indices };
}

function lookOf(sum: Sum, made: Made, drawn: { positions: Float32Array; normals: Float32Array; indices: Uint32Array }, bow: Bow | null): Look {
  const { lattice, mesh } = sum;
  const { n, h, origin } = lattice;
  const size = [0, 1, 2].map((k) => (made.max[k] as number) - (made.min[k] as number));
  const fine = finer(drawn, Math.max(Math.max(...size) / 40, Math.max(...h)), snapLimits.drawn);
  const count = fine.positions.length / 3;
  const moves = new Float32Array(count * 3);
  const near = new Float32Array(count);
  const back = rigidInverse(made.rest);
  const heat = new Float32Array(mesh.nodes);
  let furthest = 0;
  for (let node = 0; node < mesh.nodes; node += 1) {
    const close = nearOf(sum, node, 2);
    heat[node] = Math.max(close.along, close.split, bow === null ? 0 : 1 / bow.low);
    if (bow !== null) furthest = Math.max(furthest, Math.hypot(bow.moves[node * 3] as number, bow.moves[node * 3 + 1] as number, bow.moves[node * 3 + 2] as number));
  }
  const shape = bow === null ? sum.moves : bow.moves.map((one) => (one * sum.droop) / Math.max(1e-12, furthest));
  for (let at = 0; at < count; at += 1) {
    const world = apply(made.rest, [fine.positions[at * 3] as number, fine.positions[at * 3 + 1] as number, fine.positions[at * 3 + 2] as number]);
    const spot = [0, 1, 2].map((k) => ((world[k] as number) - (origin[k] as number)) / (h[k] as number));
    const base = spot.map((one, k) => Math.max(0, Math.min((n[k] as number) - 1, Math.floor(one))));
    let total = 0;
    const move: V3 = [0, 0, 0];
    for (let wide = 0; wide < 2 && total === 0; wide += 1) {
      for (let z = -wide; z <= 1 + wide; z += 1) for (let y = -wide; y <= 1 + wide; y += 1) for (let x = -wide; x <= 1 + wide; x += 1) {
        const place = [(base[0] as number) + x, (base[1] as number) + y, (base[2] as number) + z] as V3;
        if (place.some((one, k) => one < 0 || one > (n[k] as number))) continue;
        const node = mesh.nodeOf[place[0] + (n[0] + 1) * (place[1] + (n[1] + 1) * place[2])] as number;
        if (node < 0) continue;
        const weight = place.reduce((sum, one, k) => sum * Math.max(wide === 0 ? 0 : 0.02, 1 - Math.abs(one - (spot[k] as number))), 1) + 1e-6;
        total += weight;
        near[at] = (near[at] as number) + weight * (heat[node] as number);
        for (let k = 0; k < 3; k += 1) move[k] = (move[k] as number) + weight * (shape[node * 3 + k] as number);
      }
    }
    if (total === 0) continue;
    near[at] = (near[at] as number) / total;
    const local = direction(back, [move[0] / total, move[1] / total, move[2] / total]);
    moves.set(local, at * 3);
  }
  return { positions: Float32Array.from(fine.positions), normals: Float32Array.from(fine.normals), indices: Uint32Array.from(fine.indices), moves, near };
}

export function usedBy(volume: number, area: number, walls: number): number {
  const shell = Math.min(volume, area * walls * plastic.line);
  return shell + (volume - shell) * plastic.infill;
}

function plainOf(skin: { positions: Float32Array; indices: Uint32Array }, long: number): Plain | null {
  if (skin.indices.length / 3 > snapLimits.drawn) return null;
  const fine = finer({ ...skin, normals: skin.positions }, long / 8, 3000);
  return { positions: Float32Array.from(fine.positions), indices: Uint32Array.from(fine.indices) };
}

type Bow = { moves: Float64Array; low: number };
type Range = { low: number; high: number };

export const tooFine = `This part has more than ${snapLimits.detail.toLocaleString("en-GB")} little flat faces, and working all of them out could be too much for a phone to hold. Try it with fewer holes, or a plainer copy.`;
const unsure = "It might bow out sideways and fold before it broke, and two goes at the sum didn't agree on how soon.";

function foldingOf(sum: Sum, breaks: number): Fold {
  return foldOf(sum.lattice, sum.mesh, sum.brick, sum.bender, sum.moves, snapLimits.far * breaks);
}

export function apartBy(first: Omit<Fold, "moves">, second: Omit<Fold, "moves">): number | null {
  const apart = Math.max(second.at / first.at, first.at / second.at);
  return first.settled && second.settled && apart <= snapLimits.spread ? apart : null;
}

function capped(range: Range, folds: Range): Range {
  return folds.low < range.low ? { low: folds.low, high: Math.min(range.high, folds.high) } : range;
}

export function* snapping(made: Made, ask: SnapAsk, draw: () => { positions: Float32Array; normals: Float32Array; indices: Uint32Array }): Generator<undefined, Snapped | Untold> {
  const bin: Bin = [];
  try {
    if (made.triangles > snapLimits.detail) return { cant: tooFine };
    const skin = skinOf(made.local);
    const all = facesOf(skin);
    const marks = marksOf(made, ask, all);
    if (marks.held.length === 0) return { cant: "Say where it's held first." };
    if (marks.push === null) return { cant: "Say where it's pushed first." };
    const rough = sumOf(made.world, made.volume, snapLimits.quick, ask.walls, marks, made.rest, bin);
    if ("cant" in rough) return rough;
    yield;
    const roughly = closest(rough, 2, bendsOf(rough));
    const first: Fold = ask.stout === true ? { at: Infinity, settled: true, moves: null } : foldingOf(rough, roughly.low);
    const size = [0, 1, 2].map((k) => (made.max[k] as number) - (made.min[k] as number));
    const answer = (sum: Sum, close: Close, bends: boolean, spread: number, where: { at: V3; words: string }): Snapped => {
      const pad = Math.max(...sum.lattice.h) * 1.5;
      return { part: made.id, low: close.low / spread, high: close.high * spread, by: close.by, folds: first.at, bends, at: where.at, box: { min: where.at.map((one) => one - pad) as V3, max: where.at.map((one) => one + pad) as V3 }, where: where.words, droop: sum.droop, long: Math.max(...size), stress: pullOf(sum.eased, close.tip * 6), ways: [], look: null, plain: null, rough: Math.min(roughly.low, first.at * plastic.home), loops: made.local.genus(), used: usedBy(made.volume, made.area, ask.walls), cells: sum.mesh.cells.length, brick: Math.max(...sum.lattice.h), spread, walls: ask.walls };
    };
    const folding = (from: Snapped, folds: Range, spread: number, at: number): Snapped => ({ ...from, ...capped(from, folds), by: "fold", folds: at, spread, where: "", at: [0, 1, 2].map((k) => ((made.min[k] as number) + (made.max[k] as number)) / 2) as V3, box: { min: made.min, max: made.max } });
    const rangeOf = (at: number, spread: number): Range => ({ low: (at * plastic.home) / spread, high: (at / plastic.home) * spread });
    if (ask.quick) {
      const quick = answer(rough, roughly, bendsOf(rough), 1, { at: [0, 0, 0], words: "" });
      const folds = rangeOf(first.at, 1);
      return folds.low < quick.low ? folding(quick, folds, 1, first.at) : quick;
    }
    yield;
    const sum = sumOf(made.world, made.volume, snapLimits.cells, ask.walls, marks, made.rest, bin);
    if ("cant" in sum) return sum;
    yield;
    const bends = bendsOf(sum);
    const close = closest(sum, 2, bends);
    const thin = [close.tip, ...hotNodes(sum, 1 / close.low)].map((node) => tooThin(sum, skin, made.rest, node)).find((one) => one !== null) ?? null;
    if (thin !== null) return { cant: `It'd be pulled hardest where it's only about ${Number(thin.toFixed(1))} mm thick, and that's too thin for this sum to see properly.` };
    const spread = Math.max(close.low / roughly.low, roughly.low / close.low);
    if (spread > snapLimits.spread) return { cant: "Two goes at the sum, one coarse and one fine, didn't agree, so there's something in this shape too small for it to see." };
    const soon = foldsSoon(first.at, close.low / spread);
    const fold = soon ? foldingOf(sum, close.low) : first;
    const agrees = soon ? apartBy(first, fold) : 1;
    if (agrees === null) return { cant: unsure };
    yield;
    const folds = rangeOf(fold.at, agrees);
    const told = answer(sum, close, bends, spread, whereOf(sum, close.tip, marks, all, made));
    const ways = waysOf(sum, made, skin, bends, spread).map((way) => ({ ...way, ...capped(way, folds) }));
    const bow = fold.moves !== null && folds.low < told.low ? { moves: fold.moves, low: folds.low } : null;
    return { ...(bow === null ? told : folding(told, folds, agrees, fold.at)), plain: plainOf(skin, Math.max(...size)), ways, look: lookOf(sum, made, draw(), bow) };
  } finally {
    for (const one of bin) {
      try {
        one.delete();
      } catch {
        continue;
      }
    }
  }
}

export function snapOf(made: Made, ask: SnapAsk, draw: () => { positions: Float32Array; normals: Float32Array; indices: Uint32Array }): Snapped | Untold {
  const steps = snapping(made, ask, draw);
  let step = steps.next();
  while (step.done !== true) step = steps.next();
  return step.value;
}
