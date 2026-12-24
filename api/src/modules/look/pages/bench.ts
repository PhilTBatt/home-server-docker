import type { LookReader } from "../types.js";

export type BenchParts = { made?: never };

export function benchLook(_parts: BenchParts): LookReader | undefined {
  return undefined;
}
