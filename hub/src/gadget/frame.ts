import { add, basis, pixelSize, project, scale, type Cam, type Screen } from "../forge/camera.js";
import type { V3 } from "../forge/pose.js";

export type Looking = { yaw: number; pitch: number; closer: number };
export const homeLook: Looking = { yaw: -70, pitch: 40, closer: 1 };
export const robotLooks: { shut: Looking; open: Looking } = { shut: { yaw: -138, pitch: 16, closer: 1 }, open: { yaw: -196, pitch: 30, closer: 1 } };
export const between = (from: Looking, to: Looking, by: number): Looking => ({ yaw: from.yaw + (to.yaw - from.yaw) * by, pitch: from.pitch + (to.pitch - from.pitch) * by, closer: from.closer + (to.closer - from.closer) * by });
export const lookLimits = { least: 4, most: 86, near: 3, far: 0.6 } as const;
const edge = 0.9;

export function cornersOf(min: V3, max: V3): V3[] {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((at) => [at & 1 ? max[0] : min[0], at & 2 ? max[1] : min[1], at & 4 ? max[2] : min[2]]);
}

const middleOf = (points: readonly V3[]): V3 => ([0, 1, 2] as const).map((axis) => (Math.min(...points.map((one) => one[axis])) + Math.max(...points.map((one) => one[axis]))) / 2) as V3;

function fitted(points: readonly V3[], look: Looking, screen: Screen, middle: V3): Cam {
  const cam = (dist: number): Cam => ({ yaw: look.yaw, pitch: look.pitch, dist, target: middle });
  const fits = (dist: number): boolean => points.every((point) => {
    const at = project(cam(dist), point, screen);
    return at.depth > 1 && Math.abs(at.x - screen.width / 2) <= (screen.width / 2) * edge && Math.abs(at.y - screen.height / 2) <= (screen.height / 2) * edge;
  });
  let [near, far] = [20, 2800];
  for (let turn = 0; turn < 24; turn += 1) {
    const half = (near + far) / 2;
    if (fits(half)) far = half;
    else near = half;
  }
  return cam(far);
}

const closer = (cam: Cam, look: Looking): Cam => ({ ...cam, dist: cam.dist / look.closer });

export function framed(points: readonly V3[], look: Looking, screen: Screen): Cam {
  return closer(fitted(points, look, screen, middleOf(points)), look);
}

export function centred(points: readonly V3[], look: Looking, screen: Screen): Cam {
  let cam = fitted(points, look, screen, middleOf(points));
  for (let turn = 0; turn < 5; turn += 1) {
    const seen = points.map((one) => project(cam, one, screen));
    const off = (["x", "y"] as const).map((axis) => (Math.min(...seen.map((one) => one[axis])) + Math.max(...seen.map((one) => one[axis]))) / 2);
    const { right, up } = basis(cam);
    const per = pixelSize(cam, cam.target, screen);
    cam = fitted(points, look, screen, add(cam.target, add(scale(right, ((off[0] as number) - screen.width / 2) * per), scale(up, (screen.height / 2 - (off[1] as number)) * per))));
  }
  return closer(cam, look);
}

export function turned(look: Looking, dx: number, dy: number): Looking {
  return { ...look, yaw: (((look.yaw - dx * 0.4 + 180) % 360) + 360) % 360 - 180, pitch: Math.min(lookLimits.most, Math.max(lookLimits.least, look.pitch + dy * 0.35)) };
}

export function nearer(look: Looking, by: number): Looking {
  return { ...look, closer: Math.min(lookLimits.near, Math.max(lookLimits.far, look.closer * by)) };
}

