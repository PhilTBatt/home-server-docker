import type { LookReader } from "../types.js";

export type AskParts = { made?: never };

export function askLook(_parts: AskParts): LookReader | undefined {
  return undefined;
}
