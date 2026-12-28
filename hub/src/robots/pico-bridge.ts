import { kitMost } from "../circuits/kit-types.js";
import type { PicoClient } from "../circuits/pico-client.js";
import type { PinReport } from "../circuits/pico-protocol.js";
import { motorJoints, type Robot } from "./model.js";
import { sensorReach } from "./parts.js";
import { listed, pinsOf } from "./pins.js";
import { driverHz, pulse } from "./real.js";

export const periodUs = 1_000_000 / pulse.hz;
export const microsPerCm = 58.3;

export function commandOf(robot: Robot, at: number, duty: number): number {
  const joint = motorJoints(robot)[at];
  if (joint === undefined || duty <= 0) return 0;
  const us = duty * periodUs;
  if (joint.kind === "spin") return Math.max(-1, Math.min(1, (us - pulse.mid) / pulse.spin));
  const angle = ((us - pulse.mid) / (pulse.high - pulse.mid)) * 90;
  const half = (joint.max - joint.min) / 2;
  return half <= 0 ? 0 : Math.max(-1, Math.min(1, (angle - (joint.min + joint.max) / 2) / half));
}

export function commandsFrom(robot: Robot, pins: readonly PinReport[], out: number[]): void {
  const share = (gp: number | undefined): number => {
    const pin = gp === undefined ? undefined : pins[gp];
    return pin === undefined ? 0 : pin.use === "pwm" ? pin.duty : pin.mode === "out" ? pin.level : 0;
  };
  pinsOf(robot).motors.forEach((motor, at) => {
    const facing = (command: number): number => (motor.flip ? 0 - command : command);
    if (motor.way === "driver") out[at] = facing(share(motor.pins[0]) - share(motor.pins[1]));
    else {
      const pin = motor.pins[0] === undefined ? undefined : pins[motor.pins[0]];
      out[at] = pin === undefined || pin.use !== "pwm" ? 0 : facing(commandOf(robot, at, pin.duty));
    }
  });
}

export type SenseFeed = { robot: Robot; pico: SensePico; feed: (senses: readonly number[]) => void };
export type SensePico = Pick<PicoClient, "setMotion" | "setInput" | "setKit">;

export function createSenseFeed(robot: Robot, pico: SensePico): SenseFeed {
  const sensors = pinsOf(robot).sensors;
  const firstTilt = sensors.find((one) => one.kind === "tilt");
  const levels = new Map<number, 0 | 1>();
  let far = "";
  return {
    robot,
    pico,
    feed(senses) {
      let at = 0;
      const sonars: { id: string; trig: number; echo: number; micros: number | null }[] = [];
      for (const sensor of sensors) {
        if (sensor.kind === "tilt") {
          if (sensor === firstTilt) {
            const pitch = ((senses[at] ?? 0) * Math.PI) / 2;
            const roll = ((senses[at + 1] ?? 0) * Math.PI) / 2;
            pico.setMotion({ ax: Math.sin(pitch), ay: Math.sin(roll), az: Math.cos(pitch) * Math.cos(roll), gx: 0, gy: 0, gz: 0 });
          }
          at += 2;
          continue;
        }
        const seen = senses[at];
        at += 1;
        if (sensor.pins === null) continue;
        if (sensor.kind === "distance") {
          const share = seen ?? 1;
          sonars.push({ id: sensor.part.id, ...sensor.pins, micros: share >= 1 ? null : Math.max(1, Math.round((share * sensorReach) / 10)) * microsPerCm });
        } else {
          const level = (seen ?? 0) > 0.5 ? 0 : 1;
          if (levels.get(sensor.pins.pin) !== level) pico.setInput(sensor.pins.pin, level);
          levels.set(sensor.pins.pin, level);
        }
      }
      const now = JSON.stringify(sonars);
      if (now === far || sonars.length === 0) return;
      far = now;
      pico.setKit({ keypads: [], lcds: [], sonars, servos: [] });
    },
  };
}

export function imuOf(robot: Robot): { sda: number; scl: number } | null {
  const tilt = pinsOf(robot).sensors.find((one) => one.kind === "tilt");
  return tilt === undefined || tilt.kind !== "tilt" || tilt.pins === null ? null : { sda: tilt.pins.sda, scl: tilt.pins.scl };
}

export function cantSense(robot: Robot): string[] {
  const wired = pinsOf(robot).sensors.filter((one) => one.pins !== null);
  const level = wired.filter((one) => one.kind === "tilt").slice(1).map((one) => one.part.id);
  const blind = wired.filter((one) => one.kind === "distance").slice(kitMost.sonars).map((one) => one.part.id);
  const lines: string[] = [];
  if (level.length > 0) lines.push(`The simulated Pico has one tilt sensor, so nothing answers for ${listed(level)} here. On a real Pico ${level.length === 1 ? "it works" : "they work"}.`);
  if (blind.length > 0) lines.push(`The simulated Pico works ${kitMost.sonars} distance sensors, so here ${listed(blind)} ${blind.length === 1 ? "sees" : "see"} nothing. On a real Pico ${blind.length === 1 ? "it works" : "they work"}.`);
  return lines;
}

export function pinWords(robot: Robot): string[] {
  const plan = pinsOf(robot);
  const gp = (pins: readonly number[]): string => pins.map((pin) => `GP${pin}`).join(" and ");
  const lines: string[] = [];
  for (const motor of plan.motors) if (motor.pins.length > 0) lines.push(`${gp(motor.pins)}: ${motor.joint.id}${motor.way === "driver" ? (motor.flip ? ", backwards and forwards" : ", forwards and backwards") : motor.flip ? `, facing the other way, so under ${pulse.mid} µs is forwards` : ""}`);
  let tilts = 0;
  let eyes = 0;
  for (const sensor of plan.sensors) {
    if (sensor.pins === null) continue;
    if (sensor.kind === "tilt") {
      tilts += 1;
      lines.push(`${gp([sensor.pins.sda, sensor.pins.scl])}: ${sensor.part.id}, an MPU-6050 at 0x${sensor.pins.address.toString(16)}${tilts > 1 ? ", which the simulated Pico hasn't got" : ""}`);
    } else if (sensor.kind === "distance") {
      eyes += 1;
      lines.push(`${gp([sensor.pins.trig, sensor.pins.echo])}: ${sensor.part.id}, Trig and Echo${eyes > kitMost.sonars ? ", which the simulated Pico hasn't got" : ""}`);
    } else lines.push(`${gp([sensor.pins.pin])}: ${sensor.part.id}, low while it touches`);
  }
  return [...lines, ...plan.short];
}

const oldEnds: readonly { looks: RegExp; change: string }[] = [
  { looks: /\/\s*90\s*\*\s*500\b/, change: `Change 90 * 500 to 90 * ${pulse.high - pulse.mid}` },
  { looks: /\bHIGH_US\s*=\s*1000\s*,\s*1500\s*,\s*2000\b/, change: `Change 1000, 1500, 2000 to ${pulse.low}, ${pulse.mid}, ${pulse.high}` },
];

export function outOfDate(robot: Robot): string[] {
  if (robot.brain.kind !== "code") return [];
  const { source } = robot.brain;
  const plan = pinsOf(robot);
  const old = oldEnds.find((one) => one.looks.test(source));
  const driven = plan.motors.filter((one) => one.way === "driver" && one.pins.length > 0).map((one) => one.joint.id);
  const lines: string[] = [];
  if (old !== undefined && plan.motors.some((one) => one.way === "servo")) {
    const turning = plan.motors.some((one) => one.way === "turning") ? ` A turning servo hasn't changed: ${pulse.spin} µs from the middle is still flat out.` : "";
    lines.push(`On screen each servo goes half as far as this program asks: it takes 1000 and 2000 µs as a servo's two ends, and they're ${pulse.low} and ${pulse.high} here now. ${old.change}, unless your real servos need it as it is.${turning}`);
  }
  if (old !== undefined && driven.length > 0) lines.push(`${listed(driven)}: a TT motor has two pins now, one for each way it turns, and a servo's pulse barely moves it. Its pins are in the list below.`);
  if (/\bADC\s*\(/.test(source) && plan.sensors.some((one) => one.kind === "distance")) lines.push("A distance sensor isn't a voltage any more, so ADC reads 0 here, as if something were touching it. It answers the way a real one does: hold Trig high for 10 µs, then time_pulse_us(echo, 1, 25000) gives 58 for each centimetre, or less than 0 for nothing there. Its pins are in the list below.");
  return lines;
}

export function starterFor(robot: Robot): string {
  const plan = pinsOf(robot);
  const plain = plan.motors.filter((one) => one.way !== "driver" && one.pins.length > 0).map((one) => one.pins[0] as number);
  const pairs = plan.motors.filter((one) => one.way === "driver" && one.pins.length > 0).map((one) => one.pins);
  const lines = ["from machine import Pin, PWM", "import math, time", ""];
  if (plain.length > 0) {
    lines.push(`servos = [PWM(Pin(p)) for p in (${plain.map((pin) => `${pin},`).join(" ")})]`, "for s in servos:", `    s.freq(${pulse.hz})`, "", "def angle(i, degrees):", `    servos[i].duty_ns(int((${pulse.mid} + degrees / 90 * ${pulse.high - pulse.mid}) * 1000))`, "");
  }
  if (pairs.length > 0) {
    lines.push(`wheels = [[PWM(Pin(p), freq=${driverHz}, duty_u16=0) for p in pair] for pair in (${pairs.map((pair) => `(${pair.join(", ")}),`).join(" ")})]`, "", "def turn(i, speed):", "    wheels[i][0].duty_u16(int(65535 * max(0, speed)))", "    wheels[i][1].duty_u16(int(65535 * max(0, -speed)))", "");
  }
  lines.push("t = 0", "while True:");
  if (plain.length > 0) lines.push(`    for i in range(${plain.length}):`, "        angle(i, 30 * math.sin(t * 6 + i * math.pi / 2))");
  if (pairs.length > 0) lines.push(`    for i in range(${pairs.length}):`, "        turn(i, math.sin(t))");
  lines.push("    t += 0.02", "    time.sleep_ms(20)", "");
  return lines.join("\n");
}
