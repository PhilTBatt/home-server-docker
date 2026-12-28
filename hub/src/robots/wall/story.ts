import { driveOf } from "../brain.js";
import { readSettings, robotFor, type Settings } from "../evolve.js";
import { goalOf, rounded, trialOf, tryoutOf, type Frames, type Goal, type Outcome, type Scene, type RoomTape, type Sim, type Trial } from "../goals.js";
import { readRobot, type Robot } from "../model.js";
import { coverOf, type Room } from "../rooms.js";

export type Walked = { id: string; gen: number; until: number; brain: number[]; body: number[]; said: string; fell: string; out: Outcome };
export type WalkDraw = { run: string; going: boolean; gens: number; from: number; base: Robot; settings: Settings; walks: Walked[] };
export type Recording = { id: string; robot: Robot; every: number; dt: number; frames: number; parts: number; data: number[]; seconds: number; same: boolean; got: Outcome };
export type Recorder = { id: string; run: (steps: number) => Recording | null; free: () => void };
export type Tour = { id: string; robot: Robot; rooms: { recording: Recording; first: readonly number[]; hits: readonly number[]; room: Room }[]; seconds: number; same: boolean };
export type Guide = { id: string; run: (steps: number) => Tour | null; free: () => void };
export type Turn = { at: number; from: number };

export const everySteps = 4;
export const holdSeconds = 1.6;
export const afterFall = 1.8;
export const wholeSeconds = 5;
export const mostWalks = 12;
export const tourSpeed = 3;
export const freshSeconds = 1.5;

const near = (a: number, b: number): boolean => Math.abs(a - b) <= 0.0011;

export function sameOutcome(got: Outcome, was: Outcome): boolean {
  if (![[got.distance, was.distance], [got.side, was.side], [got.climbed, was.climbed], [got.upright, was.upright], [got.reached, was.reached], [got.seconds, was.seconds]].every(([a, b]) => near(a as number, b as number))) return false;
  if ((got.rooms === undefined) !== (was.rooms === undefined) || got.rooms?.length !== was.rooms?.length) return false;
  if (got.rooms?.every((one, at) => (["covered", "bumps", "touching", "went"] as const).every((key) => near(one[key], was.rooms?.[at]?.[key] ?? NaN))) === false) return false;
  return (got.fell === null) === (was.fell === null) && (got.fell === null || was.fell === null || (Math.abs(got.fell.t - was.fell.t) <= 0.011 && got.fell.way === was.fell.way));
}

export function readWalk(value: unknown): WalkDraw | null {
  if (typeof value !== "object" || value === null) return null;
  const draw = value as Record<string, unknown>;
  const base = readRobot(draw.base);
  const settings = readSettings(draw.settings);
  if ("problem" in base || settings === null || goalOf(settings.goal) === null) return null;
  if (typeof draw.run !== "string" || typeof draw.going !== "boolean" || !Array.isArray(draw.walks) || draw.walks.length < 1 || draw.walks.length > mostWalks) return null;
  const from = typeof draw.from === "number" && Number.isInteger(draw.from) ? Math.max(0, Math.min(draw.walks.length - 1, draw.from)) : 0;
  return { run: draw.run, going: draw.going, gens: typeof draw.gens === "number" ? draw.gens : 0, from, base: base.robot, settings, walks: draw.walks as Walked[] };
}

export function createRecorder(draw: WalkDraw, walked: Walked, simOf: (robot: Robot, scene: Scene) => Sim): Recorder {
  const robot = robotFor(draw.base, draw.settings, { brain: walked.brain, body: walked.body });
  const goal = goalOf(draw.settings.goal) as Goal;
  const frames: Frames = { every: everySteps, parts: robot.parts.length, data: [] };
  let sim: Sim | null = simOf(robot, goal.scene);
  const dt = sim.dt;
  const trial: Trial = trialOf(sim, driveOf(robot), goal, { frames });
  const free = (): void => {
    sim?.free();
    sim = null;
  };
  return {
    id: walked.id,
    run(steps) {
      if (sim === null || !trial.run(steps)) return null;
      const got = rounded(trial.outcome());
      free();
      const count = frames.data.length / 7 / robot.parts.length;
      return { id: walked.id, robot, every: everySteps, dt, frames: count, parts: robot.parts.length, data: frames.data, seconds: count * everySteps * dt, same: sameOutcome(got, walked.out), got };
    },
    free,
  };
}

export function createGuide(draw: WalkDraw, walked: Walked, simOf: (robot: Robot, scene: Scene) => Sim): Guide {
  const robot = robotFor(draw.base, draw.settings, { brain: walked.brain, body: walked.body });
  const goal = goalOf(draw.settings.goal) as Goal;
  const scenes = (goal.rooms ?? []) as readonly (Scene & { room: Room })[];
  const tapes = scenes.map((scene): RoomTape => ({ frames: { every: everySteps, parts: robot.parts.length, data: [] }, cover: coverOf(scene.room) }));
  let dt = 0;
  const tryout = tryoutOf(
    (scene) => {
      const sim = simOf(robot, scene);
      dt = sim.dt;
      return sim;
    },
    driveOf(robot),
    goal,
    tapes,
  );
  return {
    id: walked.id,
    run(steps) {
      if (!tryout.run(steps)) return null;
      const got = rounded(tryout.outcome());
      const same = sameOutcome(got, walked.out);
      const rooms = tapes.map(({ frames, cover }, at) => {
        const count = frames.data.length / 7 / robot.parts.length;
        return { recording: { id: walked.id, robot, every: everySteps, dt, frames: count, parts: robot.parts.length, data: frames.data, seconds: count * everySteps * dt, same, got }, first: cover.first, hits: cover.hits, room: (scenes[at] as Scene & { room: Room }).room };
      });
      return { id: walked.id, robot, rooms, seconds: Math.max(...rooms.map((one) => one.recording.seconds)), same };
    },
    free: tryout.free,
  };
}

export function poseAt(recording: Recording, seconds: number, out: number[]): void {
  const place = Math.max(0, Math.min(recording.frames - 1, seconds / (recording.every * recording.dt)));
  const first = Math.floor(place);
  const share = place - first;
  const wide = recording.parts * 7;
  const a = first * wide;
  const b = Math.min(recording.frames - 1, first + 1) * wide;
  const { data } = recording;
  for (let at = 0; at < wide; at += 7) {
    for (let k = 0; k < 3; k += 1) out[at + k] = (data[a + at + k] as number) * (1 - share) + (data[b + at + k] as number) * share;
    let dot = 0;
    for (let k = 3; k < 7; k += 1) dot += (data[a + at + k] as number) * (data[b + at + k] as number);
    const way = dot < 0 ? -1 : 1;
    let long = 0;
    for (let k = 3; k < 7; k += 1) {
      const value = (data[a + at + k] as number) * (1 - share) + (data[b + at + k] as number) * share * way;
      out[at + k] = value;
      long += value * value;
    }
    const by = 10000 / (Math.sqrt(long) || 1);
    for (let k = 3; k < 7; k += 1) out[at + k] = (out[at + k] as number) * by;
  }
}

export function distanceAt(recording: Recording, seconds: number): number {
  const place = Math.max(0, Math.min(recording.frames - 1, Math.round(seconds / (recording.every * recording.dt))));
  return ((recording.data[place * recording.parts * 7] as number) - (recording.data[0] as number)) / 10000;
}

export function lengthOf(recording: Recording): number {
  const fell = recording.got.fell;
  return fell === null ? recording.seconds : Math.min(recording.seconds, fell.t + afterFall);
}

export function placeIn(draw: Pick<WalkDraw, "walks">, id: string): number {
  return draw.walks.findIndex((one) => one.id === id);
}

export function nextTurn(draw: WalkDraw, now: string | null): { at: number; again: boolean } {
  const at = now === null ? -1 : placeIn(draw, now);
  if (at === -1) return { at: draw.from, again: false };
  if (at < draw.walks.length - 1) return { at: at + 1, again: false };
  return draw.going ? { at, again: true } : { at: draw.from, again: true };
}

export function turnAfter(was: Pick<WalkDraw, "walks">, to: WalkDraw, now: string | null, next: { at: number; again: boolean } | null): { at: number; again: boolean } {
  const waiting = next === null || next.again ? undefined : was.walks[next.at];
  const at = waiting === undefined ? -1 : placeIn(to, waiting.id);
  return at === -1 ? nextTurn(to, now) : { at, again: false };
}

export function headingWords(walked: Walked): string {
  return `Generation ${walked.gen}`;
}

export function underWords(walked: Walked, last: boolean, going: boolean, gens: number): string {
  if (last && going) return "the best so far";
  if (last && walked.until >= gens) return "the best it found";
  return walked.until > walked.gen ? `the best until generation ${walked.until}` : "";
}
