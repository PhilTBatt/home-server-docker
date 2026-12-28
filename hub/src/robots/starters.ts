import { fixed, type MotorId } from "./parts.js";
import { axleOf, emptyNet, stillBrain, type Axis, type Joint, type JointKind, type Part, type PartKind, type Robot, type Vec } from "./model.js";

export type Starter = { id: string; name: string; say: string; robot: Robot };

export const omniMiddle = 80;

type Made = { parts: Part[]; joints: Joint[] };

function part(made: Made, id: string, kind: PartKind, at: Vec, size: Vec, axis: Axis = "y", grams: number | null = null): void {
  made.parts.push({ id, kind, at, size, axis, grams, ref: null });
}

function join(made: Made, id: string, a: string, b: string, at: Vec, kind: JointKind = "fixed", axis: Axis = "z", motor: MotorId | null = null, min = 0, max = 0): void {
  made.joints.push({ id, a, b, at, axis, kind, motor, min, max });
}

function finish(made: Made): Robot {
  return { v: 1, parts: made.parts, joints: made.joints, brain: stillBrain(made) };
}

function power(made: Made, top: number): void {
  const battery = fixed.battery.size;
  const pico = fixed.pico.size;
  part(made, "battery", "battery", [0, top + battery[1] / 2, 0], [battery[0], battery[1], battery[2]]);
  join(made, "jbattery", "body", "battery", [0, top, 0]);
  part(made, "pico", "pico", [0, top + battery[1] + pico[1] / 2, 0], [pico[0], pico[1], pico[2]]);
  join(made, "jpico", "battery", "pico", [0, top + battery[1], 0]);
}

export function fourLegger(): Robot {
  const made: Made = { parts: [], joints: [] };
  part(made, "body", "plate", [0, 0, 0], [100, 6, 60]);
  power(made, 3);
  const corners: [string, number, number][] = [["fl", 44, -37], ["fr", 44, 37], ["bl", -44, -37], ["br", -44, 37]];
  for (const [name, x, z] of corners) {
    part(made, `${name}up`, "beam", [x, -17.5, z], [12, 35, 12]);
    join(made, `${name}hip`, "body", `${name}up`, [x, 0, z], "servo", "z", "sg90", -60, 60);
    part(made, `${name}low`, "beam", [x, -55, z], [10, 40, 10]);
    join(made, `${name}knee`, `${name}up`, `${name}low`, [x, -35, z], "servo", "z", "sg90", -70, 70);
    part(made, `${name}foot`, "foot", [x, -77, z], [16, 4, 16]);
    join(made, `${name}sole`, `${name}low`, `${name}foot`, [x, -75, z]);
  }
  return finish(made);
}

export function twoWheeler(): Robot {
  const made: Made = { parts: [], joints: [] };
  part(made, "body", "plate", [0, 0, 0], [90, 6, 60]);
  power(made, 3);
  part(made, "wheell", "wheel", [20, -5, -38], [60, 60, 10], "z");
  join(made, "axlel", "body", "wheell", [20, -5, -33], "spin", "z", "fs90r");
  part(made, "wheelr", "wheel", [20, -5, 38], [60, 60, 10], "z");
  join(made, "axler", "body", "wheelr", [20, -5, 33], "spin", "z", "fs90r");
  part(made, "skid", "beam", [-36, -19, 0], [10, 32, 10]);
  join(made, "jskid", "body", "skid", [-36, -3, 0]);
  return finish(made);
}

export function omniRover(): Robot {
  const made: Made = { parts: [], joints: [] };
  const battery = fixed.battery.size;
  const pico = fixed.pico.size;
  const eye = fixed.distance.size;
  const wheel = fixed.omni.size;
  part(made, "body", "plate", [0, 0, 0], [150, 5, 150]);
  part(made, "battery", "battery", [0, -2.5 - battery[1] / 2, 0], [battery[0], battery[1], battery[2]]);
  join(made, "jbattery", "body", "battery", [0, -2.5, 0]);
  part(made, "pico", "pico", [0, -2.5 - battery[1] - pico[1] / 2, 0], [pico[0], pico[1], pico[2]]);
  join(made, "jpico", "battery", "pico", [0, -2.5 - battery[1], 0]);
  part(made, "eye", "distance", [65, 2.5 + eye[1] / 2, 0], [eye[0], eye[1], eye[2]]);
  join(made, "jeye", "body", "eye", [65, 2.5, 0]);
  const wheels: [string, Axis, 1 | -1][] = [["left", "l", 1], ["right", "r", 1], ["back", "x", -1]];
  for (const [name, axis, way] of wheels) {
    const axle = axleOf(axis);
    const out = (far: number): Vec => [Math.round(axle[0] * way * far * 10) / 10, -34, Math.round(axle[2] * way * far * 10) / 10 + 0];
    part(made, `omni${name}`, "omni", out(omniMiddle), [wheel[0], wheel[1], wheel[2]], axis);
    join(made, `motor${name}`, "body", `omni${name}`, out(omniMiddle - wheel[0] / 2), "spin", axis, "fs90r");
  }
  const robot = finish(made);
  return { ...robot, brain: emptyNet(robot) };
}

export function printedRover(): Robot {
  const made: Made = { parts: [], joints: [] };
  const battery = fixed.battery.size;
  const pico = fixed.pico.size;
  const eye = fixed.distance.size;
  const held = (id: string, kind: PartKind, at: Vec, size: Vec, grams: number | null): void => {
    part(made, id, kind, at, size, "y", grams);
    join(made, `j${id}`, "body", id, at);
  };
  part(made, "body", "plate", [-4, 0, 0], [112, 32, 68], "y", 125);
  held("nose", "plate", [74, -7, 0], [44, 18, 52], 26);
  held("sideleft", "plate", [-40, 0, -56], [44, 32, 44], 16);
  held("sideright", "plate", [-40, 0, 56], [44, 32, 44], 16);
  held("battery", "battery", [-2, -8.4, 0], [battery[0], battery[1], battery[2]], null);
  held("usbcells", "weight", [20, 27.7, 0], [47, 17, 68], 89);
  held("board", "weight", [-31, 23.8, 0], [55, 9, 83], 47);
  held("pico", "pico", [-31, 32, 0], [pico[0], pico[1], pico[2]], null);
  held("top", "plate", [-8, 37.5, 0], [98, 43, 96], 104);
  held("roof", "plate", [-7, 60.5, 0], [84, 3, 88], 35);
  held("hood", "plate", [70, 40.2, 0], [48, 3, 150], 15);
  held("holder", "plate", [39, 58, 0], [5, 38, 159], 26);
  held("phone", "weight", [47, 79, 0], [9, 72, 150], 170);
  held("eye", "distance", [80, 22, 0], [eye[0], eye[1], eye[2]], null);
  const wheels: [string, Axis, 1 | -1][] = [["left", "l", 1], ["right", "r", 1], ["back", "x", -1]];
  for (const [name, axis, way] of wheels) {
    const axle = axleOf(axis);
    const out = (far: number): Vec => [Math.round(axle[0] * way * far * 10) / 10, 1, Math.round(axle[2] * way * far * 10) / 10 + 0];
    part(made, `omni${name}`, "omni", out(omniMiddle), [25, 60, 60], axis, 41);
    join(made, `motor${name}`, "body", `omni${name}`, out(omniMiddle - 12.5), "spin", axis, "fs90r");
  }
  const robot = finish(made);
  return { ...robot, brain: emptyNet(robot) };
}

export function crawler(): Robot {
  const made: Made = { parts: [], joints: [] };
  part(made, "body", "plate", [0, 0, 0], [90, 6, 50]);
  power(made, 3);
  for (const [name, z] of [["l", -32], ["r", 32]] as [string, number][]) {
    part(made, `arm${name}`, "beam", [30, -22.5, z], [10, 45, 10]);
    join(made, `shoulder${name}`, "body", `arm${name}`, [30, 0, z], "servo", "z", "sg90", -80, 80);
    part(made, `pad${name}`, "foot", [30, -47, z], [16, 4, 16]);
    join(made, `jpad${name}`, `arm${name}`, `pad${name}`, [30, -45, z]);
  }
  part(made, "skid", "beam", [-36, -14, 0], [10, 22, 36]);
  join(made, "jskid", "body", "skid", [-36, -3, 0]);
  return finish(made);
}

export function arm(): Robot {
  const made: Made = { parts: [], joints: [] };
  part(made, "body", "plate", [0, 0, 0], [140, 8, 140]);
  part(made, "battery", "battery", [-35, 12, 0], [62, 16, 58]);
  join(made, "jbattery", "body", "battery", [-35, 4, 0]);
  part(made, "pico", "pico", [-35, 22, 0], [51, 4, 21]);
  join(made, "jpico", "battery", "pico", [-35, 20, 0]);
  part(made, "turret", "plate", [30, 9, 0], [30, 10, 30]);
  join(made, "turn", "body", "turret", [30, 4, 0], "servo", "y", "sg90", -90, 90);
  part(made, "upper", "beam", [30, 54, 0], [12, 80, 12]);
  join(made, "shoulder", "turret", "upper", [30, 14, 0], "servo", "z", "sg90", -80, 80);
  part(made, "fore", "beam", [30, 134, 0], [10, 80, 10]);
  join(made, "elbow", "upper", "fore", [30, 94, 0], "servo", "z", "sg90", -90, 90);
  part(made, "tray", "plate", [30, 175.5, 0], [44, 3, 44]);
  join(made, "jtray", "fore", "tray", [30, 174, 0]);
  const walls: [string, Vec, Vec][] = [["wallf", [51, 183, 0], [2, 12, 44]], ["wallb", [9, 183, 0], [2, 12, 44]], ["walll", [30, 183, -21], [40, 12, 2]], ["wallr", [30, 183, 21], [40, 12, 2]]];
  for (const [name, at, size] of walls) {
    part(made, name, "plate", at, size);
    join(made, `j${name}`, "tray", name, [at[0], 177, at[2]]);
  }
  part(made, "ball", "ball", [30, 197.5, 0], [40, 40, 40], "y", 2.7);
  join(made, "jball", "tray", "ball", [30, 177, 0], "rest");
  return finish(made);
}

export const starters: readonly Starter[] = [
  { id: "four-legger", name: "Four-legger", say: "Four legs, two servos a leg: the one evolution learnt to walk first.", robot: fourLegger() },
  { id: "two-wheeler", name: "Two-wheeler", say: "Two turning servos with wheels and a skid at the back. The easy one to build for real.", robot: twoWheeler() },
  { id: "crawler", name: "Crawler", say: "Two arms that drag a body along on its skid: two servos and nothing else.", robot: crawler() },
  { id: "arm", name: "Arm", say: "A turning base, a shoulder and an elbow, with a ball in a tray to throw.", robot: arm() },
  { id: "omni-rover", name: "Three-wheeled rover", say: "Three omni wheels, so it slides any way without turning, and a distance sensor. The one to teach to explore rooms.", robot: omniRover() },
  { id: "printed-rover", name: "Printed rover", say: "The rover you can print, from the Design studio, with its real weight and your phone on it. It explores rooms too.", robot: printedRover() },
];

export function emptyRobot(): Robot {
  const made: Made = { parts: [], joints: [] };
  part(made, "body", "plate", [0, 0, 0], [90, 6, 60]);
  return finish(made);
}
