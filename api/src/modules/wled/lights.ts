import type { EventKind, EventSink, Facts } from "../events/feed.js";
import { modeNames, type Mode } from "../modes/modes.js";
import type { JarvisDesk } from "../wall/jarvis.js";

export type Rgb = [number, number, number];
export type Look = { on: boolean; bri: number; colour: Rgb };
export type Flash = "timer" | "needs";
export type Step = "look" | "flash" | "back" | "party";
export type WledBody = { on: boolean; bri?: number; tt: number; seg?: { id: number; col: Rgb[]; fx: number; sx?: number; ix?: number }[] };
export type LightsLog = {
  info?: (fields: Record<string, unknown>, message: string) => void;
  warn?: (fields: Record<string, unknown>, message: string) => void;
};
export type Later = (run: () => void, ms: number) => () => void;
export type Lights = {
  mode(mode: Mode): void;
  flash(why: Flash, urgent: boolean, at?: number): boolean;
  heard(kind: EventKind, facts: Facts | undefined, at?: number, timer?: boolean): void;
  party(on: boolean): void;
  settled(): Promise<void>;
  stop(): void;
};

export const statePath = "/json/state";
export const waitMs = 3000;
export const flashMs = 4000;
export const restMs = 15_000;
export const backRetryMs = 5_000;
export const backMostTries = 6;
export const fadeTenths = 20;
export const blinkEffect = 1;
export const solidEffect = 0;
export const rainbowEffect = 9;
export const partyBri = 160;
export const partySpeed = 96;
export const partySize = 128;
export const partyModes: readonly Mode[] = ["normal", "gaming", "coding", "guest"];

function rgb(hex: string): Rgb {
  return [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)];
}

export const looks: Record<Mode, Look> = {
  normal: { on: true, bri: 128, colour: rgb("#5FD4F4") },
  gaming: { on: true, bri: 128, colour: rgb("#FF9F5A") },
  coding: { on: true, bri: 128, colour: rgb("#F5D547") },
  bedtime: { on: true, bri: 16, colour: rgb("#8FA8FF") },
  guest: { on: true, bri: 128, colour: rgb("#5EE3B0") },
  away: { on: false, bri: 128, colour: rgb("#A9B8CA") },
};

export const flashColours: Record<Flash, Rgb> = { timer: rgb("#F5D547"), needs: rgb("#FF8A3D") };

export function lookBody(mode: Mode, tenths = fadeTenths): WledBody {
  const look = looks[mode];
  if (!look.on) return { on: false, tt: tenths };
  return { on: true, bri: look.bri, tt: tenths, seg: [{ id: 0, col: [look.colour], fx: solidEffect }] };
}

export function partyBody(mode: Mode, tenths = fadeTenths): WledBody {
  if (!partyModes.includes(mode)) return lookBody(mode, tenths);
  return { on: true, bri: partyBri, tt: tenths, seg: [{ id: 0, col: [looks[mode].colour], fx: rainbowEffect, sx: partySpeed, ix: partySize }] };
}

export function flashBody(why: Flash, mode: Mode): WledBody {
  return { on: true, bri: mode === "bedtime" ? 64 : 255, tt: 0, seg: [{ id: 0, col: [flashColours[why], [0, 0, 0]], fx: blinkEffect, sx: 200, ix: 128 }] };
}

export function flashes(urgent: boolean, mode: Mode): boolean {
  if (mode === "away") return false;
  return mode !== "bedtime" || urgent;
}

const realLater: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

export function createLights(options: { url: string; fetcher?: typeof fetch; log?: LightsLog; later?: Later; now?: () => number; waitMs?: number; flashMs?: number; restMs?: number }): Lights {
  const fetcher = options.fetcher ?? fetch;
  const later = options.later ?? realLater;
  const now = options.now ?? (() => Date.now());
  const wait = options.waitMs ?? waitMs;
  const shown = options.flashMs ?? flashMs;
  const rest = options.restMs ?? restMs;
  const { log } = options;
  const address = `${options.url}${statePath}`;
  let mode: Mode = "normal";
  let pending: { step: Step; body: WledBody } | null = null;
  let running: Promise<void> | null = null;
  let cancelBack: (() => void) | null = null;
  let cancelRetry: (() => void) | null = null;
  let backTries = 0;
  let lastFlash: number | null = null;
  let stopped = false;
  let partying = false;

  async function post(step: Step, body: WledBody): Promise<boolean> {
    try {
      const response = await fetcher(address, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(wait) });
      await response.body?.cancel().catch(() => undefined);
      if (response.ok) log?.info?.({ wled: { step, status: response.status } }, "lights sent");
      else log?.warn?.({ wled: { step, status: response.status } }, "the lights refused a change");
      return response.ok;
    } catch {
      log?.warn?.({ wled: { step, status: 0 } }, "the lights couldn't be reached");
      return false;
    }
  }

  function backAgain(): void {
    if (stopped || pending !== null || backTries >= backMostTries) return;
    cancelRetry = later(() => {
      cancelRetry = null;
      send("back", restBody(0), backTries + 1);
    }, backRetryMs * 2 ** backTries);
  }

  function drain(): Promise<void> {
    if (running !== null) return running;
    running = (async () => {
      while (pending !== null && !stopped) {
        const next = pending;
        pending = null;
        if (!(await post(next.step, next.body)) && next.step === "back") backAgain();
      }
      running = null;
    })();
    return running;
  }

  function send(step: Step, body: WledBody, tries = 0): void {
    if (stopped) return;
    cancelRetry?.();
    cancelRetry = null;
    backTries = tries;
    pending = { step, body };
    void drain();
  }

  function endFlash(): void {
    cancelBack?.();
    cancelBack = null;
  }

  function restBody(tenths = fadeTenths): WledBody {
    return partying ? partyBody(mode, tenths) : lookBody(mode, tenths);
  }

  function show(next: Mode): void {
    mode = next;
    endFlash();
    send(partying ? "party" : "look", restBody());
  }

  function flash(why: Flash, urgent: boolean, at = now()): boolean {
    if (stopped || !flashes(urgent, mode)) return false;
    if (lastFlash !== null && at - lastFlash < rest) return false;
    lastFlash = at;
    endFlash();
    send("flash", flashBody(why, mode));
    cancelBack = later(() => {
      cancelBack = null;
      send("back", restBody(0));
    }, shown);
    return true;
  }

  return {
    mode: show,
    flash,
    heard(kind, facts, at, timer = false) {
      if (kind === "mode.switched") {
        const to = modeNames.find((one) => one === facts?.to);
        if (to !== undefined) show(to);
      } else if (kind === "reminder.due") {
        const urgent = facts?.urgent === true;
        if (timer || (urgent && mode === "bedtime")) flash("timer", urgent, at);
      }
      else if (kind === "session.waiting") flash("needs", false, at);
    },
    party(on) {
      if (stopped || on === partying) return;
      partying = on;
      endFlash();
      send(on ? "party" : "look", restBody());
    },
    async settled() {
      while (running !== null) await running;
    },
    stop() {
      stopped = true;
      endFlash();
      cancelRetry?.();
      cancelRetry = null;
    },
  };
}

export function lightsSink(events: EventSink | undefined, lights: Lights | undefined, isTimer: (id: string) => boolean = () => false): EventSink | undefined {
  if (lights === undefined) return events;
  return {
    post(kind, facts, at) {
      const posted = events === undefined ? null : events.post(kind, facts, at);
      lights.heard(kind, facts, at?.getTime(), kind === "reminder.due" && typeof facts?.id === "string" && isTimer(facts.id));
      return posted;
    },
  };
}

export function lightsDesk(desk: JarvisDesk, lights: Lights): JarvisDesk {
  let was: string = "waiting";
  return {
    ...desk,
    report(report, at) {
      const seq = desk.report(report, at);
      if (report.activity === "needs" && was !== "needs") lights.flash("needs", true, at);
      was = report.activity;
      return seq;
    },
  };
}
