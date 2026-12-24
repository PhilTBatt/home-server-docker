export type OutlineLayer = { n: number; z: number; loops: number[][] };
export type Outline = { v: 1; from: "gcode" | "mesh"; size: [number, number, number]; layers: OutlineLayer[] };
export type Loop = { points: number[]; area: number };

export const mostLayers = 48;
export const mostLoops = 12;
export const mostPoints = 96;
export const mostLayerNumber = 100_000;
export const mostTenths = 20_000;
export const bedSide = 256;
export const loopLeastArea = 0.2;
export const usualSlack = 0.05;
export const outlineMostBytes = 1024 * 1024;

export function areaOf(points: readonly number[]): number {
  let sum = 0;
  const count = points.length / 2;
  for (let at = 0; at < count; at++) {
    const next = (at + 1) % count;
    sum += points[at * 2] * points[next * 2 + 1] - points[next * 2] * points[at * 2 + 1];
  }
  return sum / 2;
}

function apart(points: readonly number[], from: number, to: number, slack: number, kept: Uint8Array): void {
  const waiting: [number, number][] = [[from, to]];
  const count = points.length / 2;
  while (waiting.length > 0) {
    const [first, last] = waiting.pop() as [number, number];
    const ax = points[(first % count) * 2];
    const ay = points[(first % count) * 2 + 1];
    const dx = points[(last % count) * 2] - ax;
    const dy = points[(last % count) * 2 + 1] - ay;
    const long = dx * dx + dy * dy;
    let far = slack * slack;
    let found = -1;
    for (let at = first + 1; at < last; at++) {
      const px = points[(at % count) * 2] - ax;
      const py = points[(at % count) * 2 + 1] - ay;
      const along = long === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / long));
      const off = (px - along * dx) ** 2 + (py - along * dy) ** 2;
      if (off > far) {
        far = off;
        found = at;
      }
    }
    if (found < 0) continue;
    kept[found % count] = 1;
    waiting.push([first, found], [found, last]);
  }
}

export function simplified(points: readonly number[], most: number = mostPoints, slack: number = usualSlack): number[] {
  const count = points.length / 2;
  if (count < 3) return [...points];
  let far = 0;
  let turn = 0;
  for (let at = 1; at < count; at++) {
    const off = (points[at * 2] - points[0]) ** 2 + (points[at * 2 + 1] - points[1]) ** 2;
    if (off > far) {
      far = off;
      turn = at;
    }
  }
  if (turn === 0) return points.slice(0, 2);
  for (let give = slack; ; give *= 1.6) {
    const kept = new Uint8Array(count);
    kept[0] = 1;
    kept[turn] = 1;
    apart(points, 0, turn, give, kept);
    apart(points, turn, count, give, kept);
    let left = 0;
    for (const one of kept) left += one;
    if (left > most) continue;
    const out: number[] = [];
    for (let at = 0; at < count; at++) if (kept[at] === 1) out.push(points[at * 2], points[at * 2 + 1]);
    return out;
  }
}

export function loopOf(points: readonly number[]): Loop | null {
  const small = simplified(points);
  if (small.length < 6) return null;
  const area = areaOf(small);
  return Math.abs(area) < loopLeastArea ? null : { points: small, area };
}

export function sampled(total: number, most: number = mostLayers): number[] {
  if (total <= most) return Array.from({ length: total }, (_, at) => at);
  return Array.from({ length: most }, (_, at) => Math.round((at * (total - 1)) / (most - 1)));
}

export function inside(x: number, y: number, points: readonly number[]): boolean {
  let within = false;
  const count = points.length / 2;
  for (let at = 0, before = count - 1; at < count; before = at++) {
    const ax = points[at * 2];
    const ay = points[at * 2 + 1];
    const bx = points[before * 2];
    const by = points[before * 2 + 1];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  }
  return within;
}

export function piecesOf(loops: readonly Loop[]): number {
  return loops.filter((one) => !loops.some((other) => other !== one && Math.abs(other.area) > Math.abs(one.area) && inside(one.points[0], one.points[1], other.points))).length;
}

export type RawLayer = { n: number; z: number; loops: Loop[] };

export function outlineOf(from: Outline["from"], layers: readonly RawLayer[], size?: readonly [number, number, number]): Outline | null {
  const full = layers.filter((layer) => layer.loops.length > 0);
  if (full.length === 0) return null;
  const low = [Infinity, Infinity];
  const high = [-Infinity, -Infinity];
  const kept = full.map((layer) => {
    for (const loop of layer.loops)
      for (let at = 0; at < loop.points.length; at++) {
        low[at % 2] = Math.min(low[at % 2], loop.points[at]);
        high[at % 2] = Math.max(high[at % 2], loop.points[at]);
      }
    const biggest = [...layer.loops].sort((a, b) => Math.abs(b.area) - Math.abs(a.area)).slice(0, mostLoops);
    return { n: layer.n, z: Math.round(layer.z * 10), loops: biggest.map((loop) => loop.points.map((value) => Math.round(value * 10))) };
  });
  const [wide, deep, tall] = size ?? [high[0] - low[0], high[1] - low[1], full[full.length - 1].z];
  const made: Outline = { v: 1, from, size: [Math.round(wide * 10), Math.round(deep * 10), Math.round(tall * 10)], layers: kept };
  return isOutline(made) ? made : null;
}

function whole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

export function isOutline(value: unknown): value is Outline {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "from,layers,size,v") return false;
  const one = value as Record<string, unknown>;
  if (one.v !== 1 || (one.from !== "gcode" && one.from !== "mesh") || !Array.isArray(one.size) || one.size.length !== 3 || !one.size.every((side) => whole(side, 0, mostTenths))) return false;
  if (!Array.isArray(one.layers) || one.layers.length < 1 || one.layers.length > mostLayers) return false;
  let before = 0;
  for (const layer of one.layers as unknown[]) {
    if (typeof layer !== "object" || layer === null || Object.keys(layer).sort().join(",") !== "loops,n,z") return false;
    const { n, z, loops } = layer as Record<string, unknown>;
    if (!whole(n, before + 1, mostLayerNumber) || !whole(z, 0, mostTenths) || !Array.isArray(loops) || loops.length < 1 || loops.length > mostLoops) return false;
    before = n;
    if (!loops.every((loop) => Array.isArray(loop) && loop.length >= 6 && loop.length <= mostPoints * 2 && loop.length % 2 === 0 && loop.every((at) => whole(at, -mostTenths, mostTenths)))) return false;
  }
  return true;
}
