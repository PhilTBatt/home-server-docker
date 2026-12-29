import type { LightView } from "../lights/room.js";

export const lightsFreshMs = 30_000;
export const lightsOldMs = 5 * 60_000;

export type KeptLights = { now(): Promise<LightView[]>; lately(): Promise<LightView[]>; forget(): void };

export function keepLights(list: () => Promise<LightView[]>, clock: () => number = Date.now): KeptLights {
  let kept: { lights: LightView[]; at: number } | null = null;
  let asking: Promise<LightView[]> | null = null;
  const ask = () => {
    asking ??= list().then((lights) => {
      kept = { lights, at: clock() };
      return lights;
    }).finally(() => (asking = null));
    return asking;
  };
  return {
    now: ask,
    async lately() {
      const age = kept === null ? Infinity : clock() - kept.at;
      if (kept === null || age >= lightsOldMs) return ask();
      if (age >= lightsFreshMs) void ask().catch(() => undefined);
      return kept.lights;
    },
    forget: () => void (kept = null),
  };
}
