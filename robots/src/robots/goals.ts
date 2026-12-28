import type { Drive } from "./brain.js";
import type { Robot } from "./model.js";
import { coverOf, rooms, type Cover, type Room } from "./rooms.js";

export type GoalId = "far" | "fast" | "step" | "push" | "turn" | "carry" | "energy" | "explore";
export type Block = { at: [number, number, number]; size: [number, number, number] };
export type Push = { t: number; x: number; z: number };
export type Scene = { floor: Block[] | null; blocks: Block[]; pushes: Push[]; load: number; target: [number, number] | null; room: Room | null };
export type RoomSeen = { covered: number; bumps: number; touching: number; went: number };
export type Way = "forward" | "back" | "left" | "right";
export type Fall = { t: number; way: Way; tilt: number };
export type Outcome = { score: number; distance: number; side: number; climbed: number; upright: number; fell: Fall | null; energy: number; stalled: number; crossed: number | null; reached: number; seconds: number; broke: boolean; rooms?: RoomSeen[] };
export type Goal = { id: GoalId; name: string; say: string; unit: string; seconds: number; scene: Scene; rooms?: readonly Scene[]; score: (seen: Seen) => number };
export type Seen = Omit<Outcome, "score">;

export type SimState = { x: number; y: number; z: number; up: number; pitch: number; roll: number; energy: number; stalled: number };
export type Sim = {
  dt: number;
  motors: number;
  step: (commands: readonly number[]) => void;
  senses: (out: number[]) => void;
  state: () => SimState;
  pose: (out: number[]) => void;
  bumping: () => boolean;
  free: () => void;
};
export type Frames = { every: number; parts: number; data: number[] };

export const flat: Scene = { floor: null, blocks: [], pushes: [], load: 0, target: null, room: null };
export const rises: readonly number[] = [4, 6, 8, 10, 12, 15, 18, 22, 26, 30];
export const stepDepth = 120;
export const firstStep = 150;
export const carried = 200;
export const pushSpeeds: readonly number[] = [0.15, 0.3, 0.45, 0.6, 0.8, 1];
export const tiltedOver = 0.5;
export const uprightAbove = 0.7;
export const bumpCost = 0.1;
export const apart = 0.25;
export const exploreSeconds = 45;
export const pathEvery = 12;
export const sliceSteps = 600;

export function stairs(): Block[] {
  const blocks: Block[] = [];
  let height = 0;
  rises.forEach((rise, at) => {
    height += rise;
    const from = firstStep + at * stepDepth;
    const depth = at === rises.length - 1 ? 2000 : stepDepth;
    blocks.push({ at: [from + depth / 2, height / 2, 0], size: [depth, height, 2000] });
  });
  return blocks;
}

export function groundAt(scene: Scene, x: number, z: number): number {
  let top = 0;
  for (const block of scene.blocks) {
    if (Math.abs(x - block.at[0]) <= block.size[0] / 2 && Math.abs(z - block.at[2]) <= block.size[2] / 2) top = Math.max(top, block.at[1] + block.size[1] / 2);
  }
  return top;
}

function pushes(): Push[] {
  return pushSpeeds.map((speed, at) => ({ t: 1.5 + at * 1.5, x: at % 2 === 1 ? (at % 4 === 1 ? speed : -speed) : 0, z: at % 2 === 0 ? (at % 4 === 0 ? speed : -speed) : 0 }));
}

const walked = (seen: Seen): number => seen.distance * seen.upright - Math.abs(seen.side) * 0.3 - (seen.fell === null ? 0 : 0.5);

export function roomScore(room: RoomSeen): number {
  return room.covered * 100 * (1 - room.touching) * Math.pow(1 - bumpCost, room.bumps);
}

export function explored(seen: Pick<Outcome, "rooms">): { covered: number; bumps: number } {
  const list = seen.rooms ?? [];
  return { covered: list.reduce((sum, one) => sum + one.covered, 0) / Math.max(1, list.length), bumps: list.reduce((sum, one) => sum + one.bumps, 0) };
}

export function exploredWords(seen: Pick<Outcome, "rooms">): string {
  const { covered, bumps } = explored(seen);
  return `${Math.round(covered * 100)}% of the floor, ${bumps === 0 ? "no bumps" : bumps === 1 ? "1 bump" : `${bumps} bumps`}`;
}

export const goals: readonly Goal[] = [
  { id: "far", name: "Go far", say: "How far forward it gets in 6 seconds, times the share of them it spent upright, less what it drifted sideways.", unit: "m", seconds: 6, scene: flat, score: walked },
  { id: "fast", name: "Go fast", say: "Its speed over the first metre. Short of a metre, half its speed over the whole run.", unit: "m/s", seconds: 8, scene: flat, score: (seen) => (seen.crossed === null ? (Math.max(0, seen.distance) / seen.seconds) * 0.5 : 1 / seen.crossed) * seen.upright },
  { id: "step", name: "Climb a step", say: "The height it has climbed by the end, up stairs whose steps get taller: 4 mm, then 6, 8, 10, 12, 15, 18, 22, 26 and 30 more.", unit: "mm", seconds: 10, scene: { ...flat, blocks: stairs() }, score: (seen) => seen.climbed * seen.upright + Math.max(0, Math.min(1, (seen.distance * 1000) / firstStep)) },
  { id: "push", name: "Stay up when pushed", say: "Seconds on its feet while it's shoved six times, harder each time, from 0.15 m/s to 1 m/s.", unit: "s", seconds: 11, scene: { ...flat, pushes: pushes() }, score: (seen) => (seen.fell === null ? seen.seconds : seen.fell.t) + Math.max(0, 1 - Math.hypot(seen.distance, seen.side)) * 0.5 },
  { id: "turn", name: "Turn to a target", say: "How much of the way it gets to a mark 0.6 m ahead and 0.8 m to its left: 1 is all the way.", unit: "of the way", seconds: 8, scene: { ...flat, target: [600, -800] }, score: (seen) => seen.reached * seen.upright },
  { id: "carry", name: "Carry a weight", say: `How far it gets in 6 seconds with ${carried} g on its back, scored like Go far.`, unit: "m", seconds: 6, scene: { ...flat, load: carried }, score: walked },
  { id: "energy", name: "Use the least energy", say: "Metres for each joule its motors spent, once it has gone at least 0.3 m. The joules are an estimate from the motors' torque and speed.", unit: "m/J", seconds: 6, scene: flat, score: (seen) => (seen.distance < 0.3 ? Math.max(0, seen.distance) * 0.1 : (seen.distance / Math.max(0.02, seen.energy)) * seen.upright) },
  { id: "explore", name: "Explore a room", say: `A point for each percent of the floor it covers in ${exploreSeconds} seconds, averaged over ${rooms.length} rooms with furniture. A bit of floor counts once its middle has been within 15 cm. Each bump costs a tenth of that room's score, and leaning on something costs the time it leans.`, unit: "points", seconds: exploreSeconds, scene: rooms[0] as Scene, rooms, score: (seen) => { const list = seen.rooms ?? []; return list.reduce((sum, one) => sum + roomScore(one), 0) / Math.max(1, list.length); } },
];

export const goalIds = goals.map((goal) => goal.id);

export function goalOf(id: string): Goal | null {
  return goals.find((goal) => goal.id === id) ?? null;
}

export type Watch = { frames?: Frames; seconds?: number; stop?: () => boolean; cover?: Cover };

export type Trial = { run: (most: number) => boolean; outcome: () => Outcome };

export function trialOf(sim: Sim, drive: Drive, goal: Pick<Goal, "seconds" | "scene" | "score">, watch: Watch = {}): Trial {
  const seconds = watch.seconds ?? goal.seconds;
  const steps = Math.round(seconds / sim.dt);
  const commands: number[] = new Array(sim.motors).fill(0);
  const senses: number[] = [];
  const start = sim.state();
  let upright = 0;
  let fell: Fall | null = null;
  let crossed: number | null = null;
  let climbed = 0;
  let broke = false;
  let done = 0;
  let last = start;
  let step = 0;
  let over = steps <= 0;
  const target = goal.scene.target;
  const cover = goal.scene.room === null ? null : (watch.cover ?? coverOf(goal.scene.room));
  let bumps = 0;
  let touched = 0;
  let touching = -Infinity;
  let went = 0;
  let from = start;
  const one = (): boolean => {
    const t = step * sim.dt;
    sim.senses(senses);
    drive(t, senses, commands);
    sim.step(commands);
    const now = sim.state();
    if (!Number.isFinite(now.x) || !Number.isFinite(now.y) || !Number.isFinite(now.z) || Math.abs(now.x) > 100 || Math.abs(now.y) > 100) {
      broke = true;
      return true;
    }
    last = now;
    done = step + 1;
    if (now.up > uprightAbove) upright += 1;
    if (fell === null && now.up < tiltedOver) {
      const way: Way = Math.abs(now.pitch) >= Math.abs(now.roll) ? (now.pitch > 0 ? "back" : "forward") : now.roll > 0 ? "left" : "right";
      fell = { t: Math.round((t + sim.dt) * 100) / 100, way, tilt: Math.round((Math.acos(Math.max(-1, Math.min(1, now.up))) * 180) / Math.PI) };
    }
    if (crossed === null && now.x - start.x >= 1) crossed = t + sim.dt;
    if (cover !== null) {
      cover.mark(now.x * 1000, now.z * 1000, step);
      const against = sim.bumping();
      if (against && (step - touching) * sim.dt > apart) {
        bumps += 1;
        cover.hits.push(step);
      }
      if (against) {
        touched += 1;
        touching = step;
      }
      if (step % pathEvery === pathEvery - 1) {
        went += Math.hypot(now.x - from.x, now.z - from.z);
        from = now;
      }
    } else if (now.up > uprightAbove) climbed = Math.max(climbed, groundAt(goal.scene, now.x * 1000, now.z * 1000));
    if (watch.frames !== undefined && step % watch.frames.every === 0) {
      const at = watch.frames.data.length;
      sim.pose(watch.frames.data);
      watch.frames.parts = (watch.frames.data.length - at) / 7;
    }
    if (watch.stop !== undefined && step % 30 === 29 && watch.stop()) return true;
    step += 1;
    return step >= steps;
  };
  return {
    run(most) {
      for (let count = 0; count < most && !over; count += 1) over = one();
      return over;
    },
    outcome() {
      const distance = last.x - start.x;
      const side = last.z - start.z;
      let reached = 0;
      if (target !== null) {
        const whole = Math.hypot(target[0], target[1]) / 1000;
        reached = Math.max(0, 1 - Math.hypot(target[0] / 1000 - distance, target[1] / 1000 - side) / whole);
      }
      const seen: Seen = { distance, side, climbed, upright: done === 0 ? 0 : upright / done, fell, energy: last.energy, stalled: done === 0 ? 0 : last.stalled / done, crossed, reached, seconds: done * sim.dt, broke };
      if (cover !== null) seen.rooms = [{ covered: cover.share(), bumps, touching: done === 0 ? 0 : touched / done, went }];
      const score = broke ? -1 : goal.score(seen);
      return { ...seen, score: Number.isFinite(score) ? score : -1 };
    },
  };
}

export function evaluate(sim: Sim, drive: Drive, goal: Pick<Goal, "seconds" | "scene" | "score">, watch: Watch = {}): Outcome {
  const trial = trialOf(sim, drive, goal, watch);
  trial.run(Infinity);
  return trial.outcome();
}

export type Tryout = { run: (most: number) => boolean; outcome: () => Outcome; free: () => void };
export type RoomTape = { frames: Frames; cover: Cover };

export function tryoutOf(make: (scene: Scene) => Sim, drive: Drive, goal: Pick<Goal, "seconds" | "scene" | "score" | "rooms">, tapes: readonly RoomTape[] = []): Tryout {
  const scenes = goal.rooms ?? [goal.scene];
  const seen: Outcome[] = [];
  let sim: Sim | null = null;
  let trial: Trial | null = null;
  const free = (): void => {
    sim?.free();
    sim = null;
    trial = null;
  };
  return {
    run(most) {
      let left = most;
      while (left > 0 && seen.length < scenes.length) {
        const scene = scenes[seen.length] as Scene;
        if (trial === null) {
          sim = make(scene);
          trial = trialOf(sim, drive, { ...goal, scene }, tapes[seen.length]);
        }
        const steps = Math.min(left, sliceSteps);
        left -= steps;
        if (!trial.run(steps)) continue;
        seen.push(trial.outcome());
        free();
      }
      return seen.length >= scenes.length;
    },
    outcome: () => (goal.rooms === undefined ? (seen[0] as Outcome) : together(seen, goal)),
    free,
  };
}

function together(seen: readonly Outcome[], goal: Pick<Goal, "score">): Outcome {
  const sum = (of: (one: Outcome) => number): number => seen.reduce((total, one) => total + of(one), 0);
  const list = seen.flatMap((one) => one.rooms ?? []);
  const broke = seen.some((one) => one.broke);
  const all: Seen = { distance: list.reduce((total, one) => total + one.went, 0), side: 0, climbed: 0, upright: sum((one) => one.upright) / seen.length, fell: seen.find((one) => one.fell !== null)?.fell ?? null, energy: sum((one) => one.energy), stalled: sum((one) => one.stalled) / seen.length, crossed: null, reached: 0, seconds: sum((one) => one.seconds), broke, rooms: list };
  return { ...all, score: broke ? -1 : goal.score(all) };
}

export function tryOut(make: (scene: Scene) => Sim, drive: Drive, goal: Pick<Goal, "seconds" | "scene" | "score" | "rooms">): Outcome {
  const tryout = tryoutOf(make, drive, goal);
  try {
    tryout.run(Infinity);
    return tryout.outcome();
  } finally {
    tryout.free();
  }
}

export function rounded(outcome: Outcome): Outcome {
  const three = (value: number): number => Math.round(value * 1000) / 1000;
  const list = outcome.rooms === undefined ? {} : { rooms: outcome.rooms.map((one) => ({ covered: three(one.covered), bumps: one.bumps, touching: three(one.touching), went: three(one.went) })) };
  return { ...outcome, ...list, score: Math.round(outcome.score * 10000) / 10000, distance: three(outcome.distance), side: three(outcome.side), climbed: three(outcome.climbed), upright: three(outcome.upright), energy: three(outcome.energy), stalled: three(outcome.stalled), crossed: outcome.crossed === null ? null : three(outcome.crossed), reached: three(outcome.reached), seconds: three(outcome.seconds) };
}

export function bodyOnly(robot: Robot): Pick<Robot, "parts" | "joints"> {
  return { parts: robot.parts, joints: robot.joints };
}
