import { cutWhole, unseenCharacters } from "../../unseen.js";

export const mostTestReadings = 24;
export const mostTestName = 40;

export type TestBoardReading = { name: string; value: number; at: string; lowest: number; highest: number; count: number; first: string };
export type TestBoardReadings = { board: string | null; readings: TestBoardReading[] };
export type TestBoardRead = () => unknown;

const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function readTestBoard(value: unknown): TestBoardReadings | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const given = value as Record<string, unknown>;
  if (!(given.board === null || (typeof given.board === "string" && /^[a-z0-9-]{1,24}$/.test(given.board))) || !Array.isArray(given.readings)) return null;
  const readings: TestBoardReading[] = [];
  for (const one of given.readings.slice(0, mostTestReadings) as unknown[]) {
    if (typeof one !== "object" || one === null) continue;
    const reading = one as Record<string, unknown>;
    const name = typeof reading.name === "string" ? cutWhole(reading.name.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim(), mostTestName) : "";
    if (name === "" || !number(reading.value) || !number(reading.lowest) || !number(reading.highest) || !Number.isInteger(reading.count) || (reading.count as number) < 1) continue;
    if (typeof reading.at !== "string" || !stamp.test(reading.at) || typeof reading.first !== "string" || !stamp.test(reading.first)) continue;
    readings.push({ name, value: reading.value, at: reading.at, lowest: reading.lowest, highest: reading.highest, count: reading.count as number, first: reading.first });
  }
  return { board: given.board as string | null, readings };
}
