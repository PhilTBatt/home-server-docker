import { fixed, motors, pla, type FixedKind, type MotorId } from "./parts.js";

export const version = 1;
export type Axis = "x" | "y" | "z" | "l" | "r";
export type Vec = [number, number, number];
export type PrintedKind = "plate" | "beam" | "foot" | "wheel";
export type LooseKind = "ball" | "weight" | "model";
export type PartKind = PrintedKind | LooseKind | FixedKind;
export type JointKind = "fixed" | "hinge" | "servo" | "spin" | "rest";
export type Part = { id: string; kind: PartKind; at: Vec; size: Vec; axis: Axis; grams: number | null; ref: string | null };
export type Joint = { id: string; a: string; b: string; at: Vec; axis: Axis; kind: JointKind; motor: MotorId | null; min: number; max: number };
export type Wave = { amp: number; phase: number; mid: number };
export type PatternBrain = { kind: "pattern"; hz: number; waves: Wave[] };
export type NetBrain = { kind: "net"; hz: number; hidden: number; weights: number[] };
export type CodeBrain = { kind: "code"; source: string };
export type Brain = PatternBrain | NetBrain | CodeBrain;
export type Robot = { v: 1; parts: Part[]; joints: Joint[]; brain: Brain };
export type Read<T> = T | { problem: string };

export const limits = { parts: 40, motors: 12, size: 400, reach: 600, grams: 6000, name: 40, source: 6000, hidden: 12, weight: 8, hzLow: 0.1, hzHigh: 4, swing: 90 };
export const axes: readonly Axis[] = ["x", "y", "z", "l", "r"];
export const slanted: Readonly<Partial<Record<Axis, number>>> = { l: Math.PI / 3, r: -Math.PI / 3 };
export const partKinds: readonly PartKind[] = ["plate", "beam", "foot", "wheel", "ball", "weight", "model", "omni", "pico", "battery", "tilt", "distance", "touch"];
export const jointKinds: readonly JointKind[] = ["fixed", "hinge", "servo", "spin", "rest"];
export const sensorKinds: readonly PartKind[] = ["tilt", "distance", "touch"];
export const idPattern = /^[a-z][a-z0-9]{0,11}$/;
export const refPattern = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const namePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_-]{0,39}$/;
export const defaultHidden = 6;
export const clockInputs = 3;

const partKeys = "at,axis,grams,id,kind,ref,size";
const jointKeys = "a,at,axis,b,id,kind,max,min,motor";
const printed: readonly PartKind[] = ["plate", "beam", "foot", "wheel"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysOf(value: Record<string, unknown>): string {
  return Object.keys(value).sort().join(",");
}

function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function readVec(value: unknown, low: number, high: number): Vec | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const out: number[] = [];
  for (const one of value as unknown[]) {
    if (typeof one !== "number" || !Number.isFinite(one) || one < low || one > high) return null;
    out.push(tenth(one));
  }
  return out as Vec;
}

function finite(value: unknown, low: number, high: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high ? value : null;
}

export function readName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/ {2,}/g, " ");
  return namePattern.test(name) ? name : null;
}

export function isPrinted(kind: PartKind): kind is PrintedKind {
  return printed.includes(kind);
}

export function index(axis: Axis): 0 | 1 | 2 {
  return axis === "y" ? 1 : axis === "z" ? 2 : 0;
}

export function yawOf(axis: Axis): number {
  return slanted[axis] ?? 0;
}

export function axleOf(axis: Axis): Vec {
  if (axis === "y") return [0, 1, 0];
  if (axis === "z") return [0, 0, 1];
  const yaw = yawOf(axis);
  return [Math.cos(yaw), 0, 0 - Math.sin(yaw)];
}

export function isRound(kind: PartKind): boolean {
  return kind === "wheel" || kind === "omni";
}

export function outOf(robot: Pick<Robot, "parts">, joint: Joint): Vec {
  const axle = axleOf(joint.axis);
  const along = (id: string): number => {
    const at = robot.parts.find((part) => part.id === id)?.at ?? joint.at;
    return (at[0] - joint.at[0]) * axle[0] + (at[1] - joint.at[1]) * axle[1] + (at[2] - joint.at[2]) * axle[2];
  };
  const sign = Math.sign(Math.round(along(joint.b) * 10)) || Math.sign(Math.round(-along(joint.a) * 10)) || 1;
  return axle.map((one) => one * sign) as Vec;
}

export function omniJoints(robot: Pick<Robot, "parts" | "joints">): Joint[] {
  return robot.joints.filter((joint) => joint.kind === "spin" && robot.parts.some((part) => part.id === joint.b && part.kind === "omni"));
}

export function volumeOf(part: Part): number {
  const [x, y, z] = part.size;
  if (isRound(part.kind)) {
    const across = part.size[index(part.axis)];
    const wide = part.size[(index(part.axis) + 1) % 3] as number;
    return (Math.PI * wide * wide * across) / 4 / 1000;
  }
  if (part.kind === "ball") return (Math.PI * x * x * x) / 6 / 1000;
  return (x * y * z) / 1000;
}

export function gramsOf(part: Part): number {
  if (part.grams !== null) return part.grams;
  if (part.kind in fixed) return fixed[part.kind as FixedKind].grams;
  return Math.max(0.1, Math.round(volumeOf(part) * pla.density * pla.fill * 10) / 10);
}

export function plasticGrams(robot: Robot): number {
  let total = 0;
  for (const part of robot.parts) if (isPrinted(part.kind) || part.kind === "model") total += gramsOf(part);
  return Math.round(total * 10) / 10;
}

export function totalGrams(robot: Robot): number {
  let total = 0;
  for (const part of robot.parts) total += gramsOf(part);
  for (const joint of robot.joints) if (joint.motor !== null) total += motors[joint.motor].grams;
  return Math.round(total * 10) / 10;
}

export function motorJoints(robot: Robot): Joint[] {
  return robot.joints.filter((joint) => joint.motor !== null);
}

export function sensorParts(robot: Robot): Part[] {
  return robot.parts.filter((part) => sensorKinds.includes(part.kind));
}

export function inputCount(robot: Robot): number {
  let count = clockInputs;
  for (const part of sensorParts(robot)) count += part.kind === "tilt" ? 2 : 1;
  return count;
}

export function weightCount(inputs: number, hidden: number, outputs: number): number {
  return inputs * hidden + (hidden + 1) * outputs;
}

export function netShape(robot: Robot, hidden: number): { inputs: number; hidden: number; outputs: number; weights: number } {
  const inputs = inputCount(robot);
  const outputs = motorJoints(robot).length;
  return { inputs, hidden, outputs, weights: weightCount(inputs, hidden, outputs) };
}

export function parentJoint(robot: Robot, id: string): Joint | null {
  return robot.joints.find((joint) => joint.b === id) ?? null;
}

export function below(robot: Robot, id: string): string[] {
  const out: string[] = [];
  const queue = [id];
  while (queue.length > 0) {
    const at = queue.shift() as string;
    for (const joint of robot.joints) {
      if (joint.a !== at || out.includes(joint.b)) continue;
      out.push(joint.b);
      queue.push(joint.b);
    }
  }
  return out;
}

export function groupsOf(robot: Robot): string[][] {
  const groups: string[][] = [];
  const seen = new Set<string>();
  for (const part of robot.parts) {
    if (seen.has(part.id)) continue;
    const group = [part.id];
    seen.add(part.id);
    for (let at = 0; at < group.length; at += 1) {
      for (const joint of robot.joints) {
        if (joint.kind !== "fixed") continue;
        const other = joint.a === group[at] ? joint.b : joint.b === group[at] ? joint.a : null;
        if (other === null || seen.has(other)) continue;
        seen.add(other);
        group.push(other);
      }
    }
    groups.push(group);
  }
  return groups;
}

function readPart(value: unknown, at: number): Read<Part> {
  const where = `part ${at + 1}`;
  if (!isObject(value) || keysOf(value) !== partKeys) return { problem: `${where} needs exactly id, kind, at, size, axis, grams and ref` };
  if (typeof value.id !== "string" || !idPattern.test(value.id)) return { problem: `${where} needs an id of a small letter then up to 11 small letters or digits` };
  if (typeof value.kind !== "string" || !partKinds.includes(value.kind as PartKind)) return { problem: `${where} has a kind this studio doesn't know` };
  const kind = value.kind as PartKind;
  const place = readVec(value.at, -limits.reach, limits.reach);
  const size = readVec(value.size, 1, limits.size);
  if (place === null) return { problem: `${where} has to sit within ${limits.reach} mm of the middle` };
  if (size === null) return { problem: `${where} has to be 1 to ${limits.size} mm each way` };
  if (typeof value.axis !== "string" || !axes.includes(value.axis as Axis)) return { problem: `${where} needs an axis of x, y, z, l or r` };
  const axis = value.axis as Axis;
  if (axis in slanted && kind !== "omni") return { problem: `${where} can't sit at a slant: only an omni wheel can` };
  if (kind === "omni" && axis === "y") return { problem: `${where} is an omni wheel, so its axle has to be level` };
  if (kind === "omni") {
    const round = ([0, 1, 2] as const).filter((one) => one !== index(axis)).map((one) => size[one]);
    if (round[0] !== round[1]) return { problem: `${where} is an omni wheel, so it has to be as tall as it is long across its axle` };
  }
  if (kind === "wheel") {
    const round = axes.filter((one) => one !== axis).map((one) => size[index(one)]);
    if (round[0] !== round[1]) return { problem: `${where} is a wheel, so it has to be as tall as it is long across its axle` };
  }
  if (kind === "ball" && (size[0] !== size[1] || size[1] !== size[2])) return { problem: `${where} is a ball, so all three sizes have to match` };
  let grams: number | null = null;
  if (value.grams !== null) {
    const read = finite(value.grams, 0.1, limits.grams);
    if (read === null) return { problem: `${where} has to weigh 0.1 to ${limits.grams} g, or null to work it out` };
    grams = tenth(read);
  }
  if ((kind === "ball" || kind === "weight" || kind === "model") && grams === null) return { problem: `${where} needs its weight in grams` };
  let ref: string | null = null;
  if (kind === "model") {
    if (typeof value.ref !== "string" || !refPattern.test(value.ref)) return { problem: `${where} is a model, so it needs the model's id from the library` };
    ref = value.ref;
  } else if (value.ref !== null) return { problem: `${where} isn't a model, so its ref has to be null` };
  return { id: value.id, kind, at: place, size, axis, grams, ref };
}

function readJoint(value: unknown, at: number): Read<Joint> {
  const where = `joint ${at + 1}`;
  if (!isObject(value) || keysOf(value) !== jointKeys) return { problem: `${where} needs exactly id, a, b, at, axis, kind, motor, min and max` };
  if (typeof value.id !== "string" || !idPattern.test(value.id)) return { problem: `${where} needs an id of a small letter then up to 11 small letters or digits` };
  if (typeof value.a !== "string" || typeof value.b !== "string" || value.a === value.b) return { problem: `${where} has to join two different parts` };
  if (typeof value.kind !== "string" || !jointKinds.includes(value.kind as JointKind)) return { problem: `${where} has a kind this studio doesn't know` };
  const kind = value.kind as JointKind;
  const place = readVec(value.at, -limits.reach, limits.reach);
  if (place === null) return { problem: `${where} has to sit within ${limits.reach} mm of the middle` };
  if (typeof value.axis !== "string" || !axes.includes(value.axis as Axis)) return { problem: `${where} needs an axis of x, y, z, l or r` };
  const lowest = finite(value.min, -180, 180);
  const highest = finite(value.max, -180, 180);
  if (lowest === null || highest === null) return { problem: `${where} needs min and max between -180 and 180 degrees` };
  const min = tenth(lowest);
  const max = tenth(highest);
  let motor: MotorId | null = null;
  if (kind === "servo" || kind === "spin") {
    if (typeof value.motor !== "string" || !(value.motor in motors)) return { problem: `${where} needs a motor this studio knows` };
    motor = value.motor as MotorId;
    if (motors[motor].way !== kind) return { problem: `${where}: a ${motors[motor].name} can't be used as a ${kind === "servo" ? "servo" : "turning motor"}` };
  } else if (value.motor !== null) return { problem: `${where} has no motor, so its motor has to be null` };
  if (kind === "servo" && (min >= max || min < -limits.swing || max > limits.swing)) return { problem: `${where} is a servo, so min has to be under max and both within ${limits.swing} degrees of the middle` };
  if (kind === "hinge" && min >= max) return { problem: `${where} is a hinge, so min has to be under max` };
  if (kind !== "servo" && kind !== "hinge" && (min !== 0 || max !== 0)) return { problem: `${where} doesn't swing, so min and max have to be 0` };
  return { id: value.id, a: value.a, b: value.b, at: place, axis: value.axis as Axis, kind, motor, min, max };
}

function readWave(value: unknown): Wave | null {
  if (!isObject(value) || keysOf(value) !== "amp,mid,phase") return null;
  const amp = finite(value.amp, 0, 1);
  const phase = finite(value.phase, -1000, 1000);
  const mid = finite(value.mid, -1, 1);
  return amp === null || phase === null || mid === null ? null : { amp, phase, mid };
}

function readBrain(value: unknown, robot: { parts: Part[]; joints: Joint[] }): Read<Brain> {
  if (!isObject(value)) return { problem: "the brain has to be a pattern, a net or code" };
  const whole = { v: 1 as const, parts: robot.parts, joints: robot.joints, brain: { kind: "code" as const, source: "" } };
  const count = motorJoints(whole).length;
  if (value.kind === "pattern") {
    const hz = finite(value.hz, limits.hzLow, limits.hzHigh);
    if (keysOf(value) !== "hz,kind,waves" || hz === null || !Array.isArray(value.waves)) return { problem: `a pattern brain needs hz from ${limits.hzLow} to ${limits.hzHigh} and a wave for each motor` };
    if (value.waves.length !== count) return { problem: `the pattern has ${value.waves.length} waves for ${count} motors` };
    const waves: Wave[] = [];
    for (const one of value.waves as unknown[]) {
      const wave = readWave(one);
      if (wave === null) return { problem: "each wave needs amp from 0 to 1, phase, and mid from -1 to 1" };
      waves.push(wave);
    }
    return { kind: "pattern", hz, waves };
  }
  if (value.kind === "net") {
    const hz = finite(value.hz, limits.hzLow, limits.hzHigh);
    const hidden = finite(value.hidden, 1, limits.hidden);
    if (keysOf(value) !== "hidden,hz,kind,weights" || hz === null || hidden === null || !Number.isInteger(hidden) || !Array.isArray(value.weights)) return { problem: `a net brain needs hz, 1 to ${limits.hidden} hidden cells and its weights` };
    const want = netShape(whole, hidden).weights;
    if (value.weights.length !== want) return { problem: `the net has ${value.weights.length} weights where this body needs ${want}` };
    const weights: number[] = [];
    for (const one of value.weights as unknown[]) {
      const weight = finite(one, -limits.weight, limits.weight);
      if (weight === null) return { problem: `each weight has to be between -${limits.weight} and ${limits.weight}` };
      weights.push(weight);
    }
    return { kind: "net", hz, hidden, weights };
  }
  if (value.kind === "code") {
    if (keysOf(value) !== "kind,source" || typeof value.source !== "string" || value.source.length > limits.source) return { problem: `a code brain needs its source, up to ${limits.source} characters` };
    return { kind: "code", source: value.source };
  }
  return { problem: "the brain has to be a pattern, a net or code" };
}

export function readRobot(value: unknown): Read<{ robot: Robot }> {
  if (!isObject(value) || keysOf(value) !== "brain,joints,parts,v") return { problem: "a robot needs exactly v, parts, joints and brain" };
  if (value.v !== version) return { problem: `this studio reads version ${version} robots` };
  if (!Array.isArray(value.parts) || value.parts.length < 1 || value.parts.length > limits.parts) return { problem: `a robot has 1 to ${limits.parts} parts` };
  if (!Array.isArray(value.joints) || value.joints.length !== value.parts.length - 1) return { problem: "a robot has one joint fewer than it has parts, so every part hangs off another" };
  const parts: Part[] = [];
  const ids = new Set<string>();
  for (const [at, one] of (value.parts as unknown[]).entries()) {
    const part = readPart(one, at);
    if ("problem" in part) return part;
    if (ids.has(part.id)) return { problem: `two parts are called ${part.id}` };
    ids.add(part.id);
    parts.push(part);
  }
  const joints: Joint[] = [];
  const jointIds = new Set<string>();
  const hung = new Set<string>();
  for (const [at, one] of (value.joints as unknown[]).entries()) {
    const joint = readJoint(one, at);
    if ("problem" in joint) return joint;
    if (jointIds.has(joint.id)) return { problem: `two joints are called ${joint.id}` };
    if (!ids.has(joint.a) || !ids.has(joint.b)) return { problem: `joint ${joint.id} joins a part that isn't there` };
    if (hung.has(joint.b)) return { problem: `part ${joint.b} hangs off two parts` };
    jointIds.add(joint.id);
    hung.add(joint.b);
    joints.push(joint);
  }
  const root = parts[0] as Part;
  if (hung.has(root.id)) return { problem: "the first part is the body, so nothing can carry it" };
  const whole: Robot = { v: 1, parts, joints, brain: { kind: "code", source: "" } };
  if (below(whole, root.id).length !== parts.length - 1) return { problem: "every part has to hang off the body, one way or another" };
  for (const joint of joints) {
    const child = parts.find((part) => part.id === joint.b) as Part;
    const loose = child.kind === "ball" || child.kind === "weight";
    if (joint.axis in slanted && child.kind !== "omni") return { problem: `joint ${joint.id}: only an omni wheel turns on a slant` };
    if (child.kind === "omni" && (joint.kind !== "spin" || joint.axis !== child.axis)) return { problem: `joint ${joint.id}: an omni wheel goes on a turning motor whose shaft is its axle` };
    if (child.kind === "omni" && below(whole, child.id).length > 0) return { problem: `joint ${joint.id}: nothing can hang off an omni wheel` };
    if (joint.kind === "rest" && !loose) return { problem: `joint ${joint.id}: only a ball or a weight can rest on a part` };
    if (joint.kind === "rest" && below(whole, child.id).length > 0) return { problem: `joint ${joint.id}: nothing can hang off something that's only resting` };
  }
  if (motorJoints(whole).length > limits.motors) return { problem: `a robot has at most ${limits.motors} motors` };
  const brain = readBrain(value.brain, whole);
  if ("problem" in brain) return brain;
  return { robot: { v: 1, parts, joints, brain } };
}

export function stillBrain(robot: { parts: Part[]; joints: Joint[] }): PatternBrain {
  const count = robot.joints.filter((joint) => joint.motor !== null).length;
  return { kind: "pattern", hz: 1, waves: Array.from({ length: count }, () => ({ amp: 0, phase: 0, mid: 0 })) };
}

export function emptyNet(robot: Robot, hidden = defaultHidden, hz = 1.5): NetBrain {
  return { kind: "net", hz, hidden, weights: Array.from({ length: netShape(robot, hidden).weights }, () => 0) };
}

export function sameBody(a: Robot, b: Robot): boolean {
  return JSON.stringify([a.parts, a.joints]) === JSON.stringify([b.parts, b.joints]);
}
