import { randomInt } from "node:crypto";
import type { JarvisLight, JarvisLook } from "../jarvislight/light.js";
import { leastBrightness, mostBrightness, turnsOn, type LightAdapter, type LightChange, type LightState, type RoomLight } from "../lights/adapter.js";
import type { GlowState } from "../wall/glow.js";

export const lampId = "wooden-lamp";
export const lampName = "wooden lamp";
export const lampHeardMs = 3_000;
export const lampAskPattern = /^(\d{1,10})\.(\d{1,3})$/;

export type LampTold = { v: number; level?: number; show?: GlowState; dim?: true };
export type Lamp = {
  adapter: LightAdapter;
  show: JarvisLight;
  asked(ask: string | undefined, now?: number): LampTold | null;
  fitted(): boolean;
  fit(there: () => boolean): void;
  answering(now?: number): boolean;
  state(): { on: boolean; brightness: number; told: boolean; look: JarvisLook | null; v: number };
};

type Later = (run: () => void, ms: number) => () => void;
type Level = { on: boolean; brightness: number; told: boolean };

const realLater: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  timer.unref();
  return () => clearTimeout(timer);
};

export function createLamp(options: { now?: () => number; later?: Later; start?: number } = {}): Lamp {
  const clock = options.now ?? (() => Date.now());
  const later = options.later ?? realLater;
  let level: Level = { on: false, brightness: mostBrightness, told: false };
  let look: JarvisLook | null = null;
  let v = options.start ?? randomInt(1, 1_000_000_000);
  let heardAt: number | null = null;
  let there: () => boolean = () => false;
  let untaken: { before: Level; since: number; cancel: () => void } | null = null;
  let withdrawn: { level: Level; since: number; until: number } | null = null;

  const answering = (now = clock()): boolean => heardAt !== null && now - heardAt <= lampHeardMs;
  const withdraw = (): void => {
    if (untaken === null) return;
    withdrawn = { level, since: untaken.since, until: v };
    level = untaken.before;
    untaken = null;
    v += 1;
  };

  return {
    adapter: {
      kind: "lamp",
      async read(): Promise<LightState | null> {
        return answering() ? { on: level.on, brightness: level.brightness, warmth: null, colour: null } : null;
      },
      async set(change: LightChange): Promise<boolean> {
        if (!answering()) return false;
        const before = untaken?.before ?? level;
        untaken?.cancel();
        level = { on: turnsOn(change) ?? level.on, brightness: change.brightness === undefined ? level.brightness : Math.min(mostBrightness, Math.max(leastBrightness, Math.round(change.brightness))), told: true };
        v += 1;
        withdrawn = null;
        untaken = { before, since: v, cancel: later(withdraw, lampHeardMs) };
        return true;
      },
    },
    show: {
      kind: "lamp",
      show(next) {
        look = next === null ? null : { state: next.state, dim: next.dim };
        v += 1;
      },
      settled: async () => undefined,
      stop() {
        look = null;
        v += 1;
      },
    },
    asked(ask, now = clock()) {
      const found = ask === undefined ? null : lampAskPattern.exec(ask);
      if (found === null) return null;
      const have = Number(found[1]);
      const at = Number(found[2]);
      if (at > mostBrightness) return null;
      heardAt = now;
      if (!level.told) level = { on: at > 0, brightness: at > 0 ? at : level.brightness, told: false };
      if (have === v && untaken !== null) {
        untaken.cancel();
        untaken = null;
      }
      if (withdrawn !== null && have >= withdrawn.since && have <= withdrawn.until) {
        level = withdrawn.level;
        v += 1;
      }
      withdrawn = null;
      return { v, ...(level.told ? { level: level.on ? level.brightness : 0 } : {}), ...(look === null ? {} : { show: look.state, ...(look.dim ? { dim: true as const } : {}) }) };
    },
    fitted: () => there(),
    fit: (next) => void (there = next),
    answering,
    state: () => ({ ...level, look, v }),
  };
}

const lamps = new WeakMap<object, Lamp>();

export function lampOf(config: { picoGadgets?: { on: true } }): Lamp | undefined {
  if (config.picoGadgets?.on !== true) return undefined;
  let lamp = lamps.get(config);
  if (lamp === undefined) {
    lamp = createLamp();
    lamps.set(config, lamp);
  }
  return lamp;
}

export function lampShows(config: { picoGadgets?: { on: true } }): JarvisLight[] {
  const lamp = lampOf(config);
  return lamp === undefined ? [] : [lamp.show];
}

export function lampLights(config: { picoGadgets?: { on: true } }, taken: readonly string[] = []): RoomLight[] {
  const lamp = lampOf(config);
  return lamp === undefined || taken.includes(lampId) ? [] : [{ id: lampId, name: lampName, role: "lamp", adapter: lamp.adapter, there: lamp.fitted }];
}
