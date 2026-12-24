import type { EventKind, EventSink, Facts } from "../events/feed.js";
import { modeNames, type Mode } from "../modes/modes.js";
import type { JarvisDesk } from "../wall/jarvis.js";

export type Rgb = [number, number, number];
export type Look = { on: boolean; bri: number; colour: Rgb };
export type Flash = "timer" | "needs";
export type Step = "look" | "flash" | "back" | "party" | "hold" | "show";
export type WledBody = { on: boolean; bri?: number; tt: number; seg?: { id: number; col: Rgb[]; fx: number; sx?: number; ix?: number }[] };
export type RawBody = { on: boolean; bri?: number; tt: number; udpn?: { nn: true }; pd?: number; seg?: { id: number; col: number[][]; fx: number; sx?: number; ix?: number; pal?: number }[] };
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
  hold(body: WledBody): Promise<boolean>;
  held(): boolean;
  resting(): WledBody;
  settled(): Promise<void>;
  stop(): void;
};
export type StripParts = { lights: Lights; through(body: RawBody): Promise<boolean>; watch(listener: (step: Step) => void): void };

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

export type StripOptions = { url: string; fetcher?: typeof fetch; log?: LightsLog; later?: Later; now?: () => number; waitMs?: number; flashMs?: number; restMs?: number };

export function createLights(options: StripOptions): Lights {
  return createStrip(options).lights;
}

export function createStrip(options: StripOptions): StripParts {
  const fetcher = options.fetcher ?? fetch;
  const later = options.later ?? realLater;
  const now = options.now ?? (() => Date.now());
  const wait = options.waitMs ?? waitMs;
  const shown = options.flashMs ?? flashMs;
  const rest = options.restMs ?? restMs;
  const { log } = options;
  const address = `${options.url}${statePath}`;
  let mode: Mode = "normal";
  let pending: { step: Step; body: RawBody; done?: (sent: boolean) => void } | null = null;
  let kept: WledBody | null = null;
  let running: Promise<void> | null = null;
  let cancelBack: (() => void) | null = null;
  let cancelRetry: (() => void) | null = null;
  let backTries = 0;
  let lastFlash: number | null = null;
  let stopped = false;
  let partying = false;
  const watchers: ((step: Step) => void)[] = [];

  async function post(step: Step, body: RawBody): Promise<boolean> {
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
        const sent = await post(next.step, next.body);
        next.done?.(sent);
        if (!sent && next.step === "back") backAgain();
      }
      running = null;
    })();
    return running;
  }

  function send(step: Step, body: RawBody, tries = 0, done?: (sent: boolean) => void): void {
    if (stopped) return done?.(false);
    if (step !== "show") for (const watcher of watchers) watcher(step);
    cancelRetry?.();
    cancelRetry = null;
    backTries = tries;
    pending?.done?.(true);
    pending = { step, body, done };
    void drain();
  }

  function endFlash(): void {
    cancelBack?.();
    cancelBack = null;
  }

  function restBody(tenths = fadeTenths): WledBody {
    if (kept !== null) return { ...kept, tt: tenths };
    return partying ? partyBody(mode, tenths) : lookBody(mode, tenths);
  }

  function show(next: Mode): void {
    if (next === mode && kept !== null) return;
    mode = next;
    kept = null;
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

  const lights: Lights = {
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
      if (on) kept = null;
      endFlash();
      send(on ? "party" : "look", restBody());
    },
    hold(body) {
      if (stopped) return Promise.resolve(false);
      kept = body;
      endFlash();
      return new Promise((done) => send("hold", body, 0, done));
    },
    held: () => kept !== null,
    resting: () => restBody(),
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
  return {
    lights,
    through: (body) => (stopped ? Promise.resolve(false) : new Promise((done) => send("show", body, 0, done))),
    watch: (listener) => void watchers.push(listener),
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

export function everyLights(all: readonly Lights[]): Lights {
  return {
    mode: (mode) => all.forEach((one) => one.mode(mode)),
    flash: (why, urgent, at) => all.map((one) => one.flash(why, urgent, at)).includes(true),
    heard: (kind, facts, at, timer) => all.forEach((one) => one.heard(kind, facts, at, timer)),
    party: (on) => all.forEach((one) => one.party(on)),
    hold: async (body) => (await Promise.all(all.map((one) => one.hold(body)))).every((sent) => sent),
    held: () => all.some((one) => one.held()),
    resting: () => all[0]?.resting() ?? lookBody("normal"),
    async settled() {
      await Promise.all(all.map((one) => one.settled()));
    },
    stop: () => all.forEach((one) => one.stop()),
  };
}
