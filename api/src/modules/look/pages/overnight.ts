import type { LookReader } from "../types.js";

export type OvernightParts = { made?: never };

export function overnightLook(_parts: OvernightParts): LookReader | undefined {
  return undefined;
}
