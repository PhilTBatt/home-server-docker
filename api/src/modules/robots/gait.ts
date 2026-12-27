import { driveOf } from "./brain.js";
import type { Sim } from "./goals.js";
import { motorJoints, type Joint, type Robot } from "./model.js";
import { rng } from "./rng.js";

export type Stride = { left: number; right: number; beat: number; apart: number };
export type Gait = { ahead: Stride; back: Stride; left: Stride; right: Stride };
export type Tried = { stride: Stride; upright: number; turn: number; speed: number };
export type Walk = (t: number, stride: Stride, strong: number, off: number, senses: readonly number[], out: number[]) => void;

export const middleMm = 1;
export const tryCount = 56;
export const mostTries = 160;
export const batch = 16;
export const enough = { turn: 0.6, ahead: 0.05, back: 0.03 };
export const trySeconds = 3;
export const standSeconds = 0.4;
export const settleSeconds = 0.5;
export const stepOff = 20;
export const standsAbove = 0.75;
export const gaitSeed = 7;
export const most = { side: 1.1, beat: 1.5 };
export const plain: Gait = {
  ahead: { left: 1, right: 1, beat: 1, apart: 0 },
  back: { left: 1, right: 1, beat: -1, apart: 0 },
  left: { left: 0, right: 1, beat: 1, apart: 0 },
  right: { left: 1, right: 0, beat: 1, apart: 0 },
};
const ways = ["ahead", "back", "left", "right"] as const;

export function sideOf(joint: Joint): "left" | "right" | "middle" {
  return joint.at[2] < -middleMm ? "left" : joint.at[2] > middleMm ? "right" : "middle";
}

const held = (value: number): number => (value > 1 ? 1 : value < -1 ? -1 : value);

export function restOf(joint: Joint): number {
  const half = (joint.max - joint.min) / 2;
  return joint.kind !== "servo" || half <= 0 ? 0 : held(-(joint.min + joint.max) / 2 / half);
}

export function walkOf(robot: Robot): Walk {
  const joints = motorJoints(robot);
  const rests = joints.map(restOf);
  const sides = joints.map(sideOf);
  const brain = driveOf(robot);
  const hz = robot.brain.kind === "code" ? 1 : robot.brain.hz;
  const mids = joints.map((_, at) => (robot.brain.kind === "pattern" ? (robot.brain.waves[at]?.mid ?? 0) : 0));
  const near = new Array<number>(joints.length).fill(0);
  const far = new Array<number>(joints.length).fill(0);
  return (t, stride, strong, off, senses, out) => {
    brain(t, senses, near);
    if (stride.apart === 0) for (let at = 0; at < near.length; at += 1) far[at] = near[at] as number;
    else brain(t + stride.apart / hz, senses, far);
    for (let at = 0; at < joints.length; at += 1) {
      const mid = mids[at] as number;
      const own = (sides[at] === "right" ? far[at] : near[at]) as number;
      const share = sides[at] === "left" ? stride.left : sides[at] === "right" ? stride.right : 1;
      const rest = rests[at] as number;
      out[at] = held(rest + (mid + (own - mid) * share * strong - rest) * off);
    }
  };
}

export function headingOf(pose: readonly number[]): number {
  const [x, y, z, w] = [pose[3], pose[4], pose[5], pose[6]].map((one) => (one as number) / 10000) as [number, number, number, number];
  return Math.atan2(2 * (x * z - w * y), 1 - 2 * (y * y + z * z));
}

export function strides(count = tryCount, seed = gaitSeed): Stride[] {
  const rand = rng(seed);
  const out: Stride[] = [plain.ahead, plain.back];
  for (const share of [0.5, 0, -0.5, -1]) out.push({ left: share, right: 1, beat: 1, apart: 0 }, { left: 1, right: share, beat: 1, apart: 0 });
  const share = (): number => Math.round((rand.next() * 2 - 1) * most.side * 100) / 100;
  while (out.length < count) out.push({ left: share(), right: share(), beat: Math.round((rand.next() < 0.5 ? -1 : 1) * (0.6 + rand.next() * 0.8) * 100) / 100, apart: rand.next() < 0.5 ? 0 : Math.round(rand.next() * 100) / 100 });
  return out.slice(0, count);
}

export function tryStride(sim: Sim, robot: Robot, walkers: readonly boolean[], stride: Stride): Tried {
  const walk = walkOf(robot);
  const rests = motorJoints(robot).map(restOf);
  const stand = Math.round(standSeconds / sim.dt);
  const steps = stand + Math.round(trySeconds / sim.dt);
  const skip = stand + Math.round(settleSeconds / sim.dt);
  const out = new Array<number>(sim.motors).fill(0);
  const senses: number[] = [];
  const pose: number[] = [];
  let upright = 1;
  let turn = 0;
  let path = 0;
  let before = 0;
  let last = sim.state();
  for (let step = 0; step < steps; step += 1) {
    sim.senses(senses);
    const since = Math.max(0, step - stand) * sim.dt;
    walk(since * stride.beat, stride, 1, Math.min(1, since * stepOff), senses, out);
    for (let at = 0; at < out.length; at += 1) if (walkers[at] !== true) out[at] = rests[at] as number;
    sim.step(out);
    if (step % 6 !== 5) continue;
    const now = sim.state();
    if (!Number.isFinite(now.x) || !Number.isFinite(now.up)) return { stride, upright: -1, turn: 0, speed: 0 };
    pose.length = 0;
    sim.pose(pose);
    const heading = headingOf(pose);
    if (step >= skip) {
      turn += Math.atan2(Math.sin(heading - before), Math.cos(heading - before));
      path += Math.cos(heading) * (now.x - last.x) + Math.sin(heading) * (now.z - last.z);
    }
    before = heading;
    last = now;
    upright = Math.min(upright, now.up);
    if (upright < standsAbove) break;
  }
  const seconds = trySeconds - settleSeconds;
  return { stride, upright, turn: turn / seconds, speed: path / seconds };
}

export function gaitFrom(tried: readonly Tried[]): Gait {
  const stood = tried.filter((one) => one.upright >= standsAbove);
  const best = (score: (one: Tried) => number, fallback: Stride): Stride => {
    let found: Tried | null = null;
    for (const one of stood) if (score(one) > 0 && (found === null || score(one) > score(found))) found = one;
    return found === null ? fallback : found.stride;
  };
  const wander = (one: Tried): number => Math.abs(one.turn) * 0.1;
  return {
    ahead: best((one) => one.speed - wander(one), plain.ahead),
    back: best((one) => -one.speed - wander(one), plain.back),
    left: best((one) => -one.turn - Math.abs(one.speed), plain.left),
    right: best((one) => one.turn - Math.abs(one.speed), plain.right),
  };
}

export function goodEnough(tried: readonly Tried[]): boolean {
  const stood = tried.filter((one) => one.upright >= standsAbove);
  return stood.some((one) => one.turn <= -enough.turn) && stood.some((one) => one.turn >= enough.turn) && stood.some((one) => one.speed >= enough.ahead) && stood.some((one) => one.speed <= -enough.back);
}

export function findGait(simOf: () => Sim, robot: Robot, walkers: readonly boolean[]): Gait {
  const list = strides(mostTries);
  const tried: Tried[] = [];
  while (tried.length < mostTries && (tried.length < tryCount || !goodEnough(tried))) {
    for (const stride of list.slice(tried.length, tried.length === 0 ? tryCount : tried.length + batch)) {
      const sim = simOf();
      try {
        tried.push(tryStride(sim, robot, walkers, stride));
      } finally {
        sim.free();
      }
    }
  }
  return gaitFrom(tried);
}

export function readGait(value: unknown): Gait | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "ahead,back,left,right") return null;
  const out: Partial<Gait> = {};
  for (const way of ways) {
    const one = (value as Record<string, unknown>)[way];
    if (typeof one !== "object" || one === null || Array.isArray(one) || Object.keys(one).sort().join(",") !== "apart,beat,left,right") return null;
    const { left, right, beat, apart } = one as Record<string, unknown>;
    if (![left, right, beat, apart].every((part) => typeof part === "number" && Number.isFinite(part))) return null;
    const stride = { left, right, beat, apart } as Stride;
    if (Math.abs(stride.left) > most.side || Math.abs(stride.right) > most.side || Math.abs(stride.beat) > most.beat || stride.apart < 0 || stride.apart > 1) return null;
    out[way] = stride;
  }
  return out as Gait;
}
