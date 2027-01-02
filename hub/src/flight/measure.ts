import { through, times } from "../scan/sums.js";
import type { Seen } from "./follow.js";
import { undone, type Watched } from "./watch.js";

export type Spot = { x: number; y: number };
export type View = "side" | "behind";
export type Point = [number, number, number, number | null, number | null];
export type Sums = { distance: number; air: number; speed: number; angle: number | null; release: number; top: number; glide: number | null; steepest: number | null; dropAt: number | null; landSpeed: number | null; spread: number | null };
export type Measured = { path: Point[]; sums: Sums };
export type Setup = { view: View; from: Spot; to: Spot; known: number; landing: number; eyeHeight: number; upright: boolean | null; lens?: number };
export type Trace = { seconds: number; x: number; y: number; X: number; Y: number; size: number; lean: number; long: number; slim: number };

export const phoneLens = 0.77;
const deg = 180 / Math.PI;
type Three = [number, number, number];

const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scaled = (a: readonly number[], by: number): Three => [a[0] * by, a[1] * by, a[2] * by];
const plus = (a: readonly number[], b: readonly number[]): Three => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: readonly number[]): Three => scaled(a, 1 / Math.hypot(a[0], a[1], a[2]));
const cross = (a: readonly number[], b: readonly number[]): Three => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const middle = (list: readonly number[]): number => [...list].sort((a, b) => a - b)[list.length >> 1];

export function traceOf(watched: Watched, spots: readonly Seen[], still: number): Trace[] {
  const sheet = watched.sheets[still];
  const turn = Math.atan2(sheet[3], sheet[0]);
  return spots.map((spot) => {
    const at = through(sheet, spot.X, spot.Y);
    const mine = watched.sheets[spot.frame];
    return { seconds: watched.times[spot.frame], x: at.x, y: at.y, X: spot.x, Y: spot.y, size: spot.size, lean: spot.lean + turn - Math.atan2(mine[3], mine[0]), long: spot.long, slim: spot.slim };
  });
}

export function onFrame(watched: Watched, still: number, frame: number, spot: Spot): Spot {
  return through(times(watched.sheets[frame], undone(watched.sheets[still])), spot.x, spot.y);
}

export function smoothed(at: readonly number[], values: readonly number[], reach = 3): { value: number[]; rate: number[] } {
  const value: number[] = [];
  const rate: number[] = [];
  const last = at.length - 1;
  for (let n = 0; n <= last; n += 1) {
    const by = Math.min(reach, Math.max(1, last));
    let low = Math.max(0, n - by);
    let high = Math.min(last, n + by);
    if (high - low < by + 1) {
      low = Math.max(0, Math.min(low, high - by - 1));
      high = Math.min(last, Math.max(high, low + by + 1));
    }
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    let v0 = 0;
    let v1 = 0;
    let v2 = 0;
    const wide = Math.max(at[high] - at[n], at[n] - at[low]) * 1.3 + 1e-9;
    for (let k = low; k <= high; k += 1) {
      const d = at[k] - at[n];
      const w = (1 - (d / wide) ** 2) ** 2;
      s0 += w;
      s1 += w * d;
      s2 += w * d * d;
      s3 += w * d ** 3;
      s4 += w * d ** 4;
      v0 += w * values[k];
      v1 += w * values[k] * d;
      v2 += w * values[k] * d * d;
    }
    const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s2 * s3) + s2 * (s1 * s3 - s2 * s2);
    if (high - low < 3 || Math.abs(det) < 1e-18) {
      const slope = s0 * s2 - s1 * s1;
      rate.push(slope === 0 ? 0 : (s0 * v1 - s1 * v0) / slope);
      value.push((v0 - rate[n] * s1) / s0);
      continue;
    }
    value.push((v0 * (s2 * s4 - s3 * s3) - s1 * (v1 * s4 - v2 * s3) + s2 * (v1 * s3 - v2 * s2)) / det);
    rate.push((s0 * (v1 * s4 - v2 * s3) - v0 * (s1 * s4 - s2 * s3) + s2 * (s1 * v2 - s2 * v1)) / det);
  }
  return { value, rate };
}

export function droop(at: readonly number[], angles: readonly number[]): number | null {
  for (let n = 1; n < at.length; n += 1) {
    if (angles[n] > -35) continue;
    const after = angles.slice(n, n + 4);
    if (after.length < 2 || middle(after) > -35) continue;
    let from = n;
    while (from > 0 && angles[from - 1] > angles[from] && angles[from - 1] > -60 && angles[from] < -12) from -= 1;
    return at[from];
  }
  return null;
}

function sumsOf(path: readonly Point[], landing: number, averaged: boolean): Sums {
  const at = path.map((p) => p[0]);
  const x = smoothed(at, path.map((p) => p[1]));
  const y = smoothed(at, path.map((p) => p[2]));
  const last = path.length - 1;
  const head = at.filter((t) => t <= 0.12).length;
  const firsts = Math.min(last, Math.max(3, head));
  const mean = (list: readonly number[]): number => list.reduce((sum, one) => sum + one, 0) / list.length;
  const vx = mean(x.rate.slice(0, firsts));
  const vy = mean(y.rate.slice(0, firsts));
  const angles = x.rate.map((rate, n) => Math.atan2(y.rate[n], Math.max(rate, 0.01)) * deg);
  const inside = angles.slice(0, last);
  const distance = path[last][1] - path[0][1];
  const lost = path[0][2] - landing;
  const air = at[last];
  const ends = Math.max(0, last - 3);
  return {
    distance,
    air,
    speed: averaged ? distance / air : Math.hypot(vx, vy),
    angle: averaged ? null : Math.atan2(vy, vx) * deg,
    release: path[0][2],
    top: Math.max(...y.value),
    glide: lost > 0.15 ? distance / lost : null,
    steepest: averaged ? null : Math.max(0, -Math.min(...inside)),
    dropAt: averaged ? null : droop(at, angles),
    landSpeed: averaged ? null : Math.hypot(mean(x.rate.slice(ends, last)), mean(y.rate.slice(ends, last))),
    spread: null,
  };
}

function noseOf(trace: Trace, tilt: number, forward: number): number | null {
  if (trace.long < 3 || trace.long < trace.slim * 1.7) return null;
  let lean = -(trace.lean - tilt) * deg * forward;
  while (lean > 90) lean -= 180;
  while (lean <= -90) lean += 180;
  return lean;
}

function fromSide(traces: readonly Trace[], setup: Setup): Measured | null {
  const long = Math.hypot(setup.to.x - setup.from.x, setup.to.y - setup.from.y);
  if (long < 4) return null;
  const scale = setup.known / long;
  let tilt = 0;
  if (setup.upright === true) {
    const low = setup.from.y > setup.to.y ? setup.from : setup.to;
    const high = low === setup.from ? setup.to : setup.from;
    tilt = Math.atan2(high.x - low.x, low.y - high.y);
  } else if (setup.upright === false) {
    const left = setup.from.x < setup.to.x ? setup.from : setup.to;
    const right = left === setup.from ? setup.to : setup.from;
    tilt = Math.atan2(right.y - left.y, right.x - left.x);
  }
  const first = traces[0];
  const last = traces[traces.length - 1];
  const flat = (t: Trace): number => t.x * Math.cos(tilt) + t.y * Math.sin(tilt);
  const fallen = (t: Trace): number => t.y * Math.cos(tilt) - t.x * Math.sin(tilt);
  const forward = flat(last) >= flat(first) ? 1 : -1;
  const path = traces.map((t): Point => [t.seconds - first.seconds, (flat(t) - flat(first)) * forward * scale, setup.landing + (fallen(last) - fallen(t)) * scale, null, noseOf(t, tilt, forward)]);
  return { path, sums: sumsOf(path, setup.landing, false) };
}

export function floorFrom(bottom: readonly number[], top: readonly number[], known: number, eyeHeight: number): { down: Three; far: number } | null {
  const b = unit(bottom);
  const t = unit(top);
  const between = Math.acos(Math.min(1, dot(b, t)));
  const seen = (far: number): number => Math.atan2(eyeHeight, far) + Math.atan2(known - eyeHeight, far);
  let near = 0.2;
  let away = 40;
  if (between < 0.02 || between > seen(near) || between < seen(away)) return null;
  for (let n = 0; n < 50; n += 1) {
    const mid = (near + away) / 2;
    if (seen(mid) > between) near = mid;
    else away = mid;
  }
  const side = plus(b, scaled(t, -dot(b, t)));
  const across = unit(side);
  const below = Math.atan2(eyeHeight, near);
  const fromTop = between + Math.PI / 2 - below;
  return { down: unit(plus(scaled(t, Math.cos(fromTop)), scaled(across, Math.sin(fromTop)))), far: near };
}

function fromBehind(traces: readonly Trace[], setup: Setup, width: number, height: number): Measured | null {
  const f = Math.max(width, height) * (setup.lens ?? phoneLens);
  const ray = (spot: Spot): Three => unit([(spot.x - (width - 1) / 2) / f, (spot.y - (height - 1) / 2) / f, 1]);
  const low = setup.from.y > setup.to.y ? setup.from : setup.to;
  const high = low === setup.from ? setup.to : setup.from;
  const floor = floorFrom(ray(low), ray(high), setup.known, setup.eyeHeight);
  if (floor === null) return null;
  const { down } = floor;
  const last = traces[traces.length - 1];
  const end = ray(last);
  if (dot(end, down) < 0.03) return null;
  const spot = scaled(end, (setup.eyeHeight - setup.landing) / dot(end, down));
  const flat = plus(spot, scaled(down, -dot(spot, down)));
  const far = Math.hypot(...flat);
  const ahead = unit(flat);
  const aside = cross(down, ahead);
  const near = far * startShare(traces);
  const whole = last.seconds - traces[0].seconds;
  const path: Point[] = [];
  for (const trace of traces) {
    const seconds = trace.seconds - traces[0].seconds;
    const out = near + ((far - near) * seconds) / whole;
    const way = ray(trace);
    const along = dot(way, ahead);
    if (along < 0.05) return null;
    const at = scaled(way, out / along);
    path.push([seconds, out, setup.eyeHeight - dot(at, down), dot(at, aside), null]);
  }
  return { path, sums: sumsOf(path, setup.landing, true) };
}

export function startShare(traces: readonly Trace[]): number {
  const at = traces.map((t) => t.seconds - traces[0].seconds);
  const grown = traces.map((t) => 1 / Math.max(0.5, t.long));
  const slopes: number[] = [];
  const apart = Math.max(3, traces.length >> 2);
  for (let a = 0; a < at.length; a += 1) for (let b = a + apart; b < at.length; b += 1) slopes.push((grown[b] - grown[a]) / (at[b] - at[a]));
  if (slopes.length === 0) return 0.25;
  const slope = middle(slopes);
  const start = middle(grown.map((value, n) => value - slope * at[n]));
  return Math.min(0.45, Math.max(0.08, start / Math.max(1e-6, start + slope * at[at.length - 1])));
}

export function measure(traces: readonly Trace[], setup: Setup, width: number, height: number): Measured | null {
  if (traces.length < 4 || !(setup.known > 0)) return null;
  const once = (with_: Partial<Setup>, moved = 0): Measured | null => {
    const now = { ...setup, ...with_ };
    const mine = moved === 0 ? traces : traces.map((t, n) => (n === traces.length - 1 ? { ...t, y: t.y + moved } : t));
    return now.view === "side" ? fromSide(mine, now) : fromBehind(mine, now, width, height);
  };
  const out = once({});
  if (out === null || !(out.sums.distance > 0) || !(out.sums.air > 0)) return null;
  const nudge = Math.max(width, height) * 0.006;
  const lens = setup.lens ?? phoneLens;
  const tries = setup.view === "side"
    ? [once({ known: setup.known * 1.05 }), once({ to: longer(setup.from, setup.to, nudge) })]
    : [once({ lens: lens * 1.06 }), once({ eyeHeight: setup.eyeHeight + 0.06 }), once({ to: longer(setup.from, setup.to, nudge) }), once({}, nudge)];
  const offs = tries.flatMap((one) => (one === null ? [] : [one.sums.distance - out.sums.distance]));
  if (setup.view === "behind") offs.push(out.sums.distance * 0.05, out.path[0][1] * 0.5);
  return { path: out.path, sums: { ...out.sums, spread: Math.hypot(...offs) } };
}

function longer(from: Spot, to: Spot, by: number): Spot {
  const long = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: to.x + ((to.x - from.x) / long) * by, y: to.y + ((to.y - from.y) / long) * by };
}
