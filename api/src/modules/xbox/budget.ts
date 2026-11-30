import { chmod, mkdir, readFile, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { isObject } from "../network/ask.js";
import { openXblLimitPerHour, xboxPerHour } from "./settings.js";
import type { XboxBudget } from "./types.js";

export const hourMs = 60 * 60_000;
export const budgetMostBytes = 64 * 1024;

export type BudgetOptions = { perHour?: number; file?: string; now?: () => number; save?: (file: string, text: string) => Promise<void> };

export function readStamps(value: unknown, now: number, perHour: number): number[] {
  if (!isObject(value) || !Array.isArray(value.stamps)) return [];
  return value.stamps
    .filter((one): one is number => typeof one === "number" && Number.isInteger(one) && one > now - hourMs && one <= now)
    .sort((a, b) => a - b)
    .slice(-perHour);
}

export function createBudget(options: BudgetOptions = {}): XboxBudget {
  const perHour = Math.min(Math.max(1, Math.floor(options.perHour ?? xboxPerHour)), openXblLimitPerHour - 1);
  const now = options.now ?? (() => Date.now());
  const save = options.save ?? saveAtomically;
  const file = options.file;
  let stamps: number[] = [];
  let saving: Promise<void> = Promise.resolve();

  const trim = () => {
    const from = now() - hourMs;
    while (stamps.length > 0 && stamps[0] <= from) stamps.shift();
  };

  const keep = () => {
    if (file === undefined) return;
    const text = `${JSON.stringify({ stamps })}\n`;
    saving = saving
      .then(async () => {
        await mkdir(dirname(file), { recursive: true, mode: 0o700 });
        await chmod(dirname(file), 0o700);
        await save(file, text);
      })
      .catch(() => undefined);
  };

  return {
    perHour,
    take() {
      trim();
      if (stamps.length >= perHour) return false;
      stamps.push(now());
      keep();
      return true;
    },
    used() {
      trim();
      return stamps.length;
    },
    left() {
      trim();
      return perHour - stamps.length;
    },
    async load() {
      if (file === undefined) return;
      try {
        if ((await stat(file)).size > budgetMostBytes) return;
        const kept = readStamps(JSON.parse(await readFile(file, "utf8")), now(), perHour);
        stamps = [...kept, ...stamps].sort((a, b) => a - b).slice(-perHour);
      } catch {
        return;
      }
    },
  };
}
