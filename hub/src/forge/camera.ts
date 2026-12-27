import type { V3 } from "./pose.js";

export type Cam = { yaw: number; pitch: number; dist: number; target: V3 };
export type Ray = { from: V3; dir: V3 };
export type Screen = { width: number; height: number };

export const fov = 35;
export const nearest = 20;
export const farthest = 3000;
export const startCam: Cam = { yaw: -58, pitch: 32, dist: 560, target: [0, 0, 30] };

const rad = (degrees: number) => (degrees * Math.PI) / 180;
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, by: number): V3 => [a[0] * by, a[1] * by, a[2] * by];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => {
  const size = length(a);
  return size === 0 ? [0, 0, 0] : scale(a, 1 / size);
};

export function eye(cam: Cam): V3 {
  const pitch = rad(cam.pitch);
  const yaw = rad(cam.yaw);
  return add(cam.target, [cam.dist * Math.cos(pitch) * Math.cos(yaw), cam.dist * Math.cos(pitch) * Math.sin(yaw), cam.dist * Math.sin(pitch)]);
}

export function basis(cam: Cam): { forward: V3; right: V3; up: V3 } {
  const forward = unit(sub(cam.target, eye(cam)));
  const right = unit(cross(forward, [0, 0, 1]));
  return { forward, right, up: cross(right, forward) };
}

export function rayAt(cam: Cam, x: number, y: number, screen: Screen): Ray {
  const { forward, right, up } = basis(cam);
  const tan = Math.tan(rad(fov) / 2);
  const nx = ((x / screen.width) * 2 - 1) * tan * (screen.width / screen.height);
  const ny = (1 - (y / screen.height) * 2) * tan;
  return { from: eye(cam), dir: unit(add(forward, add(scale(right, nx), scale(up, ny)))) };
}

export function project(cam: Cam, point: V3, screen: Screen): { x: number; y: number; depth: number } {
  const { forward, right, up } = basis(cam);
  const to = sub(point, eye(cam));
  const depth = dot(to, forward);
  const tan = Math.tan(rad(fov) / 2);
  const safe = Math.max(depth, 1e-6);
  return { x: ((dot(to, right) / (safe * tan * (screen.width / screen.height)) + 1) / 2) * screen.width, y: ((1 - dot(to, up) / (safe * tan)) / 2) * screen.height, depth };
}

export function pixelSize(cam: Cam, point: V3, screen: Screen): number {
  const depth = Math.max(1, dot(sub(point, eye(cam)), basis(cam).forward));
  return (2 * depth * Math.tan(rad(fov) / 2)) / screen.height;
}

export function orbit(cam: Cam, dx: number, dy: number): Cam {
  return { ...cam, yaw: cam.yaw - dx * 0.4, pitch: Math.max(-12, Math.min(89, cam.pitch + dy * 0.4)) };
}

export function zoom(cam: Cam, factor: number): Cam {
  return { ...cam, dist: Math.max(nearest, Math.min(farthest, cam.dist * factor)) };
}

export function pan(cam: Cam, dx: number, dy: number, screen: Screen): Cam {
  const { right, up } = basis(cam);
  const size = pixelSize(cam, cam.target, screen);
  const moved = add(cam.target, add(scale(right, -dx * size), scale(up, dy * size)));
  return { ...cam, target: [Math.max(-400, Math.min(400, moved[0])), Math.max(-400, Math.min(400, moved[1])), Math.max(-50, Math.min(400, moved[2]))] };
}

export function fit(min: V3, max: V3, screen: Screen, clear: number = screen.height, cam: Cam = startCam, least = 55, side = 0): Cam {
  const centre: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const radius = Math.max(least, length(sub(max, min)) / 2);
  const room = Math.min(Math.max(0.2, (screen.width - side) / screen.height), Math.max(0.2, clear / screen.height));
  const dist = Math.max(nearest, Math.min(farthest, (radius / (Math.tan(rad(fov) / 2) * room)) * 1.08));
  const framed: Cam = { ...cam, target: centre, dist };
  const size = pixelSize(framed, centre, screen);
  const { up, right } = basis(framed);
  return { ...framed, target: add(sub(centre, scale(up, ((screen.height - clear) / 2) * size)), scale(right, (side / 2) * size)) };
}

export function onPlane(ray: Ray, height: number): V3 | null {
  if (Math.abs(ray.dir[2]) < 1e-6) return null;
  const t = (height - ray.from[2]) / ray.dir[2];
  return t <= 0 ? null : add(ray.from, scale(ray.dir, t));
}

export function alongLine(ray: Ray, point: V3, dir: V3): number {
  const w = sub(ray.from, point);
  const b = dot(ray.dir, dir);
  const d = dot(ray.dir, w);
  const e = dot(dir, w);
  const denominator = 1 - b * b;
  return Math.abs(denominator) < 1e-6 ? 0 : (e - b * d) / denominator;
}
