import type { LookReader } from "../types.js";

export type HowParts = { made?: never };

export function howLook(_parts: HowParts): LookReader | undefined {
  return undefined;
}
