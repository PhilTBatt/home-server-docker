import { randomBytes } from "node:crypto";
import { cutWhole, unseenCharacters } from "../../unseen.js";
import { createDayCount, type DayCount } from "./box-day.js";
import { keptClosed, runsOnPower } from "./closed.js";
import { readName } from "./drawer.js";

export const boxWaitMs = 90_000;
export const boxWorkMs = 150_000;
export const boxKeptMs = 10 * 60_000;
export const mostBoxPhotosADay = 10;
export const mostBoxItems = 12;
export const mostBoxCount = 99;
export const mostWhat = 120;
export const mostUse = 160;
export const mostLabel = 120;
export const mostWhy = 160;
export const boxIdPattern = /^[0-9a-f]{16}$/;

export const keepWords = ["keep", "maybe", "bin"] as const;
export const powerWords = ["mains", "battery", "none"] as const;
export const boxJarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const;
export const boxFailureWords = [...boxJarvisFailures, "no-jarvis"] as const;

export type Keep = (typeof keepWords)[number];
export type Power = (typeof powerWords)[number];
export type BoxFailure = (typeof boxFailureWords)[number];
export type BoxItem = { name: string; what: string; use: string; label: string; keep: Keep; why: string; unsure: boolean; power: Power; count: number };
export type ShownBoxItem = BoxItem & { warn: boolean; added: boolean };
export type BoxView = { state: "waiting" } | { state: "answered"; items: ShownBoxItem[] } | { state: "failed"; why: BoxFailure };
export type BoxTaken = { id: string; bytes: Buffer; width: number; height: number };
export type BoxAdded = { check: string } | { refused: "busy" | "day" };
export type BoxChanged = "done" | "unknown" | "wrong state";
export type BoxPicked = { items: { at: number; item: BoxItem }[] } | { refused: "unknown" | "wrong state" | "no such item" | "added already" };

const itemKeys = "count,keep,label,name,power,unsure,use,what,why";
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(words: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (words as readonly string[]).includes(value);
}

export function boxText(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > most * 8) return null;
  return cutWhole(value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim(), most).trim();
}

export function readBoxItem(value: unknown): BoxItem | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== itemKeys) return null;
  const name = readName(value.name);
  const what = boxText(value.what, mostWhat);
  const use = boxText(value.use, mostUse);
  const label = boxText(value.label, mostLabel);
  const why = boxText(value.why, mostWhy);
  if (name === null || name !== value.name || what === null || what === "" || use === null || label === null || why === null) return null;
  if (!oneOf(keepWords, value.keep) || !oneOf(powerWords, value.power) || typeof value.unsure !== "boolean") return null;
  if (typeof value.count !== "number" || !Number.isSafeInteger(value.count) || value.count < 1 || value.count > mostBoxCount) return null;
  return keptClosed({ name, what, use, label, keep: value.keep, why, unsure: value.unsure, power: value.power, count: value.count });
}

export function readBoxAnswer(value: unknown): BoxItem[] | null {
  if (!isObject(value) || Object.keys(value).join(",") !== "items" || !Array.isArray(value.items) || value.items.length > mostBoxItems) return null;
  const items: BoxItem[] = [];
  for (const one of value.items as unknown[]) {
    const item = readBoxItem(one);
    if (item === null) return null;
    items.push(item);
  }
  return items;
}

type Entry = { id: string; bytes: Buffer | null; width: number; height: number; at: number; state: "waiting" | "taken" | "answered" | "failed"; items: BoxItem[]; added: Set<number>; why: BoxFailure | null };

export type BoxDesk = {
  add(photo: { bytes: Buffer; width: number; height: number }, at: number): BoxAdded;
  take(at: number): BoxTaken | null;
  drop(why: "guest" | "locked", at: number): boolean;
  answer(id: string, answer: unknown, at: number): BoxChanged | "bad answer";
  fail(id: string, why: BoxFailure, at: number): BoxChanged;
  view(id: string, at: number): BoxView | null;
  pick(id: string, picks: readonly number[], at: number): BoxPicked;
  ticked(id: string, at: number): void;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  sweep(at: number): void;
  held(): { checks: number; bytes: number; today: number };
};

export function createBoxDesk(days: DayCount = createDayCount()): BoxDesk {
  let entry: Entry | null = null;
  const waiters = new Set<() => void>();

  function end(one: Entry, why: BoxFailure, at: number): void {
    one.bytes = null;
    one.items = [];
    one.state = "failed";
    one.why = why;
    one.at = at;
  }

  function sweep(at: number): void {
    if (entry === null) return;
    const age = at - entry.at;
    if (age < 0) {
      entry.bytes = null;
      entry = null;
      return;
    }
    if (entry.state === "waiting" && age >= boxWaitMs) end(entry, "no-jarvis", at);
    else if (entry.state === "taken" && age >= boxWorkMs) end(entry, "too-slow", at);
    else if ((entry.state === "answered" || entry.state === "failed") && age >= boxKeptMs) entry = null;
  }

  return {
    add(photo, at) {
      sweep(at);
      if (entry !== null && (entry.state === "waiting" || entry.state === "taken")) return { refused: "busy" };
      if (days.today(at) >= mostBoxPhotosADay) return { refused: "day" };
      entry = { id: randomBytes(8).toString("hex"), bytes: photo.bytes, width: photo.width, height: photo.height, at, state: "waiting", items: [], added: new Set(), why: null };
      for (const wake of [...waiters]) wake();
      return { check: entry.id };
    },
    take(at) {
      sweep(at);
      if (entry === null || entry.state !== "waiting" || entry.bytes === null) return null;
      const bytes = entry.bytes;
      entry.bytes = null;
      entry.state = "taken";
      entry.at = at;
      days.add(at);
      return { id: entry.id, bytes, width: entry.width, height: entry.height };
    },
    drop(why, at) {
      sweep(at);
      if (entry === null || entry.state === "failed") return false;
      end(entry, why, at);
      return true;
    },
    answer(id, answer, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return "unknown";
      if (entry.state !== "taken") return "wrong state";
      const read = readBoxAnswer(answer);
      if (read === null) {
        end(entry, "bad-answer", at);
        return "bad answer";
      }
      entry.state = "answered";
      entry.items = read;
      entry.at = at;
      return "done";
    },
    fail(id, why, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return "unknown";
      if (entry.state !== "taken") return "wrong state";
      end(entry, why, at);
      return "done";
    },
    view(id, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return null;
      if (entry.state === "answered") {
        const added = entry.added;
        return { state: "answered", items: entry.items.map((item, index) => ({ ...item, warn: runsOnPower(item), added: added.has(index) })) };
      }
      if (entry.state === "failed" && entry.why !== null) return { state: "failed", why: entry.why };
      return { state: "waiting" };
    },
    pick(id, picks, at) {
      sweep(at);
      if (entry === null || entry.id !== id) return { refused: "unknown" };
      if (entry.state !== "answered") return { refused: "wrong state" };
      const items: { at: number; item: BoxItem }[] = [];
      for (const index of picks) {
        const item = entry.items[index];
        if (item === undefined) return { refused: "no such item" };
        if (entry.added.has(index)) return { refused: "added already" };
        items.push({ at: index, item });
      }
      return { items };
    },
    ticked(id, at) {
      if (entry !== null && entry.id === id && entry.state === "answered") entry.added.add(at);
    },
    waitForWork(ms, signal) {
      return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
    sweep,
    held: () => ({ checks: entry === null ? 0 : 1, bytes: entry?.bytes?.length ?? 0, today: days.count() }),
  };
}
