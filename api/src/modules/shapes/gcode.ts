import { setImmediate as nextTurn } from "node:timers/promises";
import { loopOf, inside, outlineOf, piecesOf, sampled, type Loop, type Outline, type RawLayer } from "./outline.js";

export const commentsChecked = false;
export const layerComments: readonly string[] = ["CHANGE_LAYER", "LAYER_CHANGE"];
export const heightComments: readonly string[] = ["Z_HEIGHT:", "Z:"];
export const featureComments: readonly string[] = ["FEATURE:", "TYPE:"];
export const wallFeatures: readonly string[] = ["outer wall", "overhang wall", "external perimeter", "overhang perimeter"];
export const readAtOnce = 256 * 1024;
export const mostPathPoints = 200_000;
export const mostLayersRead = 20_000;
export const mostLoopsRead = 200;
export const closedWithin = 1.5;
export const wallApart = 0.75;
export const layerApart = 0.04;
export const mostComment = 80;

export type GcodeShape = { outline: Outline; pieces: number };
type State = { x: number; y: number; z: number; e: number; relative: boolean; relativeE: boolean; feature: string };
type Part = { from: number; to: number; state: State };
type Layer = { z: number; parts: Part[]; walls: boolean };
type Word = { x: number; y: number; z: number; e: number; i: number; j: number };
type Seen = { comment?(text: string, at: number): void; move?(before: State, after: State, word: Word, arc: -1 | 0 | 1, at: number): void };

function fresh(): State {
  return { x: 0, y: 0, z: 0, e: 0, relative: false, relativeE: false, feature: "" };
}

async function walk(bytes: Buffer, from: number, to: number, state: State, seen: Seen, pause: () => Promise<void>): Promise<void> {
  let at = from;
  let turnAt = from + readAtOnce;
  let number = NaN;
  const word: Word = { x: NaN, y: NaN, z: NaN, e: NaN, i: NaN, j: NaN };
  const before = { ...state };

  const read = (start: number, end: number): number => {
    let next = start;
    let sign = 1;
    let value = 0;
    let places = 0;
    let digits = 0;
    let dot = false;
    if (bytes[next] === 45) {
      sign = -1;
      next += 1;
    } else if (bytes[next] === 43) next += 1;
    for (; next < end; next++) {
      const byte = bytes[next];
      if (byte === 46 && !dot) dot = true;
      else if (byte >= 48 && byte <= 57) {
        digits += 1;
        if (digits > 15) continue;
        value = value * 10 + byte - 48;
        if (dot) places += 1;
      } else break;
    }
    number = digits === 0 ? NaN : (sign * value) / 10 ** places;
    return next;
  };

  while (at < to) {
    if (at >= turnAt) {
      turnAt = at + readAtOnce;
      await pause();
    }
    const found = bytes.indexOf(10, at);
    const end = found < 0 || found > to ? to : found;
    const start = at;
    at = end + 1;
    let next = start;
    while (next < end && bytes[next] <= 32) next += 1;
    if (next >= end) continue;
    let kind = bytes[next] & 0xdf;
    if (bytes[next] === 59) {
      seen.comment?.(bytes.toString("latin1", next + 1, Math.min(end, next + 1 + mostComment)).trim(), start);
      continue;
    }
    if (kind === 78) {
      next = read(next + 1, end);
      while (next < end && bytes[next] <= 32) next += 1;
      kind = bytes[next] & 0xdf;
    }
    if (kind !== 71 && kind !== 77) continue;
    next = read(next + 1, end);
    if (bytes[next] === 46) continue;
    const code = number;
    if (kind === 77) {
      if (code === 82) state.relativeE = false;
      else if (code === 83) state.relativeE = true;
      continue;
    }
    if (code === 90) state.relative = false;
    else if (code === 91) state.relative = true;
    if (code !== 0 && code !== 1 && code !== 2 && code !== 3 && code !== 92) continue;
    word.x = word.y = word.z = word.e = word.i = word.j = NaN;
    while (next < end && bytes[next] !== 59) {
      const letter = bytes[next] & 0xdf;
      if (letter < 65 || letter > 90) {
        next += 1;
        continue;
      }
      next = read(next + 1, end);
      if (Number.isNaN(number)) continue;
      if (letter === 88) word.x = number;
      else if (letter === 89) word.y = number;
      else if (letter === 90) word.z = number;
      else if (letter === 69) word.e = number;
      else if (letter === 73) word.i = number;
      else if (letter === 74) word.j = number;
    }
    if (code === 92) {
      if (!Number.isNaN(word.x)) state.x = word.x;
      if (!Number.isNaN(word.y)) state.y = word.y;
      if (!Number.isNaN(word.z)) state.z = word.z;
      if (!Number.isNaN(word.e)) state.e = word.e;
      continue;
    }
    before.x = state.x;
    before.y = state.y;
    before.z = state.z;
    before.e = state.e;
    before.relative = state.relative;
    before.relativeE = state.relativeE;
    before.feature = state.feature;
    if (!Number.isNaN(word.x)) state.x = state.relative ? state.x + word.x : word.x;
    if (!Number.isNaN(word.y)) state.y = state.relative ? state.y + word.y : word.y;
    if (!Number.isNaN(word.z)) state.z = state.relative ? state.z + word.z : word.z;
    if (!Number.isNaN(word.e)) state.e = state.relativeE ? state.e + word.e : word.e;
    seen.move?.(before, state, word, code === 2 ? -1 : code === 3 ? 1 : 0, start);
  }
}

export function arcPoints(ax: number, ay: number, bx: number, by: number, i: number, j: number, way: -1 | 1): number[] {
  const cx = ax + i;
  const cy = ay + j;
  const round = Math.hypot(i, j);
  if (!Number.isFinite(round) || round < 0.01) return [bx, by];
  const from = Math.atan2(ay - cy, ax - cx);
  let sweep = Math.atan2(by - cy, bx - cx) - from;
  if (way > 0 && sweep <= 1e-6) sweep += Math.PI * 2;
  if (way < 0 && sweep >= -1e-6) sweep -= Math.PI * 2;
  const step = 2 * Math.acos(Math.max(0, 1 - 0.05 / round));
  const count = Math.max(1, Math.min(180, Math.ceil(Math.abs(sweep) / Math.max(0.03, step))));
  const out: number[] = [];
  for (let at = 1; at < count; at++) out.push(cx + round * Math.cos(from + (sweep * at) / count), cy + round * Math.sin(from + (sweep * at) / count));
  out.push(bx, by);
  return out;
}

function extruded(before: State, after: State): boolean {
  return after.e - before.e > 1e-6;
}

function after(comment: string, starts: readonly string[]): string | null {
  const found = starts.find((one) => comment.startsWith(one));
  return found === undefined ? null : comment.slice(found.length).trim();
}

async function layersOf(bytes: Buffer, pause: () => Promise<void>): Promise<{ layers: Layer[]; features: boolean } | null> {
  const marked = new Map<number, Layer>();
  const risen = new Map<number, Layer>();
  const state = fresh();
  let features = false;
  let markers = 0;
  let height: number | null = null;
  let mark: { from: number; state: State; layer: Layer | null; walls: boolean } | null = null;
  let rise: { z: number; layer: Layer } | null = null;
  let full = false;

  const close = (all: Map<number, Layer>, layer: Layer | null, at: number) => {
    const part = layer?.parts.at(-1);
    if (part !== undefined && all.size > 0) part.to = at;
  };
  const at = (all: Map<number, Layer>, z: number, part: Part): Layer | null => {
    const key = Math.round(z * 100);
    let layer = all.get(key);
    if (layer === undefined) {
      if (all.size >= mostLayersRead) {
        full = true;
        return null;
      }
      layer = { z, parts: [], walls: false };
      all.set(key, layer);
    }
    layer.parts.push(part);
    return layer;
  };

  await walk(
    bytes,
    0,
    bytes.length,
    state,
    {
      comment(text, line) {
        if (layerComments.some((one) => text === one)) {
          close(marked, mark?.layer ?? null, line);
          markers += 1;
          height = null;
          mark = { from: line, state: { ...state }, layer: null, walls: false };
          return;
        }
        const high = after(text, heightComments);
        if (high !== null && /^\d{1,4}(\.\d{1,4})?$/.test(high)) height = Number(high);
        const feature = after(text, featureComments);
        if (feature !== null) {
          state.feature = feature.toLowerCase();
          if (wallFeatures.includes(state.feature)) features = true;
        }
      },
      move(before, now, _word, arc, line) {
        if (full || !extruded(before, now) || (arc === 0 && now.x === before.x && now.y === before.y)) return;
        if (mark !== null) {
          if (mark.layer === null) mark.layer = at(marked, height ?? now.z, { from: mark.from, to: bytes.length, state: mark.state });
          if (mark.layer !== null && !mark.layer.walls && wallFeatures.includes(now.feature)) mark.layer.walls = true;
        }
        if (rise === null || Math.abs(now.z - rise.z) > layerApart) {
          close(risen, rise?.layer ?? null, line);
          const layer = at(risen, now.z, { from: line, to: bytes.length, state: { ...before } });
          if (layer !== null) rise = { z: now.z, layer };
        }
        if (rise !== null && wallFeatures.includes(now.feature)) rise.layer.walls = true;
      },
    },
    pause,
  );
  const chosen = markers > 1 ? marked : risen;
  if (full || chosen.size === 0) return null;
  return { layers: [...chosen.values()].sort((a, b) => a.z - b.z), features };
}

function near(loop: Loop, other: Loop): boolean {
  const points = other.points;
  const count = points.length / 2;
  const step = Math.max(2, Math.floor(loop.points.length / 2 / 12) * 2);
  let asked = 0;
  let close = 0;
  for (let at = 0; at < loop.points.length; at += step) {
    asked += 1;
    const x = loop.points[at];
    const y = loop.points[at + 1];
    for (let edge = 0; edge < count; edge++) {
      const next = (edge + 1) % count;
      const dx = points[next * 2] - points[edge * 2];
      const dy = points[next * 2 + 1] - points[edge * 2 + 1];
      const long = dx * dx + dy * dy;
      const along = long === 0 ? 0 : Math.max(0, Math.min(1, ((x - points[edge * 2]) * dx + (y - points[edge * 2 + 1]) * dy) / long));
      if (Math.hypot(x - points[edge * 2] - along * dx, y - points[edge * 2 + 1] - along * dy) < wallApart) {
        close += 1;
        break;
      }
    }
  }
  return close >= asked * 0.8;
}

export function outsides(loops: readonly Loop[]): Loop[] {
  const chains: Loop[][] = [];
  for (const loop of [...loops].sort((a, b) => Math.abs(b.area) - Math.abs(a.area)).slice(0, mostLoopsRead)) {
    const chain = chains.find((one) => near(loop, one[one.length - 1]));
    if (chain === undefined) chains.push([loop]);
    else chain.push(loop);
  }
  return chains.map((chain) => {
    const [first] = chain;
    const deep = chains.filter((other) => other !== chain && Math.abs(other[0].area) > Math.abs(first.area) && inside(first.points[0], first.points[1], other[0].points)).length;
    return deep % 2 === 0 ? first : chain[chain.length - 1];
  });
}

async function loopsIn(bytes: Buffer, layer: Layer, features: boolean, pause: () => Promise<void>): Promise<Loop[]> {
  const loops: Loop[] = [];
  let path: number[] = [];

  const finish = () => {
    const points = path;
    path = [];
    if (points.length < 8 || loops.length >= mostLoopsRead * 4) return;
    const gap = Math.hypot(points[0] - points[points.length - 2], points[1] - points[points.length - 1]);
    if (gap > closedWithin) return;
    const loop = loopOf(gap < 0.01 ? points.slice(0, -2) : points);
    if (loop !== null) loops.push(loop);
  };

  for (const part of layer.parts) {
    const state = { ...part.state };
    await walk(
      bytes,
      part.from,
      part.to,
      state,
      {
        comment(text) {
          const feature = after(text, featureComments);
          if (feature === null) return;
          const was = wallFeatures.includes(state.feature);
          state.feature = feature.toLowerCase();
          if (features && was !== wallFeatures.includes(state.feature)) finish();
        },
        move(before, now, word, arc) {
          if (now.x === before.x && now.y === before.y && arc === 0) return;
          if (!extruded(before, now) || (features && !wallFeatures.includes(now.feature))) return finish();
          if (path.length === 0) path.push(before.x, before.y);
          if (path.length / 2 >= mostPathPoints) return;
          if (arc !== 0 && (!Number.isNaN(word.i) || !Number.isNaN(word.j))) {
            for (const value of arcPoints(before.x, before.y, now.x, now.y, Number.isNaN(word.i) ? 0 : word.i, Number.isNaN(word.j) ? 0 : word.j, arc)) path.push(value);
          } else path.push(now.x, now.y);
        },
      },
      pause,
    );
    finish();
  }
  return features ? loops : outsides(loops);
}

export async function outlineFromGcode(bytes: Buffer, pause: () => Promise<void> = async () => void (await nextTurn())): Promise<GcodeShape | null> {
  const found = await layersOf(bytes, pause);
  if (found === null) return null;
  const numbered = found.layers.map((layer, at) => ({ layer, n: at + 1 })).filter((one) => !found.features || one.layer.walls);
  const raw: RawLayer[] = [];
  let pieces = 0;
  for (const at of sampled(numbered.length)) {
    const { layer, n } = numbered[at];
    const loops = await loopsIn(bytes, layer, found.features, pause);
    if (raw.length === 0 && loops.length > 0) pieces = piecesOf(loops);
    raw.push({ n, z: layer.z, loops });
    await pause();
  }
  const outline = outlineOf("gcode", raw);
  return outline === null ? null : { outline, pieces };
}
