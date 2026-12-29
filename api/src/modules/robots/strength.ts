import { below, gramsOf, index, isPrinted, plasticGrams, type Joint, type Part, type Robot } from "./model.js";
import { gravity, motors, pla } from "./parts.js";

export type Member = { part: string; joint: string; moment: number; stress: number; low: number; high: number };
export type ServoLoad = { joint: string; needs: number; has: number; share: number };
export type Strength = { supports: string[]; members: Member[]; servos: ServoLoad[]; weakest: Member | null; busiest: ServoLoad | null; tips: boolean; plastic: number; grams: number };

export const onFloor = 1.5;
export const strengthSays = `An estimate, not a test. It shares the weight equally between whatever touches the floor, works out the bending and squeeze at each joint and the bending of the body across its feet, and compares it with ${pla.name}'s strength: ${pla.floor} MPa where a part would split between layers and has thin walls, up to ${pla.along} MPa bending along the layers as if solid. Printed parts vary with layer direction, walls, infill and how well the layers bonded, so the answer is a range.`;

function sectionModulus(part: Part): number {
  const k = index(part.axis);
  const across = ([0, 1, 2] as const).filter((one) => one !== k).map((one) => part.size[one] as number);
  const thin = Math.min(across[0] as number, across[1] as number);
  const wide = Math.max(across[0] as number, across[1] as number);
  return (wide * thin * thin) / 6;
}

function crossSection(part: Part): number {
  const k = index(part.axis);
  const across = ([0, 1, 2] as const).filter((one) => one !== k).map((one) => part.size[one] as number);
  return (across[0] as number) * (across[1] as number);
}

export function strengthOf(robot: Robot, load: number, on: string | null = null): Strength {
  let lowest = Infinity;
  for (const part of robot.parts) lowest = Math.min(lowest, part.at[1] - part.size[1] / 2);
  const supports = robot.parts.filter((part) => part.at[1] - part.size[1] / 2 <= lowest + onFloor);
  const carrier = on ?? (robot.parts[0] as Part).id;
  const weights = new Map<string, number>();
  let total = 0;
  for (const part of robot.parts) {
    const kg = gramsOf(part) / 1000 + (part.id === carrier ? load / 1000 : 0);
    weights.set(part.id, kg * gravity);
    total += kg * gravity;
  }
  const motorWeight = (joint: Joint): number => (joint.motor === null ? 0 : (motors[joint.motor].grams / 1000) * gravity);
  for (const joint of robot.joints) total += motorWeight(joint);
  const share = total / Math.max(1, supports.length);
  let cx = 0;
  let cz = 0;
  for (const part of robot.parts) {
    cx += (weights.get(part.id) as number) * part.at[0];
    cz += (weights.get(part.id) as number) * part.at[2];
  }
  for (const joint of robot.joints) {
    cx += motorWeight(joint) * joint.at[0];
    cz += motorWeight(joint) * joint.at[2];
  }
  cx /= total;
  cz /= total;
  const xs = supports.map((part) => [part.at[0] - part.size[0] / 2, part.at[0] + part.size[0] / 2]).flat();
  const zs = supports.map((part) => [part.at[2] - part.size[2] / 2, part.at[2] + part.size[2] / 2]).flat();
  const tips = cx < Math.min(...xs) || cx > Math.max(...xs) || cz < Math.min(...zs) || cz > Math.max(...zs);
  const members: Member[] = [];
  const servos: ServoLoad[] = [];
  for (const joint of robot.joints) {
    if (joint.kind === "rest") continue;
    const under = [joint.b, ...below(robot, joint.b)];
    let mx = 0;
    let mz = 0;
    let through = 0;
    for (const id of under) {
      const part = robot.parts.find((one) => one.id === id) as Part;
      const down = weights.get(id) as number;
      const up = supports.includes(part) ? share : 0;
      mx += (up - down) * (part.at[0] - joint.at[0]);
      mz += (up - down) * (part.at[2] - joint.at[2]);
      through += up - down;
    }
    for (const deeper of robot.joints) {
      if (!under.includes(deeper.a)) continue;
      mx -= motorWeight(deeper) * (deeper.at[0] - joint.at[0]);
      mz -= motorWeight(deeper) * (deeper.at[2] - joint.at[2]);
      through -= motorWeight(deeper);
    }
    const moment = Math.hypot(mx, mz);
    const child = robot.parts.find((one) => one.id === joint.b) as Part;
    if (isPrinted(child.kind) && child.kind !== "wheel") {
      const stress = moment / sectionModulus(child) + (child.axis === "y" ? Math.abs(through) / crossSection(child) : 0);
      members.push({ part: child.id, joint: joint.id, moment: Math.round(moment * 10) / 10, stress: Math.round(stress * 1000) / 1000, low: stress <= 0 ? Infinity : (pla.floor * pla.fill) / stress, high: stress <= 0 ? Infinity : pla.along / stress });
    }
    if (joint.motor !== null && joint.kind === "servo") {
      const about = joint.axis === "x" ? Math.abs(mz) : joint.axis === "z" ? Math.abs(mx) : 0;
      const needs = about / 1000;
      servos.push({ joint: joint.id, needs: Math.round(needs * 10000) / 10000, has: motors[joint.motor].torque, share: needs / motors[joint.motor].torque });
    }
  }
  const root = robot.parts[0] as Part;
  if (isPrinted(root.kind) && root.kind !== "wheel" && supports.length > 1 && !supports.includes(root)) {
    const carried = total;
    let worst = 0;
    for (const k of [0, 2] as const) {
      const places = supports.map((part) => part.at[k]);
      const span = Math.max(...places) - Math.min(...places);
      const wide = root.size[k === 0 ? 2 : 0];
      worst = Math.max(worst, ((carried * span) / 4 / ((wide * root.size[1] * root.size[1]) / 6)));
    }
    if (worst > 0) members.push({ part: root.id, joint: "span", moment: 0, stress: Math.round(worst * 1000) / 1000, low: (pla.floor * pla.fill) / worst, high: pla.along / worst });
  }
  let weakest: Member | null = null;
  for (const member of members) if (weakest === null || member.low < weakest.low) weakest = member;
  let busiest: ServoLoad | null = null;
  for (const servo of servos) if (busiest === null || servo.share > busiest.share) busiest = servo;
  return { supports: supports.map((part) => part.id), members, servos, weakest, busiest, tips, plastic: plasticGrams(robot), grams: Math.round((total / gravity) * 1000 * 10) / 10 };
}

export function rangeWords(low: number, high: number): string {
  const times = (value: number): string => (!Number.isFinite(value) || value > 999 ? "over 999" : value >= 10 ? String(Math.round(value)) : value.toFixed(1));
  return `${times(low)} to ${times(high)} times`;
}
