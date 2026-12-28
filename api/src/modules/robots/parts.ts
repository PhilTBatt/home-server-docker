export type MotorId = "sg90" | "mg90s" | "fs90r" | "tt";
export type MotorWay = "servo" | "spin";
export type Motor = { id: MotorId; name: string; way: MotorWay; grams: number; size: readonly [number, number, number]; volts: number; torque: number; speed: number; stallAmps: number | null; says: string };

export const kgfCm = 0.0980665;
const perSixty = (seconds: number): number => Math.PI / 3 / seconds;
const rpm = (turns: number): number => (turns * 2 * Math.PI) / 60;

export const motors: Readonly<Record<MotorId, Motor>> = {
  sg90: { id: "sg90", name: "SG90 micro servo", way: "servo", grams: 9, size: [22.2, 11.8, 31], volts: 4.8, torque: 1.8 * kgfCm, speed: perSixty(0.1), stallAmps: null, says: "9 g, 22.2 x 11.8 x 31 mm, stall torque 1.8 kgf·cm, 0.1 s per 60 degrees, at 4.8 V. The sheet gives no stall current" },
  mg90s: { id: "mg90s", name: "MG90S metal-gear servo", way: "servo", grams: 13.4, size: [22, 12, 28], volts: 4.8, torque: 1.8 * kgfCm, speed: perSixty(0.1), stallAmps: 0.7, says: "13.4 g, 22 x 12 x 28 mm, stall torque 1.8 kgf·cm and 0.1 s per 60 degrees at 4.8 V, 700 mA stalled" },
  fs90r: { id: "fs90r", name: "FS90R turning servo", way: "spin", grams: 9, size: [22.5, 12.1, 23.4], volts: 4.8, torque: 1.3 * kgfCm, speed: rpm(110), stallAmps: 0.55, says: "110 turns a minute with no load, peak stall torque 1.3 kg·cm and 550 mA stalled, at 4.8 V; 9 g and 22.5 x 12.1 x 23.4 mm from Pololu's page for it, which measured 80 turns a minute at 4.8 V" },
  tt: { id: "tt", name: "TT gearbox motor", way: "spin", grams: 30.6, size: [70, 22, 18], volts: 6, torque: 0.8 * kgfCm, speed: rpm(200), stallAmps: 1.5, says: "30.6 g, 70 x 22 x 18 mm, 200 turns a minute (give or take 10%) and stall torque 0.8 kg·cm at 6 V, 1:48 gears, 1.5 A measured stalled at 6 V. It needs a motor driver board" },
};

export const motorIds = Object.keys(motors) as MotorId[];

export type Plastic = { name: string; density: number; along: number; across: number; floor: number; fill: number; says: string };

export const pla: Plastic = {
  name: "PLA",
  density: 1.24,
  along: 76,
  across: 35,
  floor: 17,
  fill: 0.45,
  says: "Bambu's PLA Basic sheet: density 1.24 g/cm³, bending strength 76 MPa along the layers, tensile strength 35 MPa across them. Prusament's PLA sheet puts the bond between layers at 17 MPa. A printed part isn't solid: 0.45 of solid is this studio's guess for walls plus sparse infill, so weigh a part and type its grams in",
};

export type FixedKind = "pico" | "battery" | "tilt" | "distance" | "touch" | "omni";
export type Fixed = { name: string; grams: number; size: readonly [number, number, number]; says: string };

export const fixed: Readonly<Record<FixedKind, Fixed>> = {
  pico: { name: "Raspberry Pi Pico", grams: 3, size: [51, 4, 21], says: "51 x 21 mm from the product brief. 3 g is a guess: no sheet opened gives its weight" },
  battery: { name: "4 AA cells in a holder", grams: 105, size: [62, 16, 58] , says: "A guess: four cells at about 23 g and a holder. Weigh yours" },
  tilt: { name: "Tilt sensor (MPU-6050 board)", grams: 2, size: [21, 3, 16] , says: "A guess. Weigh yours" },
  distance: { name: "Distance sensor (HC-SR04)", grams: 9, size: [20, 15, 45] , says: "A guess. Weigh yours" },
  omni: { name: "Omni wheel (58 mm)", grams: 60, size: [25, 58, 58], says: "58 mm across and 60 g from a shop's page for one that fits a servo. 25 mm wide is a guess: that page gives no width" },
  touch: { name: "Touch switch", grams: 2, size: [13, 6, 6] , says: "A guess. Weigh yours" },
};

export const grip = { foot: 0.8, wheel: 0.8, omni: 0.5, plastic: 0.35, says: "Guesses: about 0.8 for a rubber foot or tyre on a hard floor, 0.5 for an omni wheel's plastic rollers, 0.35 for bare printed plastic. Real floors differ" };
export const gravity = 9.81;
export const sensorReach = 4000;
