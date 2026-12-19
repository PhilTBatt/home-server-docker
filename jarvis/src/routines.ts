import { hubAsk, requestIn } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";

export type RoutineTurn = { day: string; at: string; when: string };
export type RoutineMove = { on: "home" | "leave" | "arrive"; name?: string };
export type Routine = { id: string; name: string; steps: string[]; next?: RoutineTurn | null; skipped?: RoutineTurn[]; move?: RoutineMove };
export type RoutineList = { list(): Routine[] };

export const routinesFreshMs = 60_000;
export const phoneRoutineSay = "Routines run in the room, by voice: say the routine's name there.";
export const routineExamples: readonly Routine[] = [{ id: "0a1b2c3d", name: "I'm heading out", steps: ["I'm up", "keep the trains up"] }];

export function plainName(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, "").replace(/\s+/g, " ").trim();
}

export function routineIn(said: string, routines: readonly Routine[]): Routine | null {
  if (/\?\s*$/.test(said)) return null;
  const asked = plainName(requestIn(said));
  return asked === "" ? null : (routines.find((one) => plainName(one.name) === asked || plainName(requestIn(one.name)) === asked) ?? null);
}

export function routineNote(routine: Routine, done: number, skipped: number[]): string {
  return `the routine "${routine.name}": ${done} of ${routine.steps.length} step${routine.steps.length === 1 ? "" : "s"} done in turn${skipped.length === 0 ? "" : `, step${skipped.length === 1 ? "" : "s"} ${skipped.join(" and ")} skipped, as not something my code does`}`;
}

type Ask = (path: string, init: RequestInit, signal: AbortSignal, url: string) => Promise<{ status: number; fields: Record<string, unknown> }>;

function isTurn(value: unknown): value is RoutineTurn {
  return typeof value === "object" && value !== null && ["day", "at", "when"].every((key) => typeof (value as Record<string, unknown>)[key] === "string");
}

function moveOf(value: unknown): RoutineMove | null {
  if (typeof value !== "object" || value === null) return null;
  const { on, name, off } = value as Record<string, unknown>;
  if ((on !== "home" && on !== "leave" && on !== "arrive") || off !== undefined || (name !== undefined && typeof name !== "string")) return null;
  return { on, ...(typeof name === "string" ? { name } : {}) };
}

export function routinesPath(places: boolean, path = "/routines"): string {
  return places ? `${path}?places=on` : path;
}

export function routinesOf(value: unknown): Routine[] | null {
  if (!Array.isArray(value)) return null;
  const routines: Routine[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const fields = item as Record<string, unknown>;
    if (typeof fields.id !== "string" || typeof fields.name !== "string" || !Array.isArray(fields.steps) || !fields.steps.every((step) => typeof step === "string")) return null;
    const starts = (fields.next === null || isTurn(fields.next)) && Array.isArray(fields.skipped) && fields.skipped.every(isTurn) ? { next: fields.next, skipped: fields.skipped } : {};
    const move = moveOf(fields.move);
    routines.push({ id: fields.id, name: fields.name, steps: fields.steps as string[], ...starts, ...(move === null ? {} : { move }) });
  }
  return routines;
}

export function createRoutineList(token: string, options: { url?: string; ask?: Ask; now?: () => number; signal?: AbortSignal; places?: boolean } = {}): RoutineList & { refresh(): Promise<void> } {
  const ask = options.ask ?? hubAsk;
  const now = options.now ?? (() => Date.now());
  let kept: Routine[] = [];
  let askedAt = -Infinity;
  let asking: Promise<void> | null = null;
  const refresh = (): Promise<void> => {
    if (asking !== null) return asking;
    askedAt = now();
    asking = (async () => {
      try {
        const { status, fields } = await ask(routinesPath(options.places === true), { headers: { Authorization: `Bearer ${token}` } }, options.signal ?? new AbortController().signal, options.url ?? hubApiUrl);
        if (status === 200) {
          const read = routinesOf(fields.routines);
          if (read !== null) kept = read;
        } else if (status === 404 || status === 403) kept = [];
      } catch {
        return;
      } finally {
        asking = null;
      }
    })();
    return asking;
  };
  return {
    list() {
      if (now() - askedAt >= routinesFreshMs) void refresh();
      return kept;
    },
    refresh,
  };
}
