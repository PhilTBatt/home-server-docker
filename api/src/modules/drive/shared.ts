export const wheelKinds = ["two", "three"] as const;
export type Wheels = (typeof wheelKinds)[number];
export const sticksKinds = ["nunchuk", "pad", "touch", "keys", "tilt", "controller", "handheld"] as const;
export type SticksKind = (typeof sticksKinds)[number];
export const robotStops = ["quiet", "near", "tipped", "low"] as const;
export type RobotStop = (typeof robotStops)[number];
export type Stopped = "off" | "no-robot" | RobotStop | "menu" | "let-go";
export const eyeKinds = ["phone", "board", "pretend"] as const;
export type EyeKind = (typeof eyeKinds)[number];
export type Wanted = "real" | "pretend";
export type Place = { x: number; y: number; turn: number };
export type Echo = { a: number; mm: number | null };
export type Sticks = { v: 1; boot: string; n: number; kind: SticksKind; go: boolean; drive: number; slide: number; spin: number; buttons: number };
export type SticksReply = { v: 1; on: boolean; yours: boolean; top: number; wheels: Wheels; menu: boolean; view: string | null; stopped: Stopped | null; near: number | null };
export type Live = { told: number[]; felt: (boolean | null)[] };
export type Report = { v: 1; boot: string; n: number; got: number; pretend: boolean; wheels: number[]; stopped: RobotStop | null; sweep: Echo[]; at: Place | null; battery: number | null; live?: Live | null };
export type Order = { v: 1; n: number; on: boolean; go: boolean; drive: number; slide: number; spin: number; top: number; wheels: Wheels; trim: number[]; flip: boolean[] };
export type Setup = { wheels: Wheels; top: number; trim: number[]; flip: boolean[] };
export type Ready = { v: 1; boot: string; name: string; kind: EyeKind; after: number };
export type CameraTold = { v: 1; n: number; want: boolean; wide: number; quality: number; everyMs: number };
export type EyeSeen = { id: string; name: string; kind: EyeKind; live: boolean; ageMs: number | null };
export type Heard = { i: number; a: number; mm: number | null; at: Place | null; ageMs: number };
export type RobotSeen = { id: string; name: string; pretend: boolean; there: boolean; ageMs: number; backMs: number | null };
export type Driver = { id: string; name: string; kind: SticksKind; go: boolean; drive: number; slide: number; spin: number };
export type Look = { v: 1; n: number; on: boolean; want: Wanted; robot: RobotSeen | null; driver: Driver | null; stopped: Stopped | null; setup: Setup; menu: boolean; view: string | null; cameras: EyeSeen[]; wheels: number[]; at: Place | null; battery: number | null; echoes: Heard[]; live: Live | null; wiring: boolean };

export const times = {
  sticksEveryMs: 50,
  sticksOldMs: 300,
  handOverMs: 500,
  robotWaitMs: 100,
  robotRestMs: 1000,
  robotStopMs: 400,
  robotGoneMs: 2500,
  rampUpMs: 250,
  rampDownMs: 100,
  lookEveryMs: 100,
  lookWaitMs: 10000,
  readyWaitMs: 20000,
  eyeGoneMs: 25000,
  watchedMs: 3000,
  pictureWaitMs: 2000,
  pictureOldMs: 1500,
  pictureForgetMs: 5000,
  echoKeptMs: 3000,
  idleOffMs: 600000,
} as const;

export const limits = {
  sticksASecond: 40,
  pictureBytes: 200 * 1024,
  pictureWide: 640,
  pictureQuality: 0.55,
  pictureEveryMs: 80,
  sweepMost: 9,
  echoesMost: 60,
  topLeast: 20,
  topMost: 100,
  topStep: 20,
  topUsual: 60,
  trimMost: 100,
  pulseMostUs: 3000,
} as const;

export const buttons = { swap: 1, menu: 2, slower: 4, faster: 8, leave: 16 } as const;
export const buttonsMost = 2 ** 31 - 1;
export const usualSetup: Setup = { wheels: "two", top: limits.topUsual, trim: [0, 0, 0], flip: [false, false, false] };

export const steady = (): number => Math.floor(performance.now());

export function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function tidy(value: number): number {
  const near = Math.round(clamp(Number.isFinite(value) ? value : 0, -1, 1) * 1000) / 1000;
  return near === 0 ? 0 : near;
}

export function bend(value: number, dead: number, full: number, curve = 0.5): number {
  const size = Math.abs(value);
  if (size <= dead) return 0;
  const x = clamp((size - dead) / (full - dead), 0, 1);
  return tidy(Math.sign(value) * ((1 - curve) * x + curve * x ** 3));
}
