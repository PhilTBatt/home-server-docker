import { clockInputs, motorJoints, netShape, type Brain, type NetBrain, type PatternBrain, type Robot } from "./model.js";

export type Drive = (t: number, senses: readonly number[], out: number[]) => void;

const clamp = (value: number): number => (value > 1 ? 1 : value < -1 ? -1 : value);

export function patternDrive(brain: PatternBrain): Drive {
  const turn = 2 * Math.PI * brain.hz;
  return (t, _senses, out) => {
    for (let at = 0; at < brain.waves.length; at += 1) {
      const wave = brain.waves[at] as PatternBrain["waves"][number];
      out[at] = clamp(wave.mid + wave.amp * Math.sin(turn * t + wave.phase));
    }
  };
}

export function netDrive(brain: NetBrain, inputs: number, outputs: number): Drive {
  const hidden = brain.hidden;
  const weights = brain.weights;
  const turn = 2 * Math.PI * brain.hz;
  const into = new Float64Array(inputs);
  const mid = new Float64Array(hidden);
  const second = inputs * hidden;
  return (t, senses, out) => {
    const sensed = inputs - clockInputs;
    for (let at = 0; at < sensed; at += 1) into[at] = senses[at] ?? 0;
    into[sensed] = Math.sin(turn * t);
    into[sensed + 1] = Math.cos(turn * t);
    into[sensed + 2] = 1;
    for (let h = 0; h < hidden; h += 1) {
      let sum = 0;
      for (let i = 0; i < inputs; i += 1) sum += (weights[h * inputs + i] as number) * (into[i] as number);
      mid[h] = Math.tanh(sum);
    }
    for (let o = 0; o < outputs; o += 1) {
      const row = second + o * (hidden + 1);
      let sum = weights[row + hidden] as number;
      for (let h = 0; h < hidden; h += 1) sum += (weights[row + h] as number) * (mid[h] as number);
      out[o] = Math.tanh(sum);
    }
  };
}

export const still: Drive = (_t, _senses, out) => {
  out.fill(0);
};

export function driveOf(robot: Robot): Drive {
  const brain: Brain = robot.brain;
  if (brain.kind === "pattern") return patternDrive(brain);
  if (brain.kind === "net") {
    const shape = netShape(robot, brain.hidden);
    return netDrive(brain, shape.inputs, shape.outputs);
  }
  return still;
}

export function genesOf(brain: Brain): number[] {
  if (brain.kind === "pattern") {
    const genes = [brain.hz];
    for (const wave of brain.waves) genes.push(wave.amp, wave.phase, wave.mid);
    return genes;
  }
  if (brain.kind === "net") return [brain.hz, ...brain.weights];
  return [];
}

export function withGenes(brain: Brain, genes: readonly number[]): Brain {
  if (brain.kind === "pattern") {
    const waves = brain.waves.map((_wave, at) => ({ amp: genes[1 + at * 3] as number, phase: genes[2 + at * 3] as number, mid: genes[3 + at * 3] as number }));
    return { kind: "pattern", hz: genes[0] as number, waves };
  }
  if (brain.kind === "net") return { kind: "net", hz: genes[0] as number, hidden: brain.hidden, weights: genes.slice(1) };
  return brain;
}

export function motorNames(robot: Robot): string[] {
  return motorJoints(robot).map((joint) => joint.id);
}
