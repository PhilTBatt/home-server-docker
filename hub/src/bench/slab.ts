import type { Pen } from "../../wall-look-pen.js";
import { lookTheme } from "../../wall-look-pen.js";
import type { Vec } from "../model/view.js";
import type { Pose } from "../pieces/place.js";
import type { Slice } from "./order.js";
import { loopArea, type Spot } from "./paint.js";

export type Lying = Pick<Pose, "at" | "tilt" | "yaw" | "middle">;

export function toPen([x, y, z]: Vec): Spot {
  return [x, -y, z];
}

export function towards(pen: Pick<Pen, "view">): Spot {
  return [pen.view.s * pen.view.q, pen.view.c * pen.view.q, pen.view.p];
}

export function turnedBy(pose: Pick<Pose, "tilt" | "yaw">, [x, y, z]: Vec): Vec {
  const turn = (-pose.yaw * Math.PI) / 180;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  let at: Vec = [x * c - y * s, x * s + y * c, z];
  for (let i = 0; i < pose.tilt.quarters; i += 1) at = pose.tilt.axis === "x" ? [at[0], -at[2], at[1]] : [at[2], at[1], -at[0]];
  return at;
}

export function spotIn(pose: Lying, x: number, y: number, z: number): Spot {
  const at = turnedBy(pose, [x - pose.middle[0], y - pose.middle[1], z - pose.middle[2]]);
  return toPen([at[0] + pose.at[0], at[1] + pose.at[1], at[2] + pose.at[2]]);
}

function facing(out: Spot, toward: Spot): number {
  return out[0] * toward[0] + out[1] * toward[1] + out[2] * toward[2];
}

export function upOf(pose: Lying, toward: Spot): number {
  return facing(toPen(turnedBy(pose, [0, 0, 1])), toward);
}

function capped(pen: Pen, caps: number[][][], tone: string, a: number, bright: number): void {
  const whole = caps.length === 1 ? caps[0] : undefined;
  if (whole !== undefined) {
    pen.area(whole, lookTheme.deep, a);
    return pen.area(whole, tone, a * bright);
  }
  const k = pen.k;
  k.beginPath();
  for (const cap of caps) {
    cap.forEach(([x, y], i) => (i === 0 ? k.moveTo(x as number, y as number) : k.lineTo(x as number, y as number)));
    k.closePath();
  }
  for (const [c, share] of [[lookTheme.deep, a], [tone, a * bright]] as [string, number][]) {
    k.globalAlpha = Math.min(1, share);
    k.fillStyle = pen.colour(c);
    k.fill("evenodd");
  }
  k.globalAlpha = 1;
}

export function slab(pen: Pen, pose: Lying, slice: Slice, tone: string, a: number, quick: boolean): void {
  const toward = towards(pen);
  const up = upOf(pose, toward);
  const [cap, base] = up >= 0 ? [slice.z, slice.foot] : [slice.foot, slice.z];
  const put = (loop: readonly number[], i: number, z: number) => pen.project(spotIn(pose, loop[i * 2] as number, loop[i * 2 + 1] as number, z));
  const caps = slice.loops.map((loop) => Array.from({ length: loop.length / 2 }, (_, i): number[] => put(loop, i, cap)));
  const inside = (loop: readonly number[]) => (loopArea(loop) > 0 ? 1 : 0);
  const order = slice.loops.map((_, at) => at).sort((one, other) => inside(slice.loops[one] as number[]) - inside(slice.loops[other] as number[]));
  for (const at of order) {
    const loop = slice.loops[at] as number[];
    const top = caps[at] as number[][];
    for (let i = 0; i < top.length; i += 1) {
      const j = (i + 1) % top.length;
      const [dx, dy] = [(loop[j * 2] as number) - (loop[i * 2] as number), (loop[j * 2 + 1] as number) - (loop[i * 2 + 1] as number)];
      const long = Math.hypot(dx, dy) || 1;
      const out = toPen(turnedBy(pose, [dy / long, -dx / long, 0]));
      const near = facing(out, toward);
      if (near <= 0.001) continue;
      const bright = (0.7 + 0.3 * Math.max(0, out[2]) + 0.24 * near - 0.15 * out[0]) * (loopArea(loop) > 0 ? 1 : 0.62);
      const quad = [top[i] as number[], top[j] as number[], put(loop, j, base), put(loop, i, base)];
      const tint = pen.blend(lookTheme.deep, pen.shade(pen.colour(tone), bright), 0.5);
      pen.area(quad, tint, a);
      if (!quick) pen.line(quad, tint, 1, a, { shut: 1, flat: 1 });
    }
  }
  capped(pen, caps, tone, a, 0.2 + 0.24 * Math.min(1, Math.abs(up) / 0.55));
  for (const top of caps) pen.line(top, tone, slice.last ? 2.4 : 1.2, a * (slice.last ? 0.95 : 0.4), { shut: 1, flat: 1 });
}
