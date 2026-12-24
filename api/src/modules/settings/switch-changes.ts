import { readFile } from "node:fs/promises";
import { saveAtomically } from "../auth/sessions.js";
import { londonDay } from "../google/calendar.js";
import { hubSettings, isOn, type Seen } from "./registry.js";

export const switchChangesFile = "/data/switch-changes.json";
export const mostSwitchChanges = 30;
export const mostSwitchChangeBytes = 32_768;
export const quietSwitches: readonly string[] = ["WALL_PAIR_WINDOW"];

export type SwitchChange = { key: string; on: boolean; day: string };
export type LastSwitchChange = { name: string; on: boolean; day: string; others: number };
export type SwitchChanges = { note(): Promise<void>; last(): LastSwitchChange | null };
type Saved = { on: Record<string, boolean>; changes: SwitchChange[] };

const switches = hubSettings.filter((entry) => entry.words === undefined);
const names = new Map(switches.map((entry) => [entry.key, entry.name]));
const shown = new Set(switches.filter((entry) => entry.category !== "safety" && !quietSwitches.includes(entry.key)).map((entry) => entry.key));

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function switchesNow(seen: Readonly<Record<string, Seen>>): Record<string, boolean> {
  return Object.fromEntries(switches.flatMap((entry) => (seen[entry.key] === undefined ? [] : [[entry.key, isOn(seen[entry.key])]])));
}

export function readSwitchChanges(text: string): Saved | null {
  if (text.length > mostSwitchChangeBytes) return null;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(body) || !isObject(body.on) || !Array.isArray(body.changes)) return null;
  const on: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(body.on)) if (names.has(key) && typeof value === "boolean") on[key] = value;
  const changes = body.changes.flatMap((one): SwitchChange[] => (isObject(one) && typeof one.key === "string" && names.has(one.key) && typeof one.on === "boolean" && typeof one.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(one.day) ? [{ key: one.key, on: one.on, day: one.day }] : []));
  return { on, changes: changes.slice(0, mostSwitchChanges) };
}

export function changedSince(before: Saved, now: Readonly<Record<string, boolean>>, day: string): Saved {
  const fresh = Object.entries(now).flatMap(([key, on]): SwitchChange[] => (Object.hasOwn(before.on, key) && before.on[key] !== on ? [{ key, on, day }] : []));
  return { on: { ...now }, changes: [...fresh, ...before.changes.filter((one) => !fresh.some((newer) => newer.key === one.key))].slice(0, mostSwitchChanges) };
}

export function lastChange(saved: Saved | null): LastSwitchChange | null {
  const told = (saved?.changes ?? []).filter((one) => shown.has(one.key));
  const newest = told[0];
  if (newest === undefined) return null;
  return { name: names.get(newest.key) as string, on: newest.on, day: newest.day, others: told.filter((one) => one.day === newest.day).length - 1 };
}

export function createSwitchChanges(options: { seen: Readonly<Record<string, Seen>>; file?: string; now?: () => Date; log?: (facts: Record<string, number | string>, line: string) => void }): SwitchChanges {
  const file = options.file ?? switchChangesFile;
  let saved: Saved | null = null;
  return {
    async note() {
      const text = await readFile(file, "utf8").catch(() => null);
      const before = text === null ? null : readSwitchChanges(text);
      if (text !== null && before === null) options.log?.({ event: "unreadable" }, "the note of which switch changed couldn't be read, so it starts again");
      const now = switchesNow(options.seen);
      const day = londonDay((options.now ?? (() => new Date()))());
      saved = before === null ? { on: now, changes: [] } : changedSince(before, now, day);
      const next = `${JSON.stringify(saved)}\n`;
      if (next === text) return;
      await saveAtomically(file, next).catch(() => options.log?.({ event: "not saved" }, "the note of which switch changed couldn't be saved"));
    },
    last: () => lastChange(saved),
  };
}
