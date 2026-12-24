import type { Config } from "../../config.js";
import { lampShows } from "../gadgets/lamp.js";
import type { Mode } from "../modes/modes.js";
import { createJarvisDesk, type JarvisDesk } from "../wall/jarvis.js";
import { createJarvisLights, jarvisLightDesk, type JarvisLight, type JarvisLights } from "./light.js";

export type JarvisLightDeps = { shows?: readonly JarvisLight[]; mode: () => Mode; locked: () => boolean };

export function jarvisLights(config: Pick<Config, "jarvisLight" | "picoGadgets">, deps: JarvisLightDeps): JarvisLights | undefined {
  if (config.jarvisLight === undefined) return undefined;
  const all: JarvisLight[] = [
    ...(deps.shows ?? []),
    ...lampShows(config),
  ];
  return createJarvisLights({ lights: all, mode: deps.mode, locked: deps.locked });
}

export function withJarvisLight(config: Pick<Config, "jarvisLight" | "picoGadgets">, desk: JarvisDesk | undefined, deps: JarvisLightDeps): JarvisDesk | undefined {
  const lights = jarvisLights(config, deps);
  return lights === undefined ? desk : jarvisLightDesk(desk ?? createJarvisDesk(), lights);
}
