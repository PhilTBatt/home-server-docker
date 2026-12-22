import type { Config } from "../../config.js";
import type { Room } from "../lights/room.js";
import type { Morning } from "../morning/morning.js";
import { createWakeLight, type WakeLight, type WakeLog } from "./wake.js";

export function wakeLightFor(config: Pick<Config, "room" | "modes" | "features">, parts: { room: Room | undefined; morning: Morning | undefined; mode: () => string | null; locked?: () => boolean; log?: WakeLog }): WakeLight | undefined {
  const settings = config.room?.wake ?? null;
  if (settings === null || parts.room === undefined) return undefined;
  const morning = config.features.morning ? parts.morning : undefined;
  return createWakeLight({ settings, room: parts.room, morning: morning === undefined ? undefined : (now) => morning.view(now), bedtimeFrom: config.features.modes ? config.modes.bedtimeFrom : null, mode: parts.mode, locked: parts.locked, log: parts.log });
}
