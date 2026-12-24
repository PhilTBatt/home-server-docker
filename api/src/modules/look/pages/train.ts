import type { LookReader } from "../types.js";

export type TrainParts = { made?: never };

export function trainLook(_parts: TrainParts): LookReader | undefined {
  return undefined;
}
