import type { OutlineLayer } from "./types.js";

export type Mesh = { positions: Float32Array; indices: Uint32Array };
export const layersMost = 26;
export const pointsMost = 90;
export const loopsMost = 24;

function simplify(points: number[], tolerance: number): number[] {
  const count = points.length / 2;
  if (count < 4) return points;
  const keep = new Uint8Array(count);
  let far = 0;
  let furthest = -1;
  for (let i = 1; i < count; i += 1) {
    const gap = Math.hypot((points[i * 2] as number) - (points[0] as number), (points[i * 2 + 1] as number) - (points[1] as number));
    if (gap > furthest) {
      furthest = gap;
      far = i;
    }
  }
  keep[0] = 1;
  keep[far] = 1;
  const stack: [number, number][] = [[0, far], [far, count]];
  while (stack.length > 0) {
    const [from, to] = stack.pop() as [number, number];
    const ax = points[from * 2] as number;
    const ay = points[from * 2 + 1] as number;
    const bx = points[(to % count) * 2] as number;
    const by = points[(to % count) * 2 + 1] as number;
    const long = Math.hypot(bx - ax, by - ay) || 1e-9;
    let most = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i += 1) {
      const gap = Math.abs(((points[i * 2] as number) - ax) * (by - ay) - ((points[i * 2 + 1] as number) - ay) * (bx - ax)) / long;
      if (gap > most) {
        most = gap;
        at = i;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    stack.push([from, at], [at, to]);
  }
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) if (keep[i] === 1) out.push(points[i * 2] as number, points[i * 2 + 1] as number);
  if (out.length < 8) return out;
  const [x, y, nx, ny] = out as [number, number, number, number];
  const [px, py] = out.slice(-2) as [number, number];
  const gap = Math.abs((x - px) * (ny - py) - (y - py) * (nx - px)) / (Math.hypot(nx - px, ny - py) || 1e-9);
  return gap <= tolerance ? out.slice(2) : out;
}

export function areaOf(loop: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < loop.length; i += 2) {
    const j = (i + 2) % loop.length;
    sum += (loop[i] as number) * (loop[j + 1] as number) - (loop[j] as number) * (loop[i + 1] as number);
  }
  return sum / 2;
}

function chained(segments: number[], grid: number): number[][] {
  const count = segments.length / 4;
  const key = (x: number, y: number) => `${Math.round(x / grid)},${Math.round(y / grid)}`;
  const starts = new Map<string, number[]>();
  for (let i = 0; i < count; i += 1) {
    const at = key(segments[i * 4] as number, segments[i * 4 + 1] as number);
    const list = starts.get(at);
    if (list === undefined) starts.set(at, [i]);
    else list.push(i);
  }
  const used = new Uint8Array(count);
  const loops: number[][] = [];
  for (let first = 0; first < count; first += 1) {
    if (used[first] === 1) continue;
    const loop: number[] = [];
    const home = key(segments[first * 4] as number, segments[first * 4 + 1] as number);
    let at = first;
    for (;;) {
      used[at] = 1;
      loop.push(segments[at * 4] as number, segments[at * 4 + 1] as number);
      const end = key(segments[at * 4 + 2] as number, segments[at * 4 + 3] as number);
      if (end === home) break;
      const next = (starts.get(end) ?? []).find((one) => used[one] === 0);
      if (next === undefined) break;
      at = next;
    }
    if (loop.length >= 6) loops.push(loop);
  }
  return loops;
}

export function slices(mesh: Mesh, first: number, count: number, layers: number, size: number): OutlineLayer[] {
  const { positions, indices } = mesh;
  let low = Infinity;
  let high = -Infinity;
  for (let i = first; i < first + count; i += 1) {
    const z = positions[(indices[i] as number) * 3 + 2] as number;
    if (z < low) low = z;
    if (z > high) high = z;
  }
  if (!(high > low)) return [];
  const step = (high - low) / layers;
  const found: number[][] = Array.from({ length: layers }, () => []);
  for (let i = first; i < first + count; i += 3) {
    const at = [indices[i] as number, indices[i + 1] as number, indices[i + 2] as number].map((one) => [positions[one * 3] as number, positions[one * 3 + 1] as number, positions[one * 3 + 2] as number] as const);
    const zs = at.map((one) => one[2]);
    const from = Math.max(0, Math.ceil((Math.min(...zs) - low) / step - 0.5));
    const to = Math.min(layers - 1, Math.floor((Math.max(...zs) - low) / step - 0.5));
    for (let layer = from; layer <= to; layer += 1) {
      const z = low + (layer + 0.5) * step;
      let up: [number, number] | null = null;
      let down: [number, number] | null = null;
      for (let side = 0; side < 3; side += 1) {
        const a = at[side] as readonly [number, number, number];
        const b = at[(side + 1) % 3] as readonly [number, number, number];
        if (a[2] >= z === b[2] >= z) continue;
        const f = (z - a[2]) / (b[2] - a[2]);
        const spot: [number, number] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
        if (b[2] >= z) up = spot;
        else down = spot;
      }
      if (up !== null && down !== null && (up[0] !== down[0] || up[1] !== down[1])) (found[layer] as number[]).push(down[0], down[1], up[0], up[1]);
    }
  }
  const near = (value: number) => Math.round(value * 10) / 10;
  return found.flatMap((segments, layer) => {
    const loops = chained(segments, size / 20_000)
      .map((loop) => {
        let tolerance = size / 400;
        let kept = simplify(loop, tolerance);
        while (kept.length / 2 > pointsMost) kept = simplify(loop, (tolerance *= 1.6));
        return kept.map(near);
      })
      .filter((loop) => loop.length >= 6 && Math.abs(areaOf(loop)) > (size * size) / 40_000)
      .sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a)))
      .slice(0, loopsMost);
    return loops.length === 0 ? [] : [{ z: near(low + (layer + 1) * step), loops }];
  });
}

export function lumps(mesh: Mesh, grid: number): Mesh & { first: number[]; count: number[] } {
  const corners = new Map<string, number>();
  const total = mesh.positions.length / 3;
  const same = new Uint32Array(total);
  for (let i = 0; i < total; i += 1) {
    const key = `${Math.round((mesh.positions[i * 3] as number) / grid)},${Math.round((mesh.positions[i * 3 + 1] as number) / grid)},${Math.round((mesh.positions[i * 3 + 2] as number) / grid)}`;
    const known = corners.get(key);
    if (known === undefined) corners.set(key, i);
    same[i] = known ?? i;
  }
  const root = Uint32Array.from({ length: total }, (_, i) => i);
  const top = (at: number): number => {
    let one = at;
    while (root[one] !== one) {
      root[one] = root[root[one] as number] as number;
      one = root[one] as number;
    }
    return one;
  };
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = top(same[mesh.indices[i] as number] as number);
    for (const other of [1, 2]) root[top(same[mesh.indices[i + other] as number] as number)] = a;
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const at = top(same[mesh.indices[i] as number] as number);
    const list = groups.get(at);
    if (list === undefined) groups.set(at, [i]);
    else list.push(i);
  }
  const ordered = [...groups.values()].sort((a, b) => b.length - a.length);
  const indices = new Uint32Array(mesh.indices.length);
  const first: number[] = [];
  const count: number[] = [];
  let at = 0;
  for (const group of ordered) {
    first.push(at);
    count.push(group.length * 3);
    for (const triangle of group) for (let corner = 0; corner < 3; corner += 1) indices[at++] = mesh.indices[triangle + corner] as number;
  }
  return { positions: mesh.positions, indices, first, count };
}

export function readStl(bytes: Buffer, most: number): Mesh | "too big" | null {
  const count = bytes.length >= 84 ? bytes.readUInt32LE(80) : 0;
  if (bytes.length >= 84 && 84 + count * 50 === bytes.length) {
    if (count > most) return "too big";
    const positions = new Float32Array(count * 9);
    for (let i = 0; i < count; i += 1) for (let one = 0; one < 9; one += 1) positions[i * 9 + one] = bytes.readFloatLE(84 + i * 50 + 12 + one * 4);
    return positions.every(Number.isFinite) && count > 0 ? { positions, indices: Uint32Array.from({ length: count * 3 }, (_, i) => i) } : null;
  }
  if (!/^\s*solid\b/.test(bytes.toString("latin1", 0, 80))) return null;
  const found: number[] = [];
  for (const line of bytes.toString("latin1").matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) {
    found.push(Number(line[1]), Number(line[2]), Number(line[3]));
    if (found.length > most * 9) return "too big";
  }
  return found.length === 0 || found.length % 9 !== 0 || !found.every(Number.isFinite) ? null : { positions: Float32Array.from(found), indices: Uint32Array.from({ length: found.length / 3 }, (_, i) => i) };
}
