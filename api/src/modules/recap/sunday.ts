import { chmod, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { londonNow } from "../trains/alerts.js";
import { within, type Recaps, type WeekRecap } from "./recap.js";

export const sundayFrom = 19 * 60;
export const sundayUntil = 22 * 60;
export const sundayQuietModes = ["guest", "bedtime", "away"];
export const saidPath = "/data/recap/said.json";

const dayText = /^\d{4}-\d\d-\d\d$/;

export type SundayDue = (WeekRecap & { key: string; used: string | null }) | null;
export type SundayView = { due: SundayDue; said: string | null; waiting: "not sunday" | "before" | "after" | "said" | "quiet" | "unreadable" | null };
export type SaidStore = { load(): Promise<string | null>; save(key: string): Promise<void> };
export type Sunday = { view(names: boolean, now?: Date): Promise<SundayView>; said(key: string, now?: Date): Promise<boolean> };

export function createSaidStore(path = saidPath): SaidStore {
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
      const value: unknown = JSON.parse(text);
      if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("not a recap file");
      const { said } = value as Record<string, unknown>;
      if (typeof said !== "string" || !dayText.test(said)) throw new Error("not a recap file");
      return said;
    },
    async save(key) {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await chmod(dirname(path), 0o700);
      await saveAtomically(path, `${JSON.stringify({ said: key })}\n`);
    },
  };
}

export function sundayWindow(now: Date): { key: string; state: "not sunday" | "before" | "open" | "after" } {
  const london = londonNow(now);
  if (london.weekday !== "sun") return { key: london.day, state: "not sunday" };
  if (london.minutes < sundayFrom) return { key: london.day, state: "before" };
  if (london.minutes >= sundayUntil) return { key: london.day, state: "after" };
  return { key: london.day, state: "open" };
}

export function createSunday(options: { recaps: Recaps; store?: SaidStore; mode?: () => string | null; now?: () => Date; log?: (facts: Record<string, string | number>) => void; used?: (from: string, to: string) => Promise<string | null> }): Sunday {
  const store = options.store ?? createSaidStore();
  const now = options.now ?? (() => new Date());
  let said: string | null | undefined;
  let unreadable = false;
  const load = async () => {
    if (said !== undefined) return;
    try {
      said = await store.load();
    } catch {
      said = null;
      unreadable = true;
      options.log?.({ event: "unreadable" });
    }
  };
  return {
    async view(names, at = now()) {
      await load();
      const window = sundayWindow(at);
      const shown = said ?? null;
      if (unreadable) return { due: null, said: shown, waiting: "unreadable" };
      if (window.state !== "open") return { due: null, said: shown, waiting: window.state };
      if (shown === window.key) return { due: null, said: shown, waiting: "said" };
      if (sundayQuietModes.includes(options.mode?.() ?? "normal")) return { due: null, said: shown, waiting: "quiet" };
      const week = await options.recaps.week(names, at);
      const used = options.used === undefined ? null : await within(() => (options.used as NonNullable<typeof options.used>)(week.facts.from, week.facts.to));
      return { due: { ...week, key: window.key, used }, said: shown, waiting: null };
    },
    async said(key, at = now()) {
      await load();
      const window = sundayWindow(at);
      if (unreadable || window.state !== "open" || key !== window.key || said === key) return false;
      await store.save(key);
      said = key;
      options.log?.({ event: "said", day: key });
      return true;
    },
  };
}
