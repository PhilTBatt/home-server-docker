import { cutWhole, unseenCharacters } from "../../unseen.js";

export const tapMs = 3 * 60_000;
export const setupMs = 15 * 60_000;
export const boardMost = 80;
export const versionPattern = /^[0-9a-f]{12}$/;

export type UpdateLast = { what: "done" | "back"; version: string; at: string };
export type UpdateView = { runs: string | null; heardAt: string | null; ready: boolean; allowed: number; last: UpdateLast | null; board: string | null };
export type Heard = { have: string | null; was: string | null; board: string | null };
export type Updates = {
  heard(id: string, told: Heard, wanted: string, now: number): boolean;
  seen(id: string, now: number): void;
  allow(id: string, now: number, ms?: number): void;
  ready(id: string, wanted: string): boolean;
  view(id: string, wanted: string, now: number): UpdateView;
  board(id: string): string | null;
  heardAt(id: string): number | null;
  forget(id: string): void;
};

type Kept = { runs: string | null; at: number; seen: number; board: string | null; until: number; asked: string | null; last: UpdateLast | null };

export function readVersion(value: unknown): string | null {
  return typeof value === "string" && versionPattern.test(value) ? value : null;
}

export function readBoard(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = cutWhole(value.replace(unseenCharacters, "").trim(), boardMost);
  return clean === "" ? null : clean;
}

export function readHeard(query: unknown): Heard | null {
  if (typeof query !== "object" || query === null) return null;
  const asked = query as Record<string, unknown>;
  if (asked.have === undefined) return null;
  return { have: readVersion(asked.have), was: readVersion(asked.was), board: readBoard(asked.on) };
}

export function createUpdates(): Updates {
  const kept = new Map<string, Kept>();
  const of = (id: string): Kept => {
    const found = kept.get(id);
    if (found !== undefined) return found;
    const made: Kept = { runs: null, at: 0, seen: 0, board: null, until: 0, asked: null, last: null };
    kept.set(id, made);
    return made;
  };
  return {
    heard(id, told, wanted, now) {
      const one = of(id);
      one.runs = told.have;
      one.at = now;
      if (told.board !== null) one.board = told.board;
      if (told.was !== null && (told.was === wanted || told.was === one.asked)) {
        one.last = { what: "back", version: told.was, at: new Date(now).toISOString() };
        one.until = 0;
        one.asked = null;
      }
      if (told.have === wanted) {
        if (one.asked === wanted) one.last = { what: "done", version: wanted, at: new Date(now).toISOString() };
        one.until = 0;
        one.asked = null;
        return false;
      }
      if (now >= one.until || told.was === wanted) return false;
      one.asked = wanted;
      return true;
    },
    seen(id, now) {
      of(id).seen = now;
    },
    allow(id, now, ms = tapMs) {
      const one = of(id);
      one.until = now + ms;
    },
    ready(id, wanted) {
      const one = kept.get(id);
      return one !== undefined && one.at > 0 && one.runs !== wanted;
    },
    view(id, wanted, now) {
      const one = kept.get(id);
      if (one === undefined) return { runs: null, heardAt: null, ready: false, allowed: 0, last: null, board: null };
      const newest = Math.max(one.at, one.seen);
      return { runs: one.runs, heardAt: newest > 0 ? new Date(newest).toISOString() : null, ready: one.at > 0 && one.runs !== wanted, allowed: Math.max(0, Math.ceil((one.until - now) / 1000)), last: one.last, board: one.board };
    },
    board: (id) => kept.get(id)?.board ?? null,
    heardAt: (id) => {
      const at = kept.get(id)?.at ?? 0;
      return at > 0 ? at : null;
    },
    forget: (id) => void kept.delete(id),
  };
}
