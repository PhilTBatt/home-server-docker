import type { PicoClient } from "../circuits/pico-client.js";
import type { PinReport } from "../circuits/pico-protocol.js";
import { motorJoints, sensorParts, type Robot } from "./model.js";
import { distancePins, motorPins, pulse, tiltPins, touchFrom } from "./real.js";

export const periodUs = 1_000_000 / pulse.hz;

export function commandOf(robot: Robot, at: number, duty: number): number {
  const joint = motorJoints(robot)[at];
  if (joint === undefined || duty <= 0) return 0;
  const us = duty * periodUs;
  if (joint.kind === "spin") return Math.max(-1, Math.min(1, (us - pulse.mid) / (pulse.high - pulse.mid)));
  const angle = ((us - pulse.mid) / (pulse.high - pulse.mid)) * 90;
  const half = (joint.max - joint.min) / 2;
  return half <= 0 ? 0 : Math.max(-1, Math.min(1, (angle - (joint.min + joint.max) / 2) / half));
}

export function commandsFrom(robot: Robot, pins: readonly PinReport[], out: number[]): void {
  const count = motorJoints(robot).length;
  for (let at = 0; at < count; at += 1) {
    const pin = pins[motorPins + at];
    out[at] = pin === undefined || pin.use !== "pwm" ? 0 : commandOf(robot, at, pin.duty);
  }
}

export function sensesTo(robot: Robot, pico: Pick<PicoClient, "setMotion" | "setInput" | "setAdc">, senses: readonly number[]): void {
  let at = 0;
  let touch = touchFrom;
  for (const part of sensorParts(robot)) {
    if (part.kind === "tilt") {
      const pitch = ((senses[at] ?? 0) * Math.PI) / 2;
      const roll = ((senses[at + 1] ?? 0) * Math.PI) / 2;
      pico.setMotion({ ax: Math.sin(pitch), ay: Math.sin(roll), az: Math.cos(pitch) * Math.cos(roll), gx: 0, gy: 0, gz: 0 });
      at += 2;
    } else if (part.kind === "distance") {
      pico.setAdc(distancePins.simAdc, (senses[at] ?? 1) * 3.3);
      at += 1;
    } else {
      pico.setInput(touch, (senses[at] ?? 0) > 0.5 ? 0 : 1);
      touch += 1;
      at += 1;
    }
  }
}

export const imuAt = { sda: tiltPins.sda, scl: tiltPins.scl };

export const starterCode = ["from machine import Pin, PWM", "import math, time", "", "servos = [PWM(Pin(p)) for p in range(MOTORS)]", "for s in servos:", "    s.freq(50)", "", "def angle(i, degrees):", "    servos[i].duty_ns(int((1500 + degrees / 90 * 500) * 1000))", "", "t = 0", "while True:", "    for i in range(MOTORS):", "        angle(i, 30 * math.sin(t * 6 + i * math.pi / 2))", "    t += 0.02", "    time.sleep_ms(20)", ""].join("\n");

export function starterFor(robot: Robot): string {
  return starterCode.replace(/MOTORS/g, String(motorJoints(robot).length));
}
