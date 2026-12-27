import type { Drive } from "./brain.js";
import { flat, goalOf, groundAt, stairs, trialOf, uprightAbove, type Block, type Goal, type Outcome, type Scene, type Sim } from "./goals.js";
import { plasticGrams, type Robot } from "./model.js";
import { strengthOf } from "./strength.js";

export type ChallengeId = "throw" | "step" | "gap" | "hold" | "sprint" | "push" | "thrift";
export type Result = { score: number | null; why: string | null; facts: string };
export type Challenge = { id: ChallengeId; name: string; rules: string[]; unit: string; better: "more" | "less"; mark: number | null; seconds: number; scene: Scene; needs: (robot: Robot) => string | null };

export const gapWidths: readonly number[] = [10, 20, 30, 40, 60, 80, 100, 130, 160];
export const gapEvery = 160;
export const firstGap = 200;
export const heldGrams = 5000;
export const throwStill = 0.3;

export function gapFloor(): Block[] {
  const blocks: Block[] = [];
  let from = -1000;
  gapWidths.forEach((width, at) => {
    const edge = firstGap + at * gapEvery;
    blocks.push({ at: [(from + edge) / 2, -100, 0], size: [edge - from, 200, 3000] });
    from = edge + width;
  });
  blocks.push({ at: [from + 1500, -100, 0], size: [3000, 200, 3000] });
  return blocks;
}

const anyRobot = (): string | null => null;
const hasBall = (robot: Robot): string | null => (robot.parts.some((part) => part.kind === "ball") ? null : "It needs a ball resting on it: add one from a part's top.");
const hasMotor = (robot: Robot): string | null => (robot.joints.some((joint) => joint.motor !== null) ? null : "It needs at least one motor.");

export const challenges: readonly Challenge[] = [
  { id: "throw", name: "Throw a ball two metres", rules: ["The ball starts resting on the robot.", "It's measured from where the ball started to where it first lands.", `The robot's body has to stay within ${throwStill} m of where it began.`], unit: "m", better: "more", mark: 2, seconds: 4, scene: flat, needs: hasBall },
  { id: "step", name: "Climb the highest step", rules: ["Stairs start 15 cm ahead; each step is taller than the last.", "The score is the height it's standing on at the end, upright."], unit: "mm", better: "more", mark: null, seconds: 10, scene: { ...flat, blocks: stairs() }, needs: hasMotor },
  { id: "gap", name: "Cross a gap", rules: ["Gaps in the floor start 20 cm ahead and get wider: 10 mm, then 20, 30, 40, 60, 80, 100, 130 and 160.", "The score is the widest gap it has got its body across, upright and not down a hole."], unit: "mm", better: "more", mark: null, seconds: 12, scene: { ...flat, floor: gapFloor() }, needs: hasMotor },
  { id: "hold", name: "Hold 5 kg with the least plastic", rules: ["5 kg is put on the body for 4 seconds.", "It has to stay up without sagging more than 5 mm, and the strength estimate's low end has to be at least 1.", "The score is the printed plastic in grams: less is better."], unit: "g", better: "less", mark: null, seconds: 4, scene: { ...flat, load: heldGrams }, needs: anyRobot },
  { id: "sprint", name: "A metre, as fast as it can", rules: ["The clock stops when its body crosses a line one metre ahead.", "It has to be upright when it does."], unit: "s", better: "less", mark: null, seconds: 12, scene: flat, needs: hasMotor },
  { id: "push", name: "Stay standing when shoved", rules: ["Six shoves, 1.5 seconds apart, each harder than the last: 0.15 m/s up to 1 m/s.", "The score is the seconds it stays on its feet, out of 11."], unit: "s", better: "more", mark: 11, seconds: 11, scene: (goalOf("push") as Goal).scene, needs: anyRobot },
  { id: "thrift", name: "A metre on the least energy", rules: ["The joules its motors spend getting its body a metre ahead. The count stops at the line.", "The joules are an estimate from each motor's torque and speed."], unit: "J", better: "less", mark: null, seconds: 15, scene: flat, needs: hasMotor },
];

export const challengeIds = challenges.map((one) => one.id);

export function challengeOf(id: string): Challenge | null {
  return challenges.find((one) => one.id === id) ?? null;
}

export function beats(challenge: Pick<Challenge, "better">, a: number, b: number): boolean {
  return challenge.better === "more" ? a > b : a < b;
}

const three = (value: number): number => Math.round(value * 1000) / 1000;

function thrown(sim: Sim, drive: Drive, robot: Robot, seconds: number): Result {
  const ball = robot.parts.findIndex((part) => part.kind === "ball");
  const radius = (robot.parts[ball]?.size[0] ?? 40) / 2 / 1000;
  const pose: number[] = [];
  const commands: number[] = new Array(sim.motors).fill(0);
  const senses: number[] = [];
  sim.pose(pose);
  const from = [(pose[ball * 7] as number) / 10000, (pose[ball * 7 + 2] as number) / 10000];
  const start = sim.state();
  let landed: number | null = null;
  let moved = 0;
  const steps = Math.round(seconds / sim.dt);
  for (let step = 0; step < steps && landed === null; step += 1) {
    sim.senses(senses);
    drive(step * sim.dt, senses, commands);
    sim.step(commands);
    pose.length = 0;
    sim.pose(pose);
    const x = (pose[ball * 7] as number) / 10000;
    const y = (pose[ball * 7 + 1] as number) / 10000;
    const z = (pose[ball * 7 + 2] as number) / 10000;
    const now = sim.state();
    if (!Number.isFinite(x) || !Number.isFinite(now.x)) return { score: null, why: "The simulation broke.", facts: "" };
    moved = Math.max(moved, Math.hypot(now.x - start.x, now.z - start.z));
    const far = Math.hypot(x - from[0]!, z - from[1]!);
    if (y <= radius + 0.003 && far > 0.03) landed = far;
  }
  if (moved > throwStill) return { score: null, why: `Its body moved ${moved.toFixed(2)} m, more than the ${throwStill} m allowed.`, facts: "" };
  if (landed === null) return { score: 0, why: null, facts: "The ball never left." };
  return { score: three(landed), why: null, facts: `The ball landed ${landed.toFixed(2)} m away; the body moved ${moved.toFixed(2)} m.` };
}

function gapCrossed(outcome: Outcome, endY: number): number {
  if (endY < -0.02 || outcome.upright < 0.7) return 0;
  let widest = 0;
  gapWidths.forEach((width, at) => {
    if (outcome.distance * 1000 > firstGap + at * gapEvery + width + 20) widest = width;
  });
  return widest;
}

export function attempt(make: (scene: Scene) => Sim, drive: Drive, robot: Robot, challenge: Challenge): Result {
  const need = challenge.needs(robot);
  if (need !== null) return { score: null, why: need, facts: "" };
  const sim = make(challenge.scene);
  try {
    if (challenge.id === "throw") return thrown(sim, drive, robot, challenge.seconds);
    const before = sim.state();
    const trial = trialOf(sim, drive, { seconds: challenge.seconds, scene: challenge.scene, score: () => 0 });
    const toTheLine = challenge.id === "sprint" || challenge.id === "thrift";
    for (let over = false; !over; ) over = trial.run(1) || (toTheLine && sim.state().x - before.x >= 1);
    const outcome = trial.outcome();
    const after = sim.state();
    if (outcome.broke) return { score: null, why: "The simulation broke.", facts: "" };
    const fell = outcome.fell === null ? "" : ` It fell ${outcome.fell.way} at ${outcome.fell.t} s.`;
    if (challenge.id === "step") return { score: after.up > uprightAbove ? three(groundAt(challenge.scene, after.x * 1000, after.z * 1000)) : 0, why: null, facts: `It got ${outcome.distance.toFixed(2)} m along.${fell}` };
    if (challenge.id === "gap") return { score: gapCrossed(outcome, after.y - before.y), why: null, facts: `It got ${outcome.distance.toFixed(2)} m along.${fell}` };
    if (challenge.id === "sprint") return outcome.crossed === null || outcome.fell !== null ? { score: null, why: `It didn't cross the line upright: it got ${outcome.distance.toFixed(2)} m.${fell}`, facts: "" } : { score: three(outcome.crossed), why: null, facts: `${(1 / outcome.crossed).toFixed(2)} m/s.` };
    if (challenge.id === "push") return { score: three(outcome.fell === null ? outcome.seconds : outcome.fell.t), why: null, facts: outcome.fell === null ? "It never went over." : `It went over ${outcome.fell.way}.` };
    if (challenge.id === "thrift") return outcome.crossed === null || outcome.fell !== null ? { score: null, why: `It didn't get a metre upright: it got ${outcome.distance.toFixed(2)} m.${fell}`, facts: "" } : { score: three(outcome.energy), why: null, facts: `It took ${outcome.crossed.toFixed(1)} s; the joules stop at the line.` };
    const strength = strengthOf(robot, heldGrams);
    const sag = (before.y - after.y) * 1000;
    if (outcome.fell !== null || after.up < 0.95) return { score: null, why: `It went over under the weight.${fell}`, facts: "" };
    if (sag > 5) return { score: null, why: `It sagged ${sag.toFixed(0)} mm under the weight: the motors couldn't hold it.`, facts: "" };
    if (strength.tips) return { score: null, why: "Its weight sits outside its feet, so it would tip.", facts: "" };
    if (strength.weakest !== null && strength.weakest.low < 1) return { score: null, why: `The strength estimate's low end is ${strength.weakest.low.toFixed(1)} times the load at ${strength.weakest.part}: it has to be at least 1.`, facts: "" };
    return { score: plasticGrams(robot), why: null, facts: strength.weakest === null ? "No printed part is bent by the load." : `Weakest at ${strength.weakest.part}: ${strength.weakest.low.toFixed(1)} to ${strength.weakest.high > 999 ? "over 999" : strength.weakest.high.toFixed(0)} times the load.` };
  } finally {
    sim.free();
  }
}
