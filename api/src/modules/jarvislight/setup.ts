import type { Config } from "../../config.js";
import { faceOf } from "../gadgets/face.js";
import { lampShows } from "../gadgets/lamp.js";
import type { Mode } from "../modes/modes.js";
import { createJarvisDesk, type JarvisDesk } from "../wall/jarvis.js";
import { createJarvisLights, jarvisLightDesk, type JarvisLight, type JarvisLights } from "./light.js";

export type JarvisLightDeps = { shows?: readonly JarvisLight[]; mode: () => Mode; locked: () => boolean };

export function jarvisLights(config: Pick<Config, "jarvisLight" | "picoGadgets">, deps: JarvisLightDeps): JarvisLights | undefined {
  const face = faceOf(config);
  face?.knows(deps);
  const all: JarvisLight[] = [
    ...(config.jarvisLight === undefined ? [] : [...(deps.shows ?? []), ...lampShows(config)]),
    ...(face === undefined ? [] : [face.show]),
  ];
  if (config.jarvisLight === undefined && all.length === 0) return undefined;
  return createJarvisLights({ lights: all, mode: deps.mode, locked: deps.locked });
}

export function withJarvisLight(config: Pick<Config, "jarvisLight" | "picoGadgets">, desk: JarvisDesk | undefined, deps: JarvisLightDeps): JarvisDesk | undefined {
  const lights = jarvisLights(config, deps);
  return lights === undefined ? desk : jarvisLightDesk(desk ?? createJarvisDesk(), lights);
}
