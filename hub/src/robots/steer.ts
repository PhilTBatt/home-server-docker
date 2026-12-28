import { noSticks, type Control, type Controls, type Sticks } from "./controls.js";
import { plain, restOf, stepOff, walkOf, type Gait, type Stride } from "./gait.js";
import { motorJoints, outOf, type Robot } from "./model.js";

export type Steer = { drive: (sticks: Sticks, dt: number, senses: readonly number[], out: number[]) => void; use: (gait: Gait) => void };

export const lostMs = 1_000;
export const deadZone = 0.12;
export const curve = 1.6;
export const leastStride = 0.7;
export const strideRamp = 8;
export const turnsPast = 0.4;
export const sweepSeconds = 1.2;
export const wheelTurn = 0.4;

const held = (value: number): number => (value > 1 ? 1 : value < -1 ? -1 : value);
const toward = (from: number, to: number, most: number): number => (Math.abs(to - from) <= most ? to : from + Math.sign(to - from) * most);

export function eased(value: number): number {
  const size = Math.abs(value);
  if (!(size > deadZone)) return 0;
  return Math.sign(value) * Math.pow(Math.min(1, (size - deadZone) / (1 - deadZone)), curve);
}

export function wheelsFrom(ahead: number, turn: number): { left: number; right: number } {
  const steer = turn * wheelTurn;
  const most = Math.max(1, Math.abs(ahead) + Math.abs(steer));
  return { left: (ahead + steer) / most, right: (ahead - steer) / most };
}

export function omnisFrom(ways: readonly (readonly [number, number])[], ahead: number, side: number, turn: number): number[] {
  const wants = ways.map(([x, z]) => ahead * x + side * z + turn * wheelTurn);
  const most = Math.max(1, ...wants.map(Math.abs));
  return wants.map((one) => one / most);
}

export function strideFor(gait: Gait, ahead: number, turn: number): { stride: Stride; strong: number } {
  const size = Math.min(1, Math.hypot(ahead, turn));
  if (size === 0) return { stride: gait.ahead, strong: 0 };
  const strong = leastStride + (1 - leastStride) * size;
  if (Math.abs(turn) > turnsPast * (Math.abs(ahead) + Math.abs(turn))) return { stride: turn < 0 ? gait.left : gait.right, strong };
  return { stride: ahead < 0 ? gait.back : gait.ahead, strong };
}

export type Hands = { take: (from: string, sticks: Sticks, again: unknown, at: number) => boolean; now: (at: number) => Sticks };

export function createHands(): Hands {
  const seen = new Map<string, { sticks: Sticks; at: number; again: number | null }>();
  return {
    take(from, sticks, again, at) {
      const before = seen.get(from)?.again ?? null;
      const count = typeof again === "number" ? again : before;
      seen.set(from, { sticks, at, again: count });
      return before !== null && count !== before;
    },
    now(at) {
      let out = noSticks;
      let most = 0;
      for (const one of seen.values()) {
        const push = at - one.at > lostMs ? 0 : Math.max(...one.sticks.map(Math.abs));
        if (push > most) [out, most] = [one.sticks, push];
      }
      return out;
    },
  };
}

export function createSteer(robot: Robot, controls: Controls): Steer {
  const joints = motorJoints(robot);
  const walk = walkOf(robot);
  const places = joints.map(restOf);
  const ways = joints.map((joint): [number, number] => {
    const out = outOf(robot, joint);
    return [0 - out[2], out[0]];
  });
  const slides = joints.map((joint) => (controls[joint.id] as Control).to === "any");
  const legs = new Array<number>(joints.length).fill(0);
  let gait = plain;
  let now: Stride = { ...plain.ahead };
  let strong = 1;
  let off = 0;
  let beat = 0;
  return {
    use(next) {
      gait = next;
    },
    drive(sticks, dt, senses, out) {
      const [lx, ly, rx, ry] = [eased(sticks[0]), eased(sticks[1]), eased(sticks[2]), eased(sticks[3])];
      const triggers = eased(sticks[5] - sticks[4]);
      const wheels = wheelsFrom(ly, lx);
      const rolls = omnisFrom(ways.filter((_, at) => slides[at]), ly, lx, rx);
      const want = strideFor(gait, ly, lx);
      const most = strideRamp * dt;
      const moving = want.strong > 0;
      if (off === 0) {
        beat = 0;
        strong = want.strong;
        now = { ...want.stride };
      }
      off = toward(off, moving ? 1 : 0, (moving ? stepOff : strideRamp) * dt);
      if (moving) strong = toward(strong, want.strong, most);
      if (moving) now = { left: toward(now.left, want.stride.left, most), right: toward(now.right, want.stride.right, most), beat: toward(now.beat, want.stride.beat, most * 2), apart: toward(now.apart, want.stride.apart, most) };
      walk(beat, now, strong, off, senses, legs);
      beat += now.beat * dt;
      joints.forEach((joint, at) => {
        const { to, flip } = controls[joint.id] as Control;
        if (to === "walk") {
          out[at] = legs[at] as number;
          return;
        }
        if (to === "none") {
          out[at] = joint.kind === "spin" ? 0 : (places[at] as number);
          return;
        }
        const push = (flip ? -1 : 1) * (to === "left" ? wheels.left : to === "right" ? wheels.right : to === "ahead" ? ly : to === "any" ? (rolls[slides.slice(0, at).filter(Boolean).length] as number) : to === "lx" ? lx : to === "ly" ? ly : to === "rx" ? rx : to === "ry" ? ry : triggers);
        if (joint.kind === "spin") {
          out[at] = held(push);
          return;
        }
        places[at] = held((places[at] as number) + (push * dt * 2) / sweepSeconds);
        out[at] = places[at] as number;
      });
    },
  };
}
