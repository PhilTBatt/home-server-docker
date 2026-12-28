import { below, index, isRound, limits, parentJoint, type Axis, type Joint, type Part, type Robot } from "./model.js";

export type Body = Pick<Robot, "parts" | "joints">;
export const smallest = 3;

const tenth = (value: number): number => Math.round(value * 10) / 10;

export function copied(body: Body): { parts: Part[]; joints: Joint[] } {
  return { parts: body.parts.map((part) => ({ ...part, at: [...part.at] as Part["at"], size: [...part.size] as Part["size"] })), joints: body.joints.map((joint) => ({ ...joint, at: [...joint.at] as Joint["at"] })) };
}

export function resized(body: Body, id: string, k: 0 | 1 | 2, wanted: number): { parts: Part[]; joints: Joint[] } {
  const made = copied(body);
  const part = made.parts.find((one) => one.id === id);
  if (part === undefined) return made;
  const next = tenth(Math.max(smallest, Math.min(limits.size, wanted)));
  if (part.kind === "ball") {
    part.size = [next, next, next];
    return made;
  }
  if (isRound(part.kind) && k !== index(part.axis)) {
    for (const other of [0, 1, 2] as const) if (other !== index(part.axis)) part.size[other] = next;
    return made;
  }
  const robot: Robot = { v: 1, parts: made.parts, joints: made.joints, brain: { kind: "code", source: "" } };
  const long = part.size[k] as number;
  const middle = part.at[k] as number;
  const anchor = parentJoint(robot, id);
  const way = anchor === null ? 0 : Math.sign(middle - (anchor.at[k] as number));
  const low = middle - long / 2;
  const newLow = way > 0 ? low : way < 0 ? low + long - next : middle - next / 2;
  part.size[k] = next;
  part.at[k] = tenth(newLow + next / 2);
  for (const joint of made.joints) {
    if (joint.a !== id) continue;
    const place = joint.at[k] as number;
    const shift = newLow + ((place - low) * next) / long - place;
    if (shift === 0) continue;
    const under = [joint.b, ...below(robot, joint.b)];
    joint.at[k] = tenth(place + shift);
    for (const other of made.parts) if (under.includes(other.id)) other.at[k] = tenth((other.at[k] as number) + shift);
    for (const deeper of made.joints) if (under.includes(deeper.a)) deeper.at[k] = tenth((deeper.at[k] as number) + shift);
  }
  return made;
}

const mirrored: Readonly<Partial<Record<Axis, Axis>>> = { l: "r", r: "l" };

export function mirrorOf(body: Body, id: string): Part | null {
  const part = body.parts.find((one) => one.id === id);
  if (part === undefined || part.at[2] === 0) return null;
  return body.parts.find((one) => one.id !== id && one.kind === part.kind && one.axis === (mirrored[part.axis] ?? part.axis) && one.at[0] === part.at[0] && one.at[1] === part.at[1] && one.at[2] === -part.at[2] && one.size.every((value, at) => value === part.size[at])) ?? null;
}

export function mirrorJoint(body: Body, id: string): Joint | null {
  const joint = body.joints.find((one) => one.id === id);
  if (joint === undefined || joint.at[2] === 0) return null;
  return body.joints.find((one) => one.id !== id && one.kind === joint.kind && one.axis === (mirrored[joint.axis] ?? joint.axis) && one.motor === joint.motor && one.at[0] === joint.at[0] && one.at[1] === joint.at[1] && one.at[2] === -joint.at[2]) ?? null;
}
