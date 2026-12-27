import type { LookFrame, Pen } from "../../wall-look-pen.js";
import { ease, mix } from "../../wall-look-pen.js";
import type { Bounds, Vec } from "../model/view.js";
import { halfAfter, planOf, posesAt, readScene, type Pose, type Scene } from "../pieces/place.js";
import type { Build } from "./build.js";
import type { Box } from "./marks.js";
import { furthestFirst, lowOf, nearer, slicesOf, type Boxed, type Slice } from "./order.js";
import { loopArea, type Outline, type OutlinePiece, type Spot } from "./paint.js";
import { slab, spotIn, toPen, towards, turnedBy, upOf, type Lying } from "./slab.js";

type Piece = { id: string; colour: string; from: OutlinePiece; lie: { size: Vec; yaw: number; middle: Vec }; half: Vec };
type Laid = Pose & { half: Vec };
export type Joined = { scene: Scene; pieces: Map<string, Piece>; plan: ReturnType<typeof planOf> };
export type Stage = { laid: Laid[]; bounds: Bounds };

export const slideTimes = 3;
export const slideCycle = 7;
export const doneTone = "#8FA0B4";
const steps = 2;
const area = { x: 700, y: 180, wide: 1124, tall: 720 };
const leaveBy = 0.6;
const hullMost = 400;
const kept = new WeakMap<object, Joined | null>();
const state = { key: "", was: null as Bounds | null, now: null as Bounds | null, at: -Infinity, sheets: [] as HTMLCanvasElement[], drawn: "", shift: [0, 0] as [number, number], leaving: false };

function hull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const at of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2) as [[number, number], [number, number]];
        if ((b[0] - a[0]) * (at[1] - a[1]) - (b[1] - a[1]) * (at[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(at);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

export function lieOf(piece: Pick<OutlinePiece, "layers">): Piece["lie"] {
  const all = piece.layers.flatMap((layer) => layer.loops.filter((loop) => loopArea(loop) > 0).flatMap((loop) => Array.from({ length: loop.length / 2 }, (_, i): [number, number] => [loop[i * 2] as number, loop[i * 2 + 1] as number])));
  const edge = hull(all).slice(0, hullMost);
  const [low, high] = [lowOf(piece), piece.layers[piece.layers.length - 1]?.z ?? 0];
  let least = Infinity;
  let lie: Piece["lie"] = { size: [1, 1, Math.max(0.1, high - low)], yaw: 0, middle: [0, 0, (low + high) / 2] };
  for (let turn = 0; turn < 90 * steps; turn += 1) {
    const [c, s] = [Math.cos((turn * Math.PI) / (180 * steps)), Math.sin((turn * Math.PI) / (180 * steps))];
    const [us, vs] = [edge.map(([x, y]) => x * c + y * s), edge.map(([x, y]) => y * c - x * s)];
    const [u, U, v, V] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    if (!((U - u) * (V - v) < least * (1 - 1e-6))) continue;
    least = (U - u) * (V - v);
    const along = U - u >= V - v;
    const [mu, mv] = [(u + U) / 2, (v + V) / 2];
    lie = { size: [Math.max(U - u, V - v), Math.min(U - u, V - v), high - low], yaw: turn / steps + (along ? 0 : 90), middle: [mu * c - mv * s, mu * s + mv * c, (low + high) / 2] };
  }
  return lie;
}

function boxOf(piece: Pick<OutlinePiece, "layers">): Bounds {
  const box: Bounds = { min: [Infinity, Infinity, lowOf(piece)], max: [-Infinity, -Infinity, piece.layers[piece.layers.length - 1]?.z ?? 0] };
  for (const layer of piece.layers) for (const loop of layer.loops) for (let i = 0; i < loop.length; i += 1) {
    box.min[i % 2 as 0 | 1] = Math.min(box.min[i % 2 as 0 | 1], loop[i] as number);
    box.max[i % 2 as 0 | 1] = Math.max(box.max[i % 2 as 0 | 1], loop[i] as number);
  }
  return box;
}

function made(goes: unknown, outline: Outline): Joined | null {
  if (typeof goes !== "object" || goes === null) return null;
  const { places, steps: all } = goes as { places?: unknown; steps?: unknown };
  if (!Array.isArray(all) || all.length === 0) return null;
  const pieces = new Map(outline.pieces.filter((piece) => piece.layers.length > 0).map((from): [string, Piece] => {
    const box = boxOf(from);
    const lie = places === "real" ? { size: [0, 1, 2].map((axis) => (box.max[axis] as number) - (box.min[axis] as number)) as Vec, yaw: 0, middle: [0, 1, 2].map((axis) => ((box.max[axis] as number) + (box.min[axis] as number)) / 2) as Vec } : lieOf(from);
    return [from.id, { id: from.id, colour: from.colour, from, lie, half: lie.size.map((one) => one / 2) as Vec }];
  }));
  const scene = readScene({ places, pieces: [...pieces.values()].map((piece) => ({ id: piece.id, name: piece.id, ...boxOf(piece.from), size: piece.lie.size, yaw: piece.lie.yaw, middle: piece.lie.middle })), steps: all.map((step) => ({ ...(step as object), stop: "" })) });
  return scene === null ? null : { scene, pieces, plan: planOf(scene) };
}

export function joinedOf(build: Build, outline: Outline): Joined | null {
  const goes = (build as { goes?: unknown }).goes;
  if (typeof goes !== "object" || goes === null) return null;
  if (!kept.has(goes)) kept.set(goes, made(goes, outline));
  return kept.get(goes) ?? null;
}

export function stageAt(joined: Joined, at: number): Stage {
  const { poses } = posesAt(joined.scene, at, joined.plan);
  const laid = poses.filter((pose) => pose.look !== "later" && pose.look !== "hidden").map((pose): Laid => ({ ...pose, half: halfAfter((joined.pieces.get(pose.id) as Piece).lie.size, pose.tilt) }));
  const bounds: Bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const one of laid) for (const spot of [one.at, one.from]) for (const axis of [0, 1, 2] as const) {
    bounds.min[axis] = Math.min(bounds.min[axis], spot[axis] - one.half[axis]);
    bounds.max[axis] = Math.max(bounds.max[axis], spot[axis] + one.half[axis]);
  }
  return laid.length === 0 ? { laid, bounds: { min: [-10, -10, 0], max: [10, 10, 10] } } : { laid, bounds };
}

function boxed(one: Laid): Boxed {
  const [low, high] = [toPen(one.at.map((at, axis) => at - (one.half[axis] as number)) as Vec), toPen(one.at.map((at, axis) => at + (one.half[axis] as number)) as Vec)];
  return { id: one.id, min: [low[0], high[1], low[2]], max: [high[0], low[1], high[2]] };
}

function facingUp(from: OutlinePiece, pose: Lying, toward: Spot, quick: boolean): Slice[] {
  const slices = slicesOf(from, quick);
  if (upOf(pose, toward) >= 0) return slices;
  return slices.reverse().map((slice, i) => ({ ...slice, last: i === slices.length - 1 }));
}

type Item = { id: string; slice: Slice };

function inTurn(joined: Joined, laid: readonly Laid[], boxes: readonly Boxed[], toward: Spot, quick: boolean): Item[] {
  return furthestFirst(boxes, toward).flatMap((some) => {
    const all = laid.filter((one) => some.includes(one.id)).map((one) => ({ one, box: boxes.find((box) => box.id === one.id) as Boxed, slices: facingUp((joined.pieces.get(one.id) as Piece).from, one, toward, quick) }));
    const big = ({ box }: { box: Boxed }) => [0, 1, 2].reduce((sum, axis) => sum * Math.max(0.1, (box.max[axis] as number) - (box.min[axis] as number)), 1);
    all.sort((a, b) => big(b) - big(a));
    const items = all.flatMap(({ one, slices }) => slices.map((slice) => ({ id: one.id, slice, high: one.at[2] + Math.abs(turnedBy(one, [0, 0, 1])[2]) * Math.max(...[slice.z, slice.foot].map((z) => (z - one.middle[2]) * Math.sign(turnedBy(one, [0, 0, 1])[2]))) })));
    return all.some(({ one }) => one.tilt.quarters === 1) ? items : items.sort((a, b) => a.high - b.high);
  });
}

export function shareAt(seconds: number): number {
  if (seconds < 0 || seconds >= slideTimes * slideCycle) return 0;
  const t = seconds % slideCycle;
  return t < 0.6 ? 0 : t < 2.1 ? ease((t - 0.6) / 1.5) : t < 4.6 ? 1 : t < 5.8 ? 1 - ease((t - 4.6) / 1.2) : 0;
}

export function togetherRests(f: LookFrame): boolean {
  return !f.still && state.key !== "" && f.t - state.at > slideTimes * slideCycle + 2;
}

function cornersOf(bounds: Bounds): Spot[] {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => toPen([0, 1, 2].map((axis) => ((i >> axis) & 1 ? bounds.max : bounds.min)[axis] as number) as Vec));
}

export function boundsNow(f: LookFrame, joined: Joined, at: number, id: string, change: number): { stage: Stage; corners: Spot[]; e: number; since: number } {
  const stage = stageAt(joined, at);
  const key = `${id} ${at}`;
  if (state.key !== key) {
    const same = state.key.startsWith(`${id} `) && !f.still;
    Object.assign(state, { key, was: same ? state.now : null, at: same ? f.t : f.t - change, leaving: same && state.drawn !== "" });
  }
  const p = f.still || f.t < state.at ? 1 : Math.min(1, (f.t - state.at) / change);
  const e = ease(p);
  const { was } = state;
  const between = (side: "min" | "max") => stage.bounds[side].map((one, axis) => (was === null ? one : mix(was[side][axis] as number, one, e))) as Vec;
  const now = { min: between("min"), max: between("max") };
  if (p >= 1) state.was = null;
  state.now = now;
  return { stage, corners: cornersOf(now), e, since: f.still ? -1 : f.t - state.at - change };
}

export type Tones = (id: string) => string;

export function paintTogether(pen: Pen, joined: Joined, at: { stage: Stage; e: number; since: number }, tones: Tones, key: string, quick: boolean, a: number): void {
  const { stage, e, since } = at;
  const toward = towards(pen);
  const boxes = stage.laid.map(boxed);
  const now = stage.laid.filter((one) => one.look === "now");
  const moving = new Set(now.map((one) => one.id));
  const inFront = new Set(boxes.filter((box) => !moving.has(box.id) && boxes.some((other) => moving.has(other.id) && nearer(box, other, toward) > 0)).map((box) => box.id));
  while (state.sheets.length < 4) state.sheets.push(pen.makeCanvas(area.wide, area.tall));
  const onSheet = (sheet: number, run: (context: CanvasRenderingContext2D) => void) => {
    const context = (state.sheets[sheet] as HTMLCanvasElement).getContext("2d");
    if (context === null) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.clearRect(0, 0, area.wide, area.tall);
    run(context);
  };
  if (state.leaving) onSheet(3, (context) => [0, 1, 2].forEach((sheet) => context.drawImage(state.sheets[sheet] as HTMLCanvasElement, sheet === 1 ? state.shift[0] : 0, sheet === 1 ? state.shift[1] : 0)));
  state.leaving = false;
  if (state.drawn !== key || !pen.kept.has("together")) {
    pen.kept.set("together", true);
    state.drawn = key;
    const items = inTurn(joined, stage.laid, boxes, toward, quick);
    [(id: string) => !moving.has(id) && !inFront.has(id), (id: string) => moving.has(id), (id: string) => inFront.has(id)].forEach((mine, sheet) => onSheet(sheet, (context) => {
      const k = pen.k;
      context.setTransform(1, 0, 0, 1, -area.x, -area.y);
      pen.k = context;
      try {
        for (const { id, slice } of items) {
          const pose = stage.laid.find((one) => one.id === id);
          if (!mine(id) || pose === undefined) continue;
          slab(pen, pose, slice, pose.look === "now" ? tones(id) : pen.blend(pen.colour(tones(id)), doneTone, 0.72), pose.look === "clear" ? 0.34 : 1, quick);
        }
      } finally {
        pen.k = k;
      }
    }));
  }
  const first = now[0];
  const [x, y] = first === undefined ? [0, 0] : pen.project(toPen(first.at));
  const [X, Y] = first === undefined ? [0, 0] : pen.project(toPen(first.from));
  const share = shareAt(since);
  const by: [number, number] = [(X - x) * (1 - share), (Y - y) * (1 - share)];
  state.shift = by;
  const k = pen.k;
  const put = (sheet: number, dx = 0, dy = 0, seen = 1) => {
    k.globalAlpha = Math.min(1, a * seen);
    k.drawImage(state.sheets[sheet] as HTMLCanvasElement, area.x + dx, area.y + dy);
    k.globalAlpha = 1;
  };
  put(0);
  const arriving = ease(e * 1.6 - 0.6);
  const under = first !== undefined && toPen(first.from)[2] < toPen(first.at)[2] - 0.01;
  const goes = () => {
    if (Math.hypot(X - x, Y - y) < 4) return;
    for (const one of now) landing(pen, joined, one, by, (1 - share) * arriving * a);
  };
  if (under) goes();
  put(1, by[0], by[1], arriving);
  put(2);
  if (!under) goes();
  if (e < leaveBy) put(3, 0, 0, 1 - ease(e / leaveBy));
  if (now.length === 0 || arriving <= 0.01) return;
  const spots = now.flatMap((one) => cornersOf({ min: one.at.map((at, axis) => at - (one.half[axis] as number)) as Vec, max: one.at.map((at, axis) => at + (one.half[axis] as number)) as Vec }).map((spot) => pen.project(spot)));
  const [left, right] = [Math.min(...spots.map((spot) => spot[0])), Math.max(...spots.map((spot) => spot[0]))];
  const [top, bottom] = [Math.min(...spots.map((spot) => spot[1])), Math.max(...spots.map((spot) => spot[1]))];
  pen.lock((left + right) / 2 + by[0], (top + bottom) / 2 + by[1], right - left + 34, bottom - top + 34, "jarvis", arriving * a, arriving);
}

function landing(pen: Pen, joined: Joined, pose: Laid, by: [number, number], a: number): void {
  if (a <= 0.02) return;
  const from = joined.pieces.get(pose.id)?.from;
  const layers = from?.layers ?? [];
  const k = pen.k;
  const up = upOf(pose, towards(pen));
  const near = up >= 0 ? layers[0] : layers[layers.length - 1];
  const z = up >= 0 ? (from === undefined ? 0 : lowOf(from)) : (near?.z ?? 0);
  for (const loop of near?.loops ?? []) {
    if (loopArea(loop) <= 0) continue;
    const path = Array.from({ length: loop.length / 2 }, (_, i) => pen.project(spotIn(pose, loop[i * 2] as number, loop[i * 2 + 1] as number, z)));
    k.setLineDash([12, 9]);
    pen.line(path, "jarvis", 3, a * 0.95, { shut: 1, flat: 1 });
    k.setLineDash([]);
    pen.area(path, "jarvis", a * 0.1);
    const ends = [path.reduce((one, two) => (two[0] < one[0] ? two : one)), path.reduce((one, two) => (two[0] > one[0] ? two : one)), path.reduce((one, two) => (two[1] > one[1] ? two : one))];
    for (const [x, y] of ends) pen.line([[x + by[0], y + by[1]], [x, y]], "ghost", 1.8, a * 0.6, { flat: 1 });
  }
}

export function pieceInHand(pen: Pen, outline: Outline, ids: readonly string[], tones: Tones, box: Box): boolean {
  const shown = ids.flatMap((id) => outline.pieces.find((one) => one.id === id && one.layers.length > 0) ?? []).slice(0, 2);
  const wide = (box[2] - box[0]) / Math.max(1, shown.length);
  shown.forEach((from, index) => {
    const lie = lieOf(from);
    const pose = { at: [0, 0, lie.size[2] / 2] as Vec, tilt: { axis: "x" as const, quarters: 0 as const }, yaw: lie.yaw, middle: lie.middle };
    const half = lie.size.map((one) => one / 2) as Vec;
    const corners = cornersOf({ min: [-half[0], -half[1], 0], max: [half[0], half[1], lie.size[2]] });
    pen.camera(0.5, 0.6, 1, 0, 0);
    const spots = corners.map((spot) => pen.project(spot));
    const [x, X] = [Math.min(...spots.map((spot) => spot[0])), Math.max(...spots.map((spot) => spot[0]))];
    const [y, Y] = [Math.min(...spots.map((spot) => spot[1])), Math.max(...spots.map((spot) => spot[1]))];
    const by = Math.min((wide - 14) / (X - x), (box[3] - box[1]) / (Y - y));
    pen.camera(0.5, 0.6, by, box[0] + wide * (index + 0.5) - ((x + X) / 2) * by, (box[1] + box[3]) / 2 - ((y + Y) / 2) * by);
    for (const slice of slicesOf(from)) slab(pen, pose, slice, tones(from.id), 1, false);
  });
  return shown.length > 0;
}
