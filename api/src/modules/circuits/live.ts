export type PartState = "ok" | "off" | "lit" | "burnt" | "smoking" | "pressed" | "spinning" | "sounding";
export type FaultKind = "led-burnt" | "resistor-hot" | "short" | "pin-over" | "supply-limited" | "reversed-cap" | "transistor-over" | "wired-wrong";
export type FramePart = { id: string; volts: number; amps: number; watts: number; state: PartState; light?: number; rgb?: number[] };
export type FrameWire = { id: string; amps: number };
export type FrameFault = { part: string; kind: FaultKind };
export type FramePin = { gpio: number; mode: "in" | "out"; level: number };
export type Frame = { id: string; rev: number; running: boolean; speed: number | null; parts: FramePart[]; wires: FrameWire[]; faults: FrameFault[]; pins: FramePin[] };

export const liveFreshMs = 10_000;
export const frameMostBytes = 24 * 1024;
export const frameMost = { parts: 60, wires: 160, faults: 20, pins: 30, rgb: 180 } as const;
export const partStates: readonly PartState[] = ["ok", "off", "lit", "burnt", "smoking", "pressed", "spinning", "sounding"];
export const faultKinds: readonly FaultKind[] = ["led-burnt", "resistor-hot", "short", "pin-over", "supply-limited", "reversed-cap", "transistor-over", "wired-wrong"];

const idPattern = /^[0-9a-f]{8}$/;
const partIdPattern = /^[a-z]{1,4}[1-9][0-9]{0,2}$/;
const wireIdPattern = /^w[1-9][0-9]{0,2}$/;
const frameKeys = "faults,id,parts,pins,rev,running,speed,wires";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysOf(value: Record<string, unknown>): string {
  return Object.keys(value).sort().join(",");
}

function within(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

function listOf<T>(value: unknown, most: number, read: (one: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > most) return null;
  const list: T[] = [];
  for (const one of value as unknown[]) {
    const item = read(one);
    if (item === null) return null;
    list.push(item);
  }
  return list;
}

function unique(ids: readonly (string | number)[]): boolean {
  return new Set(ids).size === ids.length;
}

function readPart(value: unknown): FramePart | null {
  if (!isObject(value)) return null;
  const keys = Object.keys(value);
  if (keys.some((key) => !["id", "volts", "amps", "watts", "state", "light", "rgb"].includes(key))) return null;
  if (typeof value.id !== "string" || !partIdPattern.test(value.id)) return null;
  if (!within(value.volts, -100, 100) || !within(value.amps, -100, 100) || !within(value.watts, -1000, 1000)) return null;
  if (typeof value.state !== "string" || !(partStates as readonly string[]).includes(value.state)) return null;
  const part: FramePart = { id: value.id, volts: value.volts, amps: value.amps, watts: value.watts, state: value.state as PartState };
  if (value.light !== undefined) {
    if (!within(value.light, 0, 1)) return null;
    part.light = value.light;
  }
  if (value.rgb !== undefined) {
    const rgb = listOf(value.rgb, frameMost.rgb, (one) => (within(one, 0, 255) ? one : null));
    if (rgb === null) return null;
    part.rgb = rgb;
  }
  return part;
}

function readWire(value: unknown): FrameWire | null {
  if (!isObject(value) || keysOf(value) !== "amps,id") return null;
  if (typeof value.id !== "string" || !wireIdPattern.test(value.id) || !within(value.amps, -100, 100)) return null;
  return { id: value.id, amps: value.amps };
}

function readFault(value: unknown): FrameFault | null {
  if (!isObject(value) || keysOf(value) !== "kind,part") return null;
  if (typeof value.part !== "string" || !partIdPattern.test(value.part)) return null;
  if (typeof value.kind !== "string" || !(faultKinds as readonly string[]).includes(value.kind)) return null;
  return { part: value.part, kind: value.kind as FaultKind };
}

function readPin(value: unknown): FramePin | null {
  if (!isObject(value) || keysOf(value) !== "gpio,level,mode") return null;
  if (!within(value.gpio, 0, 28) || !Number.isInteger(value.gpio)) return null;
  if (value.mode !== "in" && value.mode !== "out") return null;
  if (!within(value.level, 0, 1)) return null;
  return { gpio: value.gpio, mode: value.mode, level: value.level };
}

export function readFrame(value: unknown): Frame | null {
  if (!isObject(value) || keysOf(value) !== frameKeys) return null;
  if (typeof value.id !== "string" || !idPattern.test(value.id)) return null;
  if (typeof value.rev !== "number" || !Number.isSafeInteger(value.rev) || value.rev < 1) return null;
  if (typeof value.running !== "boolean") return null;
  if (value.speed !== null && !within(value.speed, 0, 1)) return null;
  const parts = listOf(value.parts, frameMost.parts, readPart);
  const wires = listOf(value.wires, frameMost.wires, readWire);
  const faults = listOf(value.faults, frameMost.faults, readFault);
  const pins = listOf(value.pins, frameMost.pins, readPin);
  if (parts === null || wires === null || faults === null || pins === null) return null;
  if (!unique(parts.map((part) => part.id)) || !unique(wires.map((wire) => wire.id)) || !unique(pins.map((pin) => pin.gpio))) return null;
  const frame: Frame = { id: value.id, rev: value.rev, running: value.running, speed: value.speed, parts, wires, faults, pins };
  if (Buffer.byteLength(JSON.stringify(frame)) > frameMostBytes) return null;
  return frame;
}

export type LiveDesk = {
  put(frame: Frame): void;
  get(): Frame | null;
  age(): number | null;
};

export function createLive(options: { now?: () => Date } = {}): LiveDesk {
  const now = options.now ?? (() => new Date());
  let held: { frame: Frame; at: number } | null = null;
  return {
    put(frame) {
      held = { frame, at: now().getTime() };
    },
    get() {
      if (held === null) return null;
      const age = now().getTime() - held.at;
      if (age < 0 || age > liveFreshMs) {
        held = null;
        return null;
      }
      return held.frame;
    },
    age() {
      return held === null ? null : now().getTime() - held.at;
    },
  };
}
