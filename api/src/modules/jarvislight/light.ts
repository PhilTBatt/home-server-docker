import type { Mode } from "../modes/modes.js";
import { glowStateOf, type GlowState } from "../wall/glow.js";
import { runningMs, type Activity, type JarvisDesk } from "../wall/jarvis.js";
import type { Later } from "../wled/lights.js";

export type JarvisLook = { state: GlowState; dim: boolean };
export type JarvisLight = {
  kind: string;
  show(look: JarvisLook | null): void;
  settled(): Promise<void>;
  stop(): void;
};
export type JarvisLights = {
  heard(activity: Activity): void;
  showing(): JarvisLook | null;
  settled(): Promise<void>;
  stop(): void;
};

export const leastGapMs = 600;
export const quietMs = runningMs;

export function lookFor(activity: Activity, mode: Mode, locked: boolean): JarvisLook | null {
  if (locked || mode === "away") return null;
  const state = glowStateOf(activity);
  return state === null ? null : { state, dim: mode === "bedtime" };
}

export type JarvisRest = "awake" | "asleep" | "dark";

export function restFor(mode: Mode, locked: boolean): JarvisRest {
  if (locked || mode === "away") return "dark";
  return mode === "bedtime" ? "asleep" : "awake";
}

export function sameLook(a: JarvisLook | null, b: JarvisLook | null): boolean {
  return a === b || (a !== null && b !== null && a.state === b.state && a.dim === b.dim);
}

const realLater: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  timer.unref();
  return () => clearTimeout(timer);
};

export function createJarvisLights(options: { lights: readonly JarvisLight[]; mode: () => Mode; locked: () => boolean; later?: Later; now?: () => number; gapMs?: number; quietMs?: number }): JarvisLights {
  const later = options.later ?? realLater;
  const now = options.now ?? (() => Date.now());
  const gap = options.gapMs ?? leastGapMs;
  const quiet = options.quietMs ?? quietMs;
  let wanted: JarvisLook | null = null;
  let shown: JarvisLook | null = null;
  let lastAt: number | null = null;
  let cancelSend: (() => void) | null = null;
  let cancelQuiet: (() => void) | null = null;
  let stopped = false;

  function send(): void {
    cancelSend = null;
    if (stopped || sameLook(wanted, shown)) return;
    shown = wanted;
    lastAt = now();
    for (const light of options.lights) light.show(shown);
  }

  function want(look: JarvisLook | null): void {
    wanted = look;
    if (cancelSend !== null || sameLook(wanted, shown)) return;
    const wait = lastAt === null ? 0 : Math.max(0, gap - (now() - lastAt));
    if (wait === 0) send();
    else cancelSend = later(send, wait);
  }

  return {
    heard(activity) {
      if (stopped) return;
      cancelQuiet?.();
      cancelQuiet = null;
      const look = lookFor(activity, options.mode(), options.locked());
      if (look !== null) {
        cancelQuiet = later(() => {
          cancelQuiet = null;
          want(null);
        }, quiet);
      }
      want(look);
    },
    showing: () => shown,
    async settled() {
      await Promise.all(options.lights.map((light) => light.settled()));
    },
    stop() {
      stopped = true;
      cancelSend?.();
      cancelQuiet?.();
      cancelSend = null;
      cancelQuiet = null;
      for (const light of options.lights) light.stop();
    },
  };
}

export function jarvisLightDesk(desk: JarvisDesk, lights: JarvisLights): JarvisDesk {
  return {
    ...desk,
    report(report, at) {
      const seq = desk.report(report, at);
      lights.heard(report.activity);
      return seq;
    },
  };
}
