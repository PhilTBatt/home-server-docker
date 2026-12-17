import type { Motion } from "./pico-protocol.js";

export const gravity = 9.80665;
export const tiltRules = { everyMs: 1000 / 60, mostG: 16, mostRate: 2000, padDegrees: 60, twistRate: 250 } as const;

export type PhoneMotion = {
  gravity: { x: number | null; y: number | null; z: number | null } | null;
  rate: { alpha: number | null; beta: number | null; gamma: number | null } | null;
};

function held(value: number | null | undefined, most: number): number {
  return typeof value !== "number" || !Number.isFinite(value) ? 0 : Math.min(most, Math.max(-most, value));
}

export function motionFromPhone(phone: PhoneMotion, flipped = false): Motion {
  const sign = flipped ? -1 : 1;
  const resting = phone.gravity === null || (phone.gravity.x === null && phone.gravity.y === null && phone.gravity.z === null);
  return {
    ax: resting ? 0 : held((sign * (phone.gravity?.x ?? 0)) / gravity, tiltRules.mostG),
    ay: resting ? 0 : held((sign * (phone.gravity?.y ?? 0)) / gravity, tiltRules.mostG),
    az: resting ? 1 : held((sign * (phone.gravity?.z ?? 0)) / gravity, tiltRules.mostG),
    gx: held(phone.rate?.beta, tiltRules.mostRate),
    gy: held(phone.rate?.gamma, tiltRules.mostRate),
    gz: held(phone.rate?.alpha, tiltRules.mostRate),
  };
}

export type Pad = { x: number; y: number; twist: number; palmUp?: boolean };

export function padAngles(pad: Pad): { roll: number; pitch: number } {
  return { roll: held(pad.x, 1) * tiltRules.padDegrees, pitch: held(pad.y, 1) * tiltRules.padDegrees };
}

export function motionFromPad(pad: Pad, before: Pad | null = null, seconds = 0): Motion {
  const { roll, pitch } = padAngles(pad);
  const r = (roll * Math.PI) / 180;
  const p = (pitch * Math.PI) / 180;
  const was = before === null ? null : padAngles(before);
  const rate = (now: number, then: number | undefined) => (then === undefined || seconds <= 0 ? 0 : held((now - then) / seconds, tiltRules.mostRate));
  return {
    ax: Math.sin(r) * Math.cos(p),
    ay: Math.sin(p),
    az: Math.cos(r) * Math.cos(p) * (pad.palmUp === true ? -1 : 1),
    gx: rate(pitch, was?.pitch),
    gy: 0 - rate(roll, was?.roll),
    gz: held(pad.twist, 1) * tiltRules.twistRate,
  };
}

export function motionWords(motion: Motion): string[] {
  const g = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}`;
  const d = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(0)}`;
  return [`accel x ${g(motion.ax)}  y ${g(motion.ay)}  z ${g(motion.az)} g`, `gyro  x ${d(motion.gx)}  y ${d(motion.gy)}  z ${d(motion.gz)} °/s`];
}

export function dueAt(last: number, now: number): boolean {
  return now - last >= tiltRules.everyMs - 0.5;
}
