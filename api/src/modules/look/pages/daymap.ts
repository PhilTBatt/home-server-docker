import type { LookReader } from "../types.js";

export type DaymapParts = { made?: never };

export function daymapLook(_parts: DaymapParts): LookReader | undefined {
  return undefined;
}
