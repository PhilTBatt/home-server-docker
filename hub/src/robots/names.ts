import type { Robot } from "./model.js";

const sides: Readonly<Record<string, string>> = { fl: "Front left", fr: "Front right", bl: "Back left", br: "Back right", l: "Left", r: "Right", left: "Left", right: "Right", back: "Back" };
const plain: Readonly<Record<string, string>> = { turn: "Turning base", shoulder: "Shoulder", elbow: "Elbow" };
const built: Readonly<Record<string, string>> = { leg: "Leg", arm: "Arm", wheel: "Wheel", omni: "Omni wheel" };

export function jointName(robot: Robot, id: string): string {
  if (Object.hasOwn(plain, id)) return plain[id] as string;
  const leg = /^(fl|fr|bl|br)(hip|knee)$/.exec(id);
  if (leg !== null) return `${sides[leg[1] as string]} ${leg[2]}`;
  const pair = /^(axle|shoulder)(l|r)$/.exec(id);
  if (pair !== null) return `${sides[pair[2] as string]} ${pair[1] === "axle" ? "wheel" : "shoulder"}`;
  const omni = /^motor(left|right|back)$/.exec(id);
  if (omni !== null) return `${sides[omni[1] as string]} wheel`;
  const part = /^(leg|arm|wheel|omni)(\d*)$/.exec(robot.joints.find((joint) => joint.id === id)?.b ?? "");
  return part === null ? id : `${built[part[1] as string]}${part[2] === "" ? "" : ` ${part[2]}`}`;
}

export function jointNameAndId(robot: Robot, id: string): string {
  const name = jointName(robot, id);
  return name === id ? id : `${name} (${id})`;
}
