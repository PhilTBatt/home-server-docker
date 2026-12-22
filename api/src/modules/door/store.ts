import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { stopWhys, type DoorStore, type Kept, type StopWhy } from "./machine.js";

export const doorFileMost = 1024;

export function doorPath(dir: string): string {
  return join(dir, "door.json");
}

export function readKept(text: string): Kept | null {
  if (text.length > doorFileMost) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const kept = value as Record<string, unknown>;
  if (kept.v !== 1 || typeof kept.closing !== "boolean") return null;
  if (kept.fault === null) return { closing: kept.closing, fault: null };
  if (typeof kept.fault !== "object" || kept.fault === undefined || Array.isArray(kept.fault)) return null;
  const fault = kept.fault as Record<string, unknown>;
  if (typeof fault.why !== "string" || !stopWhys.includes(fault.why as StopWhy) || typeof fault.at !== "string" || Number.isNaN(Date.parse(fault.at)) || fault.at.length > 30) return null;
  return { closing: kept.closing, fault: { why: fault.why as StopWhy, at: fault.at } };
}

export function createDoorStore(file: string): DoorStore {
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "damaged";
      }
      return readKept(text) ?? "damaged";
    },
    async save(kept) {
      try {
        await mkdir(dirname(file), { recursive: true, mode: 0o700 });
        await saveAtomically(file, `${JSON.stringify({ v: 1, closing: kept.closing, fault: kept.fault })}\n`);
        return true;
      } catch {
        return false;
      }
    },
  };
}

export function memoryStore(start: Kept | "missing" | "damaged" = "missing"): DoorStore & { kept(): Kept | "missing" | "damaged"; fail(on: boolean): void } {
  let held = start;
  let failing = false;
  return {
    load: async () => held,
    async save(kept) {
      if (failing) return false;
      held = { closing: kept.closing, fault: kept.fault };
      return true;
    },
    kept: () => held,
    fail: (on) => void (failing = on),
  };
}
