import { sideOf } from "./gait.js";
import { below, idPattern, limits, motorJoints, omniJoints, type Joint, type Part, type Robot } from "./model.js";

export type ControlId = "left" | "right" | "ahead" | "any" | "walk" | "lx" | "ly" | "rx" | "ry" | "triggers" | "none";
export type Control = { to: ControlId; flip: boolean };
export type Controls = Record<string, Control>;
export type Sticks = readonly [lx: number, ly: number, rx: number, ry: number, lt: number, rt: number];

export const controlIds: readonly ControlId[] = ["left", "right", "ahead", "any", "walk", "lx", "ly", "rx", "ry", "triggers", "none"];
export const spinControls: readonly ControlId[] = ["left", "right", "ahead", "lx", "ly", "rx", "ry", "triggers", "none"];
export const omniControls: readonly ControlId[] = ["any", "lx", "ly", "rx", "ry", "triggers", "none"];
export const servoControls: readonly ControlId[] = ["walk", "lx", "ly", "rx", "ry", "triggers", "none"];
export const controlNames: Readonly<Record<ControlId, string>> = {
  left: "Left wheel",
  right: "Right wheel",
  ahead: "Drives, doesn't steer",
  any: "Drives any way with the others",
  walk: "Walks to its own beat",
  lx: "Left stick, side to side",
  ly: "Left stick, up and down",
  rx: "Right stick, side to side",
  ry: "Right stick, up and down",
  triggers: "The two triggers",
  none: "Stays still",
};
export const noSticks: Sticks = [0, 0, 0, 0, 0, 0];
export const touchMm = 4;
export const quietBeat = 0.02;
export const noMotorsSaid = "It has no motors, so there's nothing to drive. Add a wheel, a leg or an arm in Build.";
export const noBeatSaid = "Its legs walk to its brain's own beat, and its brain hasn't got one yet. Evolve it first, or give its motors a swing on Brain.";
export const codeSaid = "Its brain is your own code, which only runs on the pretend Pico in the studio. Put its motors on the sticks instead, or give it a pattern.";
export const nothingSetSaid = "None of its motors is on the sticks, so nothing would move. Put one on them first.";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function touches(robot: Robot, joint: Joint): boolean {
  const low = Math.min(...robot.parts.map((part) => part.at[1] - part.size[1] / 2));
  const ids = [joint.b, ...below(robot, joint.b)];
  return robot.parts.some((part: Part) => ids.includes(part.id) && part.at[1] - part.size[1] / 2 <= low + touchMm);
}

export function choicesFor(robot: Robot, joint: Joint): readonly ControlId[] {
  return omniJoints(robot).includes(joint) ? omniControls : joint.kind === "spin" ? spinControls : servoControls;
}

export function firstControls(robot: Robot): Controls {
  const joints = motorJoints(robot);
  const omnis = omniJoints(robot);
  const isWheel = (joint: Joint): boolean => joint.kind === "spin" && joint.axis === "z" && !omnis.includes(joint);
  const wheeled = joints.some(isWheel);
  const slides = omnis.length > 0 && !wheeled;
  const rolls = slides || wheeled;
  const isLeg = (joint: Joint): boolean => !rolls && joint.kind === "servo" && touches(robot, joint);
  const drives = rolls || joints.some(isLeg);
  const spare: ControlId[] = slides ? ["ry", "triggers"] : drives ? ["rx", "ry", "triggers"] : ["rx", "ry", "triggers", "lx", "ly"];
  const out: Controls = {};
  for (const joint of joints) {
    const side = sideOf(joint);
    const to: ControlId = omnis.includes(joint) ? (slides ? "any" : "none") : isWheel(joint) ? (side === "middle" ? "ahead" : side) : isLeg(joint) ? "walk" : (spare.shift() ?? "none");
    out[joint.id] = { to, flip: false };
  }
  return out;
}

export function readControls(value: unknown): Controls | null {
  if (!isObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > limits.motors) return null;
  const out: Controls = {};
  for (const [id, one] of entries) {
    if (!idPattern.test(id) || !isObject(one) || Object.keys(one).sort().join(",") !== "flip,to") return null;
    if (typeof one.flip !== "boolean" || typeof one.to !== "string" || !controlIds.includes(one.to as ControlId)) return null;
    out[id] = { to: one.to as ControlId, flip: one.flip };
  }
  return out;
}

export function controlsFor(robot: Robot, kept: Controls | null): Controls {
  const out = firstControls(robot);
  if (kept === null) return out;
  for (const joint of motorJoints(robot)) {
    const own = Object.hasOwn(kept, joint.id) ? kept[joint.id] : undefined;
    if (own !== undefined && choicesFor(robot, joint).includes(own.to)) out[joint.id] = { to: own.to, flip: own.flip };
  }
  return out;
}

export function hasBeat(robot: Robot): boolean {
  if (robot.brain.kind === "pattern") return robot.brain.waves.some((wave) => wave.amp > quietBeat);
  return robot.brain.kind === "net" && robot.brain.weights.some((weight) => weight !== 0);
}

export function cantDrive(robot: Robot, controls: Controls): string | null {
  const joints = motorJoints(robot);
  if (joints.length === 0) return noMotorsSaid;
  const set = joints.map((joint) => (controls[joint.id] as Control).to).filter((to) => to !== "none");
  if (set.length === 0) return nothingSetSaid;
  if (set.some((to) => to !== "walk") || hasBeat(robot)) return null;
  return robot.brain.kind === "code" ? codeSaid : noBeatSaid;
}

export function controlRows(robot: Robot, controls: Controls): [string, string][] {
  const on = (...ids: ControlId[]): string[] => motorJoints(robot).filter((joint) => ids.includes((controls[joint.id] as Control).to)).map((joint) => joint.id);
  const said = (ids: readonly string[]): string => (ids.length > 3 ? `${ids.length} motors` : ids.join(", "));
  const steers = on("left", "right").length > 0 || on("walk").length > 0;
  const slides = on("any").length > 0;
  const goes = steers || slides || on("ahead").length > 0;
  const left = goes ? [steers ? "Drives and steers" : slides ? "Drives any way" : "Drives", ...on("lx", "ly")] : on("lx", "ly");
  const rows: [string, string][] = [];
  if (left.length > 0) rows.push(["Left stick", said(left)]);
  const right = [...(slides ? ["Turns"] : []), ...on("rx", "ry")];
  if (right.length > 0) rows.push(["Right stick", said(right)]);
  if (on("triggers").length > 0) rows.push(["Triggers", said(on("triggers"))]);
  return rows;
}

export function walkersOf(robot: Robot, controls: Controls): boolean[] {
  return motorJoints(robot).map((joint) => (controls[joint.id] as Control).to === "walk");
}
