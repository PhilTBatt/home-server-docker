import type { Block } from "./goals.js";
import { index, isRound, yawOf, type Axis, type PartKind, type Robot, type Vec } from "./model.js";
import type { Room } from "./rooms.js";
import type { Pad } from "./store.js";

export type Quat = [number, number, number, number];
export type Camera = { yaw: number; pitch: number; dist: number; target: Vec; width: number; height: number };
export type Solid = { id: string; kind: PartKind | "block"; at: Vec; size: Vec; quat: Quat; axis: Axis };
export type Face = { id: string; kind: Solid["kind"]; points: number[]; shade: number; depth: number; round: number };
export type Spot = { x: number; y: number; depth: number };

export const fov = (35 * Math.PI) / 180;
export const light: Vec = [0.37, 0.8, 0.47];
export const rimSides = 14;
export const pitchLow = -1.3;
export const pitchHigh = 1.45;
export const nearest = 120;
export const farthest = 6000;
export const nearEdge = 10;
const same: Quat = [0, 0, 0, 1];

export function turned(q: Quat, v: Vec): Vec {
  const tx = 2 * (q[1] * v[2] - q[2] * v[1]);
  const ty = 2 * (q[2] * v[0] - q[0] * v[2]);
  const tz = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [v[0] + q[3] * tx + (q[1] * tz - q[2] * ty), v[1] + q[3] * ty + (q[2] * tx - q[0] * tz), v[2] + q[3] * tz + (q[0] * ty - q[1] * tx)];
}

function facing(solid: Pick<Solid, "quat" | "axis">): Quat {
  const yaw = yawOf(solid.axis);
  if (yaw === 0) return solid.quat;
  const [s, c] = [Math.sin(yaw / 2), Math.cos(yaw / 2)];
  const [x, y, z, w] = solid.quat;
  return [x * c - z * s, y * c + w * s, z * c + x * s, w * c - y * s];
}

export function eyeOf(camera: Camera): Vec {
  const flat = Math.cos(camera.pitch) * camera.dist;
  return [camera.target[0] + flat * Math.sin(camera.yaw), camera.target[1] + Math.sin(camera.pitch) * camera.dist, camera.target[2] + flat * Math.cos(camera.yaw)];
}

type Basis = { eye: Vec; f: Vec; r: Vec; u: Vec; focal: number };

function unit(v: Vec): Vec {
  const long = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / long, v[1] / long, v[2] / long];
}

function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function basisOf(camera: Camera): Basis {
  const eye = eyeOf(camera);
  const f = unit([camera.target[0] - eye[0], camera.target[1] - eye[1], camera.target[2] - eye[2]]);
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  return { eye, f, r, u, focal: (0.5 * camera.height) / Math.tan(fov / 2) };
}

function spot(basis: Basis, camera: Camera, p: Vec): Spot | null {
  const rel: Vec = [p[0] - basis.eye[0], p[1] - basis.eye[1], p[2] - basis.eye[2]];
  const depth = dot(rel, basis.f);
  if (depth < 1) return null;
  return { x: camera.width / 2 + (basis.focal * dot(rel, basis.r)) / depth, y: camera.height / 2 - (basis.focal * dot(rel, basis.u)) / depth, depth };
}

function inFront(basis: Basis, corners: readonly Vec[]): Vec[] {
  const deep = corners.map((p) => dot([p[0] - basis.eye[0], p[1] - basis.eye[1], p[2] - basis.eye[2]], basis.f) - nearEdge);
  if (deep.every((one) => one >= 0)) return [...corners];
  const out: Vec[] = [];
  corners.forEach((p, at) => {
    const next = (at + 1) % corners.length;
    const [here, there] = [deep[at] as number, deep[next] as number];
    if (here >= 0) out.push(p);
    if (here >= 0 === there >= 0) return;
    const q = corners[next] as Vec;
    const share = here / (here - there);
    out.push([p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share, p[2] + (q[2] - p[2]) * share]);
  });
  return out;
}

export function project(camera: Camera, p: Vec): Spot | null {
  return spot(basisOf(camera), camera, p);
}

export function lift(robot: Robot): number {
  let low = Infinity;
  for (const part of robot.parts) low = Math.min(low, part.at[1] - part.size[1] / 2);
  return 1 - low;
}

export function solidsOf(robot: Robot, frame?: readonly number[], from = 0): Solid[] {
  const up = lift(robot);
  return robot.parts.map((part, at) => {
    if (frame === undefined) return { id: part.id, kind: part.kind, at: [part.at[0], part.at[1] + up, part.at[2]], size: part.size, quat: same, axis: part.axis };
    const o = from + at * 7;
    return { id: part.id, kind: part.kind, at: [(frame[o] as number) / 10, (frame[o + 1] as number) / 10, (frame[o + 2] as number) / 10], size: part.size, quat: [(frame[o + 3] as number) / 10000, (frame[o + 4] as number) / 10000, (frame[o + 5] as number) / 10000, (frame[o + 6] as number) / 10000], axis: part.axis };
  });
}

export function blockSolids(blocks: readonly Block[]): Solid[] {
  return blocks.map((block, at) => ({ id: `block${at}`, kind: "block" as const, at: block.at, size: block.size, quat: same, axis: "y" as Axis }));
}

const boxFaces: readonly { n: Vec; c: readonly Vec[] }[] = [
  { n: [1, 0, 0], c: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
  { n: [-1, 0, 0], c: [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]] },
  { n: [0, 1, 0], c: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
  { n: [0, -1, 0], c: [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]] },
  { n: [0, 0, 1], c: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], c: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];

function place(solid: Solid, quat: Quat, local: Vec): Vec {
  const t = turned(quat, local);
  return [solid.at[0] + t[0], solid.at[1] + t[1], solid.at[2] + t[2]];
}

function shadeOf(normal: Vec): number {
  const l = unit(light);
  return 0.5 + 0.5 * Math.max(0, dot(normal, l));
}

function wheelFaces(solid: Solid): { n: Vec; c: Vec[] }[] {
  const k = index(solid.axis);
  const [a, b] = ([0, 1, 2] as const).filter((one) => one !== k) as [0 | 1 | 2, 0 | 1 | 2];
  const half = (solid.size[k] as number) / 2;
  const radius = (solid.size[a] as number) / 2;
  const at = (angle: number, side: number): Vec => {
    const p: Vec = [0, 0, 0];
    p[k] = side * half;
    p[a] = Math.cos(angle) * radius;
    p[b] = Math.sin(angle) * radius;
    return p;
  };
  const out: { n: Vec; c: Vec[] }[] = [];
  const top: Vec[] = [];
  const bottom: Vec[] = [];
  for (let i = 0; i < rimSides; i += 1) {
    const from = (i / rimSides) * 2 * Math.PI;
    const to = ((i + 1) / rimSides) * 2 * Math.PI;
    const n: Vec = [0, 0, 0];
    n[a] = Math.cos((from + to) / 2);
    n[b] = Math.sin((from + to) / 2);
    out.push({ n, c: [at(from, -1), at(to, -1), at(to, 1), at(from, 1)] });
    top.push(at(from, 1));
    bottom.unshift(at(from, -1));
  }
  const up: Vec = [0, 0, 0];
  up[k] = 1;
  const down: Vec = [0, 0, 0];
  down[k] = -1;
  out.push({ n: up, c: top }, { n: down, c: bottom });
  return out;
}

export function facesOf(camera: Camera, solids: readonly Solid[]): Face[] {
  const basis = basisOf(camera);
  const order = solids
    .map((solid) => ({ solid, far: Math.hypot(solid.at[0] - basis.eye[0], solid.at[1] - basis.eye[1], solid.at[2] - basis.eye[2]) + (solid.kind === "block" ? 1e6 : 0) }))
    .sort((a, b) => b.far - a.far);
  const faces: Face[] = [];
  for (const { solid } of order) {
    if (solid.kind === "ball") {
      const centre = spot(basis, camera, solid.at);
      if (centre !== null) faces.push({ id: solid.id, kind: solid.kind, points: [centre.x, centre.y], shade: 0.9, depth: centre.depth, round: (basis.focal * solid.size[0]) / 2 / centre.depth });
      continue;
    }
    const quat = facing(solid);
    const list = isRound(solid.kind as PartKind) ? wheelFaces(solid) : boxFaces.map((face) => ({ n: face.n, c: face.c.map((corner) => [(corner[0] * solid.size[0]) / 2, (corner[1] * solid.size[1]) / 2, (corner[2] * solid.size[2]) / 2] as Vec) }));
    for (const face of list) {
      const normal = turned(quat, face.n);
      const first = place(solid, quat, face.c[0] as Vec);
      if (dot(normal, [basis.eye[0] - first[0], basis.eye[1] - first[1], basis.eye[2] - first[2]]) <= 0) continue;
      const seen = inFront(basis, face.c.map((corner) => place(solid, quat, corner))).flatMap((corner) => spot(basis, camera, corner) ?? []);
      if (seen.length > 2) faces.push({ id: solid.id, kind: solid.kind, points: seen.flatMap((at) => [at.x, at.y]), shade: shadeOf(normal), depth: seen.reduce((sum, at) => sum + at.depth, 0) / seen.length, round: 0 });
    }
  }
  return faces;
}

export function pickParts(camera: Camera, solids: readonly Solid[], x: number, y: number): string[] {
  const basis = basisOf(camera);
  const dir = unit([basis.f[0] + (basis.r[0] * (x - camera.width / 2)) / basis.focal - (basis.u[0] * (y - camera.height / 2)) / basis.focal, basis.f[1] + (basis.r[1] * (x - camera.width / 2)) / basis.focal - (basis.u[1] * (y - camera.height / 2)) / basis.focal, basis.f[2] + (basis.r[2] * (x - camera.width / 2)) / basis.focal - (basis.u[2] * (y - camera.height / 2)) / basis.focal]);
  const hits: { id: string; at: number }[] = [];
  for (const solid of solids) {
    if (solid.kind === "block") continue;
    const quat = facing(solid);
    const back: Quat = [-quat[0], -quat[1], -quat[2], quat[3]];
    const o = turned(back, [basis.eye[0] - solid.at[0], basis.eye[1] - solid.at[1], basis.eye[2] - solid.at[2]]);
    const d = turned(back, dir);
    let enter = -Infinity;
    let leave = Infinity;
    let miss = false;
    for (const k of [0, 1, 2] as const) {
      const half = (solid.size[k] as number) / 2 + 3;
      if (Math.abs(d[k] as number) < 1e-9) {
        if (Math.abs(o[k] as number) > half) miss = true;
        continue;
      }
      const a = (-half - (o[k] as number)) / (d[k] as number);
      const b = (half - (o[k] as number)) / (d[k] as number);
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    }
    if (miss || enter > leave || leave < 0) continue;
    hits.push({ id: solid.id, at: enter });
  }
  return hits.sort((a, b) => a.at - b.at).map((hit) => hit.id);
}

export function pickPart(camera: Camera, solids: readonly Solid[], x: number, y: number, selected: string | null = null): string | null {
  const hits = pickParts(camera, solids, x, y);
  return hits[0] === selected && hits.length > 1 ? (hits[1] as string) : (hits[0] ?? null);
}

export function padNormal(face: Pad["face"]): Vec {
  const n: Vec = [0, 0, 0];
  n[index(face.charAt(1) as Axis)] = face.charAt(0) === "+" ? 1 : -1;
  return n;
}

export function shownPads(camera: Camera, pads: readonly Pad[], up: number): { pad: Pad; x: number; y: number }[] {
  const basis = basisOf(camera);
  const out: { pad: Pad; x: number; y: number }[] = [];
  for (const pad of pads) {
    const at: Vec = [pad.at[0], pad.at[1] + up, pad.at[2]];
    if (dot(padNormal(pad.face), [basis.eye[0] - at[0], basis.eye[1] - at[1], basis.eye[2] - at[2]]) <= 0) continue;
    const seen = spot(basis, camera, at);
    if (seen !== null) out.push({ pad, x: seen.x, y: seen.y });
  }
  return out;
}

export function pickPad(shown: readonly { pad: Pad; x: number; y: number }[], x: number, y: number, reach: number): Pad | null {
  let best: Pad | null = null;
  let near = reach;
  for (const one of shown) {
    const far = Math.hypot(one.x - x, one.y - y);
    if (far <= near) {
      near = far;
      best = one.pad;
    }
  }
  return best;
}

export function orbit(camera: Camera, dx: number, dy: number): Camera {
  return { ...camera, yaw: camera.yaw - dx * 0.008, pitch: Math.max(pitchLow, Math.min(pitchHigh, camera.pitch + dy * 0.008)) };
}

export function zoom(camera: Camera, by: number): Camera {
  return { ...camera, dist: Math.max(nearest, Math.min(farthest, camera.dist / by)) };
}

export type Fill = { wide: number; tall: number; up: number };
export const stageFill: Fill = { wide: 0.86, tall: 0.78, up: 0 };

function cornersOf(solid: Solid): Vec[] {
  const half = solid.size.map((one) => one / 2) as Vec;
  return [0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
    const t = turned(facing(solid), [n & 1 ? half[0] : -half[0], n & 2 ? half[1] : -half[1], n & 4 ? half[2] : -half[2]]);
    return [solid.at[0] + t[0], solid.at[1] + t[1], solid.at[2] + t[2]];
  });
}

export function framed(camera: Camera, solids: readonly Solid[], fill: Fill = stageFill, least = nearest): Camera {
  const corners = solids.filter((solid) => solid.kind !== "block").flatMap(cornersOf);
  if (corners.length === 0) return camera;
  const low = [0, 1, 2].map((k) => Math.min(...corners.map((one) => one[k] as number))) as Vec;
  const high = [0, 1, 2].map((k) => Math.max(...corners.map((one) => one[k] as number))) as Vec;
  const within = (dist: number): number => Math.max(least, Math.min(farthest, dist));
  const span = Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]);
  let next: Camera = { ...camera, target: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2], dist: within(span / Math.tan(fov / 2) / Math.min(1, camera.width / camera.height)) };
  for (let turn = 0; turn < 6; turn += 1) {
    const basis = basisOf(next);
    const seen = corners.flatMap((corner) => spot(basis, next, corner) ?? []);
    if (seen.length < corners.length) break;
    const [left, right, top, bottom] = [Math.min(...seen.map((at) => at.x)), Math.max(...seen.map((at) => at.x)), Math.min(...seen.map((at) => at.y)), Math.max(...seen.map((at) => at.y))];
    const size = next.dist / basis.focal;
    const across = ((left + right) / 2 - next.width / 2) * size;
    const down = ((top + bottom) / 2 - next.height * (0.5 - fill.up)) * size;
    const target = next.target.map((one, k) => one + (basis.r[k] as number) * across - (basis.u[k] as number) * down) as Vec;
    next = { ...next, target, dist: within(next.dist * Math.max((right - left) / (next.width * fill.wide), (bottom - top) / (next.height * fill.tall))) };
  }
  return next;
}

export function overRoom(camera: Camera, room: Room): Camera {
  const wide = Math.max(room.wide / Math.max(0.2, camera.width / camera.height), room.deep * 1.15);
  return { ...camera, yaw: 0, pitch: 1.05, target: [room.left + room.wide / 2, 0, room.back + room.deep / 2], dist: Math.min(farthest, (wide * 0.62) / Math.tan(fov / 2)) };
}

export function followed(camera: Camera, at: Vec, ease: number): Camera {
  return { ...camera, target: [camera.target[0] + (at[0] - camera.target[0]) * ease, camera.target[1], camera.target[2] + (at[2] - camera.target[2]) * ease] };
}

export const startCamera: Camera = { yaw: 0.7, pitch: 0.5, dist: 600, target: [0, 40, 0], width: 400, height: 400 };
