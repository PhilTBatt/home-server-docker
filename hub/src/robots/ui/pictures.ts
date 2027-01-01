import type { Hub } from "../api.js";
import type { Robot, Vec } from "../model.js";
import { paint, palette, type Palette } from "../paint.js";
import { motors, type MotorId } from "../parts.js";
import { emptyRobot, starters } from "../starters.js";
import { add, addChoices, initial, padsOf, whyNot, type AddKind } from "../store.js";
import type { DrawThumb, ReadThumb } from "../../studio/thumb.js";
import { framed, solidsOf, startCamera, type Camera, type Fill, type Solid } from "../view3d.js";

export type Shot = { solids: Solid[]; behind: Solid[]; fill: Fill; big: Fill };
export const colours: Palette = { ...palette, ground: "#0b0f18", line: "#1d2434", accent: "#ff9e4a" };
export const ownId = "own";

const whole: Fill = { wide: 0.8, tall: 0.84, up: 0 };
const carried: Fill = { wide: 0.62, tall: 0.6, up: 0.06 };
const banner: Fill = { wide: 0.7, tall: 0.44, up: 0 };
const close: Fill = { wide: 0.72, tall: 0.72, up: 0 };
const closest = 40;

export const shotOf = (robot: Robot, big = carried): Shot => ({ solids: solidsOf(robot), behind: [], fill: whole, big });

export function partShot(robot: Robot, id: string): Shot | null {
  const all = solidsOf(robot);
  const solids = all.filter((one) => one.id === id);
  return solids.length === 0 ? null : { solids, behind: all.filter((one) => one.id !== id), fill: close, big: close };
}

export function motorShot(kind: MotorId): Shot {
  const [long, wide, tall] = motors[kind].size;
  const quat: Solid["quat"] = [0, 0, 0, 1];
  const one = (id: string, look: Solid["kind"], at: Vec, size: Vec, axis: Solid["axis"] = "y"): Solid => ({ id, kind: look, at, size, quat, axis });
  return { solids: [one("case", "plate", [0, tall / 2, 0], [long, tall, wide]), one("horn", "wheel", [long / 4, tall + 2, 0], [wide * 0.8, 3, wide * 0.8])], behind: [], fill: close, big: close };
}

export function kindShot(kind: AddKind): Shot | null {
  const robot = emptyRobot();
  const root = robot.parts[0]?.id ?? "";
  const pad = padsOf(robot, root).find((one) => whyNot(robot, one, kind) === null);
  if (pad === undefined) return null;
  const made = add({ ...initial(robot), mirror: false }, pad, kind).robot;
  return partShot({ ...made, parts: made.parts.filter((one) => one.id !== root) }, made.parts[made.parts.length - 1]?.id ?? "");
}

export const readShot =
  (hub: Pick<Hub, "get">, own: () => Robot): ReadThumb<Shot> =>
  async (id) => {
    if (id === ownId) return shotOf(own());
    const [what, rest = ""] = id.split(/:(.*)/s);
    if (what === "part") return partShot(own(), rest);
    if (what === "motor") return motorShot(rest as MotorId);
    if (what === "kind") return kindShot((addChoices.find((one) => one.kind === rest) ?? addChoices[0])?.kind as AddKind);
    if (what === "starter") return shotOf(starters.find((one) => one.id === rest)?.robot ?? emptyRobot(), banner);
    const got = await hub.get(id);
    return got.ok ? shotOf(got.value.robot) : null;
  };

export const drawShot: DrawThumb<Shot> = (shot, { wide, tall, canvas }) => {
  const made = canvas();
  const pen = made.getContext("2d");
  if (pen === null) return null;
  const camera: Camera = framed({ ...startCamera, width: wide, height: tall }, shot.solids, wide > 500 ? shot.big : shot.fill, closest);
  paint(pen, camera, { solids: [...shot.behind, ...shot.solids], selected: null, pads: [], trail: [], target: null, grid: shot.behind.length === 0, dim: shot.behind.map((one) => one.id) }, colours);
  return made;
};
