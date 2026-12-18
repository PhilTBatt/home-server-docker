import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { patchesDir } from "../roadmap/patches.js";

export type CodeCounts = { at: string; commits: number; patches: number; tests: number | null; days: [string, number, number][] };

export const codeCountsFile = "counts.json";
export const mostCountsBytes = 256 * 1024;
export const mostCountsDays = 4000;
const dayPattern = /^\d{4}-\d\d-\d\d$/;
const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 1_000_000;
}

export function readCodeCounts(text: string): CodeCounts | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { at, commits, patches, tests, days } = value as Record<string, unknown>;
  if (typeof at !== "string" || !atPattern.test(at) || !isCount(commits) || commits === 0 || !isCount(patches) || patches > commits || !(isCount(tests) || tests === null) || !Array.isArray(days) || days.length > mostCountsDays) return null;
  let last: [string, number, number] = ["", 0, 0];
  const read: [string, number, number][] = [];
  for (const one of days as unknown[]) {
    if (!Array.isArray(one) || one.length !== 3 || typeof one[0] !== "string" || !dayPattern.test(one[0]) || !isCount(one[1]) || !isCount(one[2]) || one[0] <= last[0] || one[1] < last[1] || one[2] < last[2]) return null;
    last = [one[0], one[1], one[2]];
    read.push(last);
  }
  return { at, commits, patches, tests: tests === 0 ? null : tests, days: read };
}

export async function codeCounts(dir = patchesDir): Promise<CodeCounts | null> {
  const handle = await open(join(dir, codeCountsFile), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => null);
  if (handle === null) return null;
  try {
    const facts = await handle.stat();
    if (!facts.isFile() || facts.size > mostCountsBytes) return null;
    return readCodeCounts(await handle.readFile("utf8"));
  } catch {
    return null;
  } finally {
    await handle.close();
  }
}
