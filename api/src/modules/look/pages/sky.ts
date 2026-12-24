import type { LookReader } from "../types.js";

export type SkyParts = { made?: never };

export function skyLook(_parts: SkyParts): LookReader | undefined {
  return undefined;
}
