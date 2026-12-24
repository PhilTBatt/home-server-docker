import type { LookReader } from "../types.js";

export type DealwatchParts = { made?: never };

export function dealwatchLook(_parts: DealwatchParts): LookReader | undefined {
  return undefined;
}
