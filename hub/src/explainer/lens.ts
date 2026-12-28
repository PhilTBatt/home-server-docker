import { add, cross, dot, scale, sub } from "../forge/camera.js";
import type { V3 } from "./format.js";

export type Pose = { yaw: number; pitch: number; dist: number; target: V3 };
export type Frame = { aspect: number };
export type Basis = { eye: V3; forward: V3; right: V3; up: V3 };
export type Seen = { x: number; y: number; depth: number };

export const lensDegrees = 26;
export const tan = Math.tan((lensDegrees * Math.PI) / 360);

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function basisOf(pose: Pose): Basis {
  const pitch = rad(pose.pitch);
  const yaw = rad(pose.yaw);
  const away: V3 = [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)];
  const forward = scale(away, -1);
  const right: V3 = [-Math.sin(yaw), Math.cos(yaw), 0];
  return { eye: add(pose.target, scale(away, pose.dist)), forward, right, up: cross(right, forward) };
}

export function seen(basis: Basis, point: V3, aspect: number): Seen {
  const to = sub(point, basis.eye);
  const depth = dot(to, basis.forward);
  const safe = Math.max(depth, 1e-6);
  return { x: (dot(to, basis.right) / (safe * tan * aspect) + 1) / 2, y: (1 - dot(to, basis.up) / (safe * tan)) / 2, depth };
}

export function framed(points: readonly V3[], from: readonly [number, number], fill: number, frame: Frame, sides: number, shift: readonly [number, number] = [0, 0]): Pose {
  let pose: Pose = { yaw: from[0], pitch: from[1], dist: 1000, target: [0, 0, 0] };
  if (points.length === 0) return pose;
  const { forward, right, up } = basisOf(pose);
  const flat = points.map((point) => [dot(point, right), dot(point, up), dot(point, forward)] as V3);
  const mid = (k: number) => (Math.min(...flat.map((one) => one[k] as number)) + Math.max(...flat.map((one) => one[k] as number))) / 2;
  const centre: V3 = [mid(0), mid(1), mid(2)];
  const roomX = frame.aspect * tan * (1 - 2 * sides);
  const roomY = tan;
  let dist = 1000;
  for (let turn = 0; turn < 24; turn += 1) {
    let low = [Infinity, Infinity];
    let high = [-Infinity, -Infinity];
    let least = 0;
    for (const one of flat) {
      const depth = Math.max(dist + one[2] - centre[2], dist * 0.05);
      const x = (one[0] - centre[0]) / depth;
      const y = (one[1] - centre[1]) / depth;
      low = [Math.min(low[0] as number, x), Math.min(low[1] as number, y)];
      high = [Math.max(high[0] as number, x), Math.max(high[1] as number, y)];
      least = Math.min(least, one[2] - centre[2]);
    }
    centre[0] += (((low[0] as number) + (high[0] as number)) / 2) * dist;
    centre[1] += (((low[1] as number) + (high[1] as number)) / 2) * dist;
    const share = Math.max(((high[0] as number) - (low[0] as number)) / 2 / roomX, ((high[1] as number) - (low[1] as number)) / 2 / roomY, 1e-4) / fill;
    dist = Math.max(dist * lerp(1, share, 0.8), -least * 1.15, 0.5);
  }
  const across = -shift[0] * 2 * frame.aspect * tan * dist;
  const upBy = -shift[1] * 2 * tan * dist;
  const target = add(add(scale(right, centre[0] + across), scale(up, centre[1] + upBy)), scale(forward, centre[2]));
  pose = { ...pose, dist, target };
  return pose;
}

export function nearestTurn(from: number, to: number): number {
  return from + ((((to - from) % 360) + 540) % 360) - 180;
}

export function between(from: Pose, to: Pose, t: number): Pose {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const yaw = nearestTurn(from.yaw, to.yaw);
  const closer = to.dist / from.dist;
  const along = Math.abs(closer - 1) < 0.001 ? t : (closer ** t - 1) / (closer - 1);
  return { yaw: lerp(from.yaw, yaw, t), pitch: lerp(from.pitch, to.pitch, t), dist: Math.exp(lerp(Math.log(from.dist), Math.log(to.dist), t)), target: [lerp(from.target[0], to.target[0], along), lerp(from.target[1], to.target[1], along), lerp(from.target[2], to.target[2], along)] };
}

export function swing(from: Pose, to: Pose): number {
  const turn = Math.hypot(nearestTurn(from.yaw, to.yaw) - from.yaw, to.pitch - from.pitch);
  const closer = Math.log(to.dist / from.dist);
  const usual = Math.abs(closer) < 0.001 ? from.dist : (to.dist - from.dist) / closer;
  const slide = (Math.hypot(...sub(from.target, to.target)) / usual) * 57.3;
  const zoom = Math.abs(closer) * 22;
  return Math.max(turn, slide * 0.6, zoom);
}

export function swept(from: Pose, to: Pose): number {
  const turn = Math.acos(Math.max(-1, Math.min(1, dot(basisOf(from).forward, basisOf(to).forward))));
  return turn * 0.5 + Math.hypot(...sub(from.target, to.target)) / from.dist + Math.abs(Math.log(to.dist / from.dist)) * tan;
}
