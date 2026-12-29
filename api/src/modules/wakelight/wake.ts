import type { RoomLight } from "../lights/adapter.js";
import type { Room } from "../lights/room.js";
import type { MorningView } from "../morning/morning.js";
import { clockText, londonNow } from "../trains/alerts.js";

export type WakeSettings = { wakeMinutes: number; windMinutes: number };
export type FadeKind = "wake" | "wind";
export type FadeNext = { from: string; when: string };
export type Paused = "away" | "guest" | "lockdown";
export type WakeView = { fading: { kind: FadeKind; percent: number } | null; wake: FadeNext | null; wind: FadeNext | null; waits: string[]; paused: Paused | null };
export type WakeLog = { info?: (fields: Record<string, unknown>, message: string) => void };
export type WakeLight = { load(now: Date): Promise<void>; tick(now: Date): Promise<void>; view(now: Date): WakeView };

export const defaultWakeMinutes = 20;
export const defaultWindMinutes = 30;
export const mostWakeMinutes = 60;
export const mostWindMinutes = 120;
export const wakeTickMs = 20_000;
export const bedtimeLateMinutes = 1;
export const lowest = 10;
export const wakeWarmth = 100;
export const lookDays = 8;

const fadingPhases: readonly string[] = ["early", "brightening", "sound"];
const reachedPhases: readonly string[] = ["speaking", "snoozed"];
const windModes: readonly string[] = ["normal", "gaming", "coding"];
const dayNames = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" });

export function readFadeMinutes(text: string, fallback: number, most: number): number | null {
  if (text.trim() === "") return fallback;
  if (!/^\d{1,3}$/.test(text)) return null;
  const minutes = Number(text);
  return minutes <= most ? minutes : null;
}

function minutesOf(clock: string): number {
  return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
}

function noonOf(day: string, add: number): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + add, 12));
}

export function wakeLevel(progress: number): number {
  return Math.min(100, Math.max(1, Math.round(progress * 100)));
}

export function windLevel(start: number, progress: number): number {
  const least = Math.min(lowest, start);
  return Math.round(start - (start - least) * Math.min(1, Math.max(0, progress)));
}

type Active = { key: string; kind: FadeKind; last: number; lights: { light: RoomLight; start: number }[] };

export function createWakeLight(options: { settings: WakeSettings; room: Room; morning?: (now: Date) => MorningView; bedtimeFrom: number | null; mode: () => string | null; locked?: () => boolean; log?: WakeLog }): WakeLight {
  const { settings, room, log } = options;
  const stopped: string[] = [];
  let active: Active | null = null;
  let busy = false;

  const pausedNow = (): Paused | null => {
    if (options.locked?.() === true) return "lockdown";
    const mode = options.mode();
    return mode === "away" || mode === "guest" ? mode : null;
  };

  const end = (key: string, why: string): void => {
    if (!stopped.includes(key)) stopped.push(key);
    if (stopped.length > 8) stopped.shift();
    if (active?.key === key) {
      log?.info?.({ wakeLight: { kind: active.kind, ended: why } }, "a light fade ended");
      active = null;
    }
  };

  room.watch((by) => {
    if (by !== "fade" && active !== null) end(active.key, "hand");
  });

  const wakeNow = (now: Date): { key: string; progress: number; reached: boolean; up: boolean } | null => {
    if (settings.wakeMinutes === 0 || options.morning === undefined) return null;
    const view = options.morning(now);
    const key = `${view.day}:wake`;
    if (view.phase === "up") return { key, progress: 0, reached: false, up: true };
    const at = minutesOf(view.at);
    const minutes = londonNow(now).minutes + now.getUTCSeconds() / 60;
    if (reachedPhases.includes(view.phase)) return { key, progress: 1, reached: true, up: false };
    if (!fadingPhases.includes(view.phase) || minutes < at - settings.wakeMinutes || minutes >= at) return null;
    return { key, progress: (minutes - (at - settings.wakeMinutes)) / settings.wakeMinutes, reached: false, up: false };
  };

  const windNow = (now: Date): { key: string; progress: number } | null => {
    if (settings.windMinutes === 0 || options.bedtimeFrom === null) return null;
    const minutes = londonNow(now).minutes + now.getUTCSeconds() / 60;
    const left = (options.bedtimeFrom - minutes + 1440) % 1440;
    if (left === 0 || left > settings.windMinutes) return null;
    return { key: `${londonNow(new Date(now.getTime() + left * 60_000)).day}:wind`, progress: 1 - left / settings.windMinutes };
  };

  const bedtimeDue = (now: Date): boolean => options.bedtimeFrom !== null && (londonNow(now).minutes + now.getUTCSeconds() / 60 - options.bedtimeFrom + 1440) % 1440 < bedtimeLateMinutes;

  async function send(fade: Active, level: (start: number) => number, more: { warmth?: number }): Promise<void> {
    await room.setEach(fade.lights.map((one) => ({ light: one.light, change: { brightness: level(one.start), ...more } })), "fade");
  }

  async function wake(now: Date): Promise<boolean> {
    const found = wakeNow(now);
    if (found === null) {
      if (active?.kind === "wake") end(active.key, "over");
      return false;
    }
    if (found.up) {
      end(found.key, "up");
      return false;
    }
    if (stopped.includes(found.key)) return true;
    if (found.reached && active?.key !== found.key) return false;
    if (active?.key !== found.key) {
      active = { key: found.key, kind: "wake", last: 0, lights: room.lights().map((light) => ({ light, start: 0 })) };
      log?.info?.({ wakeLight: { kind: "wake", lights: active.lights.length } }, "the wake-up fade began");
    }
    const fade = active;
    const level = wakeLevel(found.progress);
    if (level !== fade.last) {
      fade.last = level;
      await send(fade, () => level, { warmth: wakeWarmth });
    }
    if (found.reached && active === fade) end(found.key, "done");
    return true;
  }

  async function wind(now: Date): Promise<void> {
    const mode = options.mode();
    if (active?.kind === "wind" && mode === "bedtime") {
      const fade = active;
      end(fade.key, "bedtime");
      await room.setEach(fade.lights.map((one) => ({ light: one.light, change: { on: false } })), "fade");
      return;
    }
    const found = mode !== null && windModes.includes(mode) ? windNow(now) : null;
    if (found === null) {
      if (active?.kind === "wind" && !(mode !== null && windModes.includes(mode) && bedtimeDue(now))) end(active.key, "over");
      return;
    }
    if (stopped.includes(found.key)) return;
    if (active?.key !== found.key) {
      const seen = await room.list();
      const lit = room.lights().flatMap((light) => {
        const state = seen.find((one) => one.id === light.id);
        return state?.answering === true && state.on === true && light.adapter.kind !== "strip" ? [{ light, start: state.brightness ?? 100 }] : [];
      });
      if (lit.length === 0) return;
      active = { key: found.key, kind: "wind", last: -1, lights: lit };
      log?.info?.({ wakeLight: { kind: "wind", lights: lit.length } }, "the wind-down fade began");
    }
    const fade = active;
    const step = Math.round(found.progress * 100);
    if (step === fade.last) return;
    fade.last = step;
    await send(fade, (start) => windLevel(start, found.progress), {});
  }

  const nextWake = (now: Date): FadeNext | null => {
    if (settings.wakeMinutes === 0 || options.morning === undefined) return null;
    const today = londonNow(now);
    const first = options.morning(now);
    const from = clockText(minutesOf(first.at) - settings.wakeMinutes);
    if ([...fadingPhases, "before"].includes(first.phase) && today.minutes < minutesOf(first.at) && !stopped.includes(`${first.day}:wake`)) return { from, when: "today" };
    for (let add = 1; add < lookDays; add++) {
      const at = noonOf(today.day, add);
      const phase = options.morning(at).phase;
      if (phase === "none" || phase === "skipped") continue;
      return { from, when: add === 1 ? "tomorrow" : `on ${dayNames.format(at)}` };
    }
    return null;
  };

  const nextWind = (now: Date): FadeNext | null => {
    if (settings.windMinutes === 0 || options.bedtimeFrom === null) return null;
    const from = (options.bedtimeFrom - settings.windMinutes + 1440) % 1440;
    return { from: clockText(from), when: londonNow(now).minutes < from ? "today" : "tomorrow" };
  };

  return {
    async load() {
      log?.info?.({ wakeLight: { wake: settings.wakeMinutes, wind: settings.windMinutes, morning: options.morning !== undefined, bedtime: options.bedtimeFrom !== null } }, "the wake-up light at start");
    },
    async tick(now) {
      if (busy) return;
      busy = true;
      try {
        if (pausedNow() !== null) {
          if (active !== null) end(active.key, "paused");
          return;
        }
        if (!(await wake(now))) await wind(now);
      } finally {
        busy = false;
      }
    },
    view(now) {
      const paused = pausedNow();
      const waits = [...(options.morning === undefined && settings.wakeMinutes > 0 ? ["MORNING"] : []), ...(options.bedtimeFrom === null && settings.windMinutes > 0 ? ["BEDTIME_FROM"] : [])];
      return { fading: active === null ? null : { kind: active.kind, percent: active.kind === "wake" ? active.last : Math.max(0, active.last) }, wake: paused === null ? nextWake(now) : null, wind: paused === null ? nextWind(now) : null, waits, paused };
    },
  };
}
