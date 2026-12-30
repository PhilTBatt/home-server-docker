import { homeLook, pitchLimits, zoomLimits, type BenchLook, type Look } from "../bench/look.js";
import type { LookPage } from "../look/types.js";
import { pageShownMs } from "../wall/pages.js";

export const turnSaid = "Hold Z and tilt to turn it. C goes back";
export const keepEveryMs = 5_000;
export const freshThing: Readonly<Look> = homeLook;

export type Turning = { on: () => boolean; at: () => Look; to: (look: Look, held: boolean) => void; home: () => void; opening: () => number | null; say: () => void };
export type ThingOpen = { id: string; tab: string | null; opening: number } | null;
export type TurningParts = { open: () => ThingOpen; bench: Pick<BenchLook, "view" | "hold" | "reset">; thing: Pick<BenchLook, "view" | "hold" | "reset">; keep: (page: string, at: number, until: number) => void; now?: () => number };

export function turnsIt(page: string, tab: string, draw: Record<string, unknown> | null): boolean {
  if (draw === null) return false;
  if (page === "bench") return draw.thing === "circuit" || draw.thing === "outline" || draw.thing === "pc";
  if (page === "robots") return draw.look === "drive" || (draw.look === "walk" && (draw.settings as { goal?: unknown } | undefined)?.goal !== "explore");
  return page === "printer" && tab === "printer" && typeof draw.shape === "string";
}

export function lookWithin(look: Look): Look {
  const clamp = (value: number, [least, most]: readonly [number, number]) => Math.min(most, Math.max(least, value));
  return { yaw: ((look.yaw % 360) + 360) % 360, pitch: clamp(look.pitch, pitchLimits), zoom: clamp(look.zoom, zoomLimits) };
}

export function createTurning(parts: TurningParts): Omit<Turning, "say"> & { heard: (page: LookPage) => void; settle: () => void } {
  const now = parts.now ?? (() => Date.now());
  let last: LookPage | null = null;
  let keptAt = -Infinity;
  let settled: number | null = null;
  const lookOf = (id: string) => (id === "bench" ? parts.bench : parts.thing);
  const settle = (): ThingOpen => {
    const open = parts.open();
    if (open !== null && open.opening !== settled) {
      settled = open.opening;
      lookOf(open.id).hold({ ...freshThing });
    }
    return open;
  };
  const up = (): string | null => {
    const open = settle();
    if (open === null || last === null || last.id !== open.id || last.guest) return null;
    const tab = last.tabs.find((one) => one.id === (open.tab ?? last?.opens) && one.body !== null) ?? last.tabs.find((one) => one.body !== null);
    return tab !== undefined && turnsIt(open.id, tab.id, tab.body?.draw ?? null) ? open.id : null;
  };
  const used = (id: string) => {
    const at = now();
    if (at - keptAt < keepEveryMs) return;
    keptAt = at;
    parts.keep(id, at, at + pageShownMs);
  };
  return {
    heard(page) {
      settle();
      last = page;
    },
    on: () => up() !== null,
    at() {
      const id = up();
      if (id === null) return { ...freshThing };
      const { yaw, pitch, zoom } = lookOf(id).view();
      return { yaw, pitch, zoom };
    },
    to(look, held) {
      const id = up();
      if (id === null) return;
      const [was, next] = [lookOf(id).view(), lookWithin(look)];
      lookOf(id).hold(next);
      if (held || was.yaw !== next.yaw || was.pitch !== next.pitch || was.zoom !== next.zoom) used(id);
    },
    home() {
      const id = up();
      if (id !== null) lookOf(id).reset();
    },
    opening: () => (up() === null ? null : settled),
    settle: () => void settle(),
  };
}
