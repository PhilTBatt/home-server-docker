import type { LookReader } from "../types.js";

export type DeparturesParts = { made?: never };

export function departuresLook(_parts: DeparturesParts): LookReader | undefined {
  return undefined;
}
