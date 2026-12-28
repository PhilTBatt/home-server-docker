import { merges, redone, remembered, undone, undoWords, you } from "../studio/history.js";
import { fixed, motors, type FixedKind, type MotorId } from "./parts.js";
import { axleOf, below, emptyNet, index, isRound, limits, motorJoints, netShape, readRobot, type Axis, type Brain, type Joint, type Part, type PartKind, type Robot, type Vec, type Wave } from "./model.js";
import { mirrorJoint, mirrorOf, resized, type Body } from "./shape.js";

export type Selected = { what: "part" | "joint"; id: string } | null;
export type Step = { robot: Robot; label: string; by: string };
export type State = { robot: Robot; kept: Robot; selected: Selected; mirror: boolean; past: Step[]; future: Step[]; merge: string | null; said: string | null };
export type Face = "+x" | "-x" | "+y" | "-y" | "+z" | "-z";
export type Pad = { part: string; face: Face; at: Vec };
export type AddKind = "leg" | "arm" | "strut" | "wheel" | "plate" | "foot" | "ball" | "weight" | FixedKind;
export type AddChoice = { kind: AddKind; name: string; say: string };

export const faces: readonly Face[] = ["+x", "-x", "+y", "-y", "+z", "-z"];
export const otherScreen = "another screen";
export const tooFar = `That would reach more than ${limits.reach} mm from the robot's middle, and the hub can't keep one that big. It's as it was.`;
export const edgeIn = 8;
export const padsFrom = 40;
export const addChoices: readonly AddChoice[] = [
  { kind: "leg", name: "Leg", say: "A beam that hangs down on a servo" },
  { kind: "arm", name: "Arm", say: "A beam that sticks straight out on a servo" },
  { kind: "wheel", name: "Wheel", say: "A wheel on a turning servo" },
  { kind: "omni", name: "Omni wheel", say: "Rolls forwards and slides sideways, on a turning servo. Three of them drive any way" },
  { kind: "strut", name: "Strut", say: "A beam that sticks straight out, fixed on: a skid or a brace" },
  { kind: "foot", name: "Foot", say: "A grippy pad, fixed on" },
  { kind: "plate", name: "Plate", say: "A flat printed piece, fixed on" },
  { kind: "battery", name: "Battery", say: fixed.battery.name },
  { kind: "pico", name: "Pico", say: fixed.pico.name },
  { kind: "tilt", name: "Tilt sensor", say: "Which way up it is" },
  { kind: "distance", name: "Distance sensor", say: "How far to whatever is ahead" },
  { kind: "touch", name: "Touch switch", say: "Whether it's touching the floor" },
  { kind: "ball", name: "Ball", say: "A 40 mm ball resting on top, to throw" },
  { kind: "weight", name: "Weight", say: "100 g resting on top, to carry" },
];

export function initial(robot: Robot): State {
  return { robot, kept: robot, selected: null, mirror: true, past: [], future: [], merge: null, said: null };
}

export function isDirty(state: State): boolean {
  return state.robot !== state.kept && JSON.stringify(state.robot) !== JSON.stringify(state.kept);
}

export function markKept(state: State, robot: Robot): State {
  return { ...state, kept: robot };
}

export function cantKeep(robot: Robot): string | null {
  const read = readRobot(robot);
  if (!("problem" in read)) return null;
  const far = [...robot.parts, ...robot.joints].some((one) => one.at.some((place) => Math.abs(place) > limits.reach));
  return far ? tooFar : `The hub can't keep that: ${read.problem}. It's as it was.`;
}

export function outside(state: State, robot: Robot, mine: boolean): State {
  if (JSON.stringify(state.robot) === JSON.stringify(robot)) return markKept(state, robot);
  if (mine) return { ...state, kept: robot, past: remembered(state.past, { robot, label: "your change on top of another screen's", by: you }), merge: null, said: "Another screen changed this robot too. Yours stays, and Undo shows the other one." };
  const selected = state.selected !== null && (state.selected.what === "part" ? robot.parts : robot.joints).some((one) => one.id === state.selected?.id) ? state.selected : null;
  return { ...state, robot, kept: robot, selected, past: remembered(state.past, { robot: state.robot, label: "", by: otherScreen }), future: [], merge: null, said: "Another screen changed this robot. Undo goes back to how it was here." };
}

export function faceAxis(face: Face): { k: 0 | 1 | 2; sign: 1 | -1; axis: Axis } {
  const axis = face.charAt(1) as Axis;
  return { k: index(axis), sign: face.charAt(0) === "+" ? 1 : -1, axis };
}

function spots(long: number): number[] {
  return long < padsFrom ? [0] : [-(long / 2 - edgeIn), 0, long / 2 - edgeIn];
}

export function padsOf(robot: Robot, id: string): Pad[] {
  const part = robot.parts.find((one) => one.id === id);
  if (part === undefined || part.kind === "ball" || part.kind === "weight" || isRound(part.kind)) return [];
  const pads: Pad[] = [];
  for (const face of faces) {
    const { k, sign } = faceAxis(face);
    const [u, v] = ([0, 1, 2] as const).filter((one) => one !== k) as [0 | 1 | 2, 0 | 1 | 2];
    for (const a of spots(part.size[u] as number)) {
      for (const b of spots(part.size[v] as number)) {
        const at: Vec = [...part.at] as Vec;
        at[k] = (part.at[k] as number) + (sign * (part.size[k] as number)) / 2;
        at[u] = (part.at[u] as number) + a;
        at[v] = (part.at[v] as number) + b;
        const taken = robot.joints.some((joint) => Math.abs(joint.at[0] - at[0]) < 1 && Math.abs(joint.at[1] - at[1]) < 1 && Math.abs(joint.at[2] - at[2]) < 1);
        if (!taken) pads.push({ part: id, face, at: at.map((value) => Math.round(value * 10) / 10) as Vec });
      }
    }
  }
  return pads;
}

function freshId(taken: readonly string[], stem: string): string {
  for (let n = 1; ; n += 1) if (!taken.includes(`${stem}${n}`)) return `${stem}${n}`;
}

export function refit(before: Robot, body: Body): Brain {
  const brain = before.brain;
  if (brain.kind === "code") return brain;
  const made: Robot = { v: 1, parts: body.parts, joints: body.joints, brain: { kind: "code", source: "" } };
  if (brain.kind === "pattern") {
    const old = motorJoints(before);
    const waves: Wave[] = motorJoints(made).map((joint) => {
      const at = old.findIndex((one) => one.id === joint.id);
      return at < 0 ? { amp: 0, phase: 0, mid: 0 } : (brain.waves[at] as Wave);
    });
    return { kind: "pattern", hz: brain.hz, waves };
  }
  const was = netShape(before, brain.hidden);
  const now = netShape(made, brain.hidden);
  return was.inputs === now.inputs && was.outputs === now.outputs ? brain : emptyNet(made, brain.hidden, brain.hz);
}

export function whyNot(robot: Robot, pad: Pad, kind: AddKind): string | null {
  if (robot.parts.length >= limits.parts) return `A robot has at most ${limits.parts} parts.`;
  const motored = kind === "leg" || kind === "arm" || kind === "wheel" || kind === "omni";
  if (motored && motorJoints(robot).length >= limits.motors) return `A robot has at most ${limits.motors} motors.`;
  const { axis } = faceAxis(pad.face);
  if ((kind === "wheel" || kind === "omni") && axis === "y") return "A wheel goes on a side, so its axle is level.";
  if ((kind === "ball" || kind === "weight") && pad.face !== "+y") return "It only rests on something's top.";
  if (kind === "leg" && pad.face === "+y") return "A leg hangs down, so it can't start from a top. Use an arm.";
  return null;
}

const slants: readonly { angle: number; axis: Axis }[] = [
  { angle: 0, axis: "x" },
  { angle: 60, axis: "r" },
  { angle: 90, axis: "z" },
  { angle: 120, axis: "l" },
  { angle: 180, axis: "x" },
  { angle: -120, axis: "r" },
  { angle: -90, axis: "z" },
  { angle: -60, axis: "l" },
];
export const mostSlant = 30;

export function outward(robot: Robot, pad: Pad): { axis: Axis; out: Vec; far: number } {
  const root = robot.parts[0] as Part;
  const { k, sign } = faceAxis(pad.face);
  const face = k === 0 ? (sign > 0 ? 0 : 180) : sign * 90;
  const way = (Math.atan2(pad.at[2] - root.at[2], pad.at[0] - root.at[0]) * 180) / Math.PI;
  const apart = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);
  const best = slants.filter((one) => apart(one.angle, face) <= mostSlant).sort((a, b) => apart(a.angle, way) - apart(b.angle, way))[0] as (typeof slants)[number];
  const axle = axleOf(best.axis);
  const turned = Math.sign(axle[0] * Math.cos((best.angle * Math.PI) / 180) + axle[2] * Math.sin((best.angle * Math.PI) / 180));
  return { axis: best.axis, out: axle.map((one) => one * turned) as Vec, far: fixed.omni.size[0] / 2 + (fixed.omni.size[1] / 2) * Math.tan((apart(best.angle, face) * Math.PI) / 180) };
}

function placed(robot: Robot, pad: Pad, kind: AddKind): Body | null {
  if (whyNot(robot, pad, kind) !== null) return null;
  const { k, sign, axis } = faceAxis(pad.face);
  const ids = robot.parts.map((part) => part.id);
  const jointIds = robot.joints.map((joint) => joint.id);
  const out = (distance: number): Vec => {
    const at: Vec = [...pad.at] as Vec;
    at[k] = Math.round(((at[k] as number) + sign * distance) * 10) / 10;
    return at;
  };
  let part: Part;
  let joint: Omit<Joint, "id" | "a" | "b" | "at">;
  const fixedJoint = { axis: "z" as Axis, kind: "fixed" as const, motor: null, min: 0, max: 0 };
  if (kind === "leg") {
    const at = pad.face === "-y" ? out(20) : ([out(6)[0], out(6)[1] - 14, out(6)[2]] as Vec);
    part = { id: freshId(ids, "leg"), kind: "beam", at, size: [12, 40, 12], axis: "y", grams: null, ref: null };
    joint = { axis: "z", kind: "servo", motor: "sg90", min: -60, max: 60 };
  } else if (kind === "arm" || kind === "strut") {
    const size: Vec = [12, 12, 12];
    size[k] = kind === "arm" ? 40 : 30;
    part = { id: freshId(ids, kind), kind: "beam", at: out((size[k] as number) / 2), size, axis, grams: null, ref: null };
    joint = kind === "arm" ? { axis: axis === "z" ? "x" : "z", kind: "servo", motor: "sg90", min: -60, max: 60 } : fixedJoint;
  } else if (kind === "wheel") {
    const size: Vec = [60, 60, 60];
    size[k] = 10;
    part = { id: freshId(ids, "wheel"), kind: "wheel", at: out(5), size, axis, grams: null, ref: null };
    joint = { axis, kind: "spin", motor: "fs90r", min: 0, max: 0 };
  } else if (kind === "omni") {
    const { axis: axle, out: way, far } = outward(robot, pad);
    part = { id: freshId(ids, "omni"), kind: "omni", at: pad.at.map((one, at) => Math.round((one + (way[at] as number) * far) * 10) / 10) as Vec, size: [...(axle === "z" ? [fixed.omni.size[1], fixed.omni.size[2], fixed.omni.size[0]] : fixed.omni.size)] as Vec, axis: axle, grams: null, ref: null };
    joint = { axis: axle, kind: "spin", motor: "fs90r", min: 0, max: 0 };
  } else if (kind === "ball") {
    part = { id: freshId(ids, "ball"), kind: "ball", at: out(20), size: [40, 40, 40], axis: "y", grams: 2.7, ref: null };
    joint = { ...fixedJoint, kind: "rest" };
  } else if (kind === "weight") {
    part = { id: freshId(ids, "weight"), kind: "weight", at: out(15), size: [30, 30, 30], axis: "y", grams: 100, ref: null };
    joint = { ...fixedJoint, kind: "rest" };
  } else {
    const flat: Vec = kind === "plate" ? [30, 4, 30] : kind === "foot" ? [16, 4, 16] : ([...fixed[kind].size] as Vec);
    const size: Vec = [...flat] as Vec;
    if (k !== 1) {
      size[1] = flat[k] as number;
      size[k] = flat[1];
    }
    part = { id: freshId(ids, kind), kind: kind as PartKind, at: out((size[k] as number) / 2), size, axis: "y", grams: null, ref: null };
    joint = fixedJoint;
  }
  return { parts: [...robot.parts, part], joints: [...robot.joints, { id: freshId(jointIds, "j"), a: pad.part, b: part.id, at: pad.at, ...joint }] };
}

function flipped(face: Face): Face {
  return face === "+z" ? "-z" : face === "-z" ? "+z" : face;
}

export const netGoneWords = "Its net has a different shape now, so what it had learnt is gone. Undo brings it back.";
export const brainGoneWords = "The brain it had is put away. Undo brings it back.";

export function isLearnt(brain: Brain): boolean {
  return brain.kind === "code" || (brain.kind === "net" ? brain.weights.some((weight) => weight !== 0) : brain.waves.some((wave) => wave.amp !== 0 || wave.mid !== 0));
}

function goneWords(before: Brain, after: Brain): string | null {
  if (!isLearnt(before) || (isLearnt(after) && after.kind !== "code")) return null;
  if (before.kind !== after.kind) return brainGoneWords;
  return after.kind === "net" ? netGoneWords : null;
}

function step(state: State, robot: Robot, label: string, merge: string | null = null, selected: Selected = state.selected): State {
  const cant = cantKeep(robot);
  if (cant !== null) return { ...state, merge: null, said: cant };
  const joined = merges(state.merge, merge, state.past);
  const past = joined ? state.past : remembered(state.past, { robot: state.robot, label, by: you });
  return { ...state, robot, selected, past, future: [], merge, said: goneWords(state.robot.brain, robot.brain) ?? (joined && state.said === netGoneWords ? state.said : null) };
}

export function add(state: State, pad: Pad, kind: AddKind): State {
  const why = whyNot(state.robot, pad, kind);
  if (why !== null) return { ...state, said: why };
  const first = placed(state.robot, pad, kind);
  if (first === null) return state;
  let body: Body = first;
  const made = first.parts[first.parts.length - 1] as Part;
  let twin = false;
  if (state.mirror && pad.at[2] !== 0) {
    const parent = state.robot.parts.find((one) => one.id === pad.part) as Part;
    const other = parent.at[2] === 0 ? parent : mirrorOf(state.robot, parent.id);
    if (other !== null) {
      const mirrored: Pad = { part: other.id, face: flipped(pad.face), at: [pad.at[0], pad.at[1], -pad.at[2]] };
      const free = !state.robot.joints.some((joint) => joint.at[0] === mirrored.at[0] && joint.at[1] === mirrored.at[1] && joint.at[2] === mirrored.at[2]);
      const withFirst: Robot = { ...state.robot, parts: first.parts, joints: first.joints };
      const second = free ? placed(withFirst, mirrored, kind) : null;
      if (second !== null) {
        body = second;
        twin = true;
      }
    }
  }
  const choice = addChoices.find((one) => one.kind === kind) as AddChoice;
  const robot: Robot = { v: 1, parts: body.parts, joints: body.joints, brain: refit(state.robot, body) };
  return step(state, robot, `added ${twin ? "two" : "a"} ${choice.name.toLowerCase()}${twin ? "s, one each side" : ""}`, null, { what: "part", id: made.id });
}

function withBody(state: State, body: Body): Robot {
  return { v: 1, parts: body.parts, joints: body.joints, brain: refit(state.robot, body) };
}

export function resize(state: State, id: string, k: 0 | 1 | 2, value: number): State {
  let body: Body = resized(state.robot, id, k, value);
  const twin = state.mirror ? mirrorOf(state.robot, id) : null;
  if (twin !== null) body = resized(body, twin.id, k, value);
  return step(state, withBody(state, body), "changed a size", `size:${id}:${k}`);
}

export function setJoint(state: State, id: string, change: Partial<Pick<Joint, "min" | "max" | "axis" | "motor">>): State {
  const twin = state.mirror ? mirrorJoint(state.robot, id) : null;
  const joints = state.robot.joints.map((joint) => {
    if (joint.id !== id && joint.id !== twin?.id) return joint;
    const next = { ...joint, ...change };
    if (next.kind === "servo") {
      next.min = Math.max(-limits.swing, Math.min(next.min, next.max - 5));
      next.max = Math.min(limits.swing, Math.max(next.max, next.min + 5));
    }
    if (change.motor !== undefined && change.motor !== null && motors[change.motor as MotorId].way !== joint.kind) return joint;
    return next;
  });
  const key = Object.keys(change).sort().join(",");
  return step(state, withBody(state, { parts: state.robot.parts, joints }), key === "axis" ? "turned a joint" : key === "motor" ? "changed a motor" : "changed a servo's range", `joint:${id}:${key}`);
}

export function setGrams(state: State, id: string, grams: number | null): State {
  const parts = state.robot.parts.map((part) => (part.id === id ? { ...part, grams: grams === null ? (part.kind === "ball" || part.kind === "weight" || part.kind === "model" ? part.grams : null) : Math.max(0.1, Math.min(limits.grams, Math.round(grams * 10) / 10)) } : part));
  return step(state, { ...state.robot, parts }, "changed a weight", `grams:${id}`);
}

export function remove(state: State, id: string): State {
  if (state.robot.parts[0]?.id === id) return { ...state, said: "The body can't be taken off: everything hangs from it." };
  const twin = state.mirror ? mirrorOf(state.robot, id) : null;
  const gone = new Set<string>();
  for (const one of [id, ...(twin === null ? [] : [twin.id])]) {
    gone.add(one);
    for (const under of below(state.robot, one)) gone.add(under);
  }
  const body: Body = { parts: state.robot.parts.filter((part) => !gone.has(part.id)), joints: state.robot.joints.filter((joint) => !gone.has(joint.b)) };
  return step(state, withBody(state, body), gone.size === 1 ? "took a part off" : `took ${gone.size} parts off`, null, null);
}

export function setBrain(state: State, brain: Brain, label: string, merge: string | null = null): State {
  return step(state, { ...state.robot, brain }, label, merge);
}

export function setWave(state: State, at: number, change: Partial<Wave>): State {
  const brain = state.robot.brain;
  if (brain.kind !== "pattern") return state;
  const waves = brain.waves.map((wave, i) => (i === at ? { ...wave, ...change } : wave));
  return setBrain(state, { ...brain, waves }, "changed a motor's pattern", `wave:${at}:${Object.keys(change).join(",")}`);
}

export function setHz(state: State, hz: number): State {
  const brain = state.robot.brain;
  if (brain.kind === "code") return state;
  return setBrain(state, { ...brain, hz: Math.max(limits.hzLow, Math.min(limits.hzHigh, Math.round(hz * 100) / 100)) }, "changed the beat", "hz");
}

export function replace(state: State, robot: Robot, label: string): State {
  return step(state, robot, label, null, null);
}

export function select(state: State, selected: Selected): State {
  return { ...state, selected, merge: null, said: null };
}

export function setMirror(state: State, mirror: boolean): State {
  return { ...state, mirror };
}

export function undo(state: State): State {
  const moved = undone<Step>(state, (one) => ({ ...one, robot: state.robot }));
  if (moved === null) return state;
  return { ...state, robot: moved.step.robot, past: moved.past, future: moved.future, selected: null, merge: null, said: undoWords(moved.step) };
}

export function redo(state: State): State {
  const moved = redone<Step>(state, (one) => ({ ...one, robot: state.robot }));
  if (moved === null) return state;
  return { ...state, robot: moved.step.robot, past: moved.past, future: moved.future, selected: null, merge: null, said: undoWords(moved.step, true) };
}

export function addModel(state: State, ref: string, size: Vec, grams: number): State {
  const root = state.robot.parts[0];
  if (root === undefined) return state;
  if (state.robot.parts.length >= limits.parts) return { ...state, said: `A robot has at most ${limits.parts} parts.` };
  const fits = size.map((one) => Math.max(1, Math.min(limits.size, Math.round(one * 10) / 10))) as Vec;
  let top = -Infinity;
  for (const part of state.robot.parts) top = Math.max(top, part.at[1] + part.size[1] / 2);
  const id = freshId(state.robot.parts.map((part) => part.id), "model");
  const part: Part = { id, kind: "model", at: [root.at[0], Math.round((top + fits[1] / 2) * 10) / 10, root.at[2]], size: fits, axis: "y", grams: Math.max(0.1, Math.min(limits.grams, grams)), ref };
  const joint: Joint = { id: freshId(state.robot.joints.map((one) => one.id), "j"), a: root.id, b: id, at: [root.at[0], Math.round(top * 10) / 10, root.at[2]], axis: "z", kind: "fixed", motor: null, min: 0, max: 0 };
  return step(state, { ...state.robot, parts: [...state.robot.parts, part], joints: [...state.robot.joints, joint] }, "added a model from the library", null, { what: "part", id });
}
