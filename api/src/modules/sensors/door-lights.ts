import type { EventSink } from "../events/feed.js";
import type { Room } from "../lights/room.js";
import type { Mode } from "../modes/modes.js";
import { asleepModes } from "./presence.js";
import { quietAfterMs, type Reading, type Sensors } from "./sensors.js";

export type DoorLights = { onReading(reading: Reading): Promise<"lit" | "not opened" | "held" | "light" | "on already" | "silent" | "busy">; stop(): void };
export type DoorLightsDeps = { sensors: Pick<Sensors, "onReading">; room: Pick<Room, "lights" | "list" | "set">; dark: (now: Date) => boolean | null; locked: () => boolean; mode: () => Mode | null; events?: EventSink; log?: (facts: { event: "lit"; changed: number; silent: number }) => void };

export function createDoorLights(deps: DoorLightsDeps): DoorLights {
  let busy = false;

  async function onReading(reading: Reading) {
    if (reading.role !== "door" || !reading.changed.open || reading.readings.open !== true || reading.before?.open?.now !== false) return "not opened";
    if (reading.at.getTime() - Date.parse(reading.before.at) > quietAfterMs) return "not opened";
    const mode = deps.mode();
    if (deps.locked() || (mode !== null && asleepModes.includes(mode))) return "held";
    if (deps.dark(reading.at) !== true) return "light";
    if (busy) return "busy";
    busy = true;
    try {
      const all = deps.room.lights();
      const bulbs = all.filter((light) => light.role !== "strip");
      const mine = bulbs.length > 0 ? bulbs : all;
      const ids = new Set(mine.map((light) => light.id));
      const states = (await deps.room.list()).filter((light) => ids.has(light.id));
      if (states.some((light) => light.on === true)) return "on already";
      if (!states.some((light) => light.answering)) return "silent";
      const result = await deps.room.set(mine, { on: true }, "hand");
      if (result.changed.length === 0) return "silent";
      deps.events?.post("door.lit", { count: result.changed.length }, reading.at);
      deps.log?.({ event: "lit", changed: result.changed.length, silent: result.silent.length });
      return "lit";
    } catch {
      return "silent";
    } finally {
      busy = false;
    }
  }

  const stop = deps.sensors.onReading((reading) => void onReading(reading));
  return { onReading, stop };
}

export function darkFrom(sources: { sky?: () => "day" | "twilight" | "night"; today?: (now: Date) => { sunrise: string | null; sunset: string | null } | null }): (now: Date) => boolean | null {
  return (now) => {
    if (sources.sky !== undefined) return sources.sky() !== "day";
    const day = sources.today?.(now) ?? null;
    if (day === null || day.sunrise === null || day.sunset === null) return null;
    const rise = Date.parse(day.sunrise);
    const set = Date.parse(day.sunset);
    if (!Number.isFinite(rise) || !Number.isFinite(set)) return null;
    return now.getTime() < rise || now.getTime() >= set;
  };
}
