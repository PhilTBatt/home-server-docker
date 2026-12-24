import type { LookReader } from "../types.js";
import { sleptLook, type MorningParts } from "./morning.js";

export type OvernightParts = Pick<MorningParts, "slept" | "morning" | "ahead">;

export function overnightLook(parts: OvernightParts): LookReader | undefined {
  return sleptLook(parts);
}
