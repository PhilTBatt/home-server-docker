import type { StepVerdict } from "./types.js";

export type Why = Extract<StepVerdict, { kind: "unsure" }>["why"];

export const surelySaid: readonly Why[] = ["joined", "shifted"];

export const unsure = (why: Why): StepVerdict => ({ kind: "unsure", why });
