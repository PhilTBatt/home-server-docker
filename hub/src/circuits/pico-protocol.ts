import type { DialMove, Gadget, Screen } from "./gadget-devices.js";
import type { KitReport, KitSetting } from "./kit-types.js";

export type PinMode = "out" | "in";
export type PinPull = "up" | "down" | "none";
export type PinUse = "gpio" | "pwm" | "i2c" | "pio" | "spi" | "uart" | "none";
export type PinReport = { gpio: number; mode: PinMode; pull: PinPull; level: 0 | 1; duty: number; edges: number; use: PinUse };
export type Motion = { ax: number; ay: number; az: number; gx: number; gy: number; gz: number };
export type ImuSetting = { id?: string; sda: number; scl: number; ad0?: boolean; drift?: boolean; seed?: number };
export type I2cSensor = { kind: "sht40" | "bh1750"; sda: number; scl: number; high?: boolean };
export type Air = { temp: number; humidity: number; lux: number };
export type StripFrame = { gpio: number; pixels: Uint8Array };
export type PicoError = { line: number | null; message: string; trace: string };
export type PicoState = "off" | "booting" | "ready" | "loading" | "running";
export type PicoFault = "second-core" | "stuck" | "restarted" | "crash" | "load";
export type PicoFrame = { type: "frame"; time: number; speed: number; pins: PinReport[]; text: string; dropped: number; strips: StripFrame[]; screens?: Screen[] };
export type PicoEvent =
  | { type: "state"; state: PicoState }
  | PicoFrame
  | { type: "kit"; kit: KitReport }
  | { type: "ended"; error: PicoError | null; stopped: boolean }
  | { type: "fault"; reason: PicoFault; message: string };
export type PicoCommand =
  | { type: "start"; bootrom: ArrayBuffer; firmware: ArrayBuffer; reportEvery?: number }
  | { type: "run"; code: string }
  | { type: "stop" }
  | { type: "softReset" }
  | { type: "restart" }
  | { type: "pause"; paused: boolean }
  | { type: "send"; text: string }
  | { type: "advance"; seconds: number }
  | { type: "input"; gpio: number; level: 0 | 1 | null }
  | { type: "adc"; channel: number; volts: number }
  | { type: "imu"; imu: ImuSetting | readonly ImuSetting[] | null }
  | { type: "motion"; motion: Motion; id?: string }
  | { type: "strips"; gpios: number[] }
  | { type: "kit"; kit: KitSetting }
  | { type: "sensors"; sensors: I2cSensor[] }
  | { type: "air"; air: Air }
  | { type: "gadgets"; gadgets: Gadget[] }
  | { type: "dial"; move: DialMove }
  | { type: "files"; files: Record<string, string> | null }
  | { type: "hub"; reply: number }
  | { type: "ask"; ask: number };
export const gpioCount = 30;
export const adcChannels = 3;
export const adcFullVolts = 3.3;
export const stillMotion: Motion = { ax: 0, ay: 0, az: 1, gx: 0, gy: 0, gz: 0 };
export const stillAir: Air = { temp: 21, humidity: 45, lux: 150 };
export const hubReplies = { fine: 0, unreachable: 1 } as const;
export const boardAsks = { doorway: 1, elsewhere: 2, post: 3, silent: 4, near: 5 } as const;
