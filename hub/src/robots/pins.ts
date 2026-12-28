import { index, motorJoints, omniJoints, sensorParts, type Joint, type Part, type Robot } from "./model.js";
import { motors, type MotorId } from "./parts.js";

export type MotorPin = { joint: Joint; way: "servo" | "turning" | "driver"; pins: number[]; flip: boolean };
export type TiltPins = { bus: 0 | 1; sda: number; scl: number; address: number };
export type SensorPin =
  | { part: Part; kind: "tilt"; pins: TiltPins | null }
  | { part: Part; kind: "distance"; pins: { trig: number; echo: number } | null }
  | { part: Part; kind: "touch"; pins: { pin: number } | null };
export type PinPlan = { motors: MotorPin[]; sensors: SensorPin[]; short: string[] };

export const headerPins: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 26, 27, 28];
export const signalPins = 16;
export const tiltAddresses: readonly number[] = [0x68, 0x69];
const buses: readonly { bus: 0 | 1; pairs: readonly (readonly [number, number])[] }[] = [
  { bus: 0, pairs: [[16, 17]] },
  { bus: 1, pairs: [[26, 27], [14, 15], [10, 11], [6, 7], [2, 3]] },
];
const distanceFirst: readonly [number, number] = [18, 19];
const spare: readonly number[] = [20, 21, 22, 28, 27, 26, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];

export function wayOf(motor: MotorId): MotorPin["way"] {
  return motor === "tt" ? "driver" : motors[motor].way === "spin" ? "turning" : "servo";
}

export function facesOut(robot: Robot, joint: Joint): number {
  const k = index(joint.axis);
  const at = (id: string): number => robot.parts.find((part) => part.id === id)?.at[k] ?? joint.at[k];
  return Math.sign(at(joint.b) - joint.at[k]) || Math.sign(joint.at[k] - at(joint.a));
}

function flipped(robot: Robot, joint: Joint): boolean {
  return joint.kind === "spin" && !omniJoints(robot).includes(joint) && facesOut(robot, joint) === (joint.axis === "z" ? 1 : -1);
}

export function pinsOf(robot: Robot): PinPlan {
  const used = new Set<number>();
  const free = (pin: number): boolean => !used.has(pin);
  const take = (...pins: number[]): number[] => {
    for (const pin of pins) used.add(pin);
    return pins;
  };
  const next = (count: number): number[] | null => {
    const found = spare.filter(free).slice(0, count);
    return found.length < count ? null : take(...found);
  };
  const joints = motorJoints(robot);
  const given = new Map<string, number[]>();
  let at = 0;
  for (const joint of joints) {
    if (wayOf(joint.motor as MotorId) === "driver") continue;
    given.set(joint.id, take(at));
    at += 1;
  }
  at += at % 2;
  for (const joint of joints) {
    if (wayOf(joint.motor as MotorId) !== "driver") continue;
    given.set(joint.id, at + 1 < signalPins ? take(at, at + 1) : []);
    at += 2;
  }
  const plan: PinPlan = { motors: joints.map((joint) => ({ joint, way: wayOf(joint.motor as MotorId), pins: given.get(joint.id) as number[], flip: flipped(robot, joint) })), sensors: [], short: [] };
  const parts = sensorParts(robot);
  const sensors = new Map<string, SensorPin>();
  const wired: { bus: 0 | 1; sda: number; scl: number; count: number }[] = [];
  for (const part of parts.filter((one) => one.kind === "tilt")) {
    let on = wired.find((one) => one.count < tiltAddresses.length);
    if (on === undefined && wired.length < buses.length) {
      const bus = buses[wired.length] as (typeof buses)[number];
      const pair = bus.pairs.find(([sda, scl]) => free(sda) && free(scl));
      if (pair !== undefined) {
        take(pair[0], pair[1]);
        on = { bus: bus.bus, sda: pair[0], scl: pair[1], count: 0 };
        wired.push(on);
      }
    }
    if (on === undefined) sensors.set(part.id, { part, kind: "tilt", pins: null });
    else {
      sensors.set(part.id, { part, kind: "tilt", pins: { bus: on.bus, sda: on.sda, scl: on.scl, address: tiltAddresses[on.count] as number } });
      on.count += 1;
    }
  }
  for (const part of parts.filter((one) => one.kind === "distance")) {
    const pins = distanceFirst.every(free) ? take(...distanceFirst) : next(2);
    sensors.set(part.id, { part, kind: "distance", pins: pins === null ? null : { trig: pins[0] as number, echo: pins[1] as number } });
  }
  for (const part of parts.filter((one) => one.kind === "touch")) {
    const pins = next(1);
    sensors.set(part.id, { part, kind: "touch", pins: pins === null ? null : { pin: pins[0] as number } });
  }
  plan.sensors = parts.map((part) => sensors.get(part.id) as SensorPin);
  const motorless = plan.motors.filter((one) => one.pins.length === 0).map((one) => one.joint.id);
  const tiltless = plan.sensors.filter((one) => one.kind === "tilt" && one.pins === null).map((one) => one.part.id);
  const pinless = plan.sensors.filter((one) => one.kind !== "tilt" && one.pins === null).map((one) => one.part.id);
  if (motorless.length > 0) plan.short.push(`${listed(motorless)} can't be wired: a Pico sends ${signalPins} motor signals at once, and a TT motor takes two of them.`);
  if (tiltless.length > 0) plan.short.push(`${listed(tiltless)} can't be wired: a tilt sensor has two addresses to choose from and a Pico has two buses, so four is the most.`);
  if (pinless.length > 0) plan.short.push(`${listed(pinless)} can't be wired: every one of the Pico's ${headerPins.length} pins is taken.`);
  return plan;
}

export function listed(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
