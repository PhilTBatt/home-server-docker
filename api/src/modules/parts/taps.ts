import { readFile, rename } from "node:fs/promises";

export type Tap = { tap: string; id: string; at: string };

export const tapsFileName = "parts-taps.json";
export const mostTaps = 200;
const tapsFileMostBytes = 64 * 1024;
const tapPattern = /^[0-9a-f]{16}$/;
const partPattern = /^[0-9a-f]{8}$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTap(value: unknown): value is Tap {
  return isObject(value) && Object.keys(value).sort().join(",") === "at,id,tap" && typeof value.tap === "string" && tapPattern.test(value.tap) && typeof value.id === "string" && partPattern.test(value.id) && typeof value.at === "string" && atPattern.test(value.at) && Number.isFinite(Date.parse(value.at));
}

export function readTaps(text: string): Tap[] | null {
  if (text.length > tapsFileMostBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(value) || Object.keys(value).join(",") !== "taps" || !Array.isArray(value.taps) || value.taps.length > mostTaps || !value.taps.every(isTap)) return null;
  return value.taps;
}

export function tapsText(taps: readonly Tap[]): string {
  return `${JSON.stringify({ taps })}\n`;
}

export async function loadTaps(file: string): Promise<{ taps: Tap[]; bad: boolean }> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { taps: [], bad: false };
    await rename(file, `${file}.bad`).catch(() => undefined);
    return { taps: [], bad: true };
  }
  const taps = readTaps(text);
  if (taps === null) await rename(file, `${file}.bad`).catch(() => undefined);
  return { taps: taps ?? [], bad: taps === null };
}
