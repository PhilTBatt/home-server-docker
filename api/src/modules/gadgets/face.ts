import { restFor, type JarvisLight, type JarvisLook, type JarvisRest } from "../jarvislight/light.js";
import type { Mode } from "../modes/modes.js";
import type { GlowState } from "../wall/glow.js";

export type FaceTold = { eyes: JarvisRest; show?: GlowState; dim?: true };
export type Face = {
  show: JarvisLight;
  knows(house: { mode: () => Mode; locked: () => boolean }): void;
  asked(): FaceTold;
};

export function createFace(): Face {
  let look: JarvisLook | null = null;
  let rest: () => JarvisRest = () => "awake";
  return {
    show: {
      kind: "face",
      show(next) {
        look = next === null ? null : { state: next.state, dim: next.dim };
      },
      settled: async () => undefined,
      stop() {
        look = null;
      },
    },
    knows: (house) => void (rest = () => restFor(house.mode(), house.locked())),
    asked() {
      const eyes = rest();
      return look === null || eyes === "dark" ? { eyes } : { eyes, show: look.state, ...(look.dim ? { dim: true as const } : {}) };
    },
  };
}

const faces = new WeakMap<object, Face>();

export function faceOf(config: { picoGadgets?: { on: true } }): Face | undefined {
  if (config.picoGadgets?.on !== true) return undefined;
  let face = faces.get(config);
  if (face === undefined) {
    face = createFace();
    faces.set(config, face);
  }
  return face;
}
