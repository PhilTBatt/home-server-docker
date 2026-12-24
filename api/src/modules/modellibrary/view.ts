export const viewSteps = ["round", "left", "right", "up", "down", "in", "out", "plate", "reset"] as const;
export type ViewStep = (typeof viewSteps)[number];
export type ModelView = { id: string | null; plate: number | null; yaw: number; pitch: number; zoom: number; rev: number };
export type ModelViews = { view(): ModelView; show(id: string): ModelView; step(step: ViewStep, plates: readonly number[]): ModelView; forget(): void };

export const homeView = { yaw: 35, pitch: 25, zoom: 1 } as const;
export const turnBy = 45;
export const tipBy = 20;
export const zoomBy = 1.3;
export const pitchLimits = [-10, 85] as const;
export const zoomLimits = [0.4, 4] as const;

export function isViewStep(value: unknown): value is ViewStep {
  return typeof value === "string" && (viewSteps as readonly string[]).includes(value);
}

export function createModelViews(shown?: (id: string) => void): ModelViews {
  let held: ModelView = { id: null, plate: null, ...homeView, rev: 0 };
  const clamp = (value: number, [least, most]: readonly [number, number]) => Math.min(most, Math.max(least, value));
  return {
    view: () => ({ ...held }),
    show(id) {
      held = { id, plate: null, ...homeView, rev: held.rev + 1 };
      shown?.(id);
      return { ...held };
    },
    step(step, plates) {
      const next = { ...held, rev: held.rev + 1 };
      if (step === "round") next.yaw = (held.yaw + 180) % 360;
      else if (step === "left") next.yaw = (held.yaw + 360 - turnBy) % 360;
      else if (step === "right") next.yaw = (held.yaw + turnBy) % 360;
      else if (step === "up") next.pitch = clamp(held.pitch + tipBy, pitchLimits);
      else if (step === "down") next.pitch = clamp(held.pitch - tipBy, pitchLimits);
      else if (step === "in") next.zoom = clamp(held.zoom * zoomBy, zoomLimits);
      else if (step === "out") next.zoom = clamp(held.zoom / zoomBy, zoomLimits);
      else if (step === "reset") Object.assign(next, homeView);
      else if (plates.length > 0) {
        const at = held.plate === null ? 0 : plates.indexOf(held.plate);
        next.plate = plates[(at + 1) % plates.length];
      }
      held = next;
      return { ...held };
    },
    forget() {
      held = { id: null, plate: null, ...homeView, rev: held.rev + 1 };
    },
  };
}
