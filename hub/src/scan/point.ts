import { newLight } from "../benchlight/spot.js";
import type { Screen, Show } from "../benchlight/types.js";
import { findMat, greyOf } from "./find.js";
import { placeAll, placeFrom } from "./place.js";
import { eyeOf, flatFit, onPicture, solve, straight, through, times, turnBy } from "./sums.js";
import type { Corner, Lens, Picture, Place, Spot, View } from "./types.js";

export type Solid = { positions: ArrayLike<number>; indices: ArrayLike<number> };
export type Lamp = { screen: Screen; lens: Lens; place: Place; flip: boolean };
export type Landed = Spot & { at: number[] };
export type PointWhy = "mat" | "unseen" | "few" | "uneven" | "shape" | "stopped";
export type PointDeps = { show: (show: Show) => Promise<boolean>; picture: () => Promise<Picture | null>; tell: (done: number, of: number) => void; wanted: () => boolean };
export type Pointed = { ok: true; lamp: Lamp; off: number } | { ok: false; why: PointWhy };

export const pointSettings = { across: 6, down: 5, edge: 0.06, close: 0.4, enough: 9, dot: 0.02, far: 330, least: 6, top: 14, beside: 6, checks: 5, checked: 3, within: 3, level: [4.5, 2.5], slack: 1.5, tries: 150, wide: 3, hidden: 2.5 } as const;

const minus = (a: readonly number[], b: readonly number[]): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const long = (a: readonly number[]): number => Math.hypot(a[0], a[1], a[2]);

export function hitSolid(solid: Solid, eye: readonly number[], way: readonly number[]): number | null {
  const { positions: p, indices } = solid;
  let best = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ux = p[b] - p[a];
    const uy = p[b + 1] - p[a + 1];
    const uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a];
    const vy = p[c + 1] - p[a + 1];
    const vz = p[c + 2] - p[a + 2];
    const hx = way[1] * vz - way[2] * vy;
    const hy = way[2] * vx - way[0] * vz;
    const hz = way[0] * vy - way[1] * vx;
    const d = ux * hx + uy * hy + uz * hz;
    if (Math.abs(d) < 1e-12) continue;
    const sx = eye[0] - p[a];
    const sy = eye[1] - p[a + 1];
    const sz = eye[2] - p[a + 2];
    const u = (sx * hx + sy * hy + sz * hz) / d;
    if (u < 0 || u > 1) continue;
    const qx = sy * uz - sz * uy;
    const qy = sz * ux - sx * uz;
    const qz = sx * uy - sy * ux;
    const v = (way[0] * qx + way[1] * qy + way[2] * qz) / d;
    if (v < 0 || u + v > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) / d;
    if (t > 1e-6 && t < best) best = t;
  }
  return best === Infinity ? null : best;
}

export function placeSeen(solid: Solid, view: Pick<View, "lens" | "place">, spot: Spot): number[] | null {
  const { turn: r } = view.place;
  const eye = eyeOf(view.place);
  const s = straight(view.lens, spot.x, spot.y);
  const way = [r[0] * s.x + r[3] * s.y + r[6], r[1] * s.x + r[4] * s.y + r[7], r[2] * s.x + r[5] * s.y + r[8]];
  const t = hitSolid(solid, eye, way) ?? (way[2] < -1e-6 ? -eye[2] / way[2] : null);
  return t === null ? null : eye.map((v, i) => v + way[i] * t);
}

export function litMiddle(before: Float32Array, after: Float32Array, width: number, height: number, rough: Spot & { wide: number }): Spot {
  const reach = Math.max(6, rough.wide);
  const left = Math.max(0, Math.round(rough.x - reach));
  const right = Math.min(width - 1, Math.round(rough.x + reach));
  const top = Math.max(0, Math.round(rough.y - reach));
  const low = Math.min(height - 1, Math.round(rough.y + reach));
  const gains: number[] = [];
  for (let y = top; y <= low; y += 1) for (let x = left; x <= right; x += 1) gains.push((after[y * width + x] - before[y * width + x]) / (before[y * width + x] + 20));
  const line = (Float64Array.from(gains).sort()[Math.floor(gains.length * 0.9)] ?? 0) / 2;
  let sum = 0;
  let sumX = 0;
  let sumY = 0;
  let at = 0;
  for (let y = top; y <= low; y += 1) {
    for (let x = left; x <= right; x += 1, at += 1) {
      if (gains[at] < line || gains[at] <= 0) continue;
      sum += 1;
      sumX += x;
      sumY += y;
    }
  }
  return sum === 0 ? { x: rough.x, y: rough.y } : { x: sumX / sum, y: sumY / sum };
}

const across = (lamp: Pick<Lamp, "flip" | "screen">, x: number): number => (lamp.flip ? lamp.screen.width - x : x);

export function onLamp(lamp: Lamp, at: readonly number[]): Spot | null {
  const spot = onPicture(lamp.lens, lamp.place, at[0], at[1], at[2]);
  return spot === null ? null : { x: across(lamp, spot.x), y: spot.y };
}

const mostKnobs = 9;

function nudged(lens: Lens, place: Place, d: ArrayLike<number>, screen: Screen): { lens: Lens; place: Place } {
  return {
    lens: { ...lens, f: lens.f * Math.exp(d[6]), cx: lens.cx + d[7] * screen.height, cy: lens.cy + d[8] * screen.height },
    place: { turn: times(turnBy([d[0], d[1], d[2]]), place.turn), move: [place.move[0] + d[3] * 100, place.move[1] + d[4] * 100, place.move[2] + d[5] * 100] },
  };
}

function gapsOf(pairs: readonly Landed[], lens: Lens, place: Place, start: Lens, screen: Screen, soft: number): number[] {
  const gaps: number[] = [];
  for (const one of pairs) {
    const p = onPicture(lens, place, one.at[0], one.at[1], one.at[2]);
    const x = p === null ? 1e3 : p.x - one.x;
    const y = p === null ? 1e3 : p.y - one.y;
    const e = Math.hypot(x, y) / soft;
    const by = e <= 1 ? 1 / soft : Math.sqrt(2 * e - 1) / e / soft;
    gaps.push(x * by, y * by);
  }
  gaps.push(Math.log(lens.f / start.f) * 1.5, ((lens.cx - start.cx) / screen.height) * 12, ((lens.cy - start.cy) / screen.height) * 1.2);
  return gaps;
}

const squared = (gaps: readonly number[]): number => gaps.reduce((sum, one) => sum + one * one, 0);

function settled(pairs: readonly Landed[], from: { lens: Lens; place: Place }, start: Lens, screen: Screen, soft: number): { lens: Lens; place: Place } {
  let now = from;
  let gaps = gapsOf(pairs, now.lens, now.place, start, screen, soft);
  let damp = 1e-3;
  for (let round = 0; round < 80 && damp < 1e8; round += 1) {
    const slopes = Array.from({ length: mostKnobs }, (_, k) => {
      const d = new Float64Array(mostKnobs);
      d[k] = 1e-5;
      const there = nudged(now.lens, now.place, d, screen);
      return gapsOf(pairs, there.lens, there.place, start, screen, soft).map((one, i) => (one - gaps[i]) / 1e-5);
    });
    const a = new Float64Array(mostKnobs * mostKnobs);
    const b = new Float64Array(mostKnobs);
    for (let i = 0; i < mostKnobs; i += 1) {
      for (let n = 0; n < gaps.length; n += 1) b[i] -= slopes[i][n] * gaps[n];
      for (let j = 0; j < mostKnobs; j += 1) for (let n = 0; n < gaps.length; n += 1) a[i * mostKnobs + j] += slopes[i][n] * slopes[j][n];
      a[i * mostKnobs + i] *= 1 + damp;
    }
    if (!solve(a, b, mostKnobs)) {
      damp *= 10;
      continue;
    }
    const next = nudged(now.lens, now.place, b, screen);
    const then = gapsOf(pairs, next.lens, next.place, start, screen, soft);
    const gain = squared(gaps) - squared(then);
    if (!(gain > 0)) {
      damp *= 8;
      continue;
    }
    const done = gain < squared(gaps) * 1e-8;
    now = next;
    gaps = then;
    damp = Math.max(1e-9, damp / 5);
    if (done) break;
  }
  return now;
}

export function fitLamp(pairs: readonly Landed[], screen: Screen): Lamp | null {
  const { least } = pointSettings;
  const flat = pairs.filter((one) => one.at[2] < 2);
  const used = flat.length >= 4 ? flat : pairs;
  const h = flatFit(used.map(({ x, y, at }) => ({ x, y, X: at[0], Y: at[1] })));
  if (pairs.length < least || h === null) return null;
  const middle = { X: used.reduce((sum, one) => sum + one.at[0], 0) / used.length, Y: used.reduce((sum, one) => sum + one.at[1], 0) / used.length };
  const [here, right, up] = [through(h, middle.X, middle.Y), through(h, middle.X + 1, middle.Y), through(h, middle.X, middle.Y + 1)];
  const flip = (right.x - here.x) * (up.y - here.y) - (right.y - here.y) * (up.x - here.x) > 0;
  const mine = flip ? pairs.map((one) => ({ ...one, x: screen.width - one.x })) : pairs;
  const soft = screen.height * 0.004;
  let best: { lens: Lens; place: Place } | null = null;
  let least2 = Infinity;
  for (const cy of [0, 0.5, 1]) {
    for (const throws of [1, 1.6]) {
      const start: Lens = { f: screen.width * throws, cx: screen.width / 2, cy: screen.height * cy, k1: 0, k2: 0 };
      const place = placeFrom(mine.filter((one) => flat.length < 4 || one.at[2] < 2).map(({ x, y, at }) => ({ x, y, X: at[0], Y: at[1] })), start);
      if (place === null) continue;
      const usual = { ...start, f: screen.width * 1.3, cy: screen.height / 2 };
      let now = settled(mine, { lens: start, place }, usual, screen, soft);
      const near = mine.filter((one) => {
        const p = onPicture(now.lens, now.place, one.at[0], one.at[1], one.at[2]);
        return p !== null && Math.hypot(p.x - one.x, p.y - one.y) < soft * 4;
      });
      if (near.length < Math.max(least, mine.length * 0.6)) continue;
      now = settled(near, now, usual, screen, soft);
      const gap = squared(gapsOf(near, now.lens, now.place, usual, screen, soft)) / near.length + (mine.length - near.length);
      if (gap < least2) {
        least2 = gap;
        best = now;
      }
    }
  }
  return best === null ? null : { screen, ...best, flip };
}

export function lampReaches(lamp: Lamp, solid: Solid, at: readonly number[]): boolean {
  const eye = eyeOf(lamp.place);
  const way = minus(at, eye);
  const t = hitSolid(solid, eye, way);
  return t === null || (1 - t) * long(way) < pointSettings.hidden;
}

export function dotFor(lamp: Lamp, at: readonly number[], wide: number): Show | null {
  const spot = onLamp(lamp, at);
  const { width, height } = lamp.screen;
  if (spot === null || spot.x < 0 || spot.y < 0 || spot.x > width || spot.y > height) return null;
  const { turn: r, move: t } = lamp.place;
  const far = r[6] * at[0] + r[7] * at[1] + r[8] * at[2] + t[2];
  return { kind: "dot", x: spot.x / width, y: spot.y / height, r: Math.min(0.2, Math.max(0.002, (wide * lamp.lens.f) / far / height)) };
}

function topsIn(solid: Solid): number[][] {
  const { positions: p, indices } = solid;
  const places: number[][] = [];
  const stride = Math.max(1, Math.floor(indices.length / 3 / 4000)) * 3;
  for (let i = 0; i < indices.length; i += stride) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (n[2] > long(n) * 0.8) places.push([(p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3]);
  }
  return places;
}

function spread(places: readonly number[][], wanted: number, reached: (at: readonly number[]) => boolean): number[][] {
  const out: number[][] = [];
  const away = places.map(() => Infinity);
  for (let tried = 0; tried < pointSettings.tries && out.length < wanted; tried += 1) {
    let next = -1;
    for (let i = 0; i < places.length; i += 1) if (away[i] > 0 && (next < 0 || away[i] > away[next])) next = i;
    if (next < 0) break;
    const at = places[next];
    away[next] = 0;
    if (out.length > 0 && away.every((one) => one === 0)) break;
    if (!reached(at)) continue;
    out.push(at);
    places.forEach((one, i) => {
      away[i] = Math.min(away[i], long(minus(one, at)));
    });
  }
  return out;
}

function levelAt(solid: Solid, at: readonly number[], level: number): boolean {
  const { slack } = pointSettings;
  for (let n = 0; n < 8; n += 1) {
    const turn = (n / 8) * 2 * Math.PI;
    const down = hitSolid(solid, [at[0] + Math.cos(turn) * level, at[1] + Math.sin(turn) * level, at[2] + 200], [0, 0, -1]);
    if (down === null || Math.abs(down - 200) > slack) return false;
  }
  return true;
}

function levelSpots(solid: Solid, tops: readonly number[][], reached: (at: readonly number[]) => boolean): number[][] {
  const { level, tries, checks, checked } = pointSettings;
  const some = tops.filter((_, n) => n % Math.max(1, Math.floor(tops.length / tries)) === 0);
  for (const wide of level) {
    const found = spread(some.filter((at) => levelAt(solid, at, wide)), checks, reached);
    if (found.length >= checked) return found;
  }
  return [];
}

export function boxOf({ positions }: Solid): { low: number[]; high: number[] } {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 1) {
    low[i % 3] = Math.min(low[i % 3], positions[i]);
    high[i % 3] = Math.max(high[i % 3], positions[i]);
  }
  return { low, high };
}

const bytes = (grey: Float32Array): Uint8Array => Uint8Array.from(grey);

export async function lineUpLight(deps: PointDeps, screen: Screen, solid: Solid, lens: Lens | null): Promise<Pointed> {
  const { across: wide, down, edge, close, enough, dot, far, top, beside, checks, checked, within } = pointSettings;
  const stopped: Pointed = { ok: false, why: "stopped" };
  let of = wide * down + top + beside + checks;
  if (!(await deps.show({ kind: "dark" }))) return stopped;
  const first = await deps.picture();
  if (first === null) return stopped;
  const { width, height } = first;
  let before = greyOf(first);
  const found = findMat(before, width, height);
  const view = found === null ? null : placeAll([{ camera: 0, width, height, ...found }], [lens]).views[0];
  if (view === null || view === undefined) return { ok: false, why: "mat" };
  const light = async (show: Show, done: number): Promise<number[] | null | "stopped"> => {
    if (!deps.wanted() || !(await deps.show(show))) return "stopped";
    const taken = await deps.picture();
    if (taken === null || taken.width !== width || taken.height !== height) return "stopped";
    const after = greyOf(taken);
    const seen = newLight({ grey: bytes(before), width, height }, { grey: bytes(after), width, height });
    const at = seen === null ? null : placeSeen(solid, view, litMiddle(before, after, width, height, seen));
    before = after;
    deps.tell(done, of);
    return at !== null && long(at) < far ? at : null;
  };
  const landed: Landed[] = [];
  let done = 0;
  const sweep = async (left: number, top: number, span: number): Promise<boolean> => {
    for (let n = 0; n < wide * down; n += 1) {
      const x = left + (span * (n % wide)) / (wide - 1);
      const y = top + (span * Math.floor(n / wide)) / (down - 1);
      const at = await light({ kind: "dot", x, y, r: dot }, (done += 1));
      if (at === "stopped") return false;
      if (at !== null) landed.push({ x: x * screen.width, y: y * screen.height, at });
    }
    return true;
  };
  if (!(await sweep(edge, edge, 1 - 2 * edge))) return stopped;
  if (landed.length > 0 && landed.length < enough) {
    of += wide * down;
    const from = (way: (one: Landed) => number): number => Math.max(edge, Math.min(1 - edge - close, landed.reduce((sum, one) => sum + way(one), 0) / landed.length - close / 2));
    if (!(await sweep(from((one) => one.x / screen.width), from((one) => one.y / screen.height), close))) return stopped;
  }
  if (landed.length === 0) return { ok: false, why: "unseen" };
  const rough = fitLamp(landed, screen);
  if (rough === null) return { ok: false, why: landed.length < pointSettings.least ? "few" : "uneven" };
  const { low, high } = boxOf(solid);
  const round = Array.from({ length: beside }, (_, n) => {
    const turn = ((n + 0.5) / beside) * 2 * Math.PI;
    return [(low[0] + high[0]) / 2 + Math.cos(turn) * ((high[0] - low[0]) / 2 + 18), (low[1] + high[1]) / 2 + Math.sin(turn) * ((high[1] - low[1]) / 2 + 18), 0];
  });
  const reached = (at: readonly number[]): boolean => lampReaches(rough, solid, at) && dotFor(rough, at, pointSettings.wide) !== null;
  const tops = topsIn(solid);
  const aims = [...spread(tops, top, reached), ...round];
  const kept = levelSpots(solid, tops, reached);
  if (kept.length < checked) return { ok: false, why: "shape" };
  for (const aim of aims) {
    const show = dotFor(rough, aim, pointSettings.wide);
    if (show === null || show.kind !== "dot") continue;
    const at = await light(show, (done += 1));
    if (at === "stopped") return stopped;
    if (at !== null) landed.push({ x: show.x * screen.width, y: show.y * screen.height, at });
  }
  const lamp = fitLamp(landed, screen);
  if (lamp === null) return { ok: false, why: "uneven" };
  const gaps: number[] = [];
  for (const aim of kept) {
    const show = dotFor(lamp, aim, pointSettings.wide);
    if (show === null) continue;
    const at = await light(show, (done += 1));
    if (at === "stopped") return stopped;
    if (at !== null) gaps.push(long(minus(at, aim)));
  }
  if (gaps.length < checked) return { ok: false, why: "few" };
  gaps.sort((a, b) => a - b);
  const off = gaps[gaps.length >> 1];
  return gaps[gaps.length - 2] > within ? { ok: false, why: "uneven" } : { ok: true, lamp, off };
}
