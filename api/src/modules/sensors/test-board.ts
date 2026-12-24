import { cutWhole, unseenCharacters } from "../../unseen.js";
import { mostMinutes, type Trend } from "./recent.js";

export const mostTestReadings = 24;
export const mostTestName = 40;

export type TestBoardReading = { name: string; unit: string | null; last: number; lastAt: string; lowest: number; lowestAt: string; highest: number; highestAt: string; trend: Trend | null; readings: number; from: string };
export type TestBoardReadings = { board: string | null; minutes: number; running: boolean; dropped: number; readings: TestBoardReading[] };
export type TestBoardRead = (minutes: number) => unknown;

const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const unitShape = /^[A-Za-z%°]{1,8}$/;
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const count = (value: unknown, least: number): value is number => Number.isSafeInteger(value) && (value as number) >= least;
const when = (value: unknown): value is string => typeof value === "string" && stamp.test(value);
const trends: readonly unknown[] = ["rising", "falling", "steady", null];

export function readTestBoard(value: unknown): TestBoardReadings | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const given = value as Record<string, unknown>;
  if (!(given.board === null || (typeof given.board === "string" && /^[a-z0-9-]{1,24}$/.test(given.board))) || !Array.isArray(given.readings)) return null;
  if (!count(given.minutes, 1) || given.minutes > mostMinutes || typeof given.running !== "boolean" || !count(given.dropped, 0)) return null;
  const readings: TestBoardReading[] = [];
  for (const one of given.readings.slice(0, mostTestReadings) as unknown[]) {
    if (typeof one !== "object" || one === null) continue;
    const { name: said, unit, last, lastAt, lowest, lowestAt, highest, highestAt, trend, readings: many, from } = one as Record<string, unknown>;
    const name = typeof said === "string" ? cutWhole(said.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim(), mostTestName) : "";
    if (name === "" || !(unit === null || (typeof unit === "string" && unitShape.test(unit))) || !trends.includes(trend)) continue;
    if (!number(last) || !number(lowest) || !number(highest) || !count(many, 1) || !when(lastAt) || !when(lowestAt) || !when(highestAt) || !when(from)) continue;
    readings.push({ name, unit, last, lastAt, lowest, lowestAt, highest, highestAt, trend: trend as Trend | null, readings: many, from });
  }
  return { board: given.board as string | null, minutes: given.minutes, running: given.running, dropped: given.dropped, readings };
}
