export type Mesh3 = { positions: Float32Array; normals: Float32Array; indices: Uint32Array };
export type Book = { data: Float32Array; width: number; height: number; low: [number, number, number]; cell: number; size: [number, number, number]; start: number; count: number };

export const edgeDegrees = 30;
export const bookWidth = 512;
const mostCells = 16000;
const mostInCell = 24;

type Edge = { a: number; b: number; m: [number, number, number]; hollow: boolean };

export function edgesOf(mesh: Mesh3): { spots: Float32Array; edges: Edge[] } {
  const { positions, indices } = mesh;
  const count = positions.length / 3;
  let span = 0;
  for (let at = 0; at < positions.length; at += 1) span = Math.max(span, Math.abs(positions[at] as number));
  const grain = Math.max(span * 1e-6, 1e-7);
  const known = new Map<string, number>();
  const weld = new Uint32Array(count);
  const spots: number[] = [];
  for (let at = 0; at < count; at += 1) {
    const key = `${Math.round((positions[at * 3] as number) / grain)},${Math.round((positions[at * 3 + 1] as number) / grain)},${Math.round((positions[at * 3 + 2] as number) / grain)}`;
    let found = known.get(key);
    if (found === undefined) {
      found = spots.length / 3;
      known.set(key, found);
      spots.push(positions[at * 3] as number, positions[at * 3 + 1] as number, positions[at * 3 + 2] as number);
    }
    weld[at] = found;
  }
  const sides = new Map<string, { a: number; b: number; n: [number, number, number]; c: number }>();
  const edges: Edge[] = [];
  const sharp = Math.cos((edgeDegrees * Math.PI) / 180);
  for (let f = 0; f + 2 < indices.length; f += 3) {
    const v = [weld[indices[f] as number] as number, weld[indices[f + 1] as number] as number, weld[indices[f + 2] as number] as number];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    const p = v.map((one) => [spots[one * 3] as number, spots[one * 3 + 1] as number, spots[one * 3 + 2] as number]);
    const [a, b, c] = p as [number[], number[], number[]];
    const u = [0, 1, 2].map((k) => (b[k] as number) - (a[k] as number)) as [number, number, number];
    const w = [0, 1, 2].map((k) => (c[k] as number) - (a[k] as number)) as [number, number, number];
    const n: [number, number, number] = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const long = Math.hypot(n[0], n[1], n[2]);
    if (long < 1e-14) continue;
    for (const k of [0, 1, 2] as const) n[k] /= long;
    for (let side = 0; side < 3; side += 1) {
      const from = v[side] as number;
      const to = v[(side + 1) % 3] as number;
      const other = v[(side + 2) % 3] as number;
      const back = sides.get(`${to},${from}`);
      if (back === undefined) {
        sides.set(`${from},${to}`, { a: from, b: to, n, c: other });
        continue;
      }
      sides.delete(`${to},${from}`);
      if (back.n[0] * n[0] + back.n[1] * n[1] + back.n[2] * n[2] > sharp) continue;
      const m: [number, number, number] = [back.n[0] + n[0], back.n[1] + n[1], back.n[2] + n[2]];
      const size = Math.hypot(m[0], m[1], m[2]);
      if (size < 1e-6) continue;
      const lean = [0, 1, 2].reduce((sum, k) => sum + ((spots[other * 3 + k] as number) - (spots[from * 3 + k] as number)) * (back.n[k] as number), 0);
      edges.push({ a: from, b: to, m: [m[0] / size, m[1] / size, m[2] / size], hollow: lean > 0 });
    }
  }
  return { spots: new Float32Array(spots), edges };
}

export function bookOf(mesh: Mesh3, reach: number): Book {
  const { spots, edges } = edgesOf(mesh);
  const low: [number, number, number] = [Infinity, Infinity, Infinity];
  const high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let at = 0; at < mesh.positions.length; at += 3) for (const k of [0, 1, 2] as const) {
    low[k] = Math.min(low[k], mesh.positions[at + k] as number);
    high[k] = Math.max(high[k], mesh.positions[at + k] as number);
  }
  for (const k of [0, 1, 2] as const) {
    low[k] -= reach * 0.5;
    high[k] += reach * 0.5;
  }
  const span = [0, 1, 2].map((k) => (high[k] as number) - (low[k] as number)) as [number, number, number];
  const cell = Math.max(reach * 1.5, Math.cbrt((span[0] * span[1] * span[2]) / mostCells));
  const size = span.map((one) => Math.max(1, Math.ceil(one / cell))) as [number, number, number];
  const cells: number[][] = Array.from({ length: size[0] * size[1] * size[2] }, () => []);
  const joins = new Map<number, number[]>();
  edges.forEach((edge, at) => {
    for (const end of [edge.a, edge.b]) joins.set(end, [...(joins.get(end) ?? []), at]);
  });
  const way = (edge: Edge): [number, number, number] => {
    const d = [0, 1, 2].map((k) => (spots[edge.b * 3 + k] as number) - (spots[edge.a * 3 + k] as number)) as [number, number, number];
    const long = Math.hypot(d[0], d[1], d[2]) || 1;
    return [d[0] / long, d[1] / long, d[2] / long];
  };
  const ways = edges.map(way);
  const leanAt = (at: number, end: number): [number, number, number] => {
    const own = edges[at] as Edge;
    const mine = ways[at] as [number, number, number];
    const sum: [number, number, number] = [0, 0, 0];
    for (const other of joins.get(end) ?? []) {
      const one = edges[other] as Edge;
      const theirs = ways[other] as [number, number, number];
      if (one.hollow !== own.hollow || Math.abs(mine[0] * theirs[0] + mine[1] * theirs[1] + mine[2] * theirs[2]) < 0.8) continue;
      for (const k of [0, 1, 2] as const) sum[k] += one.m[k];
    }
    const long = Math.hypot(sum[0], sum[1], sum[2]);
    return long < 1e-6 ? own.m : [sum[0] / long, sum[1] / long, sum[2] / long];
  };
  edges.forEach((edge, at) => {
    const a = [0, 1, 2].map((k) => spots[edge.a * 3 + k] as number);
    const b = [0, 1, 2].map((k) => spots[edge.b * 3 + k] as number);
    const from = [0, 1, 2].map((k) => Math.max(0, Math.floor((Math.min(a[k] as number, b[k] as number) - reach - (low[k] as number)) / cell)));
    const to = [0, 1, 2].map((k) => Math.min((size[k] as number) - 1, Math.floor((Math.max(a[k] as number, b[k] as number) + reach - (low[k] as number)) / cell)));
    const long = Math.hypot(...[0, 1, 2].map((k) => (b[k] as number) - (a[k] as number))) || 1;
    const near = reach + cell * 0.87;
    for (let z = from[2] as number; z <= (to[2] as number); z += 1) for (let y = from[1] as number; y <= (to[1] as number); y += 1) for (let x = from[0] as number; x <= (to[0] as number); x += 1) {
      const mid = [low[0] + (x + 0.5) * cell, low[1] + (y + 0.5) * cell, low[2] + (z + 0.5) * cell];
      const along = Math.max(0, Math.min(1, [0, 1, 2].reduce((sum, k) => sum + ((mid[k] as number) - (a[k] as number)) * ((b[k] as number) - (a[k] as number)), 0) / (long * long)));
      const off = Math.hypot(...[0, 1, 2].map((k) => (mid[k] as number) - (a[k] as number) - along * ((b[k] as number) - (a[k] as number))));
      const held = cells[(z * (size[1] as number) + y) * (size[0] as number) + x] as number[];
      if (off <= near && held.length < mostInCell) held.push(at);
    }
  });
  const start = Math.ceil(cells.length / 2);
  const total = start + cells.reduce((sum, one) => sum + one.length * 3, 0);
  const height = Math.max(1, Math.ceil(total / bookWidth));
  const data = new Float32Array(bookWidth * height * 4);
  let next = start;
  const leans = edges.map((edge, at) => [leanAt(at, edge.a), leanAt(at, edge.b)] as const);
  cells.forEach((held, at) => {
    data[at * 2] = next;
    data[at * 2 + 1] = held.length;
    for (const which of held) {
      const edge = edges[which] as Edge;
      const [ma, mb] = leans[which] as (typeof leans)[number];
      const by = edge.hollow ? 2 : 1;
      data.set([spots[edge.a * 3] as number, spots[edge.a * 3 + 1] as number, spots[edge.a * 3 + 2] as number, ma[0] * by, ma[1] * by, ma[2] * by, spots[edge.b * 3] as number, spots[edge.b * 3 + 1] as number, spots[edge.b * 3 + 2] as number, mb[0] * by, mb[1] * by, mb[2] * by], next * 4);
      next += 3;
    }
  });
  return { data, width: bookWidth, height, low, cell, size, start, count: edges.length };
}
