import type { Config } from "../../config.js";
import type { EventSink } from "../events/feed.js";
import type { Forecast } from "../forecast/types.js";
import type { Room } from "../lights/room.js";
import type { Mode } from "../modes/modes.js";
import type { Notification } from "../notify/notifier.js";
import { createSky } from "../sky/sky.js";
import { createDoorLights, darkFrom, type DoorLights } from "./door-lights.js";
import { createWallPresence, type WallPresence } from "./presence.js";
import type { SensorParts } from "./setup.js";
import { createWindowCold, type WindowCold } from "./window-cold.js";

export const rulesEveryMs = 60_000;
export type SensorRules = { presence?: WallPresence; doorLights?: DoorLights; windowCold?: WindowCold; tick(now: Date): Promise<void>; stop(): void };
export type RulesDeps = { parts: SensorParts | undefined; room?: Room; forecast?: Forecast; mode: () => Mode | null; locked: () => boolean; send?: (notification: Notification) => Promise<void>; events?: EventSink; log?: (facts: { rule: "wall" | "door" | "window"; event: string; changed?: number; silent?: number }) => void };

export function outsideFrom(forecast: Forecast | undefined): () => number | null {
  return () => {
    const read = forecast?.read();
    const chosen = read?.sources.find((source) => source.source === read.chosen);
    return chosen === undefined || chosen.state !== "ok" || chosen.stale ? null : (chosen.now?.temp ?? null);
  };
}

export function sensorRules(config: Pick<Config, "sensors" | "forecast">, deps: RulesDeps): SensorRules | undefined {
  const settings = config.sensors;
  const parts = deps.parts;
  if (settings === undefined || parts === undefined || (settings.wall === undefined && settings.doorLights === undefined && settings.windowPing === undefined)) return undefined;
  const { sensors } = parts;
  const presence = settings.wall === undefined ? undefined : createWallPresence({ sensors, minutes: settings.wall.minutes, locked: deps.locked, mode: deps.mode, events: deps.events, log: (facts) => deps.log?.({ rule: "wall", event: facts.event }) });
  const place = config.forecast.on ? createSky({ latitude: config.forecast.latitude, longitude: config.forecast.longitude }) : undefined;
  const doorLights = settings.doorLights !== true || deps.room === undefined ? undefined : createDoorLights({ sensors, room: deps.room, dark: darkFrom({ sky: place === undefined ? undefined : () => place.summary().dark }), locked: deps.locked, mode: deps.mode, events: deps.events, log: (facts) => deps.log?.({ rule: "door", ...facts }) });
  const send = deps.send;
  const windowCold = settings.windowPing === undefined || send === undefined ? undefined : createWindowCold({ sensors, outside: outsideFrom(deps.forecast), below: settings.windowPing.below, send, locked: deps.locked, events: deps.events, log: (facts) => deps.log?.({ rule: "window", event: facts.event }) });
  let timer: ReturnType<typeof setInterval> | undefined;
  const tick = async (now: Date) => {
    presence?.tick(now);
    await windowCold?.tick(now).catch(() => 0);
  };
  return {
    presence,
    doorLights,
    windowCold,
    tick,
    stop() {
      if (timer !== undefined) clearInterval(timer);
      presence?.stop();
      doorLights?.stop();
    },
  };
}

export function keepTicking(rules: SensorRules | undefined, now: () => Date = () => new Date(), every = rulesEveryMs): (() => void) | undefined {
  if (rules === undefined) return undefined;
  const timer = setInterval(() => void rules.tick(now()).catch(() => undefined), every);
  timer.unref();
  return () => clearInterval(timer);
}
