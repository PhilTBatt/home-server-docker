export type KeypadSetting = { id: string; lines: (number | null)[]; down: number[] };
export type RoughWires = { low: readonly number[]; crossNanos: number; riseNanos: number };
export type LcdSetting = { id: string; rs: number | null; rw: number | null; e: number | null; data: (number | null)[]; writes: boolean };
export type SonarSetting = { id: string; trig: number; echo: number; micros: number | null };
export type ServoSetting = { id: string; gpio: number };
export type KitSetting = { keypads: KeypadSetting[]; lcds: LcdSetting[]; sonars: SonarSetting[]; servos: ServoSetting[] };
export type LcdCursor = { row: number; column: number; blink: boolean; line: boolean };
export type LcdReport = { id: string; rows: [string, string]; on: boolean; lines: 1 | 2; cursor: LcdCursor | null; glyphs: number[]; missed: number };
export type ServoReport = { id: string; pulse: number | null; period: number | null };
export type SonarReport = { id: string; pings: number; short: number };
export type KitReport = { lcds: LcdReport[]; servos: ServoReport[]; sonars: SonarReport[] };
export type KitShow = {
  lcd?: { rows: [string, string]; contrast: "clear" | "faint" | "blank"; lit: boolean; cursor: LcdCursor | null; glyphs: number[] };
  writes?: boolean;
  angle?: number;
  servo?: { pulse: number | null; period: number | null };
  sonar?: { pings: number; short: number };
  keys?: number[];
  stick?: { x: number; y: number; down: boolean };
  distance?: number;
};

export const emptyKit: KitSetting = { keypads: [], lcds: [], sonars: [], servos: [] };
export const kitMost = { keypads: 60, lcds: 60, sonars: 60, servos: 60 } as const;
export const keypadKeys: readonly string[] = ["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"];
export const lcdFacts = { columns: 16, rows: 2, memory: 40, busyNanos: 37000, slowNanos: 1520000, customFrom: 0xe000 } as const;
export const sonarFacts = { triggerNanos: 10000, startNanos: 460000, microsPerCm: 58.3, lostMicros: 38000, nearestCm: 2, furthestCm: 400 } as const;
export const servoFacts = { leastMicros: 500, mostMicros: 2500, sweep: 180, leastPeriodMicros: 15000, mostPeriodMicros: 25000, quietNanos: 100e6, degreesPerSecond: 600, needsVolts: 4, mostVolts: 6.5 } as const;
