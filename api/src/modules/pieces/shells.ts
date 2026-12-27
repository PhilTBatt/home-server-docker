export type Vec = [number, number, number];
export type Mesh = { positions: Float32Array; indices: Uint32Array };
export type Range = { first: number; count: number };
export type Pause = () => Promise<void>;

export const weldMm = 0.001;
export const pauseEvery = 40_000;
export const shellsBetween = 2_000;
export const leastShellTriangles = 4;
export const leastShellMm = 1;
export const boxSlackMm = 0.05;
export const stepsEach = 16;

export type Box = { min: Vec; max: Vec };

export function boxOf(mesh: Mesh, range: Range): Box {
  const min: Vec = [Infinity, Infinity, Infinity];
  const max: Vec = [-Infinity, -Infinity, -Infinity];
  for (let i = range.first; i < range.first + range.count; i++) {
    const at = mesh.indices[i] * 3;
    for (let axis = 0; axis < 3; axis++) {
      const value = mesh.positions[at + axis];
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }
  return { min, max };
}

export function holdsBox(outer: Box, inner: Box, slack = boxSlackMm): boolean {
  return [0, 1, 2].every((axis) => outer.min[axis] <= inner.min[axis] + slack && outer.max[axis] >= inner.max[axis] - slack);
}

function volumeOfBox(box: Box): number {
  return Math.max(0, box.max[0] - box.min[0]) * Math.max(0, box.max[1] - box.min[1]) * Math.max(0, box.max[2] - box.min[2]);
}

const mostSteps = (entries: number) => 4_096 + entries * stepsEach;

async function welded(mesh: Mesh, pause: Pause): Promise<Mesh | null> {
  const total = mesh.positions.length / 3;
  const most = mostSteps(total);
  let steps = 0;
  let size = 1024;
  while (size < total * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const keys = new Float64Array(total * 3);
  const ids = new Uint32Array(total);
  let count = 0;
  for (let point = 0; point < total; point++) {
    if (point % pauseEvery === pauseEvery - 1) await pause();
    const x = Math.round(mesh.positions[point * 3] / weldMm);
    const y = Math.round(mesh.positions[point * 3 + 1] / weldMm);
    const z = Math.round(mesh.positions[point * 3 + 2] / weldMm);
    let slot = (Math.imul(x, 73_856_093) ^ Math.imul(y, 19_349_663) ^ Math.imul(z, 83_492_791)) & (size - 1);
    while (table[slot] !== -1) {
      const held = table[slot] * 3;
      if (keys[held] === x && keys[held + 1] === y && keys[held + 2] === z) break;
      if (++steps > most) return null;
      slot = (slot + 1) & (size - 1);
    }
    if (table[slot] === -1) {
      table[slot] = count;
      keys[count * 3] = x;
      keys[count * 3 + 1] = y;
      keys[count * 3 + 2] = z;
      count += 1;
    }
    ids[point] = table[slot];
  }
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < positions.length; i++) positions[i] = keys[i] * weldMm;
  const indices = new Uint32Array(mesh.indices.length);
  for (let i = 0; i < indices.length; i++) indices[i] = ids[mesh.indices[i]];
  return { positions, indices };
}

function rootOf(parents: Uint32Array, from: number): number {
  let at = from;
  while (parents[at] !== at) {
    parents[at] = parents[parents[at]];
    at = parents[at];
  }
  return at;
}

function join(parents: Uint32Array, one: number, other: number): void {
  const a = rootOf(parents, one);
  const b = rootOf(parents, other);
  if (a !== b) parents[Math.max(a, b)] = Math.min(a, b);
}

async function joinedByEdges(mesh: Mesh, pause: Pause): Promise<Uint32Array | null> {
  const corners = mesh.indices.length;
  const most = mostSteps(corners);
  let steps = 0;
  const triangles = corners / 3;
  const parents = new Uint32Array(triangles);
  for (let t = 0; t < triangles; t++) parents[t] = t;
  let size = 1024;
  while (size < corners * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const newest = new Int32Array(corners);
  const before = new Int32Array(corners).fill(-1);
  const edges: { lows: Uint32Array; highs: Uint32Array; count: number } = { lows: new Uint32Array(corners), highs: new Uint32Array(corners), count: 0 };
  const from = (half: number) => mesh.indices[half];
  const to = (half: number) => mesh.indices[half % 3 === 2 ? half - 2 : half + 1];
  for (let half = 0; half < corners; half++) {
    if (half % pauseEvery === pauseEvery - 1) await pause();
    const low = Math.min(from(half), to(half));
    const high = Math.max(from(half), to(half));
    let slot = (Math.imul(low, 73_856_093) ^ Math.imul(high, 19_349_663)) & (size - 1);
    while (table[slot] !== -1 && (edges.lows[table[slot]] !== low || edges.highs[table[slot]] !== high)) {
      if (++steps > most) return null;
      slot = (slot + 1) & (size - 1);
    }
    if (table[slot] === -1) {
      table[slot] = edges.count;
      edges.lows[edges.count] = low;
      edges.highs[edges.count] = high;
      edges.count += 1;
      newest[table[slot]] = half;
    } else {
      before[half] = newest[table[slot]];
      newest[table[slot]] = half;
    }
  }
  const open = new Uint8Array(triangles);
  for (let edge = 0; edge < edges.count; edge++) {
    if (edge % pauseEvery === pauseEvery - 1) await pause();
    const halves: number[] = [];
    for (let half = newest[edge]; half !== -1 && halves.length < 64; half = before[half]) halves.push(half);
    if (halves.length === 1) open[Math.floor(halves[0] / 3)] = 1;
    for (const half of halves) {
      const others = halves.filter((other) => other !== half);
      const facing = others.filter((other) => from(other) === to(half));
      const [nearest] = (facing.length > 0 ? facing : others).sort((a, b) => Math.abs(a - half) - Math.abs(b - half));
      if (nearest !== undefined) join(parents, Math.floor(half / 3), Math.floor(nearest / 3));
    }
  }
  const gaping = new Uint8Array(triangles);
  for (let t = 0; t < triangles; t++) if (open[t] === 1) gaping[rootOf(parents, t)] = 1;
  const first = new Int32Array(mesh.positions.length / 3).fill(-1);
  for (let half = 0; half < corners; half++) {
    if (half % pauseEvery === pauseEvery - 1) await pause();
    const triangle = Math.floor(half / 3);
    if (gaping[rootOf(parents, triangle)] === 0) continue;
    if (first[from(half)] === -1) first[from(half)] = triangle;
    else {
      join(parents, triangle, first[from(half)]);
      gaping[rootOf(parents, triangle)] = 1;
    }
  }
  return parents;
}

export async function shellsOf(given: Mesh, most: number, pause: Pause): Promise<{ mesh: Mesh; shells: Range[]; count: number }> {
  const leftWhole = { mesh: given, shells: [{ first: 0, count: given.indices.length }], count: 1 };
  const mesh = await welded(given, pause);
  if (mesh === null) return leftWhole;
  const asOne = (count = 1) => ({ mesh, shells: [{ first: 0, count: mesh.indices.length }], count });
  const parents = await joinedByEdges(mesh, pause);
  if (parents === null) return leftWhole;
  const triangles = mesh.indices.length / 3;
  const shellOf = new Map<number, number>();
  const labels = new Uint32Array(triangles);
  const counts: number[] = [];
  for (let t = 0; t < triangles; t++) {
    if (t % pauseEvery === pauseEvery - 1) await pause();
    const root = rootOf(parents, t);
    let shell = shellOf.get(root);
    if (shell === undefined) {
      shell = counts.length;
      shellOf.set(root, shell);
      counts.push(0);
    }
    labels[t] = shell;
    counts[shell] += 1;
  }
  const starts: number[] = [];
  let at = 0;
  for (const each of counts) {
    starts.push(at);
    at += each * 3;
  }
  const fill = [...starts];
  const indices = new Uint32Array(mesh.indices.length);
  const volumes = new Float64Array(counts.length);
  for (let t = 0; t < triangles; t++) {
    if (t % pauseEvery === pauseEvery - 1) await pause();
    const shell = labels[t];
    const to = fill[shell];
    fill[shell] = to + 3;
    const [a, b, c] = [mesh.indices[t * 3], mesh.indices[t * 3 + 1], mesh.indices[t * 3 + 2]];
    indices[to] = a;
    indices[to + 1] = b;
    indices[to + 2] = c;
    const p = mesh.positions;
    volumes[shell] += (p[a * 3] * (p[b * 3 + 1] * p[c * 3 + 2] - p[b * 3 + 2] * p[c * 3 + 1]) - p[a * 3 + 1] * (p[b * 3] * p[c * 3 + 2] - p[b * 3 + 2] * p[c * 3]) + p[a * 3 + 2] * (p[b * 3] * p[c * 3 + 1] - p[b * 3 + 1] * p[c * 3])) / 6;
  }
  const sorted: Mesh = { positions: mesh.positions, indices };
  type Shell = Range & { index: number; box: Box; room: number; volume: number; big: boolean };
  const shells: Shell[] = [];
  for (const [index, each] of counts.entries()) {
    if (index % shellsBetween === shellsBetween - 1) await pause();
    const range = { first: starts[index], count: each * 3 };
    const box = boxOf(sorted, range);
    shells.push({ ...range, index, box, room: volumeOfBox(box), volume: volumes[index], big: each >= leastShellTriangles && Math.max(...[0, 1, 2].map((axis) => box.max[axis] - box.min[axis])) >= leastShellMm });
  }
  await pause();
  const outers = shells.filter((shell) => shell.big && shell.volume > 0);
  if (outers.length > most) return asOne(outers.length);
  const homes: (number | null)[] = [];
  for (const shell of shells) {
    if (shell.index % shellsBetween === shellsBetween - 1) await pause();
    const [around] = outers.includes(shell) ? [shell] : outers.filter((one) => one.room > shell.room && holdsBox(one.box, shell.box)).sort((a, b) => a.room - b.room);
    homes.push(around?.index ?? (shell.big ? shell.index : null));
  }
  const whole = shells.filter((shell) => homes[shell.index] === shell.index);
  if (whole.length < 2) return asOne();
  if (whole.length > most) return asOne(whole.length);
  const out = new Uint32Array(indices.length);
  const ranges: Range[] = [];
  let next = 0;
  for (const home of whole) {
    const first = next;
    for (const shell of shells) {
      if (homes[shell.index] !== home.index) continue;
      out.set(indices.subarray(shell.first, shell.first + shell.count), next);
      next += shell.count;
    }
    ranges.push({ first, count: next - first });
  }
  return { mesh: { positions: mesh.positions, indices: out.slice(0, next) }, shells: ranges, count: ranges.length };
}

export type StlRefusal = "too big" | "broken";

export async function readStl(bytes: Buffer, mostTriangles: number, pause: Pause): Promise<Mesh | StlRefusal> {
  const count = bytes.length >= 84 ? bytes.readUInt32LE(80) : 0;
  if (bytes.length >= 84 && 84 + count * 50 === bytes.length) {
    if (count === 0) return "broken";
    if (count > mostTriangles) return "too big";
    const positions = new Float32Array(count * 9);
    for (let t = 0; t < count; t++) {
      if (t % pauseEvery === pauseEvery - 1) await pause();
      const base = 84 + t * 50 + 12;
      for (let i = 0; i < 9; i++) {
        const value = bytes.readFloatLE(base + i * 4);
        if (!Number.isFinite(value) || Math.abs(value) > 1e6) return "broken";
        positions[t * 9 + i] = value;
      }
    }
    return loose(positions);
  }
  const numbers = new Float32Array(mostTriangles * 9);
  let at = 0;
  let from = 0;
  let lines = 0;
  while (from < bytes.length) {
    if (++lines % pauseEvery === 0) await pause();
    const newline = bytes.indexOf(0x0a, from);
    const end = newline === -1 ? bytes.length : newline;
    if (end - from <= 400) {
      const line = bytes.toString("latin1", from, end).trim();
      if (/^vertex\s/i.test(line)) {
        const values = line.split(/\s+/).slice(1).map(Number);
        if (values.length !== 3 || !values.every((one) => Number.isFinite(one) && Math.abs(one) <= 1e6)) return "broken";
        if (at + 3 > numbers.length) return "too big";
        numbers.set(values, at);
        at += 3;
      }
    }
    from = end + 1;
  }
  return at === 0 || at % 9 !== 0 ? "broken" : loose(numbers.slice(0, at));
}

function loose(positions: Float32Array): Mesh {
  const indices = new Uint32Array(positions.length / 3);
  for (let i = 0; i < indices.length; i++) indices[i] = i;
  return { positions, indices };
}

export const turnSteps = 72;

export type Lie = { size: Vec; yaw: number; middle: Vec };

export async function trueSize(mesh: Mesh, range: Range, pause: Pause): Promise<Lie> {
  const best = new Float64Array(turnSteps).fill(-Infinity);
  const corner = new Float64Array(turnSteps * 2);
  const turns = Array.from({ length: turnSteps }, (_, index) => [Math.cos((index * 2 * Math.PI) / turnSteps), Math.sin((index * 2 * Math.PI) / turnSteps)] as const);
  let low = Infinity;
  let high = -Infinity;
  for (let i = range.first; i < range.first + range.count; i++) {
    if ((i - range.first) % 12_000 === 11_999) await pause();
    const at = mesh.indices[i] * 3;
    const x = mesh.positions[at];
    const y = mesh.positions[at + 1];
    const z = mesh.positions[at + 2];
    if (z < low) low = z;
    if (z > high) high = z;
    for (let k = 0; k < turnSteps; k++) {
      const reach = x * turns[k][0] + y * turns[k][1];
      if (reach > best[k]) {
        best[k] = reach;
        corner[k * 2] = x;
        corner[k * 2 + 1] = y;
      }
    }
  }
  let least = Infinity;
  let found = { long: 0, short: 0, yaw: 0, x: 0, y: 0 };
  for (let half = 0; half < 180; half++) {
    const angle = (half * Math.PI) / 360;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let [minU, maxU, minV, maxV] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 0; k < turnSteps; k++) {
      const u = corner[k * 2] * c + corner[k * 2 + 1] * s;
      const v = corner[k * 2 + 1] * c - corner[k * 2] * s;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const area = (maxU - minU) * (maxV - minV);
    if (area < least * (1 - 1e-6)) {
      least = area;
      const [u, v] = [(minU + maxU) / 2, (minV + maxV) / 2];
      const along = maxU - minU >= maxV - minV;
      found = { long: Math.max(maxU - minU, maxV - minV), short: Math.min(maxU - minU, maxV - minV), yaw: half / 2 + (along ? 0 : 90), x: u * c - v * s, y: u * s + v * c };
    }
  }
  const tidy = (value: number) => Math.round(value * 10) / 10;
  return { size: [tidy(found.long), tidy(found.short), tidy(high - low)], yaw: found.yaw, middle: [found.x, found.y, (low + high) / 2] };
}
